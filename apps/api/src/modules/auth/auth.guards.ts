import { can, canManageMembers, type Action } from "@pom/shared";
import { z } from "zod";
import type { Request, RequestHandler } from "express";
import type { AuthService } from "./auth.service.js";
import { and, eq, gt } from "drizzle-orm";
import {
  sessions,
  members,
  roles,
  rolePermissions,
  organizationFeatures,
} from "@pom/db";
import type { Transaction } from "../../infrastructure/database.js";
import { ApiError } from "./auth.service.js";
export interface AuthGuards {
  authenticate: (req: Request) => ReturnType<AuthService["authenticate"]>;
  mutation: (req: Request) => ReturnType<AuthService["authenticate"]>;
  origin: RequestHandler;
  available: () => AuthService;
}
export interface Actor {
  organizationId: string;
  userId: string;
  sessionHash: string;
}
export async function authorizeMembershipTx(tx: Transaction, actor: Actor) {
  const session = await tx
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.tokenHash, actor.sessionHash),
        eq(sessions.userId, actor.userId),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .for("share");
  if (!session.length) throw new ApiError(401, "AUTHENTICATION_REQUIRED");
  const membership = await tx
    .select({ roleId: members.roleId, roleKey: roles.systemKey })
    .from(members)
    .innerJoin(
      roles,
      and(
        eq(roles.id, members.roleId),
        eq(roles.organizationId, members.organizationId),
      ),
    )
    .where(
      and(
        eq(members.organizationId, actor.organizationId),
        eq(members.userId, actor.userId),
        eq(members.active, true),
      ),
    )
    .for("share");
  if (!membership[0]) throw new ApiError(403, "ORGANIZATION_ACCESS_DENIED");
  return membership[0];
}
export async function authorizeTx(
  tx: Transaction,
  actor: Actor,
  resource: string,
  action: string,
) {
  const membership = await authorizeMembershipTx(tx, actor);
  const [grant, feature] = await Promise.all([
    tx
      .select()
      .from(rolePermissions)
      .where(
        and(
          eq(rolePermissions.roleId, membership.roleId),
          eq(rolePermissions.resource, resource),
          eq(rolePermissions.action, action),
        ),
      )
      .for("share"),
    tx
      .select()
      .from(organizationFeatures)
      .where(
        and(
          eq(organizationFeatures.organizationId, actor.organizationId),
          eq(organizationFeatures.resource, resource),
          eq(organizationFeatures.enabled, true),
        ),
      )
      .for("share"),
  ]);
  if (!grant.length || !feature.length)
    throw new ApiError(403, "PERMISSION_DENIED");
  return membership;
}

// Requests without a fixed resource still require membership. The route must
// check the document's actual type, or restrict access to personal records.
export async function tenantContext<T>(
  guards: AuthGuards,
  req: Request,
  repository: T | null,
  write: boolean,
  resource = "",
  action: Action = "view",
) {
  const organizationId = z.uuid().parse(req.params.organizationId);
  const auth = await (write ? guards.mutation(req) : guards.authenticate(req));
  const tenant = await guards.available().tenant(auth.user.id, organizationId);
  if (
    (resource && !can(tenant, resource, action)) ||
    (resource === "settings" && !canManageMembers(tenant.roleKey))
  )
    throw new ApiError(403, "PERMISSION_DENIED");
  if (!repository) throw new ApiError(503, "DATABASE_NOT_CONFIGURED");
  const actor = {
    organizationId,
    userId: auth.user.id,
    sessionHash: auth.session.tokenHash,
  };
  return { tenant, actor, auth, repository };
}

export async function authorizeManagerTx(tx: Transaction, actor: Actor) {
  const authority = await authorizeTx(tx, actor, "settings", "configure");
  if (!canManageMembers(authority.roleKey))
    throw new ApiError(403, "PERMISSION_DENIED");
  return authority;
}
