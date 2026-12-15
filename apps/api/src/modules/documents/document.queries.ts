import {
  and,
  isNull,
  ne,
  eq,
  inArray,
  gte,
  lte,
  ilike,
  or,
  desc,
  sql,
} from "drizzle-orm";
import {
  documents,
  documentSignatures,
  documentLinks,
  documentItems,
  members,
  rolePermissions,
  workflowInstances,
  workflowDefinitions,
  workflowVersions,
  approvalActions,
  users,
} from "@pom/db";
import {
  approvalReadiness,
  conversionTargets,
  documentDetailsSchema,
  scaled,
  type DocumentInput,
} from "@pom/document-core";
import { ApiError } from "../auth/auth.service.js";
import type { Database } from "../../infrastructure/database.js";
export interface DocumentFilter {
  from: string;
  to: string;
  q: string;
  page: number;
  type?: string;
  status?: string;
  creatorId?: string;
  sort?: "updated" | "date" | "number" | "amount";
}
export function documentQueries(db: Database, signaturesEnabled: boolean) {
  const where = (orgId: string, types: string[], filter: DocumentFilter) =>
    and(
      eq(documents.organizationId, orgId),
      isNull(documents.deletedAt),
      inArray(documents.type, types),
      gte(documents.date, filter.from),
      lte(documents.date, filter.to),
      filter.type ? eq(documents.type, filter.type) : undefined,
      filter.status ? eq(documents.status, filter.status) : undefined,
      filter.creatorId ? eq(documents.createdBy, filter.creatorId) : undefined,
      filter.q
        ? or(
            ilike(documents.number, `%${filter.q.replace(/[\\%_]/g, "\\$&")}%`),
            ilike(documents.party, `%${filter.q.replace(/[\\%_]/g, "\\$&")}%`),
          )
        : undefined,
    );
  const selectDocument = (orgId: string, id: string) =>
    db
      .select()
      .from(documents)
      .where(
        and(
          eq(documents.organizationId, orgId),
          isNull(documents.deletedAt),
          eq(documents.id, id),
        ),
      )
      .limit(1);
  return {
    async conversionOptions(orgId: string, id: string, target: string) {
      const doc = (await selectDocument(orgId, id))[0];
      if (!doc) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
      if (
        doc.status !== "approved" ||
        !(
          conversionTargets[doc.type as keyof typeof conversionTargets] ?? []
        ).includes(target as DocumentInput["type"])
      )
        throw new ApiError(409, "INVALID_CONVERSION");
      const lines = await db
        .select()
        .from(documentItems)
        .where(
          and(
            eq(documentItems.organizationId, orgId),
            eq(documentItems.documentId, id),
          ),
        )
        .orderBy(documentItems.position);
      const used = await db
        .select({
          itemId: documentLinks.sourceItemId,
          quantity: sql<string>`sum(${documentLinks.quantity})::text`,
        })
        .from(documentLinks)
        .innerJoin(documents, eq(documents.id, documentLinks.targetDocumentId))
        .where(
          and(
            eq(documentLinks.organizationId, orgId),
            eq(documentLinks.sourceDocumentId, id),
            eq(documents.type, target),
            ne(documents.status, "cancelled"),
            isNull(documents.deletedAt),
          ),
        )
        .groupBy(documentLinks.sourceItemId);
      return lines.map((line) => {
        const n =
          scaled(line.quantity, 3) -
          (["CN", "DBN", "REC", "PV"].includes(target)
            ? 0n
            : scaled(
                used.find((row) => row.itemId === line.id)?.quantity ?? "0",
                3,
              ));
        return {
          itemId: line.id,
          description: line.description,
          available: `${n / 1000n}.${String(n % 1000n).padStart(3, "0")}`,
        };
      });
    },
    async list(orgId: string, types: string[], filter: DocumentFilter) {
      if (!types.length)
        return { rows: [], total: 0, page: filter.page, pageSize: 25 };
      const condition = where(orgId, types, filter);
      const [rows, total] = await Promise.all([
        db
          .select()
          .from(documents)
          .where(condition)
          .orderBy(
            desc(
              filter.sort === "date"
                ? documents.date
                : filter.sort === "number"
                  ? documents.number
                  : filter.sort === "amount"
                    ? documents.total
                    : documents.updatedAt,
            ),
            desc(documents.id),
          )
          .limit(25)
          .offset((filter.page - 1) * 25),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(documents)
          .where(condition),
      ]);
      return { rows, total: total[0].count, page: filter.page, pageSize: 25 };
    },
    async get(orgId: string, id: string) {
      const row = (await selectDocument(orgId, id))[0];
      if (!row) return null;
      const items = await db
        .select()
        .from(documentItems)
        .where(
          and(
            eq(documentItems.organizationId, orgId),
            eq(documentItems.documentId, id),
          ),
        )
        .orderBy(documentItems.position);
      const instances = await db
        .select({
          instance: workflowInstances,
          version: workflowVersions.version,
          steps: workflowVersions.steps,
        })
        .from(workflowInstances)
        .innerJoin(
          workflowVersions,
          and(
            eq(workflowVersions.id, workflowInstances.versionId),
            eq(
              workflowVersions.organizationId,
              workflowInstances.organizationId,
            ),
          ),
        )
        .where(
          and(
            eq(workflowInstances.organizationId, orgId),
            eq(workflowInstances.documentId, id),
          ),
        )
        .orderBy(desc(workflowInstances.createdAt));
      const actions = instances.length
        ? await db
            .select({
              id: approvalActions.id,
              instanceId: approvalActions.instanceId,
              step: approvalActions.step,
              action: approvalActions.action,
              comment: approvalActions.comment,
              actorEmail: users.email,
              createdAt: approvalActions.createdAt,
            })
            .from(approvalActions)
            .innerJoin(users, eq(users.id, approvalActions.actorId))
            .where(
              and(
                eq(approvalActions.organizationId, orgId),
                inArray(
                  approvalActions.instanceId,
                  instances.map((row) => row.instance.id),
                ),
              ),
            )
            .orderBy(approvalActions.createdAt)
        : [];
      const definition = (
        await db
          .select({ steps: workflowVersions.steps })
          .from(workflowDefinitions)
          .innerJoin(
            workflowVersions,
            and(
              eq(workflowVersions.definitionId, workflowDefinitions.id),
              eq(workflowVersions.version, workflowDefinitions.currentVersion),
            ),
          )
          .where(
            and(
              eq(workflowDefinitions.organizationId, orgId),
              eq(workflowDefinitions.documentType, row.type),
              eq(workflowDefinitions.enabled, true),
            ),
          )
      )[0];
      const candidates = definition
        ? await db
            .select({
              userId: members.userId,
              roleId: members.roleId,
              email: users.email,
            })
            .from(members)
            .innerJoin(users, eq(users.id, members.userId))
            .innerJoin(
              rolePermissions,
              and(
                eq(rolePermissions.roleId, members.roleId),
                eq(rolePermissions.resource, row.type),
                eq(rolePermissions.action, "approve"),
              ),
            )
            .where(
              and(eq(members.organizationId, orgId), eq(members.active, true)),
            )
        : [];
      const readiness = definition
        ? approvalReadiness(
            definition.steps.filter(
              (step) => scaled(row.total, 2) >= scaled(step.minimum ?? "0", 2),
            ),
            candidates,
            row.createdBy,
          )
        : null;
      return {
        ...row,
        readiness,
        signatures: signaturesEnabled
          ? await db
              .select()
              .from(documentSignatures)
              .where(
                and(
                  eq(documentSignatures.organizationId, orgId),
                  eq(documentSignatures.documentId, id),
                ),
              )
          : [],
        links: await db
          .select()
          .from(documentLinks)
          .where(
            and(
              eq(documentLinks.organizationId, orgId),
              eq(documentLinks.targetDocumentId, id),
            ),
          ),
        conversions:
          conversionTargets[row.type as keyof typeof conversionTargets] ?? [],
        details: documentDetailsSchema.parse(row.details),
        items,
        history: instances.map((row) => ({
          ...row.instance,
          version: row.version,
          steps: row.steps,
          actions: actions.filter(
            (action) => action.instanceId === row.instance.id,
          ),
        })),
      };
    },
    async summary(orgId: string, types: string[], filter: DocumentFilter) {
      if (!types.length)
        return {
          total: 0,
          pending: 0,
          completed: 0,
          outstanding: "0.00",
          months: [],
          distribution: [],
        };
      const condition = where(orgId, types, filter);
      const [count, months, distribution] = await Promise.all([
        db
          .select({
            count: sql<number>`count(*)::int`,
            pending: sql<number>`count(*) filter(where ${documents.status}='pending')::int`,
            completed: sql<number>`count(*) filter(where ${documents.status} in ('approved','completed'))::int`,
            outstanding: sql<string>`coalesce(sum("documents"."net_payable" - coalesce((select sum(pa.amount) from payment_allocations pa join payment_records pr on pr.id=pa.payment_id and pr.organization_id=pa.organization_id where pa.document_id="documents"."id" and pa.organization_id="documents"."organization_id" and pr.status='active'),0) + coalesce((select sum(case when n.type='CN' then -n.net_payable else n.net_payable end) from documents n where n.organization_id="documents"."organization_id" and n.status='approved' and n.deleted_at is null and n.type in ('CN','DBN') and exists(select 1 from document_links dl where dl.target_document_id=n.id and dl.source_document_id="documents"."id" and dl.organization_id="documents"."organization_id")),0)) filter(where "documents"."type"='INV' and "documents"."status"='approved'),0)::text`,
          })
          .from(documents)
          .where(condition),
        db
          .select({
            month: sql<string>`to_char(${documents.date},'YYYY-MM')`,
            count: sql<number>`count(*)::int`,
            amount: sql<string>`sum(${documents.total})::text`,
          })
          .from(documents)
          .where(condition)
          .groupBy(sql`to_char(${documents.date},'YYYY-MM')`)
          .orderBy(sql`to_char(${documents.date},'YYYY-MM')`),
        db
          .select({ type: documents.type, count: sql<number>`count(*)::int` })
          .from(documents)
          .where(condition)
          .groupBy(documents.type),
      ]);
      return {
        total: count[0].count,
        pending: count[0].pending,
        completed: count[0].completed,
        outstanding: count[0].outstanding,
        months,
        distribution,
      };
    },
  };
}
