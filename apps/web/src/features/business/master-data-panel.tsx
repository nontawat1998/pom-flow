"use client";
import { MasterExcel } from "./master-excel";
import { p5Messages } from "@/i18n/p5-messages";
import { OperationsPanel } from "./operations-panel";
import { ActionIcon } from "@/components/ui/action-icon";
import { useConfirm } from "@/components/ui/confirmation-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { LoadingState } from "@/components/ui/loading-state";
import { Pagination } from "@/components/ui/pagination";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";

import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Pencil, Archive, Search } from "@/components/ui/material-icons";
import { can, type AccessContext, type Locale } from "@pom/shared";
import {
  businessPartySchema,
  catalogItemSchema,
  groupDecimal,
} from "@pom/document-core";
import { businessMessages } from "@/i18n/business-messages";
import { managementMessages } from "@/i18n/management-messages";
import { Button } from "@/components/ui/button";
import { AppDialog as Dialog } from "@/components/ui/app-dialog";
import { MoneyInput } from "@/components/ui/money-input";
import { apiRequest } from "@/lib/api";
import {
  partyListSchema,
  productListSchema,
  type PartyRow,
  type ProductRow,
} from "./contracts";
import { businessError } from "./helpers";
export function MasterDataPanel({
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
    client = useQueryClient();
  const [kind, setKind] = useState<"parties" | "catalog">("parties"),
    [q, setQ] = useState(""),
    [page, setPage] = useState(1),
    [inactive, setInactive] = useState(false),
    [editor, setEditor] = useState<PartyRow | ProductRow | "new" | null>(null),
    [error, setError] = useState("");
  const query = useQuery({
    queryKey: ["master", organizationId, kind, q, page, inactive],
    queryFn: async () => {
      const raw = await apiRequest(
        `/organizations/${organizationId}/${kind}?${new URLSearchParams({ q, page: String(page), inactive: inactive ? "1" : "0" })}`,
      );
      return kind === "parties"
        ? partyListSchema.parse(raw)
        : productListSchema.parse(raw);
    },
    retry: false,
  });
  async function archive(row: PartyRow | ProductRow) {
    if (!(await confirm(t.confirmArchive))) return;
    try {
      await apiRequest(`/organizations/${organizationId}/${kind}/${row.id}`, {
        method: "DELETE",
        csrf,
        body: { revision: row.revision },
      });
      await client.invalidateQueries({ queryKey: ["master", organizationId] });
    } catch (e) {
      setError(businessError(e, locale));
    }
  }
  return (
    <Tabs
      value={kind}
      onValueChange={(value) => {
        setKind(value as "parties" | "catalog");
        setPage(1);
        setQ("");
      }}
      className="business-workspace"
    >
      <TabsList className="business-tabs" aria-label={t.master}>
        <TabsTrigger value="parties">{t.parties}</TabsTrigger>
        <TabsTrigger value="catalog">{t.catalog}</TabsTrigger>
      </TabsList>
      <TabsContent value={kind}>
        <Card className="card business-card">
          <div className="section-heading">
            <h2>{t[kind]}</h2>
            {can(access, "master", "create") && (
              <Button onClick={() => setEditor("new")}>
                <Plus size={17} />
                {kind === "parties" ? t.newParty : t.newProduct}
              </Button>
            )}
          </div>
          <MasterExcel
            key={kind}
            {...{ organizationId, csrf, locale, kind }}
            create={can(access, "master", "create")}
          />
          <div className="business-filters">
            <InputGroup className="member-search">
              <InputGroupAddon>
                <Search size={17} />
              </InputGroupAddon>
              <InputGroupInput
                aria-label={t.search}
                placeholder={t.search}
                value={q}
                maxLength={200}
                onChange={(e) => {
                  setQ(e.target.value);
                  setPage(1);
                }}
              />
            </InputGroup>
            <Label className="checkbox-label">
              <Checkbox
                checked={inactive}
                onCheckedChange={(checked) => {
                  setInactive(checked === true);
                  setPage(1);
                }}
              />
              {t.includeInactive}
            </Label>
          </div>
          {error && (
            <Alert variant="destructive" className="account-error">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {query.isPending ? (
            <LoadingState>{t.loading}</LoadingState>
          ) : query.error ? (
            <Alert variant="destructive">
              <AlertDescription>
                {businessError(query.error, locale)}
              </AlertDescription>
            </Alert>
          ) : !query.data.rows.length ? (
            <div className="business-empty">
              <p>{t.empty}</p>
              {can(access, "master", "create") && (
                <Button variant="outline" onClick={() => setEditor("new")}>
                  {t.quickAdd}
                </Button>
              )}
            </div>
          ) : (
            <div className="business-records">
              {query.data.rows.map((row) => (
                <article key={row.id} className="business-record">
                  <div>
                    <strong>{row.name}</strong>
                    <p className="muted">
                      {"sku" in row
                        ? `${row.sku} · ${row.unit} · ${groupDecimal(row.unitPrice, true)} THB`
                        : `${t[row.kind]} · ${row.profile.phone || row.profile.email || row.profile.taxId}`}
                    </p>
                  </div>
                  <Badge className="badge">
                    {row.active ? t.active : t.inactive}
                  </Badge>
                  <div className="row-actions">
                    {can(access, "master", "edit") && (
                      <ActionIcon
                        label={t.edit}
                        aria-label={`${t.edit} ${row.name}`}
                        onClick={() => setEditor(row)}
                      >
                        <Pencil size={17} />
                      </ActionIcon>
                    )}
                    {can(access, "master", "delete") && row.active && (
                      <ActionIcon
                        label={t.archive}
                        aria-label={`${t.archive} ${row.name}`}
                        onClick={() => void archive(row)}
                      >
                        <Archive size={17} />
                      </ActionIcon>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
          {!!query.data?.total && (
            <Pagination className="pagination">
              <Button
                variant="outline"
                disabled={page === 1}
                onClick={() => setPage((p) => p - 1)}
              >
                {t.previous}
              </Button>
              <span>
                {t.page} {page} · {query.data?.total ?? 0}
              </span>
              <Button
                variant="outline"
                disabled={!query.data || page * 50 >= query.data.total}
                onClick={() => setPage((p) => p + 1)}
              >
                {t.next}
              </Button>
            </Pagination>
          )}
        </Card>
        {kind === "catalog" && can(access, "GRN") && can(access, "DN") && (
          <>
            {can(access, "settings", "configure") && (
              <WarehouseForm {...{ organizationId, csrf, locale }} />
            )}
            <OperationsPanel
              organizationId={organizationId}
              locale={locale}
              mode="stock"
            />
          </>
        )}
        <Dialog
          open={editor !== null}
          onOpenChange={(open) => {
            if (!open) setEditor(null);
          }}
          title={
            editor === "new"
              ? kind === "parties"
                ? t.newParty
                : t.newProduct
              : t.edit
          }
          close={t.close}
        >
          {editor && (
            <MasterEditor
              key={kind + (editor === "new" ? "new" : editor.id)}
              kind={kind}
              initial={editor === "new" ? undefined : editor}
              organizationId={organizationId}
              csrf={csrf}
              locale={locale}
              onSaved={async () => {
                await client.invalidateQueries({
                  queryKey: ["master", organizationId],
                });
                setEditor(null);
              }}
              onCancel={() => setEditor(null)}
            />
          )}
        </Dialog>
      </TabsContent>
    </Tabs>
  );
}
export function MasterEditor({
  kind,
  initial,
  defaultPartyKind,
  organizationId,
  csrf,
  locale,
  onSaved,
  onCancel,
}: {
  kind: "parties" | "catalog";
  initial?: PartyRow | ProductRow;
  defaultPartyKind?: "customer" | "supplier";
  organizationId: string;
  csrf: string;
  locale: Locale;
  onSaved: (row: PartyRow | ProductRow) => void | Promise<void>;
  onCancel: () => void;
}) {
  const t = businessMessages[locale],
    m = managementMessages[locale],
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [price, setPrice] = useState(
      initial && "unitPrice" in initial ? initial.unitPrice : "0",
    );
  const party = initial && "profile" in initial ? initial : undefined,
    product = initial && "sku" in initial ? initial : undefined;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const raw =
      kind === "parties"
        ? {
            name: form.get("name"),
            kind: form.get("kind"),
            creditDays: Number(form.get("creditDays")),
            active: form.get("active") === "on",
            profile: Object.fromEntries(
              ["legalName", "address", "taxId", "branch", "phone", "email"].map(
                (k) => [k, form.get(k)],
              ),
            ),
          }
        : {
            name: form.get("name"),
            kind: form.get("kind"),
            sku: form.get("sku"),
            unit: form.get("unit"),
            description: form.get("description"),
            unitPrice: price,
            active: form.get("active") === "on",
          };
    const parsed = (
      kind === "parties" ? businessPartySchema : catalogItemSchema
    ).safeParse(raw);
    if (!parsed.success) {
      setError(t.invalid);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const row = await apiRequest(
        `/organizations/${organizationId}/${kind}${initial ? "/" + initial.id : ""}`,
        {
          csrf,
          ...(initial ? { method: "PATCH" as const } : {}),
          body: {
            ...parsed.data,
            ...(initial ? { revision: initial.revision } : {}),
          },
        },
      );
      await onSaved(row as PartyRow | ProductRow);
    } catch (e) {
      setError(businessError(e, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="business-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <div className="form-grid">
          <Label>
            {t.name}
            <Input
              name="name"
              defaultValue={initial?.name}
              maxLength={200}
              required
            />
          </Label>
          <Label>
            {t.kind}
            <NativeSelect
              name="kind"
              defaultValue={
                initial?.kind ??
                (kind === "parties"
                  ? (defaultPartyKind ?? "customer")
                  : "service")
              }
            >
              {(kind === "parties"
                ? ["customer", "supplier", "both"]
                : ["product", "service"]
              ).map((key) => (
                <option key={key} value={key}>
                  {t[key as "customer"]}
                </option>
              ))}
            </NativeSelect>
          </Label>
          {kind === "parties" ? (
            <>
              <Label>
                {m.legalName}
                <Input
                  name="legalName"
                  defaultValue={party?.profile.legalName}
                  maxLength={200}
                />
              </Label>
              <Label>
                {m.taxId}
                <Input
                  name="taxId"
                  defaultValue={party?.profile.taxId}
                  maxLength={30}
                />
              </Label>
              <Label>
                {m.branch}
                <Input
                  name="branch"
                  defaultValue={party?.profile.branch}
                  maxLength={100}
                />
              </Label>
              <Label>
                {m.phone}
                <Input
                  name="phone"
                  defaultValue={party?.profile.phone}
                  maxLength={60}
                />
              </Label>
              <Label>
                {m.email}
                <Input
                  name="email"
                  type="email"
                  defaultValue={party?.profile.email}
                  maxLength={254}
                />
              </Label>
              <Label>
                {t.creditDays}
                <Input
                  name="creditDays"
                  type="number"
                  min={0}
                  max={365}
                  defaultValue={party?.creditDays ?? 0}
                />
              </Label>
              <Label className="full-field">
                {m.address}
                <Textarea
                  name="address"
                  defaultValue={party?.profile.address}
                  rows={3}
                  maxLength={1000}
                />
              </Label>
            </>
          ) : (
            <>
              <Label>
                {t.sku}
                <Input
                  name="sku"
                  defaultValue={product?.sku}
                  required
                  maxLength={80}
                />
              </Label>
              <Label>
                {t.unit}
                <Input
                  name="unit"
                  defaultValue={product?.unit ?? ""}
                  maxLength={30}
                  required
                />
              </Label>
              <Label>
                {t.unitPrice}
                <MoneyInput value={price} onChange={setPrice} />
              </Label>
              <Label className="full-field">
                {t.description}
                <Textarea
                  name="description"
                  defaultValue={product?.description}
                  rows={3}
                  maxLength={500}
                />
              </Label>
            </>
          )}
        </div>
        <Label className="checkbox-label">
          <Checkbox name="active" defaultChecked={initial?.active ?? true} />
          {t.active}
        </Label>
        <div className="settings-actions">
          <Button variant="outline" type="button" onClick={onCancel}>
            {t.cancel}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? t.loading : t.save}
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
function WarehouseForm({
  organizationId,
  csrf,
  locale,
}: {
  organizationId: string;
  csrf: string;
  locale: Locale;
}) {
  const t = p5Messages[locale],
    client = useQueryClient(),
    path = "/organizations/" + organizationId + "/warehouses";
  const list = useQuery({
    queryKey: ["warehouses", organizationId],
    queryFn: async () =>
      (await apiRequest(path)) as { name: string; minimum: string }[],
  });
  const [status, setStatus] = useState("");
  return (
    <Card className="card business-card">
      <h2>{t.saveWarehouse}</h2>
      <div className="flex flex-wrap gap-2">
        {list.data?.map((w) => (
          <span key={w.name} className="badge">
            {w.name} · {w.minimum}
          </span>
        ))}
      </div>
      <form
        className="form-grid"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          setStatus("");
          try {
            await apiRequest(path, {
              body: Object.fromEntries(new FormData(form)),
              csrf,
            });
            form.reset();
            setStatus(t.saved);
            await client.invalidateQueries({
              queryKey: ["warehouses", organizationId],
            });
            await client.invalidateQueries({
              queryKey: ["operations", organizationId],
            });
          } catch {
            setStatus(businessMessages[locale].error);
          }
        }}
      >
        <Label>
          {t.warehouse}
          <Input name="name" required maxLength={60} />
        </Label>
        <Label>
          {t.minimum}
          <Input
            name="minimum"
            type="number"
            step="0.001"
            min="0"
            max="999999999.999"
            required
            defaultValue="0"
          />
        </Label>
        <Button>{t.saveWarehouse}</Button>
      </form>
      <p role="status">{status}</p>
    </Card>
  );
}
