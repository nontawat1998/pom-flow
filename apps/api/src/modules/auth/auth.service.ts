import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import { hash, verify, Algorithm } from "@node-rs/argon2";
import type { AuthStore, AuthUser, StoredSession } from "./auth.types.js";
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}
export const sessionHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export const csrfToken = (token: string) =>
  createHash("sha256")
    .update("pom-csrf:" + token)
    .digest("hex");
export function validCsrf(token: string, supplied: unknown) {
  if (typeof supplied !== "string" || !/^[a-f0-9]{64}$/.test(supplied))
    return false;
  return timingSafeEqual(Buffer.from(csrfToken(token)), Buffer.from(supplied));
}
const hashOptions = {
  algorithm: Algorithm.Argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};
export const hashPassword = (password: string) => hash(password, hashOptions);
export function createAuthService(
  store: AuthStore,
  now: () => Date = () => new Date(),
) {
  // Unknown accounts still perform the same Argon2id verification work.
  const dummyHash = hash(randomBytes(32).toString("hex"), hashOptions);
  function newSession(userId: string) {
    const token = randomBytes(32).toString("base64url");
    const session: StoredSession = {
      tokenHash: sessionHash(token),
      userId,
      activeOrganizationId: null,
      expiresAt: new Date(now().getTime() + 8 * 60 * 60 * 1000),
    };
    return { token, session };
  }
  return {
    async register(email: string, password: string) {
      const user: AuthUser = {
        id: randomUUID(),
        email,
        passwordHash: await hash(password, hashOptions),
      };
      const result = newSession(user.id);
      if (!(await store.register(user, result.session)))
        throw new ApiError(409, "ACCOUNT_UNAVAILABLE");
      return result;
    },
    async login(email: string, password: string) {
      const user = await store.findUser(email);
      const ok = await verify(
        user?.passwordHash ?? (await dummyHash),
        password,
      );
      if (!user || !ok) throw new ApiError(401, "INVALID_CREDENTIALS");
      const result = newSession(user.id);
      const memberships = await store.listMemberships(user.id);
      if (memberships.length === 1)
        result.session.activeOrganizationId = memberships[0].organizationId;
      if (
        (await store.insertSession(result.session, user.passwordHash)) === false
      )
        throw new ApiError(401, "INVALID_CREDENTIALS");
      return result;
    },
    async changePassword(
      user: AuthUser,
      currentPassword: string,
      newPassword: string,
    ) {
      if (!(await verify(user.passwordHash, currentPassword)))
        throw new ApiError(401, "INVALID_CREDENTIALS");
      if (currentPassword === newPassword)
        throw new ApiError(400, "PASSWORD_UNCHANGED");
      if (!store.changePassword) throw new ApiError(503, "NOT_AVAILABLE");
      const result = newSession(user.id);
      const memberships = await store.listMemberships(user.id);
      if (memberships.length === 1)
        result.session.activeOrganizationId = memberships[0].organizationId;
      if (
        !(await store.changePassword(
          user.id,
          user.passwordHash,
          await hashPassword(newPassword),
          result.session,
        ))
      )
        throw new ApiError(409, "PASSWORD_CHANGED");
      return result;
    },
    async authenticate(token: string | undefined) {
      if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token))
        throw new ApiError(401, "AUTHENTICATION_REQUIRED");
      const session = await store.findSession(sessionHash(token));
      if (!session || session.expiresAt <= now())
        throw new ApiError(401, "AUTHENTICATION_REQUIRED");
      const user = await store.getUser(session.userId);
      if (!user) throw new ApiError(401, "AUTHENTICATION_REQUIRED");
      return { session, user, token };
    },
    async tenant(userId: string, organizationId: string | null) {
      if (!organizationId) throw new ApiError(403, "ORGANIZATION_REQUIRED");
      const tenant = await store.getTenant(userId, organizationId);
      if (!tenant) throw new ApiError(403, "ORGANIZATION_ACCESS_DENIED");
      return tenant;
    },
    store,
  };
}
export type AuthService = ReturnType<typeof createAuthService>;
