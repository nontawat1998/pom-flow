import { businessRouter } from "../business/business.routes.js";
import type { BusinessRepository } from "../business/business.repository.js";
import { memberRouter } from "../members/member.routes.js";
import type { MemberRepository } from "../members/member.repository.js";
import { workflowRouter } from "../workflows/workflow.routes.js";
import type { WorkflowRepository } from "../workflows/workflow.repository.js";
import { documentRouter } from "../documents/document.routes.js";
import type { DocumentRepository } from "../documents/document.repository.js";
import {
  Router,
  type Request,
  type Response,
  type RequestHandler,
} from "express";
import { verify } from "@node-rs/argon2";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import {
  ApiError,
  csrfToken,
  validCsrf,
  hashPassword,
  type AuthService,
} from "./auth.service.js";
import type { Env } from "../../config/env.js";
const email = z.string().trim().toLowerCase().email().max(254);
const credentials = z
  .object({ email, password: z.string().min(1).max(128) })
  .strict();
const registration = credentials.extend({
  password: z.string().min(12).max(128),
});
const organization = z
  .object({
    name: z.string().trim().min(2).max(120),
    ownerEmail: email.optional(),
    firstName: z.string().trim().min(1).max(100).optional(),
    lastName: z.string().trim().min(1).max(100).optional(),
    initialPassword: z.string().min(12).max(128).optional(),
  })
  .strict()
  .refine(
    (v) => Boolean(v.firstName) === Boolean(v.lastName),
    "Both names required",
  );
