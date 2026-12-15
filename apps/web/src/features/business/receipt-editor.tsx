"use client";
import { PaymentEditor } from "./payments-panel";
import { AppDialog } from "@/components/ui/app-dialog";
import { paymentFlowMessages } from "@/i18n/payment-flow-messages";
import { LoadingState } from "@/components/ui/loading-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Pagination } from "@/components/ui/pagination";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";

import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  documentInputSchema,
  type DocumentInput,
  groupDecimal,
} from "@pom/document-core";
import type { Locale } from "@pom/shared";
import { businessMessages } from "@/i18n/business-messages";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api";
import { today, type DocumentDetail } from "@/features/documents/contracts";
import { paymentRowsSchema } from "./contracts";
import { businessError } from "./helpers";
export function ReceiptEditor({
  document,
  organizationId,
  locale,
  csrf,
  target,
  onSeed,
}: {
  document: DocumentDetail;
  organizationId: string;
  locale: Locale;
  csrf?: string;
  target: "REC" | "PV";
  onSeed: (seed: DocumentInput) => void;
}) {
  const client = useQueryClient();
  const [recording, setRecording] = useState(false);
  const t = businessMessages[locale],
    [page, setPage] = useState(1),
    [selected, setSelected] = useState(""),
    [error, setError] = useState("");
  const payments = useQuery({
    queryKey: ["receipt-payments", organizationId, document.id, page],
    queryFn: async () =>
      paymentRowsSchema.parse(
        await apiRequest(
          `/organizations/${organizationId}/payments?page=${page}&documentId=${document.id}`,
        ),
      ),
    retry: false,
  });
  const eligible =
    payments.data?.filter(
      (payment) =>
        payment.status === "active" &&
        payment.direction === (target === "REC" ? "in" : "out") &&
        payment.allocations.some((a) => a.documentId === document.id) &&
        !payment.receipts.some(
          (r) => r.sourceDocumentId === document.id && r.type === target,
        ),
    ) ?? [];
  function submit(event: FormEvent) {
    event.preventDefault();
    const payment = eligible.find((p) => p.id === selected),
      sourceItem = document.items[0],
      allocation = payment?.allocations.find(
        (a) => a.documentId === document.id,
      );
    if (!payment || !sourceItem?.id || !allocation) {
      setError(t.paymentRequired);
      return;
    }
    try {
      onSeed(
        documentInputSchema.parse({
          type: target,
          date: payment.date > today() ? payment.date : today(),
          party: document.party,
          partyId: document.partyId,
          partySnapshot: document.partySnapshot ?? undefined,
          reference: document.number,
          remarks: payment.reference,
          outputLocale: document.outputLocale,
          taxRate: "0",
          details: {
            recipientName: document.details.recipientName,
            paymentId: payment.id,
            taxMode: "none",
            withholdingRate: "0",
          },
          items: [
            {
              description: document.number + " · " + document.party,
              quantity: "1",
              unitPrice: allocation.amount,
              discount: "0",
              unit: "THB",
            },
          ],
          source: {
            documentId: document.id,
            revision: document.revision,
            selection: [
              { itemId: sourceItem.id, quantity: sourceItem.quantity },
            ],
          },
        }),
      );
    } catch {
      setError(t.invalid);
    }
  }
  return (
    <form className="business-form receipt-form" onSubmit={submit}>
      <p className="notice">{paymentFlowMessages[locale].receiptHint}</p>
      {csrf && (
        <Button
          type="button"
          variant="outline"
          onClick={() => setRecording(true)}
        >
          {t.recordPayment}
        </Button>
      )}
      <AppDialog
        open={recording}
        onOpenChange={setRecording}
        title={t.recordPayment}
        close={t.close}
      >
        {recording && csrf && (
          <PaymentEditor
            document={document}
            organizationId={organizationId}
            csrf={csrf}
            locale={locale}
            onCancel={() => setRecording(false)}
            onSaved={async () => {
              await client.invalidateQueries({
                queryKey: ["receipt-payments", organizationId],
              });
              await client.invalidateQueries({
                queryKey: ["balance", organizationId],
              });
              setRecording(false);
            }}
          />
        )}
      </AppDialog>
      <Label>
        {t.recordPayment}
        <NativeSelect
          value={selected}
          required
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">{t.paymentRequired}</option>
          {eligible.map((payment) => (
            <option key={payment.id} value={payment.id}>
              {payment.date} ·{" "}
              {payment.reference || t[payment.method as "transfer"]} ·{" "}
              {groupDecimal(
                payment.allocations.find((a) => a.documentId === document.id)!
                  .amount,
                true,
              )}{" "}
              THB
            </option>
          ))}
        </NativeSelect>
      </Label>
      {payments.isPending ? (
        <LoadingState>{t.loading}</LoadingState>
      ) : payments.error ? (
        <Alert variant="destructive">
          <AlertDescription>
            {businessError(payments.error, locale)}
          </AlertDescription>
        </Alert>
      ) : (
        !eligible.length && <p>{t.noReceiptPayments}</p>
      )}
      {error && (
        <Alert variant="destructive" className="account-error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Pagination className="pagination">
        <Button
          type="button"
          variant="outline"
          disabled={page === 1}
          onClick={() => {
            setPage((p) => p - 1);
            setSelected("");
          }}
        >
          {t.previous}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={!payments.data || payments.data.length < 50}
          onClick={() => {
            setPage((p) => p + 1);
            setSelected("");
          }}
        >
          {t.next}
        </Button>
      </Pagination>
      <div className="settings-actions">
        <Button type="submit" disabled={!selected}>
          {t.convert}
        </Button>
      </div>
    </form>
  );
}
