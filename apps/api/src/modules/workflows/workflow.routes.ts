import { Router } from "express";
import { z } from "zod";
import { can, canManageMembers, visibleTypes } from "@pom/shared";
import { workflowInputSchema } from "@pom/document-core";
import type { AuthGuards } from "../auth/auth.guards.js";
import { ApiError } from "../auth/auth.service.js";
import type { WorkflowRepository } from "./workflow.repository.js";
const revision = z.object({ revision: z.number().int().positive() }).strict();
export function workflowRouter(
  guards: AuthGuards,
  repository: WorkflowRepository | null,
) {
  const router = Router();
  const context = async (
    req: Parameters<AuthGuards["authenticate"]>[0],
    write = false,
    configure = false,
  ) => {
    const id = z.uuid().parse(req.params.organizationId);
    const auth = await (write
      ? guards.mutation(req)
      : guards.authenticate(req));
    const tenant = await guards.available().tenant(auth.user.id, id);
    if (
      configure &&
      (!can(tenant, "settings", "configure") ||
        !canManageMembers(tenant.roleKey))
    )
      throw new ApiError(403, "PERMISSION_DENIED");
    if (!repository) throw new ApiError(503, "DATABASE_NOT_CONFIGURED");
    return {
      actor: {
        organizationId: id,
        userId: auth.user.id,
        sessionHash: auth.session.tokenHash,
      },
      tenant,
      repository,
    };
  };
  router.get("/organizations/:organizationId/workflows", async (req, res) => {
    const { actor, repository } = await context(req, false, true);
    res
      .set("Cache-Control", "no-store")
      .json({ data: await repository.list(actor.organizationId) });
  });
  router.post(
    "/organizations/:organizationId/workflows",
    guards.origin,
    async (req, res) => {
      const { actor, repository } = await context(req, true, true);
      res.status(201).json({
        data: await repository.save(actor, workflowInputSchema.parse(req.body)),
      });
    },
  );
  for (const action of ["submit", "withdraw", "cancel"] as const)
    router.post(
      `/organizations/:organizationId/documents/:documentId/${action}`,
      guards.origin,
      async (req, res) => {
        const { actor, repository } = await context(req, true);
        const input = revision.parse(req.body);
        res.json({
          data: await repository[action](
            actor,
            z.uuid().parse(req.params.documentId),
            input.revision,
          ),
        });
      },
    );
  router.post(
    "/organizations/:organizationId/documents/:documentId/decision",
    guards.origin,
    async (req, res) => {
      const { actor, repository } = await context(req, true);
      const input = z
        .object({
          revision: z.number().int().positive(),
          action: z.enum(["approve", "reject", "return"]),
          comment: z.string().trim().max(2000).default(""),
        })
        .strict()
        .refine(
          (v) => v.action === "approve" || v.comment.length > 0,
          "Comment required",
        )
        .parse(req.body);
      res.json({
        data: await repository.decide(
          actor,
          z.uuid().parse(req.params.documentId),
          input,
        ),
      });
    },
  );
  router.get("/organizations/:organizationId/approvals", async (req, res) => {
    const { actor, tenant, repository } = await context(req);
    if (!can(tenant, "approvals")) throw new ApiError(403, "PERMISSION_DENIED");
    res.set("Cache-Control", "no-store").json({
      data: await repository.inbox(
        actor,
        tenant.roleId,
        visibleTypes(tenant)
          .filter((type) => can(tenant, type.code, "approve"))
          .map((type) => type.code),
        z.coerce
          .number()
          .int()
          .min(1)
          .max(10000)
          .default(1)
          .parse(req.query.page),
      ),
    });
  });
  return router;
}
