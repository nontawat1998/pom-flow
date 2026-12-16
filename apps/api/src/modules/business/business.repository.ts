import { and, eq, isNull, ilike, sql, desc, inArray } from "drizzle-orm";
import { resolve } from "node:path";
import {
  warehouses,
  parties,
  catalogItems,
  organizationDocumentSettings,
  privateFiles,
  documents,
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
  documentTypes,
  type Action,
  type AccessContext,
} from "@pom/shared";
import {
  businessPartySchema,
  catalogItemSchema,
  organizationDocumentSettingsSchema,
  type OrganizationDocumentSettings,
} from "@pom/document-core";
import type { z } from "zod";
import type { Database } from "../../infrastructure/database.js";
import {
  authorizeTx,
  authorizeManagerTx,
  type Actor,
} from "../auth/auth.guards.js";
import { ApiError } from "../auth/auth.service.js";
import { audit } from "./business.audit.js";
import { paymentRepository } from "./payment.repository.js";
export { documentBalance, type PaymentInput } from "./payment.repository.js";
import { fileRepository } from "./file.repository.js";
export interface GrantInput {
  resource: string;
  action: Action;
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
  return {
    workforce: workforceRepository(db),
    warehouses: (org: string) =>
      db
        .select({ name: warehouses.name, minimum: warehouses.minimum })
        .from(warehouses)
        .where(eq(warehouses.organizationId, org))
        .orderBy(warehouses.name),
    warehouse: (actor: Actor, input: { name: string; minimum: string }) =>
      db.transaction(async (tx) => {
        await authorizeManagerTx(tx, actor);
        const [row] = await tx
          .insert(warehouses)
          .values({ ...input, organizationId: actor.organizationId })
          .onConflictDoUpdate({
            target: [warehouses.organizationId, warehouses.name],
            set: { minimum: input.minimum },
          })
          .returning();
        await audit(tx, actor, "stock.warehouse:" + input.name);
        return row;
      }),
    importMaster: (
      actor: Actor,
      batch:
        | { kind: "parties"; rows: z.infer<typeof businessPartySchema>[] }
        | { kind: "catalog"; rows: z.infer<typeof catalogItemSchema>[] },
    ) =>
      db.transaction(async (tx) => {
        await authorizeTx(tx, actor, "master", "create");
        const organizationId = actor.organizationId;
        if (batch.kind === "parties")
          await tx
            .insert(parties)
            .values(batch.rows.map((r) => ({ ...r, organizationId })));
        else {
          const added = await tx
            .insert(catalogItems)
            .values(batch.rows.map((r) => ({ ...r, organizationId })))
            .onConflictDoNothing()
            .returning({ id: catalogItems.id });
          if (added.length !== batch.rows.length)
            throw new ApiError(409, "SKU_EXISTS");
        }
        await audit(
          tx,
          actor,
          "import." + batch.kind + ":" + batch.rows.length,
        );
        return batch.rows.length;
      }),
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
      kind: "aging" | "daily" | "stock" | "inventory" | "profit" | "cashflow",
      date: string,
      types: string[],
    ) {
      if (!types.length) return [];
      const allowed = sql.join(
        types.map((t) => sql`${t}`),
        sql`,`,
      );
      if (kind === "profit" || kind === "cashflow") {
        if (
          !["INV", "BILL", ...(kind === "profit" ? ["CN", "DBN"] : [])].every(
            (t) => types.includes(t),
          )
        )
          throw new ApiError(403, "PERMISSION_DENIED");
        const flows =
          kind === "cashflow"
            ? sql`select date,direction='in' as incoming,amount from payment_records where organization_id=${org} and status='active'`
            : sql`select d.date,coalesce(parent.type,d.type)='INV' as incoming,case when d.type='CN' then -d.subtotal else d.subtotal end as amount
        from documents d left join documents parent on d.type in ('CN','DBN') and parent.organization_id=d.organization_id and parent.id=d.source_document_id
        where d.organization_id=${org} and d.status='approved' and d.deleted_at is null and d.type in ('INV','BILL','CN','DBN')`;
        return (
          await db.execute(sql`with flows as (${flows})
          select to_char(date,'YYYY-MM') as month,
          sum(case when incoming then amount else 0 end)::text as income,
          sum(case when incoming then 0 else amount end)::text as expense,
          sum(case when incoming then amount else -amount end)::text as net
          from flows where date between date_trunc('year',${date}::date) and ${date}::date group by 1 order by 1 desc`)
        ).rows;
      }
      if (kind === "inventory")
        return (
          await db.execute(sql`
        with levels as (
        select coalesce(d.details->>'warehouse','') as warehouse,c.sku,c.name,m.unit,sum(m.quantity) as balance
        from stock_movements m join documents d on d.id=m.document_id and d.organization_id=m.organization_id
        join catalog_items c on c.id=m.product_id and c.organization_id=m.organization_id
        where m.organization_id=${org} group by 1,2,3,4)
        select l.warehouse,l.sku,l.name,l.unit,l.balance::text as balance,coalesce(w.minimum,0)::text as minimum,
        (l.balance<=coalesce(w.minimum,0))::text as low
        from levels l left join warehouses w on w.organization_id=${org} and w.name=l.warehouse
        order by (l.balance<=coalesce(w.minimum,0)) desc,l.warehouse,l.sku`)
        ).rows;
      if (kind === "daily")
        return (
          await db.execute(sql`select p.date::text as date,p.direction as direction,p.method as method,count(*)::text as count,sum(p.amount)::text as amount
        from payment_records p where p.organization_id=${org} and p.status='active' and p.date=${date}::date
        and not exists(select 1 from payment_allocations a join documents d on d.id=a.document_id where a.payment_id=p.id and d.type not in (${allowed}))
        group by p.date,p.direction,p.method order by p.direction,p.method`)
        ).rows;
      if (kind === "stock")
        return (
          await db.execute(sql`select coalesce(d.details->>'warehouse','') as warehouse,d.number,c.sku,c.name,m.unit,m.posted_at::text as time,m.quantity::text as quantity,
        (sum(m.quantity) over(partition by m.product_id,m.unit,d.details->>'warehouse' order by m.posted_at,m.id))::text as balance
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
          .orderBy(table.name, table.id)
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
        await authorizeManagerTx(tx, actor);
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
        await authorizeManagerTx(tx, actor);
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
        await authorizeManagerTx(tx, actor);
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
        await authorizeManagerTx(tx, actor);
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
        const authority = await authorizeManagerTx(tx, actor);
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
    ...paymentRepository(db),
    ...fileRepository(db, root, signaturesEnabled, namesEnabled),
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
