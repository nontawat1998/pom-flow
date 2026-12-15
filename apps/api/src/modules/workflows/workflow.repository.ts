import { documentBalance } from "../business/business.repository.js";
import { approvalStage, scaled } from "@pom/document-core";
import { and, isNull, eq, ne, inArray, desc, sql } from "drizzle-orm";
import {
  approvalNotifications,
  documentItems,
  catalogItems,
  documents,
  documentLinks,
  paymentRecords,
  paymentAllocations,
  workflowDefinitions,
  workflowVersions,
  workflowInstances,
  approvalActions,
  memberSignatures,
  documentSignatures,
  members,
  roles,
  rolePermissions,
  auditLogs,
} from "@pom/db";
import { canManageMembers } from "@pom/shared";
import {
  transitionAllowed,
  type WorkflowInput,
  type DocumentStatus,
} from "@pom/document-core";
import type { Database, Transaction } from "../../infrastructure/database.js";
import { authorizeTx, type Actor } from "../auth/auth.guards.js";
import { ApiError } from "../auth/auth.service.js";
export interface Decision {
  action: "approve" | "reject" | "return";
  comment: string;
  revision: number;
}
async function editable(
  tx: Transaction,
  actor: Actor,
  id: string,
  action: string,
  revision: number,
) {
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
      .limit(1)
  )[0];
  if (!base) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
  const authority = await authorizeTx(tx, actor, base.type, action);
  const doc = (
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
      .for("update")
  )[0];
  if (!doc) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
  if (doc.revision !== revision) throw new ApiError(409, "REVISION_CONFLICT");
  return { doc, authority };
}
export function createWorkflowRepository(
  db: Database,
  { signaturesEnabled = true }: { signaturesEnabled?: boolean } = {},
) {
  return {
    async list(organizationId: string) {
      const rows = await db
        .select({
          id: workflowDefinitions.id,
          documentType: workflowDefinitions.documentType,
          name: workflowDefinitions.name,
          enabled: workflowDefinitions.enabled,
          version: workflowVersions.version,
          steps: workflowVersions.steps,
        })
        .from(workflowDefinitions)
        .innerJoin(
          workflowVersions,
          and(
            eq(workflowVersions.definitionId, workflowDefinitions.id),
            eq(
              workflowVersions.organizationId,
              workflowDefinitions.organizationId,
            ),
            eq(workflowVersions.version, workflowDefinitions.currentVersion),
          ),
        )
        .where(eq(workflowDefinitions.organizationId, organizationId));
      return rows;
    },
    async save(actor: Actor, input: WorkflowInput) {
      return db.transaction(async (tx) => {
        const authority = await authorizeTx(tx, actor, "settings", "configure");
        if (!canManageMembers(authority.roleKey))
          throw new ApiError(403, "PERMISSION_DENIED");
        for (const step of input.steps) {
          if (step.roleId) {
            const role = await tx
              .select({ id: roles.id })
              .from(roles)
              .innerJoin(
                rolePermissions,
                and(
                  eq(rolePermissions.roleId, roles.id),
                  eq(rolePermissions.resource, input.documentType),
                  eq(rolePermissions.action, "approve"),
                ),
              )
              .where(
                and(
                  eq(roles.organizationId, actor.organizationId),
                  eq(roles.id, step.roleId),
                ),
              );
            if (!role.length) throw new ApiError(400, "INVALID_APPROVER");
          } else {
            const user = await tx
              .select({ id: members.userId })
              .from(members)
              .innerJoin(
                rolePermissions,
                and(
                  eq(rolePermissions.roleId, members.roleId),
                  eq(rolePermissions.resource, input.documentType),
                  eq(rolePermissions.action, "approve"),
                ),
              )
              .where(
                and(
                  eq(members.organizationId, actor.organizationId),
                  eq(members.userId, step.userId!),
                  eq(members.active, true),
                ),
              );
            if (!user.length) throw new ApiError(400, "INVALID_APPROVER");
          }
        }
        await tx
          .insert(workflowDefinitions)
          .values({
            organizationId: actor.organizationId,
            documentType: input.documentType,
            name: input.name,
            currentVersion: 0,
            enabled: input.enabled,
          })
          .onConflictDoNothing({
            target: [
              workflowDefinitions.organizationId,
              workflowDefinitions.documentType,
            ],
          });
        const definition = (
          await tx
            .select()
            .from(workflowDefinitions)
            .where(
              and(
                eq(workflowDefinitions.organizationId, actor.organizationId),
                eq(workflowDefinitions.documentType, input.documentType),
              ),
            )
            .for("update")
        )[0];
        const version = definition.currentVersion + 1;
        await tx.insert(workflowVersions).values({
          organizationId: actor.organizationId,
          definitionId: definition.id,
          version,
          steps: input.steps,
          createdBy: actor.userId,
        });
        await tx
          .update(workflowDefinitions)
          .set({
            currentVersion: version,
            name: input.name,
            enabled: input.enabled,
          })
          .where(eq(workflowDefinitions.id, definition.id));
        await tx.insert(auditLogs).values({
          organizationId: actor.organizationId,
          actorId: actor.userId,
          action: `workflow.version:${definition.id}:${version}`,
        });
        return { id: definition.id, version };
      });
    },
    async submit(actor: Actor, id: string, revision: number) {
      return db.transaction(async (tx) => {
        const { doc, authority } = await editable(
          tx,
          actor,
          id,
          "submit",
          revision,
        );
        if (
          doc.createdBy !== actor.userId &&
          !canManageMembers(authority.roleKey)
        )
          throw new ApiError(403, "PERMISSION_DENIED");
        if (!transitionAllowed(doc.status as DocumentStatus, "submit"))
          throw new ApiError(409, "INVALID_TRANSITION");
        const version = (
          await tx
            .select({ id: workflowVersions.id, steps: workflowVersions.steps })
            .from(workflowDefinitions)
            .innerJoin(
              workflowVersions,
              and(
                eq(workflowVersions.definitionId, workflowDefinitions.id),
                eq(
                  workflowVersions.organizationId,
                  workflowDefinitions.organizationId,
                ),
                eq(
                  workflowVersions.version,
                  workflowDefinitions.currentVersion,
                ),
              ),
            )
            .where(
              and(
                eq(workflowDefinitions.organizationId, actor.organizationId),
                eq(workflowDefinitions.documentType, doc.type),
                eq(workflowDefinitions.enabled, true),
              ),
            )
            .limit(1)
        )[0];
        if (!version) throw new ApiError(409, "WORKFLOW_REQUIRED");
        if (
          ["TAX", "WHT"].includes(doc.type) &&
          (!doc.issuer?.legalName ||
            !doc.issuer?.address ||
            !doc.issuer?.taxId ||
            !doc.partySnapshot?.taxId)
        )
          throw new ApiError(409, "TAX_PARTIES_REQUIRED");
        const stage = approvalStage(version.steps, doc.total, []);
        if (!stage.length) throw new ApiError(409, "NO_APPROVER_AVAILABLE");
        const recipients = new Set<string>();
        for (const [index, step] of version.steps.entries()) {
          if (scaled(doc.total, 2) < scaled(step.minimum ?? "0", 2)) continue;
          const eligible = await tx
            .select({ userId: members.userId })
            .from(members)
            .innerJoin(
              rolePermissions,
              and(
                eq(rolePermissions.roleId, members.roleId),
                eq(rolePermissions.resource, doc.type),
                eq(rolePermissions.action, "approve"),
              ),
            )
            .where(
              and(
                eq(members.organizationId, actor.organizationId),
                ne(members.userId, doc.createdBy),
                eq(members.active, true),
                step.userId
                  ? eq(members.userId, step.userId)
                  : eq(members.roleId, step.roleId!),
              ),
            )
            .for("share");
          if (stage.includes(index))
            for (const person of eligible) recipients.add(person.userId);
          if (!eligible.length)
            throw new ApiError(409, "NO_APPROVER_AVAILABLE");
        }
        const [instance] = await tx
          .insert(workflowInstances)
          .values({
            organizationId: actor.organizationId,
            documentId: id,
            versionId: version.id,
            step: stage[0],
          })
          .returning();
        await tx
          .insert(approvalNotifications)
          .values(
            [...recipients].map((userId) => ({
              userId,
              organizationId: actor.organizationId,
              documentId: id,
              event: "assigned",
            })),
          );
        const creatorSignature = signaturesEnabled
          ? (
              await tx
                .select()
                .from(memberSignatures)
                .where(
                  and(
                    eq(memberSignatures.organizationId, actor.organizationId),
                    eq(memberSignatures.userId, doc.createdBy),
                  ),
                )
            )[0]
          : undefined;
        if (creatorSignature)
          await tx.insert(documentSignatures).values({
            organizationId: actor.organizationId,
            documentId: id,
            instanceId: instance.id,
            userId: doc.createdBy,
            fileId: creatorSignature.fileId,
            name: creatorSignature.name,
            kind: "creator",
            step: 0,
          });

        await tx
          .update(documents)
          .set({
            status: "pending",
            revision: doc.revision + 1,
            updatedAt: new Date(),
          })
          .where(eq(documents.id, id));
        await tx.insert(auditLogs).values({
          organizationId: actor.organizationId,
          actorId: actor.userId,
          action: `document.submit:${id}`,
        });
        return {
          id,
          instanceId: instance.id,
          status: "pending",
          revision: doc.revision + 1,
        };
      });
    },
    async decide(actor: Actor, id: string, input: Decision) {
      return db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${actor.organizationId + ":financial"},0))`,
        );
        const { doc, authority } = await editable(
          tx,
          actor,
          id,
          input.action === "approve" ? "approve" : "reject",
          input.revision,
        );
        if (doc.status !== "pending")
          throw new ApiError(409, "INVALID_TRANSITION");
        if (doc.createdBy === actor.userId)
          throw new ApiError(403, "SELF_APPROVAL_DENIED");
        const instance = (
          await tx
            .select()
            .from(workflowInstances)
            .where(
              and(
                eq(workflowInstances.organizationId, actor.organizationId),
                eq(workflowInstances.documentId, id),
                eq(workflowInstances.status, "pending"),
              ),
            )
            .for("update")
        )[0];
        if (!instance) throw new ApiError(409, "INVALID_TRANSITION");
        const version = (
          await tx
            .select()
            .from(workflowVersions)
            .where(
              and(
                eq(workflowVersions.organizationId, actor.organizationId),
                eq(workflowVersions.id, instance.versionId),
              ),
            )
            .limit(1)
        )[0];
        const completed = (
          await tx
            .select({ step: approvalActions.step })
            .from(approvalActions)
            .where(eq(approvalActions.instanceId, instance.id))
        ).map((row) => row.step);
        const stage = approvalStage(version.steps, doc.total, completed);
        const index = stage.find((i) =>
          version.steps[i].userId
            ? version.steps[i].userId === actor.userId
            : version.steps[i].roleId === authority.roleId,
        );
        if (index === undefined)
          throw new ApiError(403, "NOT_ASSIGNED_APPROVER");
        await tx.insert(approvalActions).values({
          organizationId: actor.organizationId,
          instanceId: instance.id,
          step: index,
          actorId: actor.userId,
          action: input.action,
          comment: input.comment,
        });
        if (signaturesEnabled && input.action === "approve") {
          const signature = (
            await tx
              .select()
              .from(memberSignatures)
              .where(
                and(
                  eq(memberSignatures.organizationId, actor.organizationId),
                  eq(memberSignatures.userId, actor.userId),
                ),
              )
          )[0];
          if (signature)
            await tx.insert(documentSignatures).values({
              organizationId: actor.organizationId,
              documentId: id,
              instanceId: instance.id,
              userId: actor.userId,
              fileId: signature.fileId,
              name: signature.name,
              kind: "approver",
              step: index,
            });
        }
        const next = approvalStage(version.steps, doc.total, [
          ...completed,
          index,
        ]);
        const final = input.action === "approve" && !next.length;
        if (
          input.action === "approve" &&
          next.length &&
          !stage.includes(next[0])
        ) {
          const candidates = await tx
            .select({ userId: members.userId, roleId: members.roleId })
            .from(members)
            .innerJoin(
              rolePermissions,
              and(
                eq(rolePermissions.roleId, members.roleId),
                eq(rolePermissions.resource, doc.type),
                eq(rolePermissions.action, "approve"),
              ),
            )
            .where(
              and(
                eq(members.organizationId, actor.organizationId),
                eq(members.active, true),
                ne(members.userId, doc.createdBy),
              ),
            );
          const recipients = candidates.filter((person) =>
            next.some(
              (i) =>
                version.steps[i].userId === person.userId ||
                version.steps[i].roleId === person.roleId,
            ),
          );
          if (recipients.length)
            await tx
              .insert(approvalNotifications)
              .values(
                recipients.map((person) => ({
                  userId: person.userId,
                  documentId: id,
                  organizationId: actor.organizationId,
                  event: "assigned",
                })),
              );
        }
        if (final || input.action !== "approve")
          await tx
            .insert(approvalNotifications)
            .values({
              userId: doc.createdBy,
              organizationId: actor.organizationId,
              documentId: id,
              event: input.action,
            });
        if (final && ["GRN", "DN"].includes(doc.type)) {
          await tx.execute(sql`insert into stock_movements (organization_id,document_id,item_id,product_id,unit,quantity)
            select i.organization_id,i.document_id,i.id,i.product_id,i.unit, i.quantity * ${doc.type === "GRN" ? 1 : -1}::int
            from ${documentItems} i join ${catalogItems} c on c.organization_id=i.organization_id and c.id=i.product_id
            where i.document_id=${id} and i.organization_id=${actor.organizationId} and c.kind='product'`);
        }
        if (final && ["REC", "PV"].includes(doc.type)) {
          if (!doc.paymentRecordId || !doc.sourceDocumentId)
            throw new ApiError(409, "PAYMENT_DOCUMENT_REQUIRED");
          const payment = (
            await tx
              .select()
              .from(paymentRecords)
              .where(
                and(
                  eq(paymentRecords.organizationId, actor.organizationId),
                  eq(paymentRecords.id, doc.paymentRecordId),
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
                  eq(paymentAllocations.organizationId, actor.organizationId),
                  eq(paymentAllocations.paymentId, doc.paymentRecordId),
                  eq(paymentAllocations.documentId, doc.sourceDocumentId),
                ),
              )
          )[0];
          if (
            !payment ||
            payment.status !== "active" ||
            !allocation ||
            scaled(doc.netPayable, 2) !== scaled(allocation.amount, 2)
          )
            throw new ApiError(409, "PAYMENT_DOCUMENT_REQUIRED");
        }
        if (final && doc.type === "CN") {
          const links = await tx
            .selectDistinct({ id: documentLinks.sourceDocumentId })
            .from(documentLinks)
            .where(
              and(
                eq(documentLinks.organizationId, actor.organizationId),
                eq(documentLinks.targetDocumentId, id),
              ),
            );
          if (links.length !== 1)
            throw new ApiError(409, "SOURCE_DOCUMENT_REQUIRED");
          await tx
            .select()
            .from(documents)
            .where(
              and(
                eq(documents.organizationId, actor.organizationId),
                eq(documents.id, links[0].id),
              ),
            )
            .for("update");
          const balance = await documentBalance(
            tx,
            actor.organizationId,
            links[0].id,
          );
          if (scaled(doc.netPayable, 2) > scaled(balance.remaining, 2))
            throw new ApiError(409, "CREDIT_EXCEEDS_BALANCE");
        }
        const status =
          input.action === "reject"
            ? "rejected"
            : input.action === "return"
              ? "draft"
              : final
                ? "approved"
                : "pending";
        await tx
          .update(workflowInstances)
          .set({
            step:
              input.action === "approve"
                ? (next[0] ?? version.steps.length)
                : index,
            status:
              input.action === "return"
                ? "returned"
                : input.action === "reject"
                  ? "rejected"
                  : final
                    ? "approved"
                    : "pending",
          })
          .where(eq(workflowInstances.id, instance.id));
        await tx
          .update(documents)
          .set({ status, revision: doc.revision + 1, updatedAt: new Date() })
          .where(eq(documents.id, id));
        await tx.insert(auditLogs).values({
          organizationId: actor.organizationId,
          actorId: actor.userId,
          action: `document.${input.action}:${id}`,
        });
        return { id, status, revision: doc.revision + 1 };
      });
    },
    async withdraw(actor: Actor, id: string, revision: number) {
      return db.transaction(async (tx) => {
        const { doc, authority } = await editable(
          tx,
          actor,
          id,
          "submit",
          revision,
        );
        if (
          doc.createdBy !== actor.userId &&
          !canManageMembers(authority.roleKey)
        )
          throw new ApiError(403, "PERMISSION_DENIED");
        if (!["pending", "rejected"].includes(doc.status))
          throw new ApiError(409, "INVALID_TRANSITION");
        await tx
          .update(workflowInstances)
          .set({ status: "cancelled" })
          .where(
            and(
              eq(workflowInstances.organizationId, actor.organizationId),
              eq(workflowInstances.documentId, id),
              eq(workflowInstances.status, "pending"),
            ),
          );
        await tx
          .update(documents)
          .set({
            status: "draft",
            revision: doc.revision + 1,
            updatedAt: new Date(),
          })
          .where(eq(documents.id, id));
        await tx.insert(auditLogs).values({
          organizationId: actor.organizationId,
          actorId: actor.userId,
          action: `document.withdraw:${id}`,
        });
        return { id, status: "draft", revision: doc.revision + 1 };
      });
    },
    async cancel(actor: Actor, id: string, revision: number) {
      return db.transaction(async (tx) => {
        const { doc, authority } = await editable(
          tx,
          actor,
          id,
          "cancel",
          revision,
        );
        if (
          doc.createdBy !== actor.userId &&
          !canManageMembers(authority.roleKey)
        )
          throw new ApiError(403, "PERMISSION_DENIED");
        if (!transitionAllowed(doc.status as DocumentStatus, "cancel"))
          throw new ApiError(409, "INVALID_TRANSITION");
        await tx
          .update(workflowInstances)
          .set({ status: "cancelled" })
          .where(
            and(
              eq(workflowInstances.organizationId, actor.organizationId),
              eq(workflowInstances.documentId, id),
              eq(workflowInstances.status, "pending"),
            ),
          );
        await tx
          .update(documents)
          .set({
            status: "cancelled",
            revision: doc.revision + 1,
            updatedAt: new Date(),
          })
          .where(eq(documents.id, id));
        await tx.insert(auditLogs).values({
          organizationId: actor.organizationId,
          actorId: actor.userId,
          action: `document.cancel:${id}`,
        });
        return { id, status: "cancelled", revision: doc.revision + 1 };
      });
    },
    async inbox(actor: Actor, roleId: string, types: string[], page: number) {
      if (!types.length) return { rows: [], total: 0, page, pageSize: 25 };
      const condition = and(
        eq(documents.organizationId, actor.organizationId),
        inArray(documents.type, types),
        eq(documents.status, "pending"),
        ne(documents.createdBy, actor.userId),
        eq(workflowInstances.status, "pending"),
        sql`exists (select 1 from jsonb_array_elements(${workflowVersions.steps}) with ordinality as s(rule,n)
          where s.n-1 >= ${workflowInstances.step} and coalesce((s.rule->>'minimum')::numeric,0)<=${documents.total}
          and (s.rule->>'roleId'=${roleId} or s.rule->>'userId'=${actor.userId})
          and not exists(select 1 from jsonb_array_elements(${workflowVersions.steps}) with ordinality as b(rule,n)
             where b.n-1 > ${workflowInstances.step} and b.n<=s.n and not coalesce((b.rule->>'parallel')::boolean,false))
          and not exists(select 1 from approval_actions a where a.instance_id=${workflowInstances.id} and a.step=s.n-1))`,
      );
      const base = () =>
        db
          .select({ document: documents })
          .from(documents)
          .innerJoin(
            workflowInstances,
            and(
              eq(workflowInstances.documentId, documents.id),
              eq(workflowInstances.organizationId, documents.organizationId),
            ),
          )
          .innerJoin(
            workflowVersions,
            and(
              eq(workflowVersions.id, workflowInstances.versionId),
              eq(
                workflowVersions.organizationId,
                workflowInstances.organizationId,
              ),
            ),
          );
      const rows = await base()
        .where(condition)
        .orderBy(desc(documents.updatedAt))
        .limit(25)
        .offset((page - 1) * 25);
      const total = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(documents)
        .innerJoin(
          workflowInstances,
          and(
            eq(workflowInstances.documentId, documents.id),
            eq(workflowInstances.organizationId, documents.organizationId),
          ),
        )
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
        .where(condition);
      return {
        rows: rows.map((row) => row.document),
        total: total[0].count,
        page,
        pageSize: 25,
      };
    },
  };
}
export type WorkflowRepository = ReturnType<typeof createWorkflowRepository>;