const orgId = z.uuid();
function readCookie(req: Request, name: string) {
  const entry = req.headers.cookie
    ?.split(";")
    .map((v) => v.trim())
    .find((v) => v.startsWith(name + "="));
  return entry?.slice(name.length + 1);
}
export function authRouter(
  service: AuthService | null,
  env: Env,
  documents: DocumentRepository | null = null,
  memberRepository: MemberRepository | null = null,
  workflowRepository: WorkflowRepository | null = null,
  businessRepository: BusinessRepository | null = null,
  platformOwnerIds: ReadonlySet<string> = new Set(env.PLATFORM_OWNER_USER_IDS),
) {
  const router = Router();
  const cookieName =
    env.NODE_ENV === "production" ? "__Host-pom_session" : "pom_session";
  const cookieOptions = {
    httpOnly: true,
    secure: env.NODE_ENV === "production",
    sameSite: env.SESSION_COOKIE_SAMESITE,
    path: "/" as const,
  };
  const origin: RequestHandler = (req, _res, next) => {
    if (req.headers.origin !== env.WEB_ORIGIN)
      throw new ApiError(403, "ORIGIN_REJECTED");
    if (!req.is("application/json")) throw new ApiError(415, "JSON_REQUIRED");
    next();
  };
  const available = () => {
    if (!service) throw new ApiError(503, "DATABASE_NOT_CONFIGURED");
    return service;
  };
  const authenticate = async (req: Request) => {
    const auth = await available().authenticate(readCookie(req, cookieName));
    if (
      auth.user.mustChangePassword &&
      !["/auth/session", "/auth/password", "/auth/logout"].includes(req.path)
    )
      throw new ApiError(403, "PASSWORD_CHANGE_REQUIRED");
    return auth;
  };
  const mutation = async (req: Request) => {
    const auth = await authenticate(req);
    if (!validCsrf(auth.token, req.headers["x-csrf-token"]))
      throw new ApiError(403, "CSRF_REJECTED");
    return auth;
  };
  const issue = (
    res: Response,
    result: { token: string; session: { expiresAt: Date } },
  ) =>
    res
      .cookie(cookieName, result.token, {
        ...cookieOptions,
        expires: result.session.expiresAt,
      })
      .status(200)
      .json({ data: { authenticated: true } });
  const registrationLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED", message: "Too many requests." } },
  });
  router.use("/auth", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  router.post("/auth/register", origin, registrationLimit, async (req, res) => {
    const input = registration.parse(req.body);
    issue(res, await available().register(input.email, input.password));
  });
  const loginLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED", message: "Too many requests." } },
  });
  router.post("/auth/login", origin, loginLimit, async (req, res) => {
    const input = credentials.parse(req.body);
    const result = await available().login(input.email, input.password);
    const old = readCookie(req, cookieName);
    if (old) {
      try {
        const prior = await available().authenticate(old);
        await available().store.deleteSession(prior.session.tokenHash);
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
      }
    }
    issue(res, result);
  });
  router.get("/auth/session", async (req, res) => {
    const { user, session, token } = await authenticate(req);
    const organizations = await available().store.listMemberships(user.id);
    const active = organizations.some(
      (o) => o.organizationId === session.activeOrganizationId,
    )
      ? await available().store.getTenant(
          user.id,
          session.activeOrganizationId!,
        )
      : null;
    res.json({
      data: {
        user: {
          id: user.id,
          email: user.email,
          mustChangePassword: user.mustChangePassword ?? false,
          isPlatformOwner: platformOwnerIds.has(user.id),
        },
        organizations,
        activeOrganization: active,
        csrfToken: csrfToken(token),
        expiresAt: session.expiresAt,
      },
    });
  });
  const passwordLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED", message: "Too many requests." } },
  });
  router.post("/auth/password", origin, passwordLimit, async (req, res) => {
    const { user } = await mutation(req);
    const input = z
      .object({
        currentPassword: z.string().min(1).max(128),
        newPassword: z.string().min(12).max(128),
      })
      .strict()
      .parse(req.body);
    issue(
      res,
      await available().changePassword(
        user,
        input.currentPassword,
        input.newPassword,
      ),
    );
  });
  router.post("/auth/recovery", origin, registrationLimit, async (req, res) => {
    const input = z.object({ email }).strict().parse(req.body);
    const store = available().store;
    if (!store.requestRecovery) throw new ApiError(503, "NOT_AVAILABLE");
    await store.requestRecovery(input.email);
    res.status(202).json({ data: { accepted: true } });
  });
  router.get("/platform/recoveries", async (req, res) => {
    const { user } = await authenticate(req);
    if (!platformOwnerIds.has(user.id))
      throw new ApiError(403, "PLATFORM_OWNER_REQUIRED");
    const store = available().store;
    if (!store.pendingRecoveries) throw new ApiError(503, "NOT_AVAILABLE");
    res
      .set("Cache-Control", "no-store")
      .json({ data: await store.pendingRecoveries() });
  });
  router.post(
    "/platform/recoveries/:id/reset",
    origin,
    passwordLimit,
    async (req, res) => {
      const { user, session } = await mutation(req);
      if (!platformOwnerIds.has(user.id))
        throw new ApiError(403, "PLATFORM_OWNER_REQUIRED");
      const id = z.uuid().parse(req.params.id);
      if (id === user.id) throw new ApiError(403, "PERMISSION_DENIED");
      const input = z
        .object({
          initialPassword: z.string().min(12).max(128),
          currentPassword: z.string().min(1).max(128),
        })
        .strict()
        .parse(req.body);
      if (!(await verify(user.passwordHash, input.currentPassword)))
        throw new ApiError(401, "INVALID_CREDENTIALS");
      const store = available().store;
      if (!store.resetRequested) throw new ApiError(503, "NOT_AVAILABLE");
      await store.resetRequested(
        { id: user.id, sessionHash: session.tokenHash },
        id,
        await hashPassword(input.initialPassword),
      );
      res.status(204).end();
    },
  );
  router.post("/auth/logout", origin, async (req, res) => {
    const { session } = await mutation(req);
    await available().store.deleteSession(session.tokenHash);
    res.clearCookie(cookieName, cookieOptions).status(204).end();
  });
  router.get("/platform/organizations", async (req, res) => {
    const { user } = await authenticate(req);
    if (!platformOwnerIds.has(user.id))
      throw new ApiError(403, "PLATFORM_OWNER_REQUIRED");
    res.json({ data: (await available().store.listOrganizations?.()) ?? [] });
  });
  router.post("/organizations", origin, async (req, res) => {
    const input = organization.parse(req.body);
    const { user, session } = await mutation(req);
    if (!platformOwnerIds.has(user.id))
      throw new ApiError(403, "PLATFORM_OWNER_REQUIRED");
    const org = await available().store.createOrganization(
      user.id,
      session.tokenHash,
      input.name,
      input.ownerEmail
        ? {
            email: input.ownerEmail,
            firstName: input.firstName,
            lastName: input.lastName,
            ...(input.initialPassword
              ? { passwordHash: await hashPassword(input.initialPassword) }
              : {}),
          }
        : undefined,
    );
    res.status(201).json({ data: org });
  });
  router.post(
    "/organizations/:organizationId/switch",
    origin,
    async (req, res) => {
      const id = orgId.parse(req.params.organizationId);
      const { user, session } = await mutation(req);
      if (
        !(await available().store.switchOrganization(
          user.id,
          session.tokenHash,
          id,
        ))
      )
        throw new ApiError(403, "ORGANIZATION_ACCESS_DENIED");
      res.json({ data: { organizationId: id } });
    },
  );
  router.get("/organizations/:organizationId/context", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const id = orgId.parse(req.params.organizationId);
    const { user } = await authenticate(req);
    res.json({ data: await available().tenant(user.id, id) });
  });
  router.use(
    memberRouter(
      { authenticate, mutation, origin, available },
      memberRepository,
    ),
  );
  router.use(
    workflowRouter(
      { authenticate, mutation, origin, available },
      workflowRepository,
    ),
  );
  router.use(
    documentRouter(
      { authenticate, mutation, origin, available },
      documents,
      businessRepository,
    ),
  );
  router.use(
    businessRouter(
      { authenticate, mutation, origin, available },
      businessRepository,
    ),
  );
  return router;
}
