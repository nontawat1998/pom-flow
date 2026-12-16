"use client";
import { paymentFlowMessages } from "@/i18n/payment-flow-messages";
import { useConfirm } from "@/components/ui/confirmation-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { LoadingState } from "@/components/ui/loading-state";
import { Pagination } from "@/components/ui/pagination";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Checkbox } from "@/components/ui/checkbox";

import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  ArrowRight,
  Download,
  Trash2,
  Plus,
} from "@/components/ui/material-icons";
import {
  can,
  type AccessContext,
  type Locale,
  type DocumentCode,
} from "@pom/shared";
import {
  documentInputSchema,
  scaled,
  decimal,
  groupDecimal,
  type DocumentInput,
} from "@pom/document-core";
import { businessMessages } from "@/i18n/business-messages";
import { documentLabels } from "@/i18n/messages";
import { Button } from "@/components/ui/button";
import { AppDialog as Dialog } from "@/components/ui/app-dialog";
import { apiRequest } from "@/lib/api";
import {
  today,
  detailSchema,
  documentListSchema,
  type DocumentDetail,
} from "@/features/documents/contracts";
import { balanceSchema, fileRowsSchema } from "./contracts";
import { businessError, fileUrl, uploadFile } from "./helpers";
import { ReceiptEditor } from "./receipt-editor";
import { PaymentEditor } from "./payments-panel";
const availableSchema = z.array(
  z.object({
    itemId: z.uuid(),
    description: z.string(),
    available: z.string(),
  }),
);
export function DocumentExtras({
  document,
  organizationId,
  csrf,
  locale,
  access,
  onSeed,
  onChanged,
}: {
  document: DocumentDetail;
  organizationId: string;
  csrf: string;
  locale: Locale;
  access: AccessContext;
  onSeed: (seed: DocumentInput) => void;
  onChanged: () => Promise<void>;
}) {
  const confirm = useConfirm(locale);
  const t = businessMessages[locale],
    client = useQueryClient(),
    [convert, setConvert] = useState(false),
    [payment, setPayment] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const targets = document.conversions.filter((code) =>
    can(access, code, "create"),
  );
  const files = useQuery({
    queryKey: ["files", organizationId, document.id],
    queryFn: async () =>
      fileRowsSchema.parse(
        await apiRequest(
          `/organizations/${organizationId}/documents/${document.id}/files`,
        ),
      ),
    retry: false,
  });
  const balance = useQuery({
    queryKey: ["balance", organizationId, document.id],
    queryFn: async () =>
      balanceSchema.parse(
        await apiRequest(
          `/organizations/${organizationId}/documents/${document.id}/balance`,
        ),
      ),
    enabled:
      can(access, "payments") &&
      ["INV", "BILL"].includes(document.type) &&
      document.status === "approved",
    retry: false,
  });
  async function upload(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      await uploadFile(organizationId, csrf, file, "attachment", document.id);
      await files.refetch();
    } catch (e) {
      setError(businessError(e, locale));
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    if (!(await confirm(t.confirmFile))) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/organizations/${organizationId}/files/${id}`, {
        method: "DELETE",
        csrf,
        body: {},
      });
      await files.refetch();
    } catch (e) {
      setError(businessError(e, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="document-extras">
      {document.status === "approved" && targets.length > 0 && (
        <div className="next-action-card">
          <Button variant="outline" onClick={() => setConvert(true)}>
            <ArrowRight size={17} />
            {t.convert}
          </Button>
        </div>
      )}
      {document.links.length > 0 && (
        <p className="notice">
          {t.converted} · {document.links.length}
        </p>
      )}
      {balance.data && (
        <section className="balance-card">
          <h3>{t.remaining}</h3>
          <strong>{groupDecimal(balance.data.remaining, true)} THB</strong>
          <p>
            {t.paid}: {groupDecimal(balance.data.paid, true)} · {t.due}:{" "}
            {groupDecimal(balance.data.due, true)}
          </p>
          {balance.data.settled ? (
            <Badge className="badge">{t.settled}</Badge>
          ) : (
            can(access, "payments", "create") && (
              <Button onClick={() => setPayment(true)}>
                <Plus size={16} />
                {t.recordPayment}
              </Button>
            )
          )}
        </section>
      )}
      {balance.error && (
        <Alert variant="destructive" className="account-error">
          <AlertDescription>{t.paymentBalanceError}</AlertDescription>
        </Alert>
      )}
      <section className="attachments-card">
        <h3>{t.attachments}</h3>
        <p className="muted">{t.fileHint}</p>
        {files.isPending ? (
          <LoadingState>{t.loading}</LoadingState>
        ) : files.error ? (
          <Alert variant="destructive">
            <AlertDescription>
              {businessError(files.error, locale)}
            </AlertDescription>
          </Alert>
        ) : !files.data.length ? (
          <p className="muted">{t.empty}</p>
        ) : (
          <ul className="file-list">
            {files.data.map((file) => (
              <li key={file.id}>
                {document.capabilities.export ? (
                  <a
                    href={fileUrl(organizationId, file.id)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Download size={16} />
                    <span>{file.name}</span>
                    <small>{Math.ceil(file.size / 1024)} KB</small>
                  </a>
                ) : (
                  <span>
                    {file.name} · {Math.ceil(file.size / 1024)} KB
                  </span>
                )}
                {document.capabilities.edit && (
                  <Button
                    size="icon"
                    variant="ghost"
                    disabled={busy}
                    aria-label={`${t.deleteFile} ${file.name}`}
                    onClick={() => void remove(file.id)}
                  >
                    <Trash2 size={16} />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {document.capabilities.edit && (
          <Label className="upload-field">
            {t.upload}
            <Input
              type="file"
              accept="application/pdf,image/png,image/jpeg,text/plain"
              disabled={busy}
              onChange={(e) => {
                void upload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </Label>
        )}
      </section>
      {error && (
        <Alert variant="destructive" className="account-error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Dialog
        open={convert}
        onOpenChange={setConvert}
        title={t.convert}
        close={t.close}
      >
        {convert && (
          <ConversionEditor
            document={document}
            organizationId={organizationId}
            locale={locale}
            targets={targets}
            csrf={csrf}
            onSeed={(seed) => {
              setConvert(false);
              onSeed(seed);
            }}
          />
        )}
      </Dialog>
      <Dialog
        open={payment}
        onOpenChange={setPayment}
        title={t.recordPayment}
        close={t.close}
      >
        {payment && (
          <PaymentEditor
            document={document}
            organizationId={organizationId}
            csrf={csrf}
            locale={locale}
            onCancel={() => setPayment(false)}
            onSaved={async () => {
              setPayment(false);
              await client.invalidateQueries({
                queryKey: ["balance", organizationId],
              });
              await client.invalidateQueries({
                queryKey: ["payments", organizationId],
              });
              await onChanged();
            }}
          />
        )}
      </Dialog>
    </section>
  );
}
export function ConversionEditor({
  document,
  organizationId,
  locale,
  csrf,
  targets,
  onSeed,
}: {
  document: DocumentDetail;
  organizationId: string;
  locale: Locale;
  csrf?: string;
  targets: string[];
  onSeed: (seed: DocumentInput) => void;
}) {
  const t = businessMessages[locale],
    [target, setTarget] = useState(targets[0] ?? ""),
    [error, setError] = useState("");
  const available = useQuery({
    queryKey: ["conversion", organizationId, document.id, target],
    queryFn: async () =>
      availableSchema.parse(
        await apiRequest(
          `/organizations/${organizationId}/documents/${document.id}/conversion-options?target=${encodeURIComponent(target)}`,
        ),
      ),
    enabled: !!target && !["REC", "PV"].includes(target),
    retry: false,
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    try {
      const selection = available
        .data!.filter((row) => values.get("include:" + row.itemId) === "on")
        .map((row) => ({
          itemId: row.itemId,
          quantity: String(values.get("quantity:" + row.itemId)),
        }));
      if (!selection.length) throw Error();
      const items = selection.map((row) => {
        const item = document.items.find((i) => i.id === row.itemId)!;
        const discount =
          (scaled(item.discount, 2) * scaled(row.quantity, 3) +
            scaled(item.quantity, 3) / 2n) /
          scaled(item.quantity, 3);
        return { ...item, quantity: row.quantity, discount: decimal(discount) };
      });
      const seed = documentInputSchema.parse({
        type: target,
        date: today(),
        party: document.party,
        partyId: document.partyId,
        partySnapshot: document.partySnapshot ?? undefined,
        reference: document.number,
        remarks: document.remarks,
        outputLocale: document.outputLocale,
        taxRate: target === "WHT" ? "0" : document.taxRate,
        details: {
          ...document.details,
          warehouse: undefined,
          dueDate: undefined,
          validUntil: undefined,
          deliveryDate: undefined,
          ...(target === "WHT"
            ? { taxMode: "none", withholdingRate: "0", incomeType: "" }
            : {}),
        },
        items: items.map(
          ({
            description,
            quantity,
            unitPrice,
            discount,
            unit,
            sku,
            productId,
          }) => ({
            description,
            quantity,
            unitPrice,
            discount,
            unit,
            sku,
            productId,
          }),
        ),
        source: {
          documentId: document.id,
          revision: document.revision,
          selection,
        },
      });
      onSeed(seed);
    } catch {
      setError(t.invalid);
    }
  }
  if (target === "REC" || target === "PV")
    return (
      <section className="business-form">
        <Label>
          {t.targetType}
          <NativeSelect
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            {targets.map((code) => (
              <option key={code} value={code}>
                {documentLabels[locale][code as DocumentCode]}
              </option>
            ))}
          </NativeSelect>
        </Label>
        <ReceiptEditor
          key={target}
          document={document}
          organizationId={organizationId}
          locale={locale}
          csrf={csrf}
          target={target}
          onSeed={onSeed}
        />
      </section>
    );
  return (
    <form className="business-form conversion-form" onSubmit={submit}>
      <p className="notice">
        {t.source}: {document.number}
      </p>
      <p className="muted">{t.convertHint}</p>
      <Label>
        {t.targetType}
        <NativeSelect
          value={target}
          onChange={(e) => {
            setTarget(e.target.value);
            setError("");
          }}
        >
          {targets.map((code) => (
            <option key={code} value={code}>
              {documentLabels[locale][code as DocumentCode]}
            </option>
          ))}
        </NativeSelect>
      </Label>
      {available.isPending ? (
        <LoadingState>{t.loading}</LoadingState>
      ) : available.error ? (
        <Alert variant="destructive">
          <AlertDescription>
            {businessError(available.error, locale)}
          </AlertDescription>
        </Alert>
      ) : (
        <fieldset key={target} className="conversion-rows">
          {available.data?.map((row) => (
            <div className="conversion-row" key={row.itemId}>
              <Label className="checkbox-label">
                <Checkbox
                  name={"include:" + row.itemId}
                  defaultChecked={Number(row.available) > 0}
                  disabled={Number(row.available) <= 0}
                />
                {row.description}
              </Label>
              <Label>
                {t.quantity}
                <Input
                  name={"quantity:" + row.itemId}
                  type="number"
                  min="0.001"
                  max={row.available}
                  step="0.001"
                  defaultValue={row.available}
                  disabled={Number(row.available) <= 0}
                  required
                />
              </Label>
              <small>
                {t.remaining}: {row.available}
              </small>
            </div>
          ))}
        </fieldset>
      )}
      {error && (
        <Alert variant="destructive" className="account-error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="settings-actions">
        <Button
          type="submit"
          disabled={!available.data?.some((row) => Number(row.available) > 0)}
        >
          {t.convert}
          <ArrowRight size={16} />
        </Button>
      </div>
    </form>
  );
}
export function SourceDocumentPicker({
  organizationId,
  locale,
  csrf,
  target,
  onSeed,
}: {
  organizationId: string;
  locale: Locale;
  csrf?: string;
  target: string;
  onSeed: (seed: DocumentInput) => void;
}) {
  const flow = paymentFlowMessages[locale];
  const t = businessMessages[locale],
    [q, setQ] = useState(""),
    [source, setSource] = useState<string | null>(null),
    [page, setPage] = useState(1);
  const docs = useQuery({
    queryKey: ["source-documents", organizationId, target, q, page],
    queryFn: async () =>
      documentListSchema.parse(
        await apiRequest(
          `/organizations/${organizationId}/documents?${new URLSearchParams({ type: target === "PV" ? "BILL" : "INV", status: "approved", from: "1900-01-01", to: "2999-12-31", q, page: String(page) })}`,
        ),
      ),
    retry: false,
  });
  const detail = useQuery({
    queryKey: ["source-document", organizationId, source],
    queryFn: async () =>
      detailSchema.parse(
        await apiRequest(
          `/organizations/${organizationId}/documents/${source}`,
        ),
      ),
    enabled: !!source,
    retry: false,
  });
  return (
    <section className="source-picker business-form">
      <p className="notice">
        {["REC", "PV"].includes(target) ? flow.receiptHint : t.sourceRequired}
      </p>
      <Label>
        {t.search}
        <Input
          value={q}
          maxLength={200}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
      </Label>
      <Label>
        {t.source}
        <NativeSelect
          value={source ?? ""}
          onChange={(e) => setSource(e.target.value || null)}
        >
          <option value="">
            {target === "PV" ? flow.outSources : flow.inSources}
          </option>
          {docs.data?.rows.map((row) => (
            <option key={row.id} value={row.id}>
              {row.number} · {row.party}
            </option>
          ))}
        </NativeSelect>
      </Label>
      {(docs.error || detail.error) && (
        <Alert variant="destructive">
          <AlertDescription>
            {businessError(docs.error ?? detail.error, locale)}
          </AlertDescription>
        </Alert>
      )}
      <Pagination className="pagination">
        <Button
          variant="outline"
          disabled={page === 1}
          onClick={() => setPage((p) => p - 1)}
        >
          {t.previous}
        </Button>
        <Button
          variant="outline"
          disabled={!docs.data || page * 25 >= docs.data.total}
          onClick={() => setPage((p) => p + 1)}
        >
          {t.next}
        </Button>
      </Pagination>
      {detail.data && (
        <ConversionEditor
          key={detail.data.id}
          document={detail.data}
          organizationId={organizationId}
          locale={locale}
          csrf={csrf}
          targets={[target]}
          onSeed={onSeed}
        />
      )}
    </section>
  );
}
