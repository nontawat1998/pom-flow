import PDFDocument from "pdfkit";
import { and, eq, ne, isNull, ilike, sql, desc, inArray } from "drizzle-orm";
import { createHash, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import {
  parties,
  catalogItems,
  organizationDocumentSettings,
  privateFiles,
  privateFileContents,
  memberSignatures,
  memberProfiles,
  documents,
  documentLinks,
  paymentRecords,
  paymentAllocations,
  roles,
  rolePermissions,
  organizationFeatures,
  members,
  auditLogs,
  users,
  approvalNotifications,
  workflowInstances,
  workflowVersions,
} from "@pom/db";
import {
  can,
  canManageMembers,
  documentTypes,
  type Action,
  type AccessContext,
} from "@pom/shared";
import {
  businessPartySchema,
  catalogItemSchema,
  organizationDocumentSettingsSchema,
  scaled,
  decimal,
  type OrganizationDocumentSettings,
} from "@pom/document-core";
import type { z } from "zod";
import type { Database, Transaction } from "../../infrastructure/database.js";
import { authorizeTx, type Actor } from "../auth/auth.guards.js";
import { ApiError } from "../auth/auth.service.js";

export interface PaymentInput {
  direction: "in" | "out";
  date: string;
  amount: string;
  method: string;
  reference: string;
  remarks: string;
  allocations: { documentId: string; amount: string }[];
}
export interface GrantInput {
  resource: string;
  action: Action;
}
export async function documentBalance(
  db: Database | Transaction,
  organizationId: string,
  id: string,
) {
  const doc = (
    await db
      .select()
      .from(documents)
      .where(
        and(
          eq(documents.organizationId, organizationId),
          eq(documents.id, id),
          isNull(documents.deletedAt),
        ),
      )
  )[0];
  if (!doc) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
  const paid = (
    await db
      .select({
        amount: sql<string>`coalesce(sum(${paymentAllocations.amount}),0)::text`,
      })
      .from(paymentAllocations)
      .innerJoin(
        paymentRecords,
        and(
          eq(paymentRecords.id, paymentAllocations.paymentId),
          eq(paymentRecords.organizationId, paymentAllocations.organizationId),
        ),
      )
      .where(
        and(
          eq(paymentAllocations.organizationId, organizationId),
          eq(paymentAllocations.documentId, id),
          eq(paymentRecords.status, "active"),
        ),
      )
  )[0].amount;
  // A note may link several source rows; count its total once, not once per link.
  const notes = await db
    .selectDistinct({
      id: documents.id,
      type: documents.type,
      amount: documents.netPayable,
    })
    .from(documentLinks)
    .innerJoin(documents, eq(documents.id, documentLinks.targetDocumentId))
    .where(
      and(
        eq(documentLinks.organizationId, organizationId),
        eq(documentLinks.sourceDocumentId, id),
        eq(documents.status, "approved"),
        isNull(documents.deletedAt),
        inArray(documents.type, ["CN", "DBN"]),
      ),
    );
  const adjustment = notes.reduce(
    (n, row) => n + (row.type === "CN" ? -1n : 1n) * scaled(row.amount, 2),
    0n,
  );
  const due = scaled(doc.netPayable, 2) + adjustment,
    remaining = due - scaled(paid, 2);
  return {
    documentId: id,
    due: decimal(due),
    paid: decimal(scaled(paid, 2)),
    remaining: decimal(remaining),
    settled: remaining === 0n,
  };
}
const audit = async (tx: Transaction, actor: Actor, action: string) => {
  await tx.insert(auditLogs).values({
    organizationId: actor.organizationId,
    actorId: actor.userId,
    action,
  });
};
async function configure(tx: Transaction, actor: Actor) {
  const authority = await authorizeTx(tx, actor, "settings", "configure");
  if (!canManageMembers(authority.roleKey))
    throw new ApiError(403, "PERMISSION_DENIED");
  return authority;
}

import { workforceRepository } from "./workforce.repository.js";
export function createBusinessRepository(
  db: Database,
  root = resolve(process.cwd(), ".data", "private-uploads"),
  {
    signaturesEnabled = true,
    namesEnabled = true,
  }: { signaturesEnabled?: boolean; namesEnabled?: boolean } = {},
) {
  const filePath = (key: string) => {
    if (!/^[0-9a-f-]{36}$/i.test(key)) throw new ApiError(400, "INVALID_FILE");
    return join(root, key);
  };
  async function readAsset(key: string) {
    const [stored] = await db
      .select({
        data: sql<string>`encode(${privateFileContents.bytes}, 'base64')`,
      })
      .from(privateFileContents)
      .where(eq(privateFileContents.storageKey, key));
    if (stored) return Buffer.from(stored.data, "base64");
    return readFile(filePath(key));
  }
  return {
    workforce: workforceRepository(db),
    async auditTrail(org: string, q: string, page: number) {
      const pattern = "%" + q.replace(/[\\%_]/g, "\\$&") + "%";
      return db
        .select({
          id: auditLogs.id,
          time: auditLogs.createdAt,
          actor: users.email,
          action: auditLogs.action,
        })
        .from(auditLogs)
        .innerJoin(users, eq(users.id, auditLogs.actorId))
        .where(
          and(
            eq(auditLogs.organizationId, org),
            q
              ? sql`(${auditLogs.action} ilike ${pattern} or ${users.email} ilike ${pattern})`
              : undefined,
          ),
        )
        .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
        .limit(50)
        .offset((page - 1) * 50);
    },
    async notices(actor: Actor, types: string[], page: number) {
      if (!types.length) return [];
      return db
        .select({
          id: approvalNotifications.id,
          documentId: documents.id,
          number: documents.number,
          event: approvalNotifications.event,
          time: approvalNotifications.createdAt,
          readAt: approvalNotifications.readAt,
        })
        .from(approvalNotifications)
        .innerJoin(
          documents,
          eq(documents.id, approvalNotifications.documentId),
        )
        .where(
          and(
            eq(approvalNotifications.organizationId, actor.organizationId),
            eq(approvalNotifications.userId, actor.userId),
            inArray(documents.type, types),
            isNull(documents.deletedAt),
          ),
        )
        .orderBy(
          desc(approvalNotifications.createdAt),
          desc(approvalNotifications.id),
        )
        .limit(50)
        .offset((page - 1) * 50);
    },
    async readNotice(actor: Actor, id: string) {
      await db
        .update(approvalNotifications)
        .set({ readAt: new Date() })
        .where(
          and(
            eq(approvalNotifications.id, id),
            eq(approvalNotifications.organizationId, actor.organizationId),
            eq(approvalNotifications.userId, actor.userId),
            isNull(approvalNotifications.readAt),
          ),
        );
    },
    async report(
      org: string,
      kind: "aging" | "daily" | "stock",
      date: string,
      types: string[],
    ) {
      if (!types.length) return [];
      const allowed = sql.join(
        types.map((t) => sql`${t}`),
        sql`,`,
      );
      if (kind === "daily")
        return (
          await db.execute(sql`select p.date::text as date,p.direction as direction,p.method as method,count(*)::text as count,sum(p.amount)::text as amount
        from payment_records p where p.organization_id=${org} and p.status='active' and p.date=${date}::date
        and not exists(select 1 from payment_allocations a join documents d on d.id=a.document_id where a.payment_id=p.id and d.type not in (${allowed}))
        group by p.date,p.direction,p.method order by p.direction,p.method`)
        ).rows;
      if (kind === "stock")
        return (
          await db.execute(sql`select d.number,c.sku,c.name,m.unit,m.posted_at::text as time,m.quantity::text as quantity,
        (sum(m.quantity) over(partition by m.product_id,m.unit order by m.posted_at,m.id))::text as balance
        from stock_movements m join documents d on d.id=m.document_id join catalog_items c on c.id=m.product_id
        where m.organization_id=${org} and d.type in (${allowed}) order by m.posted_at desc,m.id desc`)
        ).rows;
      return (
        await db.execute(sql`with balances as (select d.number,d.type,d.party,d.date,
        nullif(d.details->>'dueDate','')::date as due,
        d.net_payable-coalesce((select sum(a.amount) from payment_allocations a join payment_records p on p.id=a.payment_id where a.document_id=d.id and p.status='active'),0)
        +coalesce((select sum(case when n.type='CN' then -n.net_payable else n.net_payable end) from documents n where n.organization_id=d.organization_id and n.source_document_id=d.id and n.type in ('CN','DBN') and n.status='approved' and n.deleted_at is null),0) as remaining
        from documents d where d.organization_id=${org} and d.type in ('INV','BILL') and d.type in (${allowed}) and d.status='approved' and d.deleted_at is null)
        select number,type,party,date::text,due::text,(greatest(0,(now() at time zone 'Asia/Bangkok')::date-due))::text as days,
        case when due is null then 'unspecified' when due>=(now() at time zone 'Asia/Bangkok')::date then 'current'
        when (now() at time zone 'Asia/Bangkok')::date-due<=30 then '1–30' when (now() at time zone 'Asia/Bangkok')::date-due<=60 then '31–60'
        when (now() at time zone 'Asia/Bangkok')::date-due<=90 then '61–90' else '90+' end as bucket,remaining::text from balances where remaining>0 order by due nulls last,number`)
      ).rows;
    },
    async assertDocumentView(
      tenant: AccessContext & { organizationId: string },
      id: string,
    ) {
      const doc = (
        await db
          .select()
          .from(documents)
          .where(
            and(
              eq(documents.organizationId, tenant.organizationId),
              eq(documents.id, id),
              isNull(documents.deletedAt),
            ),
          )
      )[0];
      if (!doc) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
      if (!can(tenant, doc.type)) throw new ApiError(403, "PERMISSION_DENIED");
      return doc;
    },
    async listMaster(
      orgId: string,
      kind: "parties" | "catalog",
      q: string,
      page: number,
      includeInactive = false,
      partyKind?: "customer" | "supplier",
    ) {
      const table = kind === "parties" ? parties : catalogItems;
      const condition = and(
        eq(table.organizationId, orgId),
        kind === "parties" && partyKind
          ? inArray(parties.kind, [partyKind, "both"])
          : undefined,
        includeInactive ? undefined : eq(table.active, true),
        q ? ilike(table.name, `%${q.replace(/[\\%_]/g, "\\$&")}%`) : undefined,
      );
      const [rows, count] = await Promise.all([
        db
          .select()
          .from(table)
          .where(condition)
          .orderBy(table.name)
          .limit(50)
          .offset((page - 1) * 50),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(table)
          .where(condition),
      ]);
      return { rows, total: count[0].count, page, pageSize: 50 };
    },
    async saveParty(
      actor: Actor,
      input: z.infer<typeof businessPartySchema>,
      id?: string,
      revision?: number,
    ) {
      return db.transaction(async (tx) => {
        await authorizeTx(tx, actor, "master", id ? "edit" : "create");
        if (id) {
          const prior = (
            await tx
              .select()
              .from(parties)
              .where(
                and(
                  eq(parties.organizationId, actor.organizationId),
                  eq(parties.id, id),
                ),
              )
              .for("update")
          )[0];
          if (!prior) throw new ApiError(404, "NOT_FOUND");
          if (prior.revision !== revision)
            throw new ApiError(409, "REVISION_CONFLICT");
          const [row] = await tx
            .update(parties)
            .set({ ...input, revision: prior.revision + 1 })
            .where(eq(parties.id, id))
            .returning();
          await audit(tx, actor, `party.edit:${id}`);
          return row;
        }
        const [row] = await tx
          .insert(parties)
          .values({ ...input, organizationId: actor.organizationId })
          .returning();
        await audit(tx, actor, `party.create:${row.id}`);
        return row;
      });
    },
    async saveProduct(
      actor: Actor,
      input: z.infer<typeof catalogItemSchema>,
      id?: string,
      revision?: number,
    ) {
      return db.transaction(async (tx) => {
        await authorizeTx(tx, actor, "master", id ? "edit" : "create");
        const duplicate = (
          await tx
            .select({ id: catalogItems.id })
            .from(catalogItems)
            .where(
              and(
                eq(catalogItems.organizationId, actor.organizationId),
                eq(catalogItems.sku, input.sku),
              ),
            )
        )[0];
        if (duplicate && duplicate.id !== id)
          throw new ApiError(409, "SKU_EXISTS");
        if (id) {
          const prior = (
            await tx
              .select()
              .from(catalogItems)
              .where(
                and(
                  eq(catalogItems.organizationId, actor.organizationId),
                  eq(catalogItems.id, id),
                ),
              )
              .for("update")
          )[0];
          if (!prior) throw new ApiError(404, "NOT_FOUND");
          if (prior.revision !== revision)
            throw new ApiError(409, "REVISION_CONFLICT");
          const [row] = await tx
            .update(catalogItems)
            .set({ ...input, revision: prior.revision + 1 })
            .where(eq(catalogItems.id, id))
            .returning();
          await audit(tx, actor, `catalog.edit:${id}`);
          return row;
        }
        const [row] = await tx
          .insert(catalogItems)
          .values({ ...input, organizationId: actor.organizationId })
          .returning();
        await audit(tx, actor, `catalog.create:${row.id}`);
        return row;
      });
    },
    async archiveMaster(
      actor: Actor,
      kind: "parties" | "catalog",
      id: string,
      revision: number,
    ) {
      return db.transaction(async (tx) => {
        await authorizeTx(tx, actor, "master", "delete");
        const table = kind === "parties" ? parties : catalogItems;
        const row = (
          await tx
            .select()
            .from(table)
            .where(
              and(
                eq(table.organizationId, actor.organizationId),
                eq(table.id, id),
              ),
            )
            .for("update")
        )[0];
        if (!row) throw new ApiError(404, "NOT_FOUND");
        if (row.revision !== revision)
          throw new ApiError(409, "REVISION_CONFLICT");
        await tx
          .update(table)
          .set({ active: false, revision: revision + 1 })
          .where(eq(table.id, id));
        await audit(tx, actor, `${kind}.archive:${id}`);
      });
    },
    async settings(orgId: string) {
      const row = (
        await db
          .select()
          .from(organizationDocumentSettings)
          .where(eq(organizationDocumentSettings.organizationId, orgId))
      )[0];
      return {
        settings: organizationDocumentSettingsSchema.parse(row?.settings ?? {}),
        revision: row?.revision ?? 0,
      };
    },
    async saveSettings(
      actor: Actor,
      settings: OrganizationDocumentSettings,
      revision: number,
    ) {
      return db.transaction(async (tx) => {
        await configure(tx, actor);
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${actor.organizationId + ":settings"},0))`,
        );
        const prior = (
          await tx
            .select()
            .from(organizationDocumentSettings)
            .where(
              eq(
                organizationDocumentSettings.organizationId,
                actor.organizationId,
              ),
            )
            .for("update")
        )[0];
        if ((prior?.revision ?? 0) !== revision)
          throw new ApiError(409, "REVISION_CONFLICT");
        if (settings.logoFileId) {
          const file = (
            await tx
              .select()
              .from(privateFiles)
              .where(
                and(
                  eq(privateFiles.organizationId, actor.organizationId),
                  eq(privateFiles.id, settings.logoFileId),
                  eq(privateFiles.kind, "logo"),
                  isNull(privateFiles.deletedAt),
                ),
              )
          )[0];
          if (!file) throw new ApiError(400, "INVALID_FILE");
        }
        const [row] = await tx
          .insert(organizationDocumentSettings)
          .values({
            organizationId: actor.organizationId,
            settings,
            revision: revision + 1,
          })
          .onConflictDoUpdate({
            target: organizationDocumentSettings.organizationId,
            set: { settings, revision: revision + 1 },
          })
          .returning();
        await audit(tx, actor, "organization.document-settings");
        return row;
      });
    },
    async access(orgId: string) {
      const [roleList, grants, features] = await Promise.all([
        db.select().from(roles).where(eq(roles.organizationId, orgId)),
        db
          .select({
            roleId: rolePermissions.roleId,
            resource: rolePermissions.resource,
            action: rolePermissions.action,
          })
          .from(rolePermissions)
          .innerJoin(roles, eq(roles.id, rolePermissions.roleId))
          .where(eq(roles.organizationId, orgId)),
        db
          .select()
          .from(organizationFeatures)
          .where(eq(organizationFeatures.organizationId, orgId)),
      ]);
      return {
        roles: roleList.map((role) => ({
          ...role,
          grants: grants
            .filter((g) => g.roleId === role.id)
            .map(({ resource, action }) => ({ resource, action })),
        })),
        features,
      };
    },
    async saveRole(
      actor: Actor,
      name: string,
      grants: GrantInput[],
      id?: string,
    ) {
      return db.transaction(async (tx) => {
        await configure(tx, actor);
        // Custom business roles cannot grant membership/organization administration.
        if (
          grants.some(
            (g) => g.resource === "settings" || g.action === "configure",
          )
        )
          throw new ApiError(403, "PROTECTED_ROLE");
        if (
          grants.some(
            (g) =>
              g.action !== "view" &&
              !grants.some(
                (v) => v.resource === g.resource && v.action === "view",
              ),
          )
        )
          throw new ApiError(400, "GRANT_VIEW_REQUIRED");
        const owned = await tx
          .select({
            resource: rolePermissions.resource,
            action: rolePermissions.action,
          })
          .from(rolePermissions)
          .innerJoin(members, eq(members.roleId, rolePermissions.roleId))
          .where(
            and(
              eq(members.organizationId, actor.organizationId),
              eq(members.userId, actor.userId),
            ),
          );
        if (
          grants.some(
            (g) =>
              !owned.some(
                (row) => row.resource === g.resource && row.action === g.action,
              ),
          )
        )
          throw new ApiError(403, "PERMISSION_DENIED");
        let role;
        if (id) {
          role = (
            await tx
              .select()
              .from(roles)
              .where(
                and(
                  eq(roles.organizationId, actor.organizationId),
                  eq(roles.id, id),
                ),
              )
              .for("update")
          )[0];
          if (!role) throw new ApiError(404, "NOT_FOUND");
          if (role.systemKey) throw new ApiError(403, "PROTECTED_ROLE");
          await tx.update(roles).set({ name }).where(eq(roles.id, id));
          await tx
            .delete(rolePermissions)
            .where(eq(rolePermissions.roleId, id));
        } else {
          [role] = await tx
            .insert(roles)
            .values({
              organizationId: actor.organizationId,
              name,
              systemKey: null,
            })
            .returning();
        }
        if (grants.length)
          await tx
            .insert(rolePermissions)
            .values(grants.map((g) => ({ ...g, roleId: role.id })))
            .onConflictDoNothing();
        await audit(tx, actor, `role.save:${role.id}`);
        return role;
      });
    },
    async removeRole(actor: Actor, id: string) {
      return db.transaction(async (tx) => {
        await configure(tx, actor);
        const role = (
          await tx
            .select()
            .from(roles)
            .where(
              and(
                eq(roles.organizationId, actor.organizationId),
                eq(roles.id, id),
              ),
            )
            .for("update")
        )[0];
        if (!role) throw new ApiError(404, "NOT_FOUND");
        if (role.systemKey) throw new ApiError(403, "PROTECTED_ROLE");
        if (
          (await tx.select().from(members).where(eq(members.roleId, id))).length
        )
          throw new ApiError(409, "ROLE_IN_USE");
        const versions = await tx
          .select()
          .from(workflowVersions)
          .where(eq(workflowVersions.organizationId, actor.organizationId));
        if (versions.some((v) => v.steps.some((step) => step.roleId === id)))
          throw new ApiError(409, "ROLE_IN_USE");
        await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, id));
        await tx.delete(roles).where(eq(roles.id, id));
        await audit(tx, actor, `role.delete:${id}`);
      });
    },
    async features(
      actor: Actor,
      features: { resource: string; enabled: boolean }[],
    ) {
      return db.transaction(async (tx) => {
        await configure(tx, actor);
        if (features.some((f) => f.resource === "settings" && !f.enabled))
          throw new ApiError(400, "SETTINGS_REQUIRED");
        for (const f of features)
          await tx
            .insert(organizationFeatures)
            .values({ organizationId: actor.organizationId, ...f })
            .onConflictDoUpdate({
              target: [
                organizationFeatures.organizationId,
                organizationFeatures.resource,
              ],
              set: { enabled: f.enabled },
            });
        await audit(tx, actor, "organization.features");
      });
    },
    async membership(
      actor: Actor,
      userId: string,
      input: { active?: boolean; roleId?: string },
    ) {
      return db.transaction(async (tx) => {
        const authority = await configure(tx, actor);
        if (userId === actor.userId) throw new ApiError(403, "PROTECTED_ROLE");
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
        const previous = (
          await tx.select().from(roles).where(eq(roles.id, member.roleId))
        )[0];
        if (
          previous.systemKey === "owner" ||
          (previous.systemKey === "admin" && authority.roleKey !== "owner")
        )
          throw new ApiError(403, "PROTECTED_ROLE");
        const pending = await tx
          .select({ steps: workflowVersions.steps })
          .from(workflowInstances)
          .innerJoin(
            workflowVersions,
            eq(workflowVersions.id, workflowInstances.versionId),
          )
          .where(
            and(
              eq(workflowInstances.organizationId, actor.organizationId),
              eq(workflowInstances.status, "pending"),
            ),
          );
        if (
          (input.active === false || input.roleId) &&
          pending.some((row) =>
            row.steps.some(
              (step) => step.userId === userId || step.roleId === member.roleId,
            ),
          )
        )
          throw new ApiError(409, "MEMBER_HAS_PENDING_APPROVAL");
        if (input.roleId) {
          const role = (
            await tx
              .select()
              .from(roles)
              .where(
                and(
                  eq(roles.organizationId, actor.organizationId),
                  eq(roles.id, input.roleId),
                ),
              )
          )[0];
          if (!role) throw new ApiError(400, "INVALID_ROLE");
          if (
            role.systemKey === "owner" ||
            (role.systemKey === "admin" && authority.roleKey !== "owner")
          )
            throw new ApiError(403, "PROTECTED_ROLE");
        }
        await tx
          .update(members)
          .set(input)
          .where(
            and(
              eq(members.organizationId, actor.organizationId),
              eq(members.userId, userId),
            ),
          );
        await audit(
          tx,
          actor,
          `member.update:${userId}:${JSON.stringify(input)}`,
        );
      });
    },
    async balances(orgId: string, ids: string[]) {
      return Promise.all(ids.map((id) => documentBalance(db, orgId, id)));
    },
    async payments(
      orgId: string,
      page: number,
      types: string[],
      documentId?: string,
    ) {
      if (!types.length) return [];
      const rows = await db
        .select()
        .from(paymentRecords)
        .where(
          and(
            eq(paymentRecords.organizationId, orgId),
            documentId
              ? sql`exists(select 1 from payment_allocations matching where matching.organization_id=${paymentRecords.organizationId} and matching.payment_id=${paymentRecords.id} and matching.document_id=${documentId})`
              : undefined,
            sql`not exists(select 1 from payment_allocations pa join documents d on d.id=pa.document_id and d.organization_id=pa.organization_id where pa.payment_id=${paymentRecords.id} and pa.organization_id=${paymentRecords.organizationId} and d.type not in (${sql.join(
              types.map((t) => sql`${t}`),
              sql`, `,
            )}))`,
          ),
        )
        .orderBy(desc(paymentRecords.createdAt))
        .limit(50)
        .offset((page - 1) * 50);
      const allocations = rows.length
        ? await db
            .select()
            .from(paymentAllocations)
            .where(
              and(
                eq(paymentAllocations.organizationId, orgId),
                inArray(
                  paymentAllocations.paymentId,
                  rows.map((r) => r.id),
                ),
              ),
            )
        : [];
      const receipts = rows.length
        ? await db
            .select({
              documentId: documents.id,
              paymentId: documents.paymentRecordId,
              sourceDocumentId: documents.sourceDocumentId,
              type: documents.type,
              number: documents.number,
            })
            .from(documents)
            .where(
              and(
                eq(documents.organizationId, orgId),
                inArray(
                  documents.paymentRecordId,
                  rows.map((r) => r.id),
                ),
                ne(documents.status, "cancelled"),
                isNull(documents.deletedAt),
              ),
            )
        : [];
      return rows.map((row) => ({
        ...row,
        receipts: receipts.filter((r) => r.paymentId === row.id),
        allocations: allocations.filter((a) => a.paymentId === row.id),
      }));
    },
    async recordPayment(actor: Actor, input: PaymentInput, key: string) {
      return db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${actor.organizationId + ":financial"},0))`,
        );
        await authorizeTx(tx, actor, "payments", "create");
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${actor.organizationId + actor.userId + key},0))`,
        );
        const hash = createHash("sha256")
          .update(JSON.stringify(input))
          .digest("hex");
        const old = (
          await tx
            .select()
            .from(paymentRecords)
            .where(
              and(
                eq(paymentRecords.organizationId, actor.organizationId),
                eq(paymentRecords.createdBy, actor.userId),
                eq(paymentRecords.idempotencyKey, key),
              ),
            )
        )[0];
        if (old) {
          if (old.requestHash !== hash)
            throw new ApiError(409, "IDEMPOTENCY_CONFLICT");
          return old;
        }
        if (
          input.allocations.reduce((n, a) => n + scaled(a.amount, 2), 0n) !==
          scaled(input.amount, 2)
        )
          throw new ApiError(400, "ALLOCATION_TOTAL_MISMATCH");
        for (const allocation of [...input.allocations].sort((a, b) =>
          a.documentId.localeCompare(b.documentId),
        )) {
          const doc = (
            await tx
              .select()
              .from(documents)
              .where(
                and(
                  eq(documents.organizationId, actor.organizationId),
                  eq(documents.id, allocation.documentId),
                  isNull(documents.deletedAt),
                ),
              )
              .for("update")
          )[0];
          if (!doc) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
          await authorizeTx(tx, actor, doc.type, "view");
          if (
            doc.status !== "approved" ||
            doc.type !== (input.direction === "in" ? "INV" : "BILL")
          )
            throw new ApiError(409, "PAYMENT_DOCUMENT_REQUIRED");
          const balance = await documentBalance(
            tx,
            actor.organizationId,
            doc.id,
          );
          if (scaled(allocation.amount, 2) > scaled(balance.remaining, 2))
            throw new ApiError(409, "PAYMENT_EXCEEDS_BALANCE");
        }
        const { allocations, ...paymentInput } = input;
        const [payment] = await tx
          .insert(paymentRecords)
          .values({
            ...paymentInput,
            organizationId: actor.organizationId,
            createdBy: actor.userId,
            idempotencyKey: key,
            requestHash: hash,
          })
          .returning();
        await tx.insert(paymentAllocations).values(
          allocations.map((a) => ({
            ...a,
            organizationId: actor.organizationId,
            paymentId: payment.id,
          })),
        );
        await audit(tx, actor, `payment.create:${payment.id}`);
        return payment;
      });
    },
    async reversePayment(actor: Actor, id: string, reason: string) {
      return db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${actor.organizationId + ":financial"},0))`,
        );
        await authorizeTx(tx, actor, "payments", "cancel");
        const payment = (
          await tx
            .select()
            .from(paymentRecords)
            .where(
              and(
                eq(paymentRecords.organizationId, actor.organizationId),
                eq(paymentRecords.id, id),
              ),
            )
            .for("update")
        )[0];
        if (!payment) throw new ApiError(404, "NOT_FOUND");
        if (payment.status !== "active")
          throw new ApiError(409, "INVALID_TRANSITION");
        const allocations = await tx
          .select()
          .from(paymentAllocations)
          .where(
            and(
              eq(paymentAllocations.organizationId, actor.organizationId),
              eq(paymentAllocations.paymentId, id),
            ),
          );
        for (const a of allocations.sort((a, b) =>
          a.documentId.localeCompare(b.documentId),
        )) {
          const doc = (
            await tx
              .select()
              .from(documents)
              .where(
                and(
                  eq(documents.organizationId, actor.organizationId),
                  eq(documents.id, a.documentId),
                ),
              )
              .for("update")
          )[0];
          await authorizeTx(tx, actor, doc.type, "view");
        }
        const receipts = await tx
          .select()
          .from(documents)
          .where(
            and(
              eq(documents.organizationId, actor.organizationId),
              eq(documents.paymentRecordId, id),
              isNull(documents.deletedAt),
            ),
          )
          .for("update");
        for (const receipt of receipts) {
          await authorizeTx(tx, actor, receipt.type, "cancel");
          await tx
            .update(documents)
            .set({
              status: "cancelled",
              revision: receipt.revision + 1,
              updatedAt: new Date(),
            })
            .where(eq(documents.id, receipt.id));
          await tx
            .update(workflowInstances)
            .set({ status: "cancelled" })
            .where(
              and(
                eq(workflowInstances.organizationId, actor.organizationId),
                eq(workflowInstances.documentId, receipt.id),
                eq(workflowInstances.status, "pending"),
              ),
            );
          await audit(
            tx,
            actor,
            `document.payment-reversed:${receipt.id}:${reason}`,
          );
        }
        await tx
          .update(paymentRecords)
          .set({
            status: "reversed",
            reversedBy: actor.userId,
            reversalReason: reason,
          })
          .where(eq(paymentRecords.id, id));
        await audit(tx, actor, `payment.reverse:${id}:${reason}`);
      });
    },
    async listFiles(orgId: string, documentId: string) {
      return db
        .select({
          id: privateFiles.id,
          name: privateFiles.name,
          mime: privateFiles.mime,
          size: privateFiles.size,
          createdAt: privateFiles.createdAt,
        })
        .from(privateFiles)
        .where(
          and(
            eq(privateFiles.organizationId, orgId),
            eq(privateFiles.documentId, documentId),
            isNull(privateFiles.deletedAt),
          ),
        )
        .orderBy(privateFiles.createdAt);
    },
    async upload(
      actor: Actor,
      input: {
        name: string;
        mime: string;
        data: string;
        documentId?: string;
        kind: "attachment" | "logo" | "signature";
      },
    ) {
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(input.data))
        throw new ApiError(400, "INVALID_FILE");
      if (input.kind === "signature" && !signaturesEnabled)
        throw new ApiError(503, "SIGNATURES_NOT_READY");
      const bytes = Buffer.from(input.data, "base64");
      if (!bytes.length || bytes.length > 5242880)
        throw new ApiError(400, "FILE_TOO_LARGE");
      const png = bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      const jpeg =
        bytes.length > 4 &&
        bytes[0] === 255 &&
        bytes[1] === 216 &&
        bytes[2] === 255 &&
        bytes.at(-2) === 255 &&
        bytes.at(-1) === 217;
      const pdf = bytes.subarray(0, 5).toString() === "%PDF-";
      const text =
        !bytes.includes(0) && Buffer.from(bytes.toString("utf8")).equals(bytes);
      if (
        !(
          (input.mime === "image/png" && png) ||
          (input.mime === "image/jpeg" && jpeg) ||
          (input.mime === "application/pdf" && pdf) ||
          (input.mime === "text/plain" && text)
        )
      )
        throw new ApiError(400, "INVALID_FILE");
      if (input.kind !== "attachment" && !png && !jpeg)
        throw new ApiError(400, "INVALID_FILE");
      if (
        png &&
        (bytes.length < 24 ||
          bytes.readUInt32BE(16) > 4096 ||
          bytes.readUInt32BE(20) > 4096)
      )
        throw new ApiError(400, "INVALID_FILE");
      if (png || jpeg) {
        const probe = new PDFDocument();
        probe.on("error", () => {});
        try {
          probe.image(bytes, 0, 0, { fit: [80, 44] });
        } catch {
          throw new ApiError(400, "INVALID_FILE");
        } finally {
          probe.destroy();
        }
      }
      const key = randomUUID();
      return db.transaction(async (tx) => {
        if (input.kind !== "attachment") await configure(tx, actor);
        else {
          if (!input.documentId) throw new ApiError(400, "INVALID_FILE");
          const doc = (
            await tx
              .select()
              .from(documents)
              .where(
                and(
                  eq(documents.organizationId, actor.organizationId),
                  eq(documents.id, input.documentId),
                  isNull(documents.deletedAt),
                ),
              )
              .for("update")
          )[0];
          if (!doc) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
          const authority = await authorizeTx(tx, actor, doc.type, "edit");
          if (
            doc.status !== "draft" ||
            (doc.createdBy !== actor.userId &&
              !canManageMembers(authority.roleKey))
          )
            throw new ApiError(403, "PERMISSION_DENIED");
        }
        const existing = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(privateFiles)
          .where(
            and(
              eq(privateFiles.organizationId, actor.organizationId),
              input.documentId
                ? eq(privateFiles.documentId, input.documentId)
                : eq(privateFiles.kind, input.kind),
              isNull(privateFiles.deletedAt),
            ),
          );
        if (existing[0].count >= 50)
          throw new ApiError(409, "FILE_LIMIT_REACHED");

        const [file] = await tx
          .insert(privateFiles)
          .values({
            organizationId: actor.organizationId,
            documentId: input.documentId ?? null,
            kind: input.kind,
            name: input.name.replace(/[\\/\r\n\x00-\x1f]/g, "_").slice(0, 180),
            mime: input.mime,
            size: bytes.length,
            storageKey: key,
            createdBy: actor.userId,
          })
          .returning();
        await tx.insert(privateFileContents).values({
          storageKey: key,
          bytes: sql`decode(${bytes.toString("base64")}, 'base64')`,
        });
        await audit(tx, actor, `file.upload:${file.id}`);
        return {
          id: file.id,
          name: file.name,
          size: file.size,
          mime: file.mime,
        };
      });
    },
    async file(orgId: string, id: string) {
      const file = (
        await db
          .select()
          .from(privateFiles)
          .where(
            and(
              eq(privateFiles.organizationId, orgId),
              eq(privateFiles.id, id),
              isNull(privateFiles.deletedAt),
            ),
          )
      )[0];
      if (!file) throw new ApiError(404, "FILE_NOT_FOUND");
      return file;
    },
    async fileBytes(key: string) {
      try {
        return await readAsset(key);
      } catch {
        throw new ApiError(404, "FILE_NOT_FOUND");
      }
    },
    async removeFile(actor: Actor, id: string) {
      return db.transaction(async (tx) => {
        const file = (
          await tx
            .select()
            .from(privateFiles)
            .where(
              and(
                eq(privateFiles.organizationId, actor.organizationId),
                eq(privateFiles.id, id),
                isNull(privateFiles.deletedAt),
              ),
            )
            .for("update")
        )[0];
        if (!file) throw new ApiError(404, "FILE_NOT_FOUND");
        if (file.kind !== "attachment")
          throw new ApiError(
            409,
            file.kind === "logo" ? "LOGO_RETAINED" : "SIGNATURE_RETAINED",
          );
        const doc = (
          await tx
            .select()
            .from(documents)
            .where(
              and(
                eq(documents.organizationId, actor.organizationId),
                eq(documents.id, file.documentId!),
              ),
            )
            .for("update")
        )[0];
        const authority = await authorizeTx(tx, actor, doc.type, "edit");
        if (
          doc.status !== "draft" ||
          (doc.createdBy !== actor.userId &&
            !canManageMembers(authority.roleKey))
        )
          throw new ApiError(403, "PERMISSION_DENIED");
        await tx
          .update(privateFiles)
          .set({ deletedAt: new Date() })
          .where(eq(privateFiles.id, id));
        await audit(tx, actor, `file.delete:${id}`);
      });
    },
    async memberSignature(orgId: string, userId: string) {
      if (!signaturesEnabled) throw new ApiError(503, "SIGNATURES_NOT_READY");
      return (
        (
          await db
            .select()
            .from(memberSignatures)
            .where(
              and(
                eq(memberSignatures.organizationId, orgId),
                eq(memberSignatures.userId, userId),
              ),
            )
        )[0] ?? null
      );
    },
    async saveMemberSignature(
      actor: Actor,
      userId: string,
      input: { fileId: string; name: string } | null,
    ) {
      if (!signaturesEnabled) throw new ApiError(503, "SIGNATURES_NOT_READY");
      return db.transaction(async (tx) => {
        const authority = await configure(tx, actor);
        const target = (
          await tx
            .select({ role: roles.systemKey })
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
                eq(members.userId, userId),
              ),
            )
            .for("update")
        )[0];
        if (!target) throw new ApiError(404, "MEMBER_NOT_FOUND");
        if (
          userId !== actor.userId &&
          (target.role === "owner" ||
            (target.role === "admin" && authority.roleKey !== "owner"))
        )
          throw new ApiError(403, "PROTECTED_ROLE");
        if (input) {
          const current = (
            await tx
              .select()
              .from(memberSignatures)
              .where(
                and(
                  eq(memberSignatures.organizationId, actor.organizationId),
                  eq(memberSignatures.userId, userId),
                ),
              )
          )[0];
          const file = (
            await tx
              .select()
              .from(privateFiles)
              .where(
                and(
                  eq(privateFiles.organizationId, actor.organizationId),
                  eq(privateFiles.id, input.fileId),
                  eq(privateFiles.kind, "signature"),
                  isNull(privateFiles.deletedAt),
                ),
              )
          )[0];
          if (
            !file ||
            (file.createdBy !== actor.userId && current?.fileId !== file.id)
          )
            throw new ApiError(400, "INVALID_FILE");
          if (namesEnabled) {
            const [profile] = await tx
              .select()
              .from(memberProfiles)
              .where(
                and(
                  eq(memberProfiles.organizationId, actor.organizationId),
                  eq(memberProfiles.userId, userId),
                ),
              );
            if (profile)
              input = {
                ...input,
                name: `${profile.firstName} ${profile.lastName}`,
              };
          }
          await tx
            .insert(memberSignatures)
            .values({ organizationId: actor.organizationId, userId, ...input })
            .onConflictDoUpdate({
              target: [
                memberSignatures.organizationId,
                memberSignatures.userId,
              ],
              set: { ...input, updatedAt: new Date() },
            });
        } else
          await tx
            .delete(memberSignatures)
            .where(
              and(
                eq(memberSignatures.organizationId, actor.organizationId),
                eq(memberSignatures.userId, userId),
              ),
            );
        await audit(tx, actor, `member.signature:${userId}`);
      });
    },
    async signerNames(orgId: string, ids: string[]) {
      if (!namesEnabled || !ids.length) return {} as Record<string, string>;
      const profiles = await db
        .select()
        .from(memberProfiles)
        .where(
          and(
            eq(memberProfiles.organizationId, orgId),
            inArray(memberProfiles.userId, ids),
          ),
        );
      return Object.fromEntries(
        profiles.map((profile) => [
          profile.userId,
          `${profile.firstName} ${profile.lastName}`,
        ]),
      );
    },
    async signatureImages(orgId: string, ids: string[]) {
      const images: Record<string, Buffer> = {};
      if (!signaturesEnabled || !ids.length) return images;
      const files = await db
        .select()
        .from(privateFiles)
        .where(
          and(
            eq(privateFiles.organizationId, orgId),
            inArray(privateFiles.id, ids),
            eq(privateFiles.kind, "signature"),
            isNull(privateFiles.deletedAt),
          ),
        );
      for (const file of files) {
        try {
          images[file.id] = await readAsset(file.storageKey);
        } catch {
          /* Missing private assets render an unsigned line. */
        }
      }
      return images;
    },
    async logo(orgId: string, id: string | null | undefined) {
      if (!id) return undefined;
      const file = (
        await db
          .select()
          .from(privateFiles)
          .where(
            and(
              eq(privateFiles.organizationId, orgId),
              eq(privateFiles.id, id),
              eq(privateFiles.kind, "logo"),
            ),
          )
      )[0];
      if (!file) return undefined;
      try {
        return await readAsset(file.storageKey);
      } catch {
        return undefined;
      }
    },
  };
}
export type BusinessRepository = ReturnType<typeof createBusinessRepository>;
export const businessResources = [
  "dashboard",
  "documents",
  "approvals",
  "master",
  "payments",
  "settings",
  ...documentTypes.map((d) => d.code),
] as const;
