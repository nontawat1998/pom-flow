import { issuerProfileSchema } from "@pom/document-core";
import { Router } from "express";
import { z } from "zod";
import { can, canManageMembers, assignableRoleKeys } from "@pom/shared";
import type { AuthGuards } from "../auth/auth.guards.js";
import { ApiError } from "../auth/auth.service.js";
import type { MemberRepository } from "./member.repository.js";
const input = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
    password: z.string().min(12).max(128).optional(),
    roleKey: z.enum(assignableRoleKeys).optional(),
    roleId: z.uuid().optional(),
    firstName: z.string().trim().min(1).max(100).optional(),
    lastName: z.string().trim().min(1).max(100).optional(),
    existing: z.boolean().default(false),
  })
  .strict()
  .refine(
    (v) => Boolean(v.firstName) === Boolean(v.lastName),
    "Both names required",
  )
  .refine((v) => Boolean(v.roleKey) !== Boolean(v.roleId), "Choose one role")
  .refine(
    (v) => (v.existing ? !v.password : !!v.password),
    "Password required for new account only",
  );
export function memberRouter(
  guards: AuthGuards,
  repository: MemberRepository | null,
) {
  const router = Router();
  const context = async (
    req: Parameters<AuthGuards["authenticate"]>[0],
    write = false,
  ) => {
    const id = z.uuid().parse(req.params.organizationId);
    const auth = await (write
      ? guards.mutation(req)
      : guards.authenticate(req));
    const tenant = await guards.available().tenant(auth.user.id, id);
    if (
      !can(tenant, "settings", "configure") ||
      !canManageMembers(tenant.roleKey)
    )
      throw new ApiError(403, "PERMISSION_DENIED");
    if (!repository) throw new ApiError(503, "DATABASE_NOT_CONFIGURED");
    return {
      actor: {
        organizationId: id,
        userId: auth.user.id,
        sessionHash: auth.session.tokenHash,
      },
      repository,
    };
  };
  router.get("/organizations/:organizationId/members", async (req, res) => {
    const { actor, repository } = await context(req);
    res
      .set("Cache-Control", "no-store")
      .json({ data: await repository.list(actor.organizationId) });
  });
  router.post(
    "/organizations/:organizationId/members",
    guards.origin,
    async (req, res) => {
      const { actor, repository } = await context(req, true);
      res
        .status(201)
        .json({ data: await repository.create(actor, input.parse(req.body)) });
    },
  );
  router.patch(
    "/organizations/:organizationId/members/:userId/profile",
    guards.origin,
    async (req, res) => {
      const { actor, repository } = await context(req, true);
      const input = z
        .object({
          firstName: z.string().trim().min(1).max(100),
          lastName: z.string().trim().min(1).max(100),
        })
        .strict()
        .parse(req.body);
      await repository.saveName(
        actor,
        z.uuid().parse(req.params.userId),
        input,
      );
      res.status(204).send();
    },
  );
  router.patch(
    "/organizations/:organizationId/members/:userId/role",
    guards.origin,
    async (req, res) => {
      const { actor, repository } = await context(req, true);
      const { roleKey } = z
        .object({ roleKey: z.enum(assignableRoleKeys) })
        .strict()
        .parse(req.body);
      res.json({
        data: await repository.changeRole(
          actor,
          z.uuid().parse(req.params.userId),
          roleKey,
        ),
      });
    },
  );
  router.get("/organizations/:organizationId/profile", async (req, res) => {
    const { actor, repository } = await context(req);
    res
      .set("Cache-Control", "no-store")
      .json({ data: await repository.profile(actor.organizationId) });
  });
  router.patch(
    "/organizations/:organizationId/profile",
    guards.origin,
    async (req, res) => {
      const { actor, repository } = await context(req, true);
      res.json({
        data: await repository.saveProfile(
          actor,
          issuerProfileSchema.parse(req.body),
        ),
      });
    },
  );
  router.delete(
    "/organizations/:organizationId/members/:userId",
    guards.origin,
    async (req, res) => {
      const { actor, repository } = await context(req, true);
      await repository.remove(actor, z.uuid().parse(req.params.userId));
      res.status(204).end();
    },
  );
  return router;
}
