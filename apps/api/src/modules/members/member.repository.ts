import { and, eq, asc } from "drizzle-orm";
import {
  users,
  memberProfiles,
  memberSignatures,
  members,
  roles,
  auditLogs,
  organizations,
  workflowInstances,
  workflowVersions,
  rolePermissions,
} from "@pom/db";
import { canManageMembers, type RoleKey } from "@pom/shared";
import { issuerProfileSchema, type IssuerProfile } from "@pom/document-core";
import { randomUUID } from "node:crypto";
import type { Database, Transaction } from "../../infrastructure/database.js";
import { authorizeTx, type Actor } from "../auth/auth.guards.js";
import { ApiError, hashPassword } from "../auth/auth.service.js";
export interface MemberInput {
  email: string;
  password?: string;
  roleKey?: Exclude<RoleKey, "owner">;
  roleId?: string;
  existing: boolean;
  firstName?: string;
  lastName?: string;
}
async function assertNoPendingAssignment(
  tx: Transaction,
  organizationId: string,
  userId: string,
  roleId: string,
) {
  const pending = await tx
    .select({ steps: workflowVersions.steps })
    .from(workflowInstances)
    .innerJoin(
      workflowVersions,
      eq(workflowVersions.id, workflowInstances.versionId),
    )
    .where(
      and(
        eq(workflowInstances.organizationId, organizationId),
        eq(workflowInstances.status, "pending"),
      ),
    );
  if (
    pending.some((row) =>
      row.steps.some(
        (step) => step.userId === userId || step.roleId === roleId,
      ),
    )
  )
    throw new ApiError(409, "MEMBER_HAS_PENDING_APPROVAL");
}
export function createMemberRepository(
  db: Database,
  { namesEnabled = true }: { namesEnabled?: boolean } = {},
) {
  return {
    async profile(organizationId: string) {
      const row = (
        await db
          .select({ profile: organizations.profile })
          .from(organizations)
          .where(eq(organizations.id, organizationId))
      )[0];
      return issuerProfileSchema.parse(row?.profile ?? {});
    },
    async saveProfile(actor: Actor, profile: IssuerProfile) {
      return db.transaction(async (tx) => {
        const authority = await authorizeTx(tx, actor, "settings", "configure");
        if (!canManageMembers(authority.roleKey))
          throw new ApiError(403, "PERMISSION_DENIED");
        await tx
          .update(organizations)
          .set({ profile })
          .where(eq(organizations.id, actor.organizationId));
        await tx.insert(auditLogs).values({
          organizationId: actor.organizationId,
          actorId: actor.userId,
          action: "organization.profile",
        });
        return profile;
      });
    },
    async remove(actor: Actor, userId: string) {
      return db.transaction(async (tx) => {
        const authority = await authorizeTx(tx, actor, "settings", "configure");
        if (!canManageMembers(authority.roleKey) || actor.userId === userId)
          throw new ApiError(403, "PERMISSION_DENIED");
        const member = (
          await tx
            .select()
            .from(members)
            .where(
              and(
                eq(members.organizationId, actor.organizationId),
                eq(members.userId, userId),
              ),
            )
            .for("update")
        )[0];
        if (!member) throw new ApiError(404, "MEMBER_NOT_FOUND");
        const role = (
          await tx.select().from(roles).where(eq(roles.id, member.roleId))
        )[0];
        if (
          role.systemKey === "owner" ||
          (role.systemKey === "admin" && authority.roleKey !== "owner")
        )
          throw new ApiError(403, "PROTECTED_ROLE");
        await assertNoPendingAssignment(
          tx,
          actor.organizationId,
          userId,
          member.roleId,
        );
        await tx
          .delete(members)
          .where(
            and(
              eq(members.organizationId, actor.organizationId),
              eq(members.userId, userId),
            ),
          );
        await tx.insert(auditLogs).values({
          organizationId: actor.organizationId,
          actorId: actor.userId,
          action: `member.remove:${userId}`,
        });
      });
    },
    async list(organizationId: string) {
      const [list, roleList, grants] = await Promise.all([
        db
          .select({
            active: members.active,
            userId: users.id,
            email: users.email,
            roleId: roles.id,
            roleName: roles.name,
            roleKey: roles.systemKey,
            mustChangePassword: users.mustChangePassword,
          })
          .from(members)
          .innerJoin(users, eq(users.id, members.userId))
          .innerJoin(
            roles,
            and(
              eq(roles.id, members.roleId),
              eq(roles.organizationId, members.organizationId),
            ),
          )
          .where(eq(members.organizationId, organizationId))
          .orderBy(asc(users.email)),
        db
          .select({ id: roles.id, name: roles.name, key: roles.systemKey })
          .from(roles)
          .where(eq(roles.organizationId, organizationId)),
        db
          .select({
            roleId: rolePermissions.roleId,
            resource: rolePermissions.resource,
          })
          .from(rolePermissions)
          .innerJoin(roles, eq(roles.id, rolePermissions.roleId))
          .where(
            and(
              eq(roles.organizationId, organizationId),
              eq(rolePermissions.action, "approve"),
            ),
          ),
      ]);
      const profiles = namesEnabled
        ? await db
            .select()
            .from(memberProfiles)
            .where(eq(memberProfiles.organizationId, organizationId))
        : [];
      return {
        namesEnabled,
        members: list.map((member) => ({
          ...member,
          firstName:
            profiles.find((p) => p.userId === member.userId)?.firstName ?? "",
          lastName:
            profiles.find((p) => p.userId === member.userId)?.lastName ?? "",
        })),
        roles: roleList.map((role) => ({
          ...role,
          approveTypes: grants
            .filter((g) => g.roleId === role.id)
            .map((g) => g.resource),
        })),
      };
    },
    async saveName(
      actor: Actor,
      userId: string,
      input: { firstName: string; lastName: string },
    ) {
      if (!namesEnabled) throw new ApiError(503, "MEMBER_NAMES_NOT_READY");
      return db.transaction(async (tx) => {
        const authority = await authorizeTx(tx, actor, "settings", "configure");
        if (!canManageMembers(authority.roleKey))
          throw new ApiError(403, "PERMISSION_DENIED");
        const [target] = await tx
          .select({ role: roles.systemKey })
          .from(members)
          .innerJoin(roles, eq(roles.id, members.roleId))
          .where(
            and(
              eq(members.organizationId, actor.organizationId),
              eq(members.userId, userId),
            ),
          )
          .for("update");
        if (!target) throw new ApiError(404, "MEMBER_NOT_FOUND");
        if (
          (target.role === "owner" && userId !== actor.userId) ||
          (target.role === "admin" &&
            authority.roleKey !== "owner" &&
            userId !== actor.userId)
        )
          throw new ApiError(403, "PROTECTED_ROLE");
        await tx
          .insert(memberProfiles)
          .values({ organizationId: actor.organizationId, userId, ...input })
          .onConflictDoUpdate({
            target: [memberProfiles.organizationId, memberProfiles.userId],
            set: input,
          });
        await tx
          .update(memberSignatures)
          .set({
            name: `${input.firstName} ${input.lastName}`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(memberSignatures.organizationId, actor.organizationId),
              eq(memberSignatures.userId, userId),
            ),
          );
        await tx
          .insert(auditLogs)
          .values({
            organizationId: actor.organizationId,
            actorId: actor.userId,
            action: `member.name:${userId}`,
          });
      });
    },
    async create(actor: Actor, input: MemberInput) {
      if ((input.firstName || input.lastName) && !namesEnabled)
        throw new ApiError(503, "MEMBER_NAMES_NOT_READY");
      const passwordHash = input.existing
        ? null
        : await hashPassword(input.password!);
      return db.transaction(async (tx) => {
        const authority = await authorizeTx(tx, actor, "settings", "configure");
        if (
          !canManageMembers(authority.roleKey) ||
          (input.roleKey === "admin" && authority.roleKey !== "owner")
        )
          throw new ApiError(403, "PERMISSION_DENIED");
        const role = (
          await tx
            .select()
            .from(roles)
            .where(
              and(
                eq(roles.organizationId, actor.organizationId),
                input.roleId
                  ? eq(roles.id, input.roleId)
                  : eq(roles.systemKey, input.roleKey!),
              ),
            )
            .limit(1)
        )[0];
        if (!role) throw new ApiError(400, "INVALID_ROLE");
        if (
          role.systemKey === "owner" ||
          (role.systemKey === "admin" && authority.roleKey !== "owner")
        )
          throw new ApiError(403, "PROTECTED_ROLE");
        let user = (
          await tx
            .select()
            .from(users)
            .where(eq(users.email, input.email))
            .limit(1)
        )[0];
        if (input.existing) {
          if (!user) throw new ApiError(404, "ACCOUNT_NOT_FOUND");
        } else {
          if (user) throw new ApiError(409, "ACCOUNT_EXISTS");
          const inserted = await tx
            .insert(users)
            .values({
              id: randomUUID(),
              email: input.email,
              passwordHash: passwordHash!,
              mustChangePassword: true,
            })
            .onConflictDoNothing({ target: users.email })
            .returning();
          if (!inserted[0]) throw new ApiError(409, "ACCOUNT_EXISTS");
          user = inserted[0];
        }
        const member = await tx
          .insert(members)
          .values({
            organizationId: actor.organizationId,
            userId: user!.id,
            roleId: role.id,
          })
          .onConflictDoNothing()
          .returning();
        if (!member.length) throw new ApiError(409, "MEMBER_EXISTS");
        if (namesEnabled && input.firstName && input.lastName)
          await tx
            .insert(memberProfiles)
            .values({
              organizationId: actor.organizationId,
              userId: user!.id,
              firstName: input.firstName,
              lastName: input.lastName,
            });
        await tx.insert(auditLogs).values({
          organizationId: actor.organizationId,
          actorId: actor.userId,
          action: `member.add:${user!.id}:${role.id}:${role.systemKey ?? "custom"}`,
        });
        return {
          userId: user!.id,
          email: user!.email,
          roleKey: role.systemKey,
        };
      });
    },
    async changeRole(
      actor: Actor,
      targetUserId: string,
      roleKey: Exclude<RoleKey, "owner">,
    ) {
      return db.transaction(async (tx) => {
        const authority = await authorizeTx(tx, actor, "settings", "configure");
        if (
          !canManageMembers(authority.roleKey) ||
          targetUserId === actor.userId ||
          (roleKey === "admin" && authority.roleKey !== "owner")
        )
          throw new ApiError(403, "PERMISSION_DENIED");
        const member = (
          await tx
            .select()
            .from(members)
            .where(
              and(
                eq(members.organizationId, actor.organizationId),
                eq(members.userId, targetUserId),
              ),
            )
            .for("update")
        )[0];
        if (!member) throw new ApiError(404, "MEMBER_NOT_FOUND");
        const previous = (
          await tx
            .select()
            .from(roles)
            .where(eq(roles.id, member.roleId))
            .limit(1)
        )[0];
        if (
          previous.systemKey === "owner" ||
          (previous.systemKey === "admin" && authority.roleKey !== "owner")
        )
          throw new ApiError(403, "PROTECTED_ROLE");
        const role = (
          await tx
            .select()
            .from(roles)
            .where(
              and(
                eq(roles.organizationId, actor.organizationId),
                eq(roles.systemKey, roleKey),
              ),
            )
            .limit(1)
        )[0];
        if (!role) throw new ApiError(400, "INVALID_ROLE");
        await assertNoPendingAssignment(
          tx,
          actor.organizationId,
          targetUserId,
          member.roleId,
        );
        await tx
          .update(members)
          .set({ roleId: role.id })
          .where(
            and(
              eq(members.organizationId, actor.organizationId),
              eq(members.userId, targetUserId),
            ),
          );
        await tx.insert(auditLogs).values({
          organizationId: actor.organizationId,
          actorId: actor.userId,
          action: `member.role:${targetUserId}:${roleKey}`,
        });
        return { userId: targetUserId, roleKey };
      });
    },
  };
}
export type MemberRepository = ReturnType<typeof createMemberRepository>;
