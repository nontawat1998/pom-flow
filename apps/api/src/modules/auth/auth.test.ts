import { describe, it, expect } from "vitest";
import request from "supertest";
import { randomUUID } from "node:crypto";
import { createApp } from "../../app";
import { createAuthService, sessionHash } from "./auth.service";
import type {
  AuthStore,
  AuthUser,
  StoredSession,
  TenantContext,
} from "./auth.types";
function memoryStore() {
  const users = new Map<string, AuthUser>();
  const sessions = new Map<string, StoredSession>();
  const tenants = new Map<string, TenantContext>();
  const key = (userId: string, orgId: string) => `${userId}:${orgId}`;
  const store: AuthStore = {
    async findUser(email) {
      return [...users.values()].find((u) => u.email === email) ?? null;
    },
    async getUser(id) {
      return users.get(id) ?? null;
    },
    async register(user, session) {
      if ([...users.values()].some((u) => u.email === user.email)) return false;
      users.set(user.id, user);
      sessions.set(session.tokenHash, session);
      return true;
    },
    async insertSession(session, expectedPasswordHash) {
      const user = users.get(session.userId);
      if (expectedPasswordHash && user?.passwordHash !== expectedPasswordHash)
        return false;
      sessions.set(session.tokenHash, session);
      return true;
    },
    async changePassword(userId, oldHash, newHash, session) {
      const user = users.get(userId);
      if (!user || user.passwordHash !== oldHash) return false;
      users.set(userId, {
        ...user,
        passwordHash: newHash,
        mustChangePassword: false,
      });
      for (const [key, value] of sessions)
        if (value.userId === userId) sessions.delete(key);
      sessions.set(session.tokenHash, session);
      return true;
    },
    async findSession(hash) {
      return sessions.get(hash) ?? null;
    },
    async deleteSession(hash) {
      sessions.delete(hash);
    },
    async listMemberships(userId) {
      return [...tenants]
        .filter(([k]) => k.startsWith(userId + ":"))
        .map(([, t]) => t);
    },
    async getTenant(userId, id) {
      return tenants.get(key(userId, id)) ?? null;
    },
    async createOrganization(userId, hash, name) {
      const tenant = {
        organizationId: randomUUID(),
        name,
        roleId: randomUUID(),
        roleName: "Owner",
        enabled: ["dashboard"],
        grants: ["dashboard:view"],
      };
      tenants.set(key(userId, tenant.organizationId), tenant);
      const session = sessions.get(hash)!;
      session.activeOrganizationId = tenant.organizationId;
      return tenant;
    },
    async switchOrganization(userId, hash, id) {
      if (!tenants.has(key(userId, id))) return false;
      sessions.get(hash)!.activeOrganizationId = id;
      return true;
    },
  };
  return { store, users, sessions, tenants, key };
}
const origin = "http://127.0.0.1:3000";
const credentials = {
  email: "alice@example.test",
  password: "correct horse battery staple",
};
const fixturePlatformOwners = new Set<string>();
function setup() {
  const memory = memoryStore();
  return {
    ...memory,
    app: createApp(
      {},
      {
        store: memory.store,
        platformOwnerIds: fixturePlatformOwners,
        documents: {
          async list() {
            return { rows: [], total: 0, page: 1, pageSize: 25 };
          },
          async get() {
            return null;
          },
          async conversionOptions() {
            return [];
          },
          async remove() {
            throw new Error("Not used by authorization fixture");
          },
          async update() {
            throw new Error("Not used by authorization fixture");
          },
          async create() {
            throw new Error("Not used by authorization tests");
          },
          async summary() {
            return {
              total: 0,
              pending: 0,
              completed: 0,
              outstanding: "0.00",
              months: [],
              distribution: [],
            };
          },
        },
      },
    ),
  };
}
async function register(
  app: ReturnType<typeof createApp>,
  email = credentials.email,
) {
  const response = await request(app)
    .post("/api/v1/auth/register")
    .set("Origin", origin)
    .send({ ...credentials, email });
  expect(response.status).toBe(200);
  const cookie = String(response.headers["set-cookie"][0]).split(";")[0];
  const session = await request(app)
    .get("/api/v1/auth/session")
    .set("Cookie", cookie);
  expect(session.status).toBe(200);
  fixturePlatformOwners.add(session.body.data.user.id);
  return {
    cookie,
    csrf: session.body.data.csrfToken,
    userId: session.body.data.user.id,
  };
}
describe("sessions and tenant authorization", () => {
  it("uses Argon2id and stores only a hash of the opaque HttpOnly cookie", async () => {
    const { app, users, sessions } = setup();
    const auth = await register(app);
    expect([...users.values()][0].passwordHash).toMatch(/^\$argon2id\$/);
    const token = auth.cookie.split("=")[1];
    expect(sessions.has(token)).toBe(false);
    expect(sessions.has(sessionHash(token))).toBe(true);
    const login = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send(credentials);
    expect(login.headers["set-cookie"][0]).toContain("HttpOnly");
    expect(login.headers["set-cookie"][0]).toContain("SameSite=Lax");
    expect(login.body.data.token).toBeUndefined();
  });
  it("returns generic invalid credentials for unknown user and wrong password", async () => {
    const { app } = setup();
    await register(app);
    const known = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send({ ...credentials, password: "incorrect" });
    const unknown = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send({ ...credentials, email: "unknown@example.test" });
    expect(known.status).toBe(401);
    expect(unknown.body).toEqual(known.body);
  });
  it("rejects missing or hostile Origin and missing CSRF for writes", async () => {
    const { app } = setup();
    const auth = await register(app);
    for (const external of [undefined, "https://evil.test"]) {
      let req = request(app)
        .post("/api/v1/organizations")
        .set("Cookie", auth.cookie)
        .set("x-csrf-token", auth.csrf);
      if (external) req = req.set("Origin", external);
      expect((await req.send({ name: "Alpha" })).status).toBe(403);
    }
    const noCsrf = await request(app)
      .post("/api/v1/organizations")
      .set("Cookie", auth.cookie)
      .set("Origin", origin)
      .send({ name: "Alpha" });
    expect(noCsrf.status).toBe(403);
  });
  it("rejects cross-session CSRF and revokes the session on logout", async () => {
    const { app } = setup();
    const a = await register(app);
    const b = await register(app, "bob@example.test");
    const bad = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", origin)
      .set("Cookie", a.cookie)
      .set("x-csrf-token", b.csrf)
      .send({});
    expect(bad.status).toBe(403);
    const out = await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", origin)
      .set("Cookie", a.cookie)
      .set("x-csrf-token", a.csrf)
      .send({});
    expect(out.status).toBe(204);
    expect(
      (await request(app).get("/api/v1/auth/session").set("Cookie", a.cookie))
        .status,
    ).toBe(401);
  });
  it("expires sessions and rejects invented cookies", async () => {
    const { store } = memoryStore();
    let time = new Date("2026-11-09T00:00:00Z");
    const auth = createAuthService(store, () => time);
    const issued = await auth.register(credentials.email, credentials.password);
    time = new Date(time.getTime() + 8 * 3600000);
    await expect(auth.authenticate(issued.token)).rejects.toMatchObject({
      status: 401,
    });
    await expect(auth.authenticate("not-a-cookie")).rejects.toMatchObject({
      status: 401,
    });
  });
  it("prevents tenant IDOR, switching into another user organization and forged role grants", async () => {
    const { app } = setup();
    const a = await register(app);
    const b = await register(app, "bob@example.test");
    const create = await request(app)
      .post("/api/v1/organizations")
      .set("Origin", origin)
      .set("Cookie", a.cookie)
      .set("x-csrf-token", a.csrf)
      .send({ name: "Alpha" });
    expect(create.status).toBe(201);
    const id = create.body.data.organizationId;
    const own = await request(app)
      .get(`/api/v1/organizations/${id}/context`)
      .set("Cookie", a.cookie);
    expect(own.body.data.name).toBe("Alpha");
    const denied = await request(app)
      .get(`/api/v1/organizations/${id}/context`)
      .set("Cookie", b.cookie)
      .set("x-role", "Owner");
    expect(denied.status).toBe(403);
    const switchDenied = await request(app)
      .post(`/api/v1/organizations/${id}/switch`)
      .set("Cookie", b.cookie)
      .set("Origin", origin)
      .set("x-csrf-token", b.csrf)
      .send({});
    expect(switchDenied.status).toBe(403);
    expect(
      (await request(app).get("/api/v1/auth/session").set("Cookie", b.cookie))
        .body.data.activeOrganization,
    ).toBeNull();
  });
  it("rechecks current grants and membership on every protected request", async () => {
    const { app, tenants, key } = setup();
    const a = await register(app);
    const created = await request(app)
      .post("/api/v1/organizations")
      .set("Origin", origin)
      .set("Cookie", a.cookie)
      .set("x-csrf-token", a.csrf)
      .send({ name: "Alpha" });
    const id = created.body.data.organizationId;
    const url = `/api/v1/organizations/${id}/dashboard`;
    expect((await request(app).get(url).set("Cookie", a.cookie)).status).toBe(
      200,
    );
    tenants.get(key(a.userId, id))!.grants = [];
    expect(
      (
        await request(app)
          .get(url)
          .set("Cookie", a.cookie)
          .set("x-role", "Owner")
      ).status,
    ).toBe(403);
    tenants.delete(key(a.userId, id));
    expect(
      (
        await request(app)
          .get(`/api/v1/organizations/${id}/context`)
          .set("Cookie", a.cookie)
      ).status,
    ).toBe(403);
  });
  it("enforces production Secure cookie configuration and no-store session responses", async () => {
    const memory = memoryStore();
    const app = createApp(
      { NODE_ENV: "production", WEB_ORIGIN: "https://pom.example" },
      { store: memory.store },
    );
    const response = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", "https://pom.example")
      .send(credentials);
    expect(response.headers["set-cookie"][0]).toMatch(/^__Host-pom_session=/);
    expect(response.headers["set-cookie"][0]).toContain("Secure");
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(() => createApp({ NODE_ENV: "production" })).toThrow();
  });
  it("validates web origins and restricts cross-site cookies to HTTPS production", async () => {
    for (const WEB_ORIGIN of [
      "https://pom.example/path",
      "ftp://pom.example",
      "https://user@pom.example",
      "https://pom.example?q=1",
    ])
      expect(() => createApp({ WEB_ORIGIN })).toThrow();
    expect(() => createApp({ SESSION_COOKIE_SAMESITE: "none" })).toThrow();
    const app = createApp(
      {
        NODE_ENV: "production",
        WEB_ORIGIN: "https://pom.example/",
        SESSION_COOKIE_SAMESITE: "none",
      },
      { store: memoryStore().store },
    );
    const r = await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", "https://pom.example")
      .send(credentials)
      .expect(200);
    const flags = String(r.headers["set-cookie"][0]).split("; ").slice(1);
    expect(flags).toEqual(
      expect.arrayContaining(["Path=/", "HttpOnly", "Secure", "SameSite=None"]),
    );
  });
  it("limits registrations independently of login", async () => {
    const { app } = setup();
    for (let i = 0; i < 10; i++)
      await request(app)
        .post("/api/v1/auth/register")
        .set("Origin", origin)
        .send({})
        .expect(400);
    await request(app)
      .post("/api/v1/auth/register")
      .set("Origin", origin)
      .send({})
      .expect("Retry-After", /^\d+$/)
      .expect(429);
    await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send({})
      .expect(400);
  });
  it("rate limits repeated sign-in attempts and validates inputs before storage", async () => {
    const { app, users } = setup();
    expect(
      (
        await request(app)
          .post("/api/v1/auth/register")
          .set("Origin", origin)
          .send({ email: "broken", password: "short" })
      ).status,
    ).toBe(400);
    expect(users.size).toBe(0);
    let last;
    for (let i = 0; i < 11; i++)
      last = await request(app)
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send({ ...credentials, password: "bad" });
    expect(last!.status).toBe(429);
  });
  it("does not exhaust login quota through successful sign-in and logout cycles", async () => {
    const { app } = setup();
    await register(app);
    for (let i = 0; i < 12; i++) {
      const login = await request(app)
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .send(credentials);
      expect(login.status).toBe(200);
      const cookie = String(login.headers["set-cookie"][0]).split(";")[0];
      const session = await request(app)
        .get("/api/v1/auth/session")
        .set("Cookie", cookie);
      expect(
        (
          await request(app)
            .post("/api/v1/auth/logout")
            .set("Origin", origin)
            .set("Cookie", cookie)
            .set("x-csrf-token", session.body.data.csrfToken)
            .send({})
        ).status,
      ).toBe(204);
      expect(
        (await request(app).get("/api/v1/auth/session").set("Cookie", cookie))
          .status,
      ).toBe(401);
    }
  });
  it("fails explicitly when no database is configured", async () => {
    const app = createApp({});
    const r = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send(credentials);
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe("DATABASE_NOT_CONFIGURED");
  });
  it("requires a temporary-password change and revokes prior sessions when it succeeds", async () => {
    const { app, users } = setup();
    const a = await register(app);
    users.get(a.userId)!.mustChangePassword = true;
    const blocked = await request(app)
      .get(`/api/v1/organizations/${randomUUID()}/context`)
      .set("Cookie", a.cookie);
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe("PASSWORD_CHANGE_REQUIRED");
    const changed = await request(app)
      .post("/api/v1/auth/password")
      .set("Origin", origin)
      .set("Cookie", a.cookie)
      .set("x-csrf-token", a.csrf)
      .send({
        currentPassword: credentials.password,
        newPassword: "Changed test password 123",
      });
    expect(changed.status).toBe(200);
    const cookie = String(changed.headers["set-cookie"][0]).split(";")[0];
    expect(cookie).not.toBe(a.cookie);
    expect(
      (await request(app).get("/api/v1/auth/session").set("Cookie", a.cookie))
        .status,
    ).toBe(401);
    const session = await request(app)
      .get("/api/v1/auth/session")
      .set("Cookie", cookie);
    expect(session.body.data.user.mustChangePassword).toBe(false);
    expect(
      (
        await request(app)
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send(credentials)
      ).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post("/api/v1/auth/login")
          .set("Origin", origin)
          .send({ ...credentials, password: "Changed test password 123" })
      ).status,
    ).toBe(200);
  });
  it("denies tenant owners organization creation unless separately configured as platform owners", async () => {
    const memory = memoryStore(),
      app = createApp({}, { store: memory.store });
    const auth = await register(app);
    const tenant = await memory.store.createOrganization(
      auth.userId,
      sessionHash(auth.cookie.split("=")[1]),
      "Tenant",
    );
    const before = memory.tenants.size;
    const denied = await request(app)
      .post("/api/v1/organizations")
      .set("Cookie", auth.cookie)
      .set("Origin", origin)
      .set("x-csrf-token", auth.csrf)
      .set("x-role", "platform-owner")
      .send({ name: "Unauthorized tenant" });
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe("PLATFORM_OWNER_REQUIRED");
    expect(memory.tenants.size).toBe(before);
    const session = await request(app)
      .get("/api/v1/auth/session")
      .set("Cookie", auth.cookie);
    expect(session.body.data.user.isPlatformOwner).toBe(false);
    const allowed = createApp(
      { PLATFORM_OWNER_USER_IDS: auth.userId },
      { store: memory.store },
    );
    const created = await request(allowed)
      .post("/api/v1/organizations")
      .set("Cookie", auth.cookie)
      .set("Origin", origin)
      .set("x-csrf-token", auth.csrf)
      .send({ name: "Authorized tenant" });
    expect(created.status).toBe(201);
    expect(tenant.organizationId).toBeTruthy();
  });
  it("selects the only authorized organization on a fresh login", async () => {
    const { app } = setup();
    const auth = await register(app);
    const created = await request(app)
      .post("/api/v1/organizations")
      .set("Cookie", auth.cookie)
      .set("Origin", origin)
      .set("x-csrf-token", auth.csrf)
      .send({ name: "Single organization" });
    expect(created.status).toBe(201);
    const login = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send(credentials);
    expect(login.status).toBe(200);
    const cookie = String(login.headers["set-cookie"][0]).split(";")[0];
    const session = await request(app)
      .get("/api/v1/auth/session")
      .set("Cookie", cookie);
    expect(session.body.data.activeOrganization.organizationId).toBe(
      created.body.data.organizationId,
    );
  });
});
