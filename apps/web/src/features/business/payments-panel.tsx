"use client";
import { OperationsPanel } from "./operations-panel";
import { paymentFlowMessages } from "@/i18n/payment-flow-messages";
import { useConfirm } from "@/components/ui/confirmation-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { LoadingState } from "@/components/ui/loading-state";
import { Pagination } from "@/components/ui/pagination";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";

import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Undo2 } from "@/components/ui/material-icons";
import { can, type AccessContext, type Locale } from "@pom/shared";
import { money, scaled, decimal, groupDecimal } from "@pom/document-core";
import { businessMessages } from "@/i18n/business-messages";
import { Button } from "@/components/ui/button";
import { AppDialog as Dialog } from "@/components/ui/app-dialog";
import { MoneyInput } from "@/components/ui/money-input";
import { apiRequest } from "@/lib/api";
import {
  documentListSchema,
  today,
  type DocumentDetail,
} from "@/features/documents/contracts";
import { balanceSchema, paymentRowsSchema } from "./contracts";
import { businessError } from "./helpers";
export function PaymentsPanel({
  organizationId,
  csrf,
  locale,
  access,
}: {
  organizationId: string;
  csrf: string;
  locale: Locale;
  access: AccessContext;
}) {
  const confirm = useConfirm(locale);
  const t = businessMessages[locale],
    client = useQueryClient(),
    [page, setPage] = useState(1),
    [open, setOpen] = useState(false),
    [reverseId, setReverseId] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const payments = useQuery({
    queryKey: ["payments", organizationId, page],
    queryFn: async () =>
      paymentRowsSchema.parse(
        await apiRequest(
          `/organizations/${organizationId}/payments?page=${page}`,
        ),
      ),
    retry: false,
  });
  async function reverse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get("reason"));
    if (!reverseId || !(await confirm(t.confirmReverse))) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(
        `/organizations/${organizationId}/payments/${reverseId}/reverse`,
        { csrf, body: { reason } },
      );
      await Promise.all([
        client.invalidateQueries({ queryKey: ["payments", organizationId] }),
        client.invalidateQueries({ queryKey: ["balance", organizationId] }),
        client.invalidateQueries({ queryKey: ["dashboard", organizationId] }),
      ]);
      setReverseId(null);
    } catch (e) {
      setError(businessError(e, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="card business-card">
      <div className="section-heading">
        <div>
          <h2>{t.payments}</h2>
          <p className="muted">{t.paymentHint}</p>
        </div>
        {can(access, "payments", "create") && (
          <Button onClick={() => setOpen(true)}>
            <Plus size={17} />
            {t.recordPayment}
          </Button>
        )}
      </div>
      {error && !reverseId && (
        <Alert variant="destructive" className="account-error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {payments.isPending ? (
        <LoadingState>{t.loading}</LoadingState>
      ) : payments.error ? (
        <Alert variant="destructive">
          <AlertDescription>
            {businessError(payments.error, locale)}
          </AlertDescription>
        </Alert>
      ) : !payments.data.length ? (
        <div className="business-empty">{t.empty}</div>
      ) : (
        <div className="business-records">
          {payments.data.map((row) => (
            <article className="business-record" key={row.id}>
              <div>
                <strong>
                  {row.direction === "in" ? t.incoming : t.outgoing} ·{" "}
                  {groupDecimal(row.amount, true)} THB
                </strong>
                <p>
                  {row.date} · {t[row.method as "transfer"] ?? row.method} ·{" "}
                  {row.reference}
                </p>
                <p className="muted">
                  {row.remarks}
                  {row.reversalReason && ` · ${row.reversalReason}`}
                </p>
              </div>
              <Badge className="badge">
                {row.status === "active" ? t.active : t.reverse}
              </Badge>
              {row.status === "active" && can(access, "payments", "cancel") && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setError("");
                    setReverseId(row.id);
                  }}
                >
                  <Undo2 size={16} />
                  {t.reverse}
                </Button>
              )}
            </article>
          ))}
        </div>
      )}
      <Pagination className="pagination">
        <Button
          variant="outline"
          disabled={page === 1}
          onClick={() => setPage((p) => p - 1)}
        >
          {t.previous}
        </Button>
        <span>
          {t.page} {page}
        </span>
        <Button
          variant="outline"
          disabled={!payments.data || payments.data.length < 50}
          onClick={() => setPage((p) => p + 1)}
        >
          {t.next}
        </Button>
      </Pagination>
      <OperationsPanel
        organizationId={organizationId}
        locale={locale}
        mode="finance"
        financials={["INV", "BILL"].every((k) => can(access, k))}
        profitability={["INV", "BILL", "CN", "DBN"].every((k) =>
          can(access, k),
        )}
      />
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t.recordPayment}
        close={t.close}
      >
        {open && (
          <PaymentEditor
            organizationId={organizationId}
            csrf={csrf}
            locale={locale}
            onSaved={async () => {
              await client.invalidateQueries({
                queryKey: ["payments", organizationId],
              });
              await client.invalidateQueries({
                queryKey: ["dashboard", organizationId],
              });
              setOpen(false);
            }}
            onCancel={() => setOpen(false)}
          />
        )}
      </Dialog>
      <Dialog
        open={!!reverseId}
        onOpenChange={(v) => {
          if (!v) setReverseId(null);
        }}
        title={t.reverse}
        close={t.close}
      >
        <form className="business-form" onSubmit={reverse}>
          <Label>
            {t.reason}
            <Textarea
              name="reason"
              required
              minLength={1}
              maxLength={1000}
              disabled={busy}
            />
          </Label>
          {error && (
            <Alert variant="destructive" className="account-error">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="settings-actions">
            <Button
              type="button"
              variant="outline"
              onClick={() => setReverseId(null)}
              disabled={busy}
            >
              {t.cancel}
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? t.loading : t.reverse}
            </Button>
          </div>
        </form>
      </Dialog>
    </Card>
  );
}
export function PaymentEditor({
  organizationId,
  csrf,
  locale,
  document,
  onSaved,
  onCancel,
}: {
  organizationId: string;
  csrf: string;
  locale: Locale;
  document?: DocumentDetail;
  onSaved: () => Promise<void>;
  onCancel: () => void;
}) {
  const flow = paymentFlowMessages[locale];
  const t = businessMessages[locale],
    [direction, setDirection] = useState<"in" | "out">(
      document?.type === "BILL" ? "out" : "in",
    ),
    [q, setQ] = useState(""),
    [page, setPage] = useState(1),
    [lines, setLines] = useState([
      { key: crypto.randomUUID(), documentId: document?.id ?? "", amount: "" },
    ]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [keys] = useState(() => new Map<string, string>());
  const options = useQuery({
    queryKey: ["payment-documents", organizationId, direction, q, page],
    queryFn: async () =>
      documentListSchema.parse(
        await apiRequest(
          `/organizations/${organizationId}/documents?${new URLSearchParams({ type: direction === "in" ? "INV" : "BILL", status: "approved", from: "1900-01-01", to: "2999-12-31", q, page: String(page) })}`,
        ),
      ),
    retry: false,
  });
  const ids = lines.map((line) => line.documentId).filter(Boolean),
    balances = useQuery({
      queryKey: ["balance", organizationId, "allocations", ...ids],
      queryFn: async () =>
        Promise.all(
          ids.map(async (id) =>
            balanceSchema.parse(
              await apiRequest(
                `/organizations/${organizationId}/documents/${id}/balance`,
              ),
            ),
          ),
        ),
      enabled: !!ids.length,
      retry: false,
    });
  const allocations = lines.map((line) => ({
    documentId: line.documentId,
    amount:
      line.amount === ""
        ? (balances.data?.find(
            (balance) => balance.documentId === line.documentId,
          )?.remaining ?? "0")
        : line.amount,
  }));
  let allocationSum = "—";
  try {
    allocationSum = decimal(
      allocations.reduce(
        (sum, line) => sum + scaled(money.parse(line.amount), 2),
        0n,
      ),
    );
  } catch {}
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    if (
      !money.safeParse(allocationSum).success ||
      Number(allocationSum) <= 0 ||
      allocations.some(
        (line) => !line.documentId || Number(line.amount) <= 0,
      ) ||
      new Set(allocations.map((line) => line.documentId)).size !==
        allocations.length
    ) {
      setError(t.allocationMismatch);
      return;
    }
    const body = {
      direction,
      date: values.get("date"),
      amount: allocationSum,
      method: values.get("method"),
      reference: values.get("reference"),
      remarks: values.get("remarks"),
      allocations,
    };
    const serialized = JSON.stringify(body);
    let key = keys.get(serialized);
    if (!key) {
      key = crypto.randomUUID();
      keys.set(serialized, key);
    }
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/organizations/${organizationId}/payments`, {
        csrf,
        idempotencyKey: key,
        body,
      });
      await onSaved();
    } catch (e) {
      setError(businessError(e, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="business-form payment-form" onSubmit={submit}>
      <p className="notice">{flow.hint}</p>
      <fieldset disabled={busy}>
        <div className="form-grid">
          <Label>
            {t.direction}
            <NativeSelect
              value={direction}
              disabled={!!document}
              onChange={(e) => {
                setDirection(e.target.value as "in");
                setLines([
                  { key: crypto.randomUUID(), documentId: "", amount: "" },
                ]);
                setPage(1);
              }}
            >
              <option value="in">{flow.incoming}</option>
              <option value="out">{flow.outgoing}</option>
            </NativeSelect>
          </Label>
          <Label>
            {t.paymentDate}
            <Input name="date" type="date" defaultValue={today()} required />
          </Label>
          <Label>
            {t.method}
            <NativeSelect name="method">
              {(["transfer", "cash", "cheque", "other"] as const).map((key) => (
                <option key={key} value={key}>
                  {t[key]}
                </option>
              ))}
            </NativeSelect>
          </Label>
          <Label>
            {t.reference}
            <Input name="reference" maxLength={120} />
          </Label>
          <Label>
            {t.remarks}
            <Textarea name="remarks" maxLength={1000} rows={2} />
          </Label>
        </div>
        <h3>{t.allocations}</h3>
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
        {options.error && (
          <Alert variant="destructive">
            <AlertDescription>
              {businessError(options.error, locale)}
            </AlertDescription>
          </Alert>
        )}
        {balances.error && (
          <Alert variant="destructive">
            <AlertDescription>{t.paymentBalanceError}</AlertDescription>
          </Alert>
        )}
        {!options.isPending && !options.error && !options.data?.rows.length && (
          <Alert>
            <AlertDescription>
              {direction === "in" ? flow.inEmpty : flow.outEmpty}
            </AlertDescription>
          </Alert>
        )}
        {lines.map((line) => {
          const balance = balances.data?.find(
            (b) => b.documentId === line.documentId,
          );
          return (
            <div className="allocation-row" key={line.key}>
              <Label>
                {direction === "in" ? flow.inSources : flow.outSources}
                <NativeSelect
                  value={line.documentId}
                  required
                  disabled={!!document}
                  onChange={(e) =>
                    setLines((old) =>
                      old.map((item) =>
                        item.key === line.key
                          ? { ...item, documentId: e.target.value, amount: "" }
                          : item,
                      ),
                    )
                  }
                >
                  <option value="">
                    {direction === "in" ? flow.inSources : flow.outSources}
                  </option>
                  {line.documentId &&
                    !options.data?.rows.some(
                      (d) => d.id === line.documentId,
                    ) && (
                      <option value={line.documentId}>
                        {document?.number ?? line.documentId}
                      </option>
                    )}
                  {options.data?.rows.map((doc) => (
                    <option
                      key={doc.id}
                      value={doc.id}
                      disabled={lines.some(
                        (other) =>
                          other.key !== line.key && other.documentId === doc.id,
                      )}
                    >
                      {doc.number} · {doc.party}
                    </option>
                  ))}
                </NativeSelect>
              </Label>
              <Label>
                {t.amount}
                <MoneyInput
                  value={
                    line.amount === ""
                      ? (balance?.remaining ?? "0")
                      : line.amount
                  }
                  onChange={(value) =>
                    setLines((old) =>
                      old.map((item) =>
                        item.key === line.key
                          ? { ...item, amount: value }
                          : item,
                      ),
                    )
                  }
                  required
                />
              </Label>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={lines.length === 1}
                aria-label={t.delete}
                onClick={() =>
                  setLines((old) => old.filter((l) => l.key !== line.key))
                }
              >
                <Trash2 size={16} />
              </Button>
              {balance && (
                <div className="allocation-balance">
                  <span>
                    {t.paid}: {groupDecimal(balance.paid, true)}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={Number(balance.remaining) <= 0}
                    onClick={() => {
                      setLines((old) =>
                        old.map((item) =>
                          item.key === line.key
                            ? { ...item, amount: balance.remaining }
                            : item,
                        ),
                      );
                    }}
                  >
                    {t.remaining}: {groupDecimal(balance.remaining, true)} THB
                  </Button>
                </div>
              )}
            </div>
          );
        })}
        <div className="business-inline-actions">
          {!document && (
            <Button
              type="button"
              variant="outline"
              disabled={lines.length >= 50}
              onClick={() =>
                setLines((old) => [
                  ...old,
                  { key: crypto.randomUUID(), documentId: "", amount: "" },
                ])
              }
            >
              <Plus size={16} />
              {t.addAllocation}
            </Button>
          )}
          <span>
            {flow.total}:{" "}
            {allocationSum === "—"
              ? allocationSum
              : groupDecimal(allocationSum, true)}{" "}
            THB
          </span>
          <Button
            variant="ghost"
            type="button"
            disabled={page === 1}
            onClick={() => setPage((p) => p - 1)}
          >
            {t.previous}
          </Button>
          <Button
            variant="ghost"
            type="button"
            disabled={!options.data || page * 25 >= options.data.total}
            onClick={() => setPage((p) => p + 1)}
          >
            {t.next}
          </Button>
        </div>
        <div className="settings-actions">
          <Button type="button" variant="outline" onClick={onCancel}>
            {t.cancel}
          </Button>
          <Button
            type="submit"
            disabled={
              busy ||
              balances.isFetching ||
              !!balances.error ||
              !money.safeParse(allocationSum).success ||
              Number(allocationSum) <= 0
            }
          >
            {busy ? t.loading : t.recordPayment}
          </Button>
        </div>
      </fieldset>
      {error && (
        <Alert variant="destructive" className="account-error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </form>
  );
}
