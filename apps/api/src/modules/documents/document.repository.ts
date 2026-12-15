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
  gt,
} from "drizzle-orm";
import { createHash, randomUUID } from "node:crypto";
import {
  documents,
  documentSignatures,
  organizations,
  parties,
  catalogItems,
  organizationDocumentSettings,
  documentLinks,
  paymentRecords,
  paymentAllocations,
  documentItems,
  stockMovements,
  documentSequences,
  sessions,
  members,
  rolePermissions,
  organizationFeatures,
  auditLogs,
  workflowInstances,
  workflowDefinitions,
  workflowVersions,
  approvalActions,
  users,
  type createDatabase,
} from "@pom/db";
import {
  approvalReadiness,
  conversionTargets,
  validateDocumentDetails,
  documentDetailsSchema,
  documentPartyKind,
  partyProfileSchema,
  organizationDocumentSettingsSchema,
  scaled,
  decimal,
  calculateDocument,
  type DocumentInput,
} from "@pom/document-core";
import type { TenantContext } from "../auth/auth.types.js";
import { authorizeTx, type Actor } from "../auth/auth.guards.js";
import { documentBalance } from "../business/business.repository.js";
import { canManageMembers } from "@pom/shared";
import { ApiError } from "../auth/auth.service.js";
type Database = ReturnType<typeof createDatabase>["db"];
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
async function nextDocumentNumber(
  tx: Parameters<Parameters<Database["transaction"]>[0]>[0],
  orgId: string,
  type: string,
  date: string,
  settings: ReturnType<typeof organizationDocumentSettingsSchema.parse>,
) {
  const numbering = settings.numbering.find((n) => n.type === type);
  const year = Number(date.slice(0, 4));
  // A series without a printed year must not restart at each calendar year.
  const sequenceYear = numbering?.includeYear === false ? 0 : year;
  const [sequence] = await tx
    .insert(documentSequences)
    .values({
      organizationId: orgId,
      type: type,
      year: sequenceYear,
      value: 1,
    })
    .onConflictDoUpdate({
      target: [
        documentSequences.organizationId,
        documentSequences.type,
        documentSequences.year,
      ],
      set: { value: sql`${documentSequences.value}+1` },
    })
    .returning();
  return `${numbering?.prefix ?? type}${numbering?.includeYear === false ? "" : "-" + year}-${String(sequence.value).padStart(numbering?.padding ?? 6, "0")}`;
}
async function resolveMaster(
  tx: Parameters<Parameters<Database["transaction"]>[0]>[0],
  orgId: string,
  input: DocumentInput,
): Promise<DocumentInput> {
  let resolved = { ...input };
  if (input.partyId) {
    const party = (
      await tx
        .select()
        .from(parties)
        .where(
          and(
            eq(parties.organizationId, orgId),
            eq(parties.id, input.partyId),
            eq(parties.active, true),
          ),
        )
        .for("share")
    )[0];
    if (!party) throw new ApiError(400, "PARTY_NOT_AVAILABLE");
    const requiredKind = documentPartyKind(input.type);
    if (requiredKind && party.kind !== "both" && party.kind !== requiredKind)
      throw new ApiError(400, "PARTY_KIND_MISMATCH");
    resolved = { ...resolved, party: party.name, partySnapshot: party.profile };
  } else
    resolved.partySnapshot =
      input.partySnapshot ??
      partyProfileSchema.parse({ legalName: input.party });
  resolved.items = await Promise.all(
    input.items.map(async (item) => {
      if (!item.productId) return item;
      const product = (
        await tx
          .select()
          .from(catalogItems)
          .where(
            and(
              eq(catalogItems.organizationId, orgId),
              eq(catalogItems.id, item.productId),
              eq(catalogItems.active, true),
            ),
          )
          .for("share")
      )[0];
      if (!product) throw new ApiError(400, "PRODUCT_NOT_AVAILABLE");
      return { ...item, sku: product.sku, unit: item.unit || product.unit };
    }),
  );
  return resolved;
}
export function createDocumentRepository(
  db: Database,
  { signaturesEnabled = true }: { signaturesEnabled?: boolean } = {},
) {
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
    async remove(actor: Actor, id: string, revision: number) {
      return db.transaction(async (tx) => {
        const base = (
          await tx
            .select()
            .from(documents)
            .where(
              and(
                eq(documents.organizationId, actor.organizationId),
                eq(documents.id, id),
                isNull(documents.deletedAt),
              ),
            )
        )[0];
        if (!base) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
        const authority = await authorizeTx(tx, actor, base.type, "delete");
        const doc = (
          await tx
            .select()
            .from(documents)
            .where(eq(documents.id, id))
            .for("update")
        )[0];
        if (doc.deletedAt) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
        if (doc.revision !== revision)
          throw new ApiError(409, "REVISION_CONFLICT");
        if (doc.voidReason || !["draft", "cancelled"].includes(doc.status))
          throw new ApiError(409, "INVALID_TRANSITION");
        if (
          doc.createdBy !== actor.userId &&
          !canManageMembers(authority.roleKey)
        )
          throw new ApiError(403, "PERMISSION_DENIED");
        await tx
          .update(documents)
          .set({
            deletedAt: new Date(),
            revision: doc.revision + 1,
            updatedAt: new Date(),
          })
          .where(eq(documents.id, id));
        await tx.insert(auditLogs).values({
          organizationId: actor.organizationId,
          actorId: actor.userId,
          action: `document.delete:${id}`,
        });
      });
    },
    async voidApproved(
      actor: Actor,
      id: string,
      revision: number,
      reason: string,
      replace: boolean,
    ) {
      return db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${actor.organizationId + ":financial"},0))`,
        );
        const [doc] = await tx
          .select()
          .from(documents)
          .where(
            and(
              eq(documents.organizationId, actor.organizationId),
              eq(documents.id, id),
              isNull(documents.deletedAt),
            ),
          )
          .for("update");
        if (!doc) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
        const authority = await authorizeTx(tx, actor, doc.type, "cancel");
        if (!canManageMembers(authority.roleKey))
          throw new ApiError(403, "PERMISSION_DENIED");
        if (doc.status !== "approved" || doc.revision !== revision)
          throw new ApiError(409, "REVISION_CONFLICT");
        if (replace) await authorizeTx(tx, actor, doc.type, "create");
        const [dependent] = await tx
          .select({ id: documents.id })
          .from(documents)
          .where(
            and(
              eq(documents.organizationId, actor.organizationId),
              eq(documents.sourceDocumentId, id),
              ne(documents.status, "cancelled"),
              isNull(documents.deletedAt),
            ),
          )
          .limit(1);
        const [paid] = await tx
          .select({ id: paymentRecords.id })
          .from(paymentAllocations)
          .innerJoin(
            paymentRecords,
            eq(paymentRecords.id, paymentAllocations.paymentId),
          )
          .where(
            and(
              eq(paymentAllocations.organizationId, actor.organizationId),
              eq(paymentAllocations.documentId, id),
              eq(paymentRecords.status, "active"),
            ),
          )
          .limit(1);
        if (dependent || paid) throw new ApiError(409, "VOID_HAS_DEPENDENCIES");
        if (doc.type === "DBN" && doc.sourceDocumentId) {
          const balance = await documentBalance(
            tx,
            actor.organizationId,
            doc.sourceDocumentId,
          );
          if (scaled(balance.remaining, 2) < scaled(doc.netPayable, 2))
            throw new ApiError(409, "VOID_HAS_DEPENDENCIES");
        }
        await tx
          .update(documents)
          .set({
            status: "cancelled",
            voidReason: reason,
            updatedAt: new Date(),
            revision: revision + 1,
          })
          .where(eq(documents.id, id));
        await tx.execute(sql`insert into stock_movements(organization_id,document_id,item_id,product_id,unit,quantity,reversal)
          select organization_id,document_id,item_id,product_id,unit,-quantity,true from ${stockMovements} where organization_id=${actor.organizationId} and document_id=${id} and not reversal`);
        let replacementId: string | null = null;
        if (replace) {
          const settings = (
            await tx
              .select()
              .from(organizationDocumentSettings)
              .where(
                eq(
                  organizationDocumentSettings.organizationId,
                  actor.organizationId,
                ),
              )
          )[0];
          const number = await nextDocumentNumber(
            tx,
            actor.organizationId,
            doc.type,
            doc.date,
            organizationDocumentSettingsSchema.parse(settings?.settings ?? {}),
          );
          const [copy] = await tx
            .insert(documents)
            .values({
              ...doc,
              id: undefined,
              number,
              createdBy: actor.userId,
              replacesId: id,
              status: "draft",
              revision: 1,
              createdAt: new Date(),
              updatedAt: new Date(),
              idempotencyKey: randomUUID(),
              requestHash: "replacement:" + id,
            })
            .returning({ id: documents.id });
          replacementId = copy.id;
          const items = await tx
            .select()
            .from(documentItems)
            .where(eq(documentItems.documentId, id));
          await tx
            .insert(documentItems)
            .values(
              items.map((item) => ({
                ...item,
                id: undefined,
                documentId: copy.id,
              })),
            );
          const links = await tx
            .select()
            .from(documentLinks)
            .where(eq(documentLinks.targetDocumentId, id));
          if (links.length)
            await tx
              .insert(documentLinks)
              .values(
                links.map((link) => ({
                  ...link,
                  id: undefined,
                  targetDocumentId: copy.id,
                })),
              );
        }
        await tx
          .insert(auditLogs)
          .values({
            organizationId: actor.organizationId,
            actorId: actor.userId,
            action: ["document.void", id, replacementId ?? "", reason].join(
              ":",
            ),
          });
        return { replacementId };
      });
    },
    async update(
      actor: Actor,
      id: string,
      input: DocumentInput,
      revision: number,
    ) {
      validateDocumentDetails(input);
      return db.transaction(async (tx) => {
        const base = (
          await tx
            .select()
            .from(documents)
            .where(
              and(
                eq(documents.organizationId, actor.organizationId),
                eq(documents.id, id),
              ),
            )
            .limit(1)
        )[0];
        if (!base) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
        const authority = await authorizeTx(tx, actor, base.type, "edit");
        const doc = (
          await tx
            .select()
            .from(documents)
            .where(
              and(
                eq(documents.organizationId, actor.organizationId),
                eq(documents.id, id),
              ),
            )
            .for("update")
        )[0];
        if (doc.deletedAt) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
        if (doc.status !== "draft")
          throw new ApiError(409, "INVALID_TRANSITION");
        if (doc.revision !== revision)
          throw new ApiError(409, "REVISION_CONFLICT");
        if (
          doc.createdBy !== actor.userId &&
          !canManageMembers(authority.roleKey)
        )
          throw new ApiError(403, "PERMISSION_DENIED");
        if (input.type !== doc.type)
          throw new ApiError(400, "DOCUMENT_TYPE_IMMUTABLE");
        const links = await tx
          .select()
          .from(documentLinks)
          .where(
            and(
              eq(documentLinks.organizationId, actor.organizationId),
              eq(documentLinks.targetDocumentId, id),
            ),
          );
        if (links.length) {
          const old = await tx
            .select()
            .from(documentItems)
            .where(eq(documentItems.documentId, id))
            .orderBy(documentItems.position);
          const note = ["CN", "DBN"].includes(doc.type);
          if (
            input.party !== doc.party ||
            input.partyId !== doc.partyId ||
            input.items.length !== old.length ||
            input.items.some(
              (line, i) =>
                scaled(line.quantity, 3) !== scaled(old[i].quantity, 3) ||
                (!note &&
                  (line.description !== old[i].description ||
                    scaled(line.unitPrice, 2) !== scaled(old[i].unitPrice, 2) ||
                    scaled(line.discount, 2) !== scaled(old[i].discount, 2))),
            )
          )
            throw new ApiError(409, "CONVERTED_ITEMS_LOCKED");
          if (doc.type === "CN")
            for (const link of links) {
              const source = (
                await tx
                  .select()
                  .from(documentItems)
                  .where(
                    and(
                      eq(documentItems.organizationId, actor.organizationId),
                      eq(documentItems.id, link.sourceItemId),
                    ),
                  )
              )[0];
              if (
                scaled(input.items[link.position].unitPrice, 2) >
                scaled(source.unitPrice, 2)
              )
                throw new ApiError(400, "NOTE_ADJUSTMENT_INVALID");
            }
          input = {
            ...input,
            partySnapshot: doc.partySnapshot ?? undefined,
            items: input.items.map((line, i) => ({
              ...line,
              productId: old[i].productId,
              sku: old[i].sku,
              unit: old[i].unit,
            })),
            details: {
              ...input.details,
              paymentId: doc.paymentRecordId ?? undefined,
            },
          };
        } else {
          const oldItems = await tx
            .select()
            .from(documentItems)
            .where(eq(documentItems.documentId, id))
            .orderBy(documentItems.position);
          const changed = input.items.map((line, i) =>
            line.productId && line.productId === oldItems[i]?.productId
              ? { ...line, productId: null }
              : line,
          );
          const unchangedParty =
            !!input.partyId && input.partyId === doc.partyId;
          const resolved = await resolveMaster(tx, actor.organizationId, {
            ...input,
            party: unchangedParty ? doc.party : input.party,
            partyId: unchangedParty ? null : input.partyId,
            partySnapshot: unchangedParty
              ? (doc.partySnapshot ?? undefined)
              : input.partySnapshot,
            items: changed,
          });
          input = {
            ...resolved,
            partyId: input.partyId,
            items: resolved.items.map((line, i) => ({
              ...line,
              productId: input.items[i].productId,
            })),
          };
        }
        if (links.length && ["CN", "DBN", "TAX"].includes(doc.type)) {
          const previous = documentDetailsSchema.parse(doc.details);
          input = {
            ...input,
            taxRate: doc.taxRate,
            details: {
              ...input.details,
              taxMode: previous.taxMode,
              withholdingRate: previous.withholdingRate,
            },
          };
        }
        if (doc.paymentRecordId)
          input = {
            ...input,
            taxRate: "0",
            details: {
              ...input.details,
              taxMode: "none",
              withholdingRate: "0",
              paymentId: doc.paymentRecordId,
            },
          };
        const refreshedIssuer = input.refreshIssuer
          ? (
              await tx
                .select({ profile: organizations.profile })
                .from(organizations)
                .where(eq(organizations.id, actor.organizationId))
            )[0]?.profile
          : doc.issuer;
        const refreshedSettings = input.refreshIssuer
          ? (
              await tx
                .select()
                .from(organizationDocumentSettings)
                .where(
                  eq(
                    organizationDocumentSettings.organizationId,
                    actor.organizationId,
                  ),
                )
            )[0]?.settings
          : doc.settingsSnapshot;
        const calculated = calculateDocument(input);

        const [updated] = await tx
          .update(documents)
          .set({
            date: input.date,
            issuer: refreshedIssuer ?? null,
            settingsSnapshot: refreshedSettings ?? null,
            details: input.details,
            partyId: input.partyId ?? null,
            partySnapshot: input.partySnapshot,
            withholding: calculated.withholding,
            netPayable: calculated.netPayable,
            party: input.party,
            reference: input.reference,
            remarks: input.remarks,
            taxRate: input.taxRate,
            outputLocale: input.outputLocale,
            subtotal: calculated.subtotal,
            tax: calculated.tax,
            total: calculated.total,
            revision: doc.revision + 1,
            updatedAt: new Date(),
          })
          .where(eq(documents.id, id))
          .returning();
        await tx
          .delete(documentItems)
          .where(
            and(
              eq(documentItems.organizationId, actor.organizationId),
              eq(documentItems.documentId, id),
            ),
          );
        await tx.insert(documentItems).values(
          calculated.items.map((item, position) => ({
            ...item,
            position,
            organizationId: actor.organizationId,
            documentId: id,
          })),
        );
        await tx.insert(auditLogs).values({
          organizationId: actor.organizationId,
          actorId: actor.userId,
          action: `document.edit:${id}`,
        });
        return updated;
      });
    },
    async create(
      tenant: TenantContext,
      userId: string,
      sessionHash: string,
      input: DocumentInput,
      key: string,
    ) {
      validateDocumentDetails(input);
      let calculated = calculateDocument(input);
      const requestHash = createHash("sha256")
        .update(JSON.stringify(input))
        .digest("hex");
      return db.transaction(async (tx) => {
        if (input.source && ["CN", "DBN", "REC", "PV"].includes(input.type))
          await tx.execute(
            sql`select pg_advisory_xact_lock(hashtextextended(${tenant.organizationId + ":financial"},0))`,
          );
        const session = await tx
          .select()
          .from(sessions)
          .where(
            and(
              eq(sessions.tokenHash, sessionHash),
              eq(sessions.userId, userId),
              gt(sessions.expiresAt, new Date()),
            ),
          )
          .for("share");
        if (!session.length) throw new ApiError(401, "AUTHENTICATION_REQUIRED");
        const membership = await tx
          .select()
          .from(members)
          .where(
            and(
              eq(members.organizationId, tenant.organizationId),
              eq(members.userId, userId),
              eq(members.active, true),
            ),
          )
          .for("share");
        if (!membership.length)
          throw new ApiError(403, "ORGANIZATION_ACCESS_DENIED");
        const grants = await tx
          .select()
          .from(rolePermissions)
          .where(
            and(
              eq(rolePermissions.roleId, membership[0].roleId),
              eq(rolePermissions.resource, input.type),
              eq(rolePermissions.action, "create"),
            ),
          )
          .for("share");
        const enabled = await tx
          .select()
          .from(organizationFeatures)
          .where(
            and(
              eq(organizationFeatures.organizationId, tenant.organizationId),
              eq(organizationFeatures.resource, input.type),
              eq(organizationFeatures.enabled, true),
            ),
          )
          .for("share");
        if (!grants.length || !enabled.length)
          throw new ApiError(403, "PERMISSION_DENIED");
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${tenant.organizationId + ":" + userId + ":" + key},0))`,
        );
        const existing = await tx
          .select()
          .from(documents)
          .where(
            and(
              eq(documents.organizationId, tenant.organizationId),
              eq(documents.createdBy, userId),
              eq(documents.idempotencyKey, key),
            ),
          )
          .limit(1);
        if (existing[0]) {
          if (existing[0].deletedAt)
            throw new ApiError(409, "DOCUMENT_DELETED");
          if (existing[0].requestHash !== requestHash)
            throw new ApiError(409, "IDEMPOTENCY_CONFLICT");
          return { document: existing[0], replayed: true };
        }
        const sourceInput = input.source;
        if (sourceInput) {
          const source = (
            await tx
              .select()
              .from(documents)
              .where(
                and(
                  eq(documents.organizationId, tenant.organizationId),
                  eq(documents.id, sourceInput.documentId),
                  isNull(documents.deletedAt),
                ),
              )
              .for("update")
          )[0];
          if (!source) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
          await authorizeTx(
            tx,
            { organizationId: tenant.organizationId, userId, sessionHash },
            source.type,
            "view",
          );
          if (
            source.status !== "approved" ||
            !(
              conversionTargets[
                source.type as keyof typeof conversionTargets
              ] ?? []
            ).includes(input.type)
          )
            throw new ApiError(409, "INVALID_CONVERSION");
          if (source.revision !== sourceInput.revision)
            throw new ApiError(409, "REVISION_CONFLICT");
          if (
            new Set(sourceInput.selection.map((line) => line.itemId)).size !==
            sourceInput.selection.length
          )
            throw new ApiError(400, "INVALID_CONVERSION");
          const sourceItems = await tx
            .select()
            .from(documentItems)
            .where(
              and(
                eq(documentItems.organizationId, tenant.organizationId),
                eq(documentItems.documentId, source.id),
              ),
            );
          const converted: DocumentInput["items"] = [];
          if (["REC", "PV"].includes(input.type)) {
            await authorizeTx(
              tx,
              { organizationId: tenant.organizationId, userId, sessionHash },
              "payments",
              "view",
            );
            if (
              !input.details.paymentId ||
              source.type !== (input.type === "REC" ? "INV" : "BILL")
            )
              throw new ApiError(400, "PAYMENT_DOCUMENT_REQUIRED");
            const payment = (
              await tx
                .select()
                .from(paymentRecords)
                .where(
                  and(
                    eq(paymentRecords.organizationId, tenant.organizationId),
                    eq(paymentRecords.id, input.details.paymentId),
                  ),
                )
                .for("share")
            )[0];
            const allocation = (
              await tx
                .select()
                .from(paymentAllocations)
                .where(
                  and(
                    eq(
                      paymentAllocations.organizationId,
                      tenant.organizationId,
                    ),
                    eq(paymentAllocations.paymentId, input.details.paymentId),
                    eq(paymentAllocations.documentId, source.id),
                  ),
                )
            )[0];
            if (
              !payment ||
              payment.status !== "active" ||
              payment.direction !== (input.type === "REC" ? "in" : "out") ||
              !allocation
            )
              throw new ApiError(409, "PAYMENT_DOCUMENT_REQUIRED");
            if (input.date < payment.date)
              throw new ApiError(400, "DATE_BEFORE_PAYMENT");
            if (
              sourceInput.selection.length !== 1 ||
              !sourceItems.some(
                (item) =>
                  item.id === sourceInput.selection[0].itemId &&
                  scaled(sourceInput.selection[0].quantity, 3) > 0n &&
                  scaled(sourceInput.selection[0].quantity, 3) <=
                    scaled(item.quantity, 3),
              )
            )
              throw new ApiError(400, "INVALID_CONVERSION");
            converted.push({
              description: source.number + " · " + source.party,
              quantity: "1",
              unitPrice: allocation.amount,
              discount: "0",
              sku: "",
              unit: "THB",
            });
            input = {
              ...input,
              taxRate: "0",
              details: {
                ...input.details,
                taxMode: "none",
                withholdingRate: "0",
              },
            };
          } else
            for (const [
              position,
              selection,
            ] of sourceInput.selection.entries()) {
              const item = sourceItems.find(
                (row) => row.id === selection.itemId,
              );
              if (!item || scaled(selection.quantity, 3) <= 0n)
                throw new ApiError(400, "INVALID_CONVERSION");
              const used = (
                await tx
                  .select({
                    quantity: sql<string>`coalesce(sum(${documentLinks.quantity}),0)::text`,
                  })
                  .from(documentLinks)
                  .innerJoin(
                    documents,
                    eq(documents.id, documentLinks.targetDocumentId),
                  )
                  .where(
                    and(
                      eq(documentLinks.organizationId, tenant.organizationId),
                      eq(documentLinks.sourceItemId, item.id),
                      eq(documents.type, input.type),
                      ne(documents.status, "cancelled"),
                      isNull(documents.deletedAt),
                    ),
                  )
              )[0].quantity;
              if (
                (["CN", "DBN"].includes(input.type) ? 0n : scaled(used, 3)) +
                  scaled(selection.quantity, 3) >
                scaled(item.quantity, 3)
              )
                throw new ApiError(409, "CONVERSION_EXCEEDS_QUANTITY");
              const discount =
                (scaled(item.discount, 2) * scaled(selection.quantity, 3) +
                  scaled(item.quantity, 3) / 2n) /
                scaled(item.quantity, 3);
              const adjustment = ["CN", "DBN"].includes(input.type)
                ? input.items[position]
                : null;
              if (
                input.type === "CN" &&
                adjustment &&
                scaled(adjustment.unitPrice, 2) > scaled(item.unitPrice, 2)
              )
                throw new ApiError(400, "NOTE_ADJUSTMENT_INVALID");
              converted.push({
                productId: item.productId,
                sku: item.sku,
                unit: item.unit,
                description: adjustment?.description ?? item.description,
                quantity: selection.quantity,
                unitPrice: adjustment?.unitPrice ?? item.unitPrice,
                discount: adjustment?.discount ?? decimal(discount),
              });
            }
          if (["CN", "DBN", "TAX"].includes(input.type)) {
            const sourceDetails = documentDetailsSchema.parse(source.details);
            input = {
              ...input,
              taxRate: source.taxRate,
              details: {
                ...input.details,
                taxMode: sourceDetails.taxMode,
                withholdingRate: sourceDetails.withholdingRate,
              },
            };
          }
          input = {
            ...input,
            party: source.party,
            partyId: source.partyId,
            partySnapshot: source.partySnapshot ?? undefined,
            items: converted,
          };
        } else {
          if (["CN", "DBN", "REC", "PV"].includes(input.type))
            throw new ApiError(400, "SOURCE_DOCUMENT_REQUIRED");
          input = await resolveMaster(tx, tenant.organizationId, input);
        }
        calculated = calculateDocument(input);
        const configRow = (
          await tx
            .select()
            .from(organizationDocumentSettings)
            .where(
              eq(
                organizationDocumentSettings.organizationId,
                tenant.organizationId,
              ),
            )
        )[0];
        const settings = organizationDocumentSettingsSchema.parse(
          configRow?.settings ?? {},
        );

        const issuer =
          (
            await tx
              .select({ profile: organizations.profile })
              .from(organizations)
              .where(eq(organizations.id, tenant.organizationId))
          )[0]?.profile ?? null;
        const number = await nextDocumentNumber(
          tx,
          tenant.organizationId,
          input.type,
          input.date,
          settings,
        );
        const [document] = await tx
          .insert(documents)
          .values({
            organizationId: tenant.organizationId,
            sourceDocumentId: sourceInput?.documentId ?? null,
            paymentRecordId: ["REC", "PV"].includes(input.type)
              ? input.details.paymentId
              : null,
            issuer,
            settingsSnapshot: settings,
            details: input.details,
            partyId: input.partyId ?? null,
            partySnapshot: input.partySnapshot,
            withholding: calculated.withholding,
            netPayable: calculated.netPayable,
            type: input.type,
            number,
            date: input.date,
            party: input.party,
            reference: input.reference,
            remarks: input.remarks,
            outputLocale: input.outputLocale,
            taxRate: input.taxRate,
            subtotal: calculated.subtotal,
            tax: calculated.tax,
            total: calculated.total,
            createdBy: userId,
            idempotencyKey: key,
            requestHash,
          })
          .returning();
        await tx.insert(documentItems).values(
          calculated.items.map((item, position) => ({
            ...item,
            position,
            organizationId: tenant.organizationId,
            documentId: document.id,
          })),
        );
        if (sourceInput)
          await tx.insert(documentLinks).values(
            sourceInput.selection.map((line, position) => ({
              position,
              organizationId: tenant.organizationId,
              sourceDocumentId: sourceInput.documentId,
              targetDocumentId: document.id,
              sourceItemId: line.itemId,
              quantity: line.quantity,
            })),
          );
        await tx.insert(auditLogs).values({
          organizationId: tenant.organizationId,
          actorId: userId,
          action: "document.create:" + document.id,
        });
        return { document, replayed: false };
      });
    },
  };
}
export type DocumentRepository = ReturnType<typeof createDocumentRepository>;
