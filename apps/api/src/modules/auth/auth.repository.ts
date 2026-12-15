import { and, eq, gt, sql } from "drizzle-orm";
import {
  createDatabase,
  users,
  sessions,
  organizations,
  roles,
  members,
  memberProfiles,
  rolePermissions,
  organizationFeatures,
  auditLogs,
  recoveryRequests,
} from "@pom/db";
import { documentTypes, roleTemplates } from "@pom/shared";
import type { AuthStore } from "./auth.types.js";
import { ApiError } from "./auth.service.js";
export function createAuthRepository(
  url: string,
  override?: ReturnType<typeof createDatabase>,
  { namesEnabled = true }: { namesEnabled?: boolean } = {},
) {
  const connection = override ?? createDatabase(url);
  const db = connection.db;
  const memberships = (userId: string) =>
    db
      .select({
        organizationId: organizations.id,
        name: organizations.name,
        roleId: roles.id,
        roleName: roles.name,
        roleKey: roles.systemKey,
      })
      .from(members)
      .innerJoin(organizations, eq(organizations.id, members.organizationId))
      .innerJoin(
        roles,
        and(
          eq(roles.id, members.roleId),
          eq(roles.organizationId, members.organizationId),
        ),
      )
      .where(
        and(
          eq(members.userId, userId),
          eq(members.active, true),
          eq(members.active, true),
        ),
      );
  const store: AuthStore = {
    async findUser(email) {
      return (
        (
          await db.select().from(users).where(eq(users.email, email)).limit(1)
        )[0] ?? null
      );
    },
    async getUser(id) {
      return (
        (await db.select().from(users).where(eq(users.id, id)).limit(1))[0] ??
        null
      );
    },
    async register(user, session) {
      return db.transaction(async (tx) => {
        const inserted = await tx
          .insert(users)
          .values(user)
          .onConflictDoNothing({ target: users.email })
          .returning({ id: users.id });
        if (!inserted.length) return false;
        await tx.insert(sessions).values(session);
        await tx
          .insert(auditLogs)
          .values({ actorId: user.id, action: "auth.register" });
        return true;
      });
    },
    async insertSession(session, expectedPasswordHash) {
      return db.transaction(async (tx) => {
        const user = await tx
          .select()
          .from(users)
          .where(
            and(
              eq(users.id, session.userId),
              expectedPasswordHash
                ? eq(users.passwordHash, expectedPasswordHash)
                : undefined,
            ),
          )
          .for("share");
        if (!user.length) return false;
        await tx.insert(sessions).values(session);
        await tx
          .insert(auditLogs)
          .values({ actorId: session.userId, action: "auth.login" });
        return true;
      });
    },
    async findSession(hash) {
      return (
        (
          await db
            .select()
            .from(sessions)
            .where(eq(sessions.tokenHash, hash))
            .limit(1)
        )[0] ?? null
      );
    },
    async deleteSession(hash) {
      await db.transaction(async (tx) => {
        const removed = await tx
          .delete(sessions)
          .where(eq(sessions.tokenHash, hash))
          .returning();
        if (removed[0])
          await tx
            .insert(auditLogs)
            .values({ actorId: removed[0].userId, action: "auth.logout" });
      });
    },
    async changePassword(userId, oldHash, newHash, session) {
      return db.transaction(async (tx) => {
        const changed = await tx
          .update(users)
          .set({ passwordHash: newHash, mustChangePassword: false })
          .where(and(eq(users.id, userId), eq(users.passwordHash, oldHash)))
          .returning({ id: users.id });
        if (!changed.length) return false;
        await tx.delete(sessions).where(eq(sessions.userId, userId));
        await tx.insert(sessions).values(session);
        await tx
          .insert(auditLogs)
          .values({ actorId: userId, action: "auth.password_changed" });
        return true;
      });
    },
    async requestRecovery(email) {
      await db.execute(
        sql`insert into recovery_requests (user_id) select id from users where email=${email} on conflict (user_id) do nothing`,
      );
    },
    async pendingRecoveries() {
      return db
        .select({
          id: users.id,
          email: users.email,
          requestedAt: recoveryRequests.requestedAt,
        })
        .from(recoveryRequests)
        .innerJoin(users, eq(users.id, recoveryRequests.userId))
        .orderBy(recoveryRequests.requestedAt);
    },
    async resetRequested(actor, targetId, passwordHash) {
      await db.transaction(async (tx) => {
        const [valid] = await tx
          .select({ id: sessions.userId })
          .from(sessions)
          .where(
            and(
              eq(sessions.tokenHash, actor.sessionHash),
              eq(sessions.userId, actor.id),
              gt(sessions.expiresAt, new Date()),
            ),
          )
          .for("share");
        if (!valid) throw new ApiError(401, "AUTHENTICATION_REQUIRED");
        const [request] = await tx
          .delete(recoveryRequests)
          .where(eq(recoveryRequests.userId, targetId))
          .returning();
        if (!request) throw new ApiError(409, "RECOVERY_REQUEST_REQUIRED");
        await tx
          .update(users)
          .set({ passwordHash, mustChangePassword: true })
          .where(eq(users.id, targetId));
        await tx.delete(sessions).where(eq(sessions.userId, targetId));
        await tx
          .insert(auditLogs)
          .values({ actorId: actor.id, action: "auth.recovery:" + targetId });
      });
    },
    listMemberships: memberships,
    async getTenant(userId, organizationId) {
      const membership = (await memberships(userId)).find(
        (m) => m.organizationId === organizationId,
      );
      if (!membership) return null;
      const [features, grants] = await Promise.all([
        db
          .select()
          .from(organizationFeatures)
          .where(
            and(
              eq(organizationFeatures.organizationId, organizationId),
              eq(organizationFeatures.enabled, true),
            ),
          ),
        db
          .select()
          .from(rolePermissions)
          .where(eq(rolePermissions.roleId, membership.roleId)),
      ]);
      return {
        ...membership,
        enabled: features.map((f) => f.resource),
        grants: grants.map((g) => `${g.resource}:${g.action}`),
      };
    },
    async listOrganizations() {
      return db
        .select({
          organizationId: organizations.id,
          name: organizations.name,
          ownerEmail: users.email,
        })
        .from(organizations)
        .innerJoin(members, eq(members.organizationId, organizations.id))
        .innerJoin(
          roles,
          and(eq(roles.id, members.roleId), eq(roles.systemKey, "owner")),
        )
        .innerJoin(users, eq(users.id, members.userId))
        .orderBy(organizations.name);
    },
    async createOrganization(userId, sessionHash, name, owner) {
      if ((owner?.firstName || owner?.lastName) && !namesEnabled)
        throw new ApiError(503, "MEMBER_NAMES_NOT_READY");
      return db.transaction(async (tx) => {
        // Lock and re-check the persisted session before mutating membership or active tenant.
        const locked = await tx
          .select()
          .from(sessions)
          .where(
            and(
              eq(sessions.tokenHash, sessionHash),
              eq(sessions.userId, userId),
              gt(sessions.expiresAt, new Date()),
            ),
          )
          .for("update");
        if (!locked.length) throw new Error("SESSION_REVOKED");
        let ownerId = userId;
        if (owner) {
          const [existing] = await tx
            .select()
            .from(users)
            .where(eq(users.email, owner.email));
          if (existing) {
            if (owner.passwordHash)
              throw new ApiError(409, "OWNER_ACCOUNT_EXISTS");
            ownerId = existing.id;
          } else {
            if (!owner.passwordHash)
              throw new ApiError(400, "OWNER_ACCOUNT_REQUIRED");
            const [created] = await tx
              .insert(users)
              .values({
                email: owner.email,
                passwordHash: owner.passwordHash,
                mustChangePassword: true,
              })
              .returning();
            ownerId = created.id;
          }
        }
        const [org] = await tx
          .insert(organizations)
          .values({ name })
          .returning();
        const [role] = await tx
          .insert(roles)
          .values({ organizationId: org.id, name: "Owner", systemKey: "owner" })
          .returning();
        await tx
          .insert(members)
          .values({ organizationId: org.id, userId: ownerId, roleId: role.id });
        if (namesEnabled && owner?.firstName && owner?.lastName)
          await tx.insert(memberProfiles).values({
            organizationId: org.id,
            userId: ownerId,
            firstName: owner.firstName,
            lastName: owner.lastName,
          });
        const resources = [
          "dashboard",
          "documents",
          "approvals",
          "master",
          "payments",
          "settings",
          ...documentTypes.map((d) => d.code),
        ];
        await tx.insert(organizationFeatures).values(
          resources.map((resource) => ({
            organizationId: org.id,
            resource,
            enabled: true,
          })),
        );
        await tx
          .insert(rolePermissions)
          .values(
            resources.flatMap((resource) =>
              [
                "view",
                "create",
                "edit",
                "delete",
                "cancel",
                "submit",
                "approve",
                "reject",
                "export",
                "configure",
              ].map((action) => ({ roleId: role.id, resource, action })),
            ),
          );
        const templateRoles = await tx
          .insert(roles)
          .values(
            Object.keys(roleTemplates).map((key) => ({
              organizationId: org.id,
              name:
                key === "admin"
                  ? "Administrator"
                  : key[0].toUpperCase() + key.slice(1),
              systemKey: key,
            })),
          )
          .returning();
        await tx.insert(rolePermissions).values(
          templateRoles.flatMap((role) =>
            roleTemplates[role.systemKey as keyof typeof roleTemplates].map(
              (grant) => {
                const [resource, action] = grant.split(":");
                return { roleId: role.id, resource, action };
              },
            ),
          ),
        );
        if (ownerId === userId)
          await tx
            .update(sessions)
            .set({ activeOrganizationId: org.id })
            .where(eq(sessions.tokenHash, sessionHash));
        await tx.insert(auditLogs).values({
          actorId: userId,
          organizationId: org.id,
          action: "organization.create",
        });
        return {
          organizationId: org.id,
          name: org.name,
          roleId: role.id,
          roleName: role.name,
        };
      });
    },
    async switchOrganization(userId, sessionHash, organizationId) {
      return db.transaction(async (tx) => {
        const locked = await tx
          .select()
          .from(sessions)
          .where(
            and(
              eq(sessions.tokenHash, sessionHash),
              eq(sessions.userId, userId),
              gt(sessions.expiresAt, new Date()),
            ),
          )
          .for("update");
        if (!locked.length) return false;
        const membership = await tx
          .select()
          .from(members)
          .where(
            and(
              eq(members.organizationId, organizationId),
              eq(members.userId, userId),
              eq(members.active, true),
            ),
          )
          .for("share");
        if (!membership.length) return false;
        await tx
          .update(sessions)
          .set({ activeOrganizationId: organizationId })
          .where(eq(sessions.tokenHash, sessionHash));
        await tx.insert(auditLogs).values({
          actorId: userId,
          organizationId,
          action: "organization.switch",
        });
        return true;
      });
    },
  };
  return { store, db, close: connection.close };
}
