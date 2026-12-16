"use client";
import { p5Messages } from "@/i18n/p5-messages";
import { memberProfileMessages } from "@/i18n/member-profile-messages";
import { notify } from "@/components/ui/notifications";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "@/components/ui/collapsible";
import { EntityPicker } from "@/components/ui/entity-picker";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";

import { useState, useRef, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "@/components/ui/material-icons";
import {
  calculateDocument,
  documentInputSchema,
  documentDetailsSchema,
  documentPartyKind,
  partyProfileSchema,
  validateDocumentDetails,
  type DocumentInput,
} from "@pom/document-core";
import { can, type AccessContext, type Locale } from "@pom/shared";
import { MoneyInput, groupDecimal } from "@/components/ui/money-input";
import { Button } from "@/components/ui/button";
import { AppDialog as Dialog } from "@/components/ui/app-dialog";
import { apiRequest } from "@/lib/api";

import { documentMessages } from "@/i18n/document-messages";
import { businessMessages } from "@/i18n/business-messages";
import { managementMessages } from "@/i18n/management-messages";
import { collaborationMessages } from "@/i18n/collaboration-messages";
import { MasterEditor } from "@/features/business/master-data-panel";
import {
  partyListSchema,
  productListSchema,
  type PartyRow,
  type ProductRow,
} from "@/features/business/contracts";
import { businessError } from "@/features/business/helpers";
import {
  today,
  savedDocumentSchema,
  type DocumentDetail,
  type SavedDocument,
} from "./contracts";
type Line = DocumentInput["items"][number] & { key: string };
export function DocumentForm({
  type,
  organizationId,
  csrf,
  locale,
  onSaved,
  onCancel,
  initial,
  seed,
  access = { enabled: [], grants: [] },
}: {
  type: DocumentInput["type"];
  organizationId: string;
  csrf: string;
  locale: Locale;
  onSaved: (doc: SavedDocument) => Promise<void>;
  onCancel: () => void;
  initial?: DocumentDetail;
  seed?: DocumentInput;
  access?: AccessContext;
}) {
  const t = documentMessages[locale],
    b = businessMessages[locale],
    m = managementMessages[locale],
    client = useQueryClient(),
    start = initial ?? seed;
  const stock = ["GRN", "DN"].includes(type);
  const warehouses = useQuery({
    queryKey: ["warehouses", organizationId],
    enabled: stock,
    queryFn: async () =>
      (await apiRequest(
        "/organizations/" + organizationId + "/warehouses",
      )) as { name: string }[],
  });
  const blank = (): Line => ({
    key: crypto.randomUUID(),
    productId: null,
    sku: "",
    unit: "",
    description: "",
    quantity: "1",
    unitPrice: "0",
    discount: "0",
  });
  const [items, setItems] = useState<Line[]>(
    start
      ? start.items.map((item) => ({
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          discount: item.discount,
          productId: item.productId ?? null,
          sku: item.sku ?? "",
          unit: item.unit ?? "",
          key: crypto.randomUUID(),
        }))
      : [blank()],
  );
  const [date, setDate] = useState(start?.date ?? today()),
    [partyId, setPartyId] = useState(start?.partyId ?? ""),
    [party, setParty] = useState(start?.party ?? ""),
    [snapshot, setSnapshot] = useState(
      partyProfileSchema.parse(start?.partySnapshot ?? {}),
    );
  const [recipientOpen, setRecipientOpen] = useState(false);
  const [details, setDetails] = useState(
    documentDetailsSchema.parse(
      start?.details ?? {
        taxMode: ["WHT", "GRN", "DN", "AR", "CON"].includes(type)
          ? "none"
          : "exclusive",
      },
    ),
  );
  const [taxRate, setTaxRate] = useState(
      start?.taxRate ??
        (["WHT", "GRN", "DN", "AR", "CON"].includes(type) ? "0" : "7"),
    ),
    [outputLocale, setOutputLocale] = useState<Locale>(
      start?.outputLocale ?? locale,
    ),
    [reference, setReference] = useState(start?.reference ?? ""),
    [remarks, setRemarks] = useState(start?.remarks ?? "");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [quick, setQuick] = useState<"parties" | "catalog" | null>(null),
    [partySearch, setPartySearch] = useState(""),
    [productSearch, setProductSearch] = useState(""),
    [refreshIssuer, setRefreshIssuer] = useState(false);
  const keys = useRef(new Map<string, string>());
  const sourceLocked = !!seed?.source || !!initial?.links.length;
  const noteAdjustment = ["CN", "DBN"].includes(type);
  const taxLocked =
    sourceLocked && ["CN", "DBN", "TAX", "REC", "PV"].includes(type);
  const requiredPartyKind = documentPartyKind(type);
  const parties = useQuery({
    queryKey: [
      "master",
      organizationId,
      "parties",
      partySearch,
      requiredPartyKind,
    ],
    queryFn: async () =>
      partyListSchema.parse(
        await apiRequest(
          `/organizations/${organizationId}/parties?q=${encodeURIComponent(partySearch)}${requiredPartyKind ? `&partyKind=${requiredPartyKind}` : ""}`,
        ),
      ),
    enabled: can(access, "master"),
    retry: false,
  });
  const products = useQuery({
    queryKey: ["master", organizationId, "catalog", productSearch],
    queryFn: async () =>
      productListSchema.parse(
        await apiRequest(
          `/organizations/${organizationId}/catalog?q=${encodeURIComponent(productSearch)}`,
        ),
      ),
    enabled: can(access, "master"),
    retry: false,
  });
  const clean = items.map(({ key, ...item }) => {
    void key;
    return item;
  });
  const raw = {
    type,
    date,
    party,
    partyId: partyId || null,
    partySnapshot: { ...snapshot, legalName: snapshot.legalName || party },
    details,
    taxRate,
    outputLocale,
    reference,
    remarks,
    items: clean,
    refreshIssuer,
    ...(seed?.source ? { source: seed.source } : {}),
  };
  let totals: ReturnType<typeof calculateDocument> | null = null;
  try {
    totals = calculateDocument(
      documentInputSchema.parse({
        ...raw,
        party: party || "_",
        items: clean.map((item) => ({
          ...item,
          description: item.description || "_",
        })),
      }),
    );
  } catch {}
  const update = (key: string, field: keyof Line, value: string) =>
    setItems((old) =>
      old.map((item) =>
        item.key === key ? { ...item, [field]: value } : item,
      ),
    );
  function chooseParty(row: PartyRow) {
    setPartyId(row.id);
    setParty(row.name);
    setSnapshot({
      ...row.profile,
      legalName: row.profile.legalName || row.name,
    });
    if (row.creditDays && ["INV", "BN", "BILL", "PO"].includes(type)) {
      const d = new Date(date + "T00:00:00Z");
      d.setUTCDate(d.getUTCDate() + row.creditDays);
      setDetails((old) => ({ ...old, dueDate: d.toISOString().slice(0, 10) }));
    }
  }
  function chooseProduct(row: ProductRow, key?: string) {
    if (key)
      setItems((old) =>
        old.map((line) =>
          line.key === key
            ? {
                ...line,
                productId: row.id,
                sku: row.sku,
                unit: row.unit,
                description: row.description || row.name,
                unitPrice: row.unitPrice,
              }
            : line,
        ),
      );
    else
      setItems((old) => [
        ...old,
        {
          ...blank(),
          productId: row.id,
          sku: row.sku,
          unit: row.unit,
          description: row.description || row.name,
          unitPrice: row.unitPrice,
        },
      ]);
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const parsed = documentInputSchema.safeParse(raw);
    if (!parsed.success) {
      setError(b.invalid);
      notify(b.invalid, true);
      return;
    }
    try {
      validateDocumentDetails(parsed.data);
      calculateDocument(parsed.data);
    } catch {
      setError(b.invalid);
      notify(b.invalid, true);
      return;
    }
    setBusy(true);
    setError("");
    const body = JSON.stringify(parsed.data);
    let key = keys.current.get(body);
    if (!key) {
      key = crypto.randomUUID();
      keys.current.set(body, key);
    }
    try {
      const doc = savedDocumentSchema.parse(
        await apiRequest(
          `/organizations/${organizationId}/documents${initial ? "/" + initial.id : ""}`,
          {
            csrf,
            body: initial
              ? { ...parsed.data, revision: initial.revision }
              : parsed.data,
            ...(initial
              ? { method: "PATCH" as const }
              : { idempotencyKey: key }),
          },
        ),
      );
      await onSaved(doc);
    } catch (e) {
      setError(businessError(e, locale));
    } finally {
      setBusy(false);
    }
  }
  const detail = (key: keyof typeof details, value: string) =>
    setDetails((old) => ({
      ...old,
      [key]:
        value ||
        ([
          "dueDate",
          "validUntil",
          "deliveryDate",
          "contractStart",
          "contractEnd",
        ].includes(key)
          ? undefined
          : ""),
    }));
  const dateKeys: {
    key:
      | "dueDate"
      | "validUntil"
      | "deliveryDate"
      | "contractStart"
      | "contractEnd";
    required?: boolean;
  }[] =
    type === "CON"
      ? [
          { key: "contractStart", required: true },
          { key: "contractEnd", required: true },
        ]
      : [
          ...(["INV", "BN", "BILL", "PO"].includes(type)
            ? [{ key: "dueDate" as const }]
            : []),
          ...(["QTN", "RFQ"].includes(type)
            ? [{ key: "validUntil" as const }]
            : []),
          ...(["SO", "DN", "PO", "GRN"].includes(type)
            ? [{ key: "deliveryDate" as const }]
            : []),
        ];
  return (
    <>
      <form className="document-form business-document-form" onSubmit={submit}>
        <p className={sourceLocked ? "notice" : "form-hint muted"}>
          {sourceLocked
            ? noteAdjustment
              ? b.noteAdjustment
              : b.convertedLocked
            : t.draftOnly}
        </p>
        <fieldset disabled={busy}>
          <section className="form-section">
            <div className="form-grid">
              <Label>
                {t.date}
                <Input
                  name="date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  required
                />
              </Label>
              <Label>
                {t.reference}
                <Input
                  name="reference"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  maxLength={120}
                />
              </Label>
            </div>
          </section>
          <section className="form-section">
            <div className="section-heading">
              <h3>{b.partyDetails}</h3>
              {can(access, "master", "create") && !sourceLocked && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setQuick("parties")}
                >
                  <Plus size={16} />
                  {b.newParty}
                </Button>
              )}
            </div>
            {can(access, "master") && !sourceLocked && (
              <Label>
                {b.selectParty}
                <EntityPicker
                  value={partyId}
                  label={b.selectParty}
                  selectedLabel={party}
                  query={partySearch}
                  onSearch={setPartySearch}
                  options={[
                    { value: "", label: b.manual },
                    ...(parties.data?.rows ?? []).map((row) => ({
                      value: row.id,
                      label: row.name,
                    })),
                  ]}
                  pending={parties.isPending}
                  searchLabel={b.search}
                  empty={b.empty}
                  onChange={(value) => {
                    const found = parties.data?.rows.find(
                      (row) => row.id === value,
                    );
                    if (found) chooseParty(found);
                    else setPartyId("");
                  }}
                />
              </Label>
            )}
            {(parties.error || products.error) && can(access, "master") && (
              <Alert variant="destructive" className="account-error">
                <AlertDescription>
                  {businessError(parties.error ?? products.error, locale)}
                </AlertDescription>
              </Alert>
            )}
            {!partyId && !sourceLocked ? (
              <Label>
                {t.party}
                <Input
                  name="party"
                  value={party}
                  onChange={(e) => setParty(e.target.value)}
                  required
                  maxLength={200}
                  readOnly={!!partyId || sourceLocked}
                />
              </Label>
            ) : sourceLocked ? (
              <p className="selected-party">{party}</p>
            ) : null}
            <Collapsible
              className="recipient-details"
              open={recipientOpen}
              onOpenChange={setRecipientOpen}
            >
              <CollapsibleTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  className="justify-start px-0"
                >
                  {m.address} / {m.taxId}
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent className="pt-4">
                <div className="form-grid">
                  {(
                    ["legalName", "taxId", "branch", "phone", "email"] as const
                  ).map((key) => (
                    <Label key={key}>
                      {m[key]}
                      <Input
                        type={key === "email" ? "email" : "text"}
                        value={snapshot[key]}
                        maxLength={
                          key === "legalName"
                            ? 200
                            : key === "email"
                              ? 254
                              : key === "taxId"
                                ? 30
                                : key === "phone"
                                  ? 60
                                  : 100
                        }
                        readOnly={!!partyId || sourceLocked}
                        onChange={(e) =>
                          setSnapshot((old) => ({
                            ...old,
                            [key]: e.target.value,
                          }))
                        }
                      />
                    </Label>
                  ))}
                  <Label className="full-field">
                    {m.address}
                    <Textarea
                      value={snapshot.address}
                      maxLength={1000}
                      rows={3}
                      readOnly={!!partyId || sourceLocked}
                      onChange={(e) =>
                        setSnapshot((old) => ({
                          ...old,
                          address: e.target.value,
                        }))
                      }
                    />
                  </Label>
                </div>
              </CollapsibleContent>
            </Collapsible>
          </section>
          <section className="form-section">
            <div className="section-heading">
              <h3>{t.description}</h3>
              {can(access, "master", "create") && !sourceLocked && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setQuick("catalog")}
                >
                  <Plus size={16} />
                  {b.newProduct}
                </Button>
              )}
            </div>
            <div className="line-items">
              {items.map((item, index) => (
                <div className="line-item business-line-item" key={item.key}>
                  {can(access, "master") && !sourceLocked && (
                    <Label className="catalog-choice">
                      {b.selectProduct}
                      <EntityPicker
                        value={item.productId ?? ""}
                        label={b.selectProduct}
                        selectedLabel={item.sku}
                        query={productSearch}
                        onSearch={setProductSearch}
                        searchLabel={b.search}
                        empty={b.empty}
                        pending={products.isPending}
                        options={[
                          { value: "", label: b.manual },
                          ...(products.data?.rows ?? []).map((row) => ({
                            value: row.id,
                            label: row.sku + " · " + row.name,
                          })),
                        ]}
                        onChange={(value) => {
                          const found = products.data?.rows.find(
                            (row) => row.id === value,
                          );
                          if (found) chooseProduct(found, item.key);
                          else
                            setItems((old) =>
                              old.map((line) =>
                                line.key === item.key
                                  ? { ...line, productId: null, sku: "" }
                                  : line,
                              ),
                            );
                        }}
                      />
                    </Label>
                  )}
                  <Label className="item-description">
                    {t.description} {index + 1}
                    <Input
                      required
                      maxLength={500}
                      value={item.description}
                      disabled={sourceLocked && !noteAdjustment}
                      onChange={(e) =>
                        update(item.key, "description", e.target.value)
                      }
                    />
                  </Label>
                  <Label>
                    {b.unit}
                    <Input
                      maxLength={30}
                      value={item.unit}
                      disabled={sourceLocked}
                      onChange={(e) => update(item.key, "unit", e.target.value)}
                    />
                  </Label>
                  {(["quantity", "unitPrice", "discount"] as const).map(
                    (field) => (
                      <Label key={field}>
                        {t[field]}
                        {field === "quantity" ? (
                          <Input
                            inputMode="decimal"
                            value={item.quantity}
                            required
                            disabled={sourceLocked}
                            onChange={(e) =>
                              update(item.key, field, e.target.value)
                            }
                          />
                        ) : (
                          <MoneyInput
                            value={item[field]}
                            required
                            disabled={sourceLocked && !noteAdjustment}
                            onChange={(value) => update(item.key, field, value)}
                          />
                        )}
                      </Label>
                    ),
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`${t.remove} ${index + 1}`}
                    disabled={sourceLocked || items.length === 1}
                    onClick={() =>
                      setItems((old) =>
                        old.filter((line) => line.key !== item.key),
                      )
                    }
                  >
                    <Trash2 size={17} />
                  </Button>
                </div>
              ))}
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={sourceLocked || items.length >= 100}
              onClick={() => setItems((old) => [...old, blank()])}
            >
              <Plus size={17} />
              {t.add}
            </Button>
          </section>
          <section className="form-section">
            <h3>{b.details}</h3>
            <div className="form-grid">
              {stock && (
                <Label>
                  {p5Messages[locale].warehouse}
                  <NativeSelect
                    value={details.warehouse ?? ""}
                    onChange={(e) =>
                      setDetails({
                        ...details,
                        warehouse: e.target.value || undefined,
                      })
                    }
                  >
                    <option value="">{p5Messages[locale].main}</option>
                    {warehouses.data?.map((w) => (
                      <option value={w.name} key={w.name}>
                        {w.name}
                      </option>
                    ))}
                  </NativeSelect>
                  {warehouses.error && <span role="alert">{b.error}</span>}
                </Label>
              )}
              {dateKeys.map(({ key, required }) => (
                <Label key={key}>
                  {b[key]}
                  <Input
                    type="date"
                    value={details[key] ?? ""}
                    required={required}
                    min={key === "contractEnd" ? details.contractStart : date}
                    onChange={(e) => detail(key, e.target.value)}
                  />
                </Label>
              ))}
              <Label>
                {memberProfileMessages[locale].recipient}
                <Input
                  value={details.recipientName}
                  maxLength={200}
                  onChange={(e) => detail("recipientName", e.target.value)}
                  autoComplete="off"
                />
              </Label>
              <Label>
                {b.paymentTerms}
                <Textarea
                  value={details.paymentTerms}
                  maxLength={1000}
                  onChange={(e) => detail("paymentTerms", e.target.value)}
                  rows={2}
                />
              </Label>
              <Label>
                {b.deliveryTerms}
                <Textarea
                  value={details.deliveryTerms}
                  maxLength={1000}
                  onChange={(e) => detail("deliveryTerms", e.target.value)}
                  rows={2}
                />
              </Label>
              <Label>
                {b.taxMode}
                <NativeSelect
                  value={details.taxMode}
                  disabled={taxLocked}
                  onChange={(e) =>
                    setDetails((old) => ({
                      ...old,
                      taxMode: e.target.value as typeof old.taxMode,
                    }))
                  }
                >
                  {(["exclusive", "inclusive", "none"] as const).map((key) => (
                    <option key={key} value={key}>
                      {b[key]}
                    </option>
                  ))}
                </NativeSelect>
              </Label>
              <Label>
                {t.taxRate}
                <Input
                  inputMode="decimal"
                  value={taxRate}
                  required
                  onChange={(e) => setTaxRate(e.target.value)}
                  disabled={taxLocked || details.taxMode === "none"}
                />
              </Label>
              <Label>
                {b.withholdingRate}
                <Input
                  inputMode="decimal"
                  type="number"
                  min={type === "WHT" ? 0.01 : 0}
                  max={100}
                  step="0.01"
                  value={details.withholdingRate}
                  disabled={taxLocked}
                  required
                  onChange={(e) => detail("withholdingRate", e.target.value)}
                />
              </Label>
              {type === "WHT" && (
                <Label>
                  {b.incomeType}
                  <Input
                    value={details.incomeType}
                    required
                    maxLength={200}
                    onChange={(e) => detail("incomeType", e.target.value)}
                  />
                </Label>
              )}
              <Label>
                {collaborationMessages[locale].pdfLanguage}
                <NativeSelect
                  value={outputLocale}
                  onChange={(e) => setOutputLocale(e.target.value as Locale)}
                >
                  <option value="th">ไทย</option>
                  <option value="en">English</option>
                  <option value="zh-CN">简体中文</option>
                </NativeSelect>
              </Label>
            </div>
            <Label className="remarks-field">
              {t.remarks}
              <Textarea
                name="remarks"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                maxLength={4000}
                required={type === "CON"}
                rows={3}
              />
            </Label>
            {initial && (
              <Label className="checkbox-label">
                <Checkbox
                  checked={refreshIssuer}
                  onCheckedChange={(checked) =>
                    setRefreshIssuer(checked === true)
                  }
                />
                {b.refreshIssuer}
              </Label>
            )}
          </section>
        </fieldset>
        <dl className="form-totals">
          {(
            ["subtotal", "tax", "total", "withholding", "netPayable"] as const
          ).map((key) => (
            <div key={key}>
              <dt>
                {key === "withholding"
                  ? b.withholding
                  : key === "netPayable"
                    ? b.netPayable
                    : t[key]}
              </dt>
              <dd>{totals ? groupDecimal(totals[key], true) : "—"} THB</dd>
            </div>
          ))}
        </dl>
        {error && (
          <Alert variant="destructive" className="account-error">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="document-form-actions">
          <Button
            variant="outline"
            type="button"
            disabled={busy}
            onClick={onCancel}
          >
            {t.cancel}
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? t.saving : t.save}
          </Button>
        </div>
      </form>
      <Dialog
        open={quick !== null}
        onOpenChange={(open) => {
          if (!open) setQuick(null);
        }}
        title={quick === "parties" ? b.newParty : b.newProduct}
        close={b.close}
      >
        {quick && (
          <MasterEditor
            key={quick}
            kind={quick}
            defaultPartyKind={requiredPartyKind}
            organizationId={organizationId}
            csrf={csrf}
            locale={locale}
            onCancel={() => setQuick(null)}
            onSaved={async (row) => {
              await client.invalidateQueries({
                queryKey: ["master", organizationId],
              });
              if ("profile" in row) chooseParty(row);
              else
                chooseProduct(
                  row,
                  items.find((line) => !line.description)?.key,
                );
              setQuick(null);
            }}
          />
        )}
      </Dialog>
    </>
  );
}
