import { describe, it, expect } from "vitest";
import request from "supertest";
import { createApp } from "./app";
describe("foundation API", () => {
  const app = createApp({});
  it("provides an honest health contract without credentials", async () => {
    const r = await request(app).get("/api/v1/health");
    expect(r.status).toBe(200);
    expect(r.body.data.database).toBe("not_configured");
  });
  it("keeps liveness independent and fails readiness closed", async () => {
    await request(app).get("/api/v1/health/live").expect(200);
    await request(app).get("/api/v1/health/ready").expect(503);
    for (const readiness of [
      async () => false,
      async () => {
        throw new Error("private details");
      },
    ]) {
      await request(createApp({}, { readiness }))
        .get("/api/v1/health/ready")
        .expect("Cache-Control", "no-store")
        .expect(503, { data: { status: "unavailable" } });
    }
  });
  it("bounds outstanding probes and recovers after a timeout", async () => {
    let finish!: (ready: boolean) => void;
    let calls = 0;
    const probeApp = createApp(
      {},
      {
        readinessTimeoutMs: 20,
        readiness: () => {
          calls++;
          return calls === 1
            ? new Promise<boolean>((resolve) => {
                finish = resolve;
              })
            : Promise.resolve(true);
        },
      },
    );
    const ready = () => request(probeApp).get("/api/v1/health/ready");
    await ready().expect(503);
    await ready().expect(503);
    expect(calls).toBe(1);
    finish(false);
    await ready().expect(200);
  });
  it("rejects forged client identity and organization headers", async () => {
    const r = await request(app)
      .get("/api/v1/dashboard")
      .set("x-role", "owner")
      .set("x-organization-id", "forged");
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("AUTHENTICATION_REQUIRED");
  });
  it("does not grant CORS to an unknown origin", async () => {
    const r = await request(app)
      .get("/api/v1/health")
      .set("Origin", "https://untrusted.example");
    expect(r.headers["access-control-allow-origin"]).not.toBe(
      "https://untrusted.example",
    );
  });
  it("returns validation errors without stack traces", async () => {
    const r = await request(app)
      .post("/api/v1/documents")
      .set("Content-Type", "application/json")
      .send("{broken");
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("INVALID_JSON");
    expect(r.body.stack).toBeUndefined();
  });
});
