import { and, eq, ne, isNull, sql, desc, inArray } from "drizzle-orm";
import { createHash } from "node:crypto";
import {
  documents,
  documentLinks,
  paymentRecords,
  paymentAllocations,
  workflowInstances,
} from "@pom/db";
import { scaled, decimal } from "@pom/document-core";
import type { Database, Transaction } from "../../infrastructure/database.js";
import { authorizeTx, type Actor } from "../auth/auth.guards.js";
import { ApiError } from "../auth/auth.service.js";
import { audit } from "./business.audit.js";
export interface PaymentInput {
  direction: "in" | "out";
  date: string;
  amount: string;
  method: string;
  reference: string;
  remarks: string;
  allocations: { documentId: string; amount: string }[];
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
export function paymentRepository(db: Database) {
  return {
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
  };
}
