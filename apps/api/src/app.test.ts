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
