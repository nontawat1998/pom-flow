import {
  createBusinessRepository,
  type BusinessRepository,
} from "./modules/business/business.repository.js";
import {
  createMemberRepository,
  type MemberRepository,
} from "./modules/members/member.repository.js";
import {
  createWorkflowRepository,
  type WorkflowRepository,
} from "./modules/workflows/workflow.repository.js";
import {
  createDocumentRepository,
  type DocumentRepository,
} from "./modules/documents/document.repository.js";
import { databaseReady } from "@pom/db";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import pino from "pino";
import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { authRouter } from "./modules/auth/auth.routes.js";
import { createAuthRepository } from "./modules/auth/auth.repository.js";
import { createAuthService, ApiError } from "./modules/auth/auth.service.js";
import type { AuthStore } from "./modules/auth/auth.types.js";
import { envSchema } from "./config/env.js";
export function createApp(
  environment: Record<string, string | undefined> = process.env,
  options: {
    readiness?: () => Promise<boolean>;
    readinessTimeoutMs?: number;
    store?: AuthStore;
    members?: MemberRepository;
    workflows?: WorkflowRepository;
    documents?: DocumentRepository;
    business?: BusinessRepository;
    platformOwnerIds?: ReadonlySet<string>;
  } = {},
) {
  const env = envSchema.parse(environment);
  const app = express();
  const logger = pino({
    redact: [
      "req.headers.cookie",
      "req.headers.authorization",
      "password",
      "initialPassword",
      "passwordHash",
      "req.body.initialPassword",
      "token",
      "DATABASE_URL",
    ],
  });
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: env.WEB_ORIGIN,
      credentials: true,
      exposedHeaders: ["Retry-After"],
    }),
  );
  app.use(express.json({ limit: "8mb" }));
  app.get("/api/v1/health", (_req, res) =>
    res.json({
      data: {
        status: "ok",
        service: "pom-flow-api",
        database: env.DATABASE_URL ? "configured_unverified" : "not_configured",
        phase: 1,
      },
    }),
  );
  const connection =
    !options.store && env.DATABASE_URL
      ? createAuthRepository(env.DATABASE_URL, undefined, {
          namesEnabled: env.MEMBER_NAMES_ENABLED,
        })
      : null;
  app.get("/api/v1/health/live", (_req, res) => {
    res.set("Cache-Control", "no-store").json({ data: { status: "ok" } });
  });
  const probe =
    options.readiness ??
    (connection ? () => databaseReady(connection.db) : null);
  let pending: Promise<boolean> | undefined;
  app.get("/api/v1/health/ready", async (_req, res) => {
    // Share outstanding work even after the HTTP deadline to bound pool usage.
    let ready = false;
    if (probe) {
      pending ??= Promise.resolve()
        .then(probe)
        .catch(() => false)
        .finally(() => {
          pending = undefined;
        });
      let timer: NodeJS.Timeout | undefined;
      const deadline = new Promise<boolean>((resolve) => {
        timer = setTimeout(
          () => resolve(false),
          options.readinessTimeoutMs ?? 3000,
        );
      });
      ready = await Promise.race([pending, deadline]);
      clearTimeout(timer);
    }
    res
      .set("Cache-Control", "no-store")
      .status(ready ? 200 : 503)
      .json({ data: { status: ready ? "ready" : "unavailable" } });
  });
  const store = options.store ?? connection?.store;
  app.locals.closeDatabase = connection?.close ?? (async () => {});
  app.use(
    "/api/v1",
    authRouter(
      store ? createAuthService(store) : null,
      env,
      options.documents ??
        (connection
          ? createDocumentRepository(connection.db, {
              signaturesEnabled: env.MEMBER_SIGNATURES_ENABLED,
            })
          : null),
      options.members ??
        (connection
          ? createMemberRepository(connection.db, {
              namesEnabled: env.MEMBER_NAMES_ENABLED,
            })
          : null),
      options.workflows ??
        (connection
          ? createWorkflowRepository(connection.db, {
              signaturesEnabled: env.MEMBER_SIGNATURES_ENABLED,
            })
          : null),
      options.business ??
        (connection
          ? createBusinessRepository(
              connection.db,
              environment.PRIVATE_UPLOAD_DIR,
              {
                signaturesEnabled: env.MEMBER_SIGNATURES_ENABLED,
                namesEnabled: env.MEMBER_NAMES_ENABLED,
              },
            )
          : null),
      options.platformOwnerIds ?? new Set(env.PLATFORM_OWNER_USER_IDS),
    ),
  );
  // Never accept client-supplied identity, role or tenant headers as authentication.
  app.use("/api/v1", (_req, res) =>
    res.status(401).json({
      error: {
        code: "AUTHENTICATION_REQUIRED",
        message: "Authentication is required.",
      },
    }),
  );
  app.use((_req, res) =>
    res
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Resource not found." } }),
  );
  const errorHandler: ErrorRequestHandler = (error, _req, res, _next) => {
    void _next;
    if (error instanceof ApiError) {
      res
        .status(error.status)
        .json({ error: { code: error.code, message: "Request rejected." } });
      return;
    }
    if (error instanceof ZodError) {
      res.status(400).json({
        error: { code: "INVALID_INPUT", message: "Invalid request input." },
      });
      return;
    }
    if (error?.type === "entity.too.large") {
      res.status(413).json({ error: { code: "FILE_TOO_LARGE" } });
      return;
    }
    if (error?.code === "23505" || error?.cause?.code === "23505") {
      res.status(409).json({ error: { code: "CONFLICT" } });
      return;
    }
    const invalid = error instanceof SyntaxError;
    if (!invalid) logger.error({ event: "request_failed" }, "Request failed");
    res.status(invalid ? 400 : 500).json({
      error: {
        code: invalid ? "INVALID_JSON" : "INTERNAL_ERROR",
        message: invalid ? "Invalid JSON." : "An unexpected error occurred.",
      },
    });
  };
  app.use(errorHandler);
  return app;
}
