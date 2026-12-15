"use client";
import { LoadingState } from "@/components/ui/loading-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { Checkbox } from "@/components/ui/checkbox";

import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { OrganizationLogoField } from "./organization-logo";
import { Plus, Trash2 } from "@/components/ui/material-icons";
import {
  organizationDocumentSettingsSchema,
  supportedDocumentCodes,
  type OrganizationDocumentSettings,
} from "@pom/document-core";
import type { Locale } from "@pom/shared";
import { documentLabels } from "@/i18n/messages";
import { businessMessages } from "@/i18n/business-messages";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api";
import { settingsSchema } from "./contracts";
import { businessError, uploadFile } from "./helpers";
export function DocumentSettingsPanel({
  organizationId,
  csrf,
  locale,
}: {
  organizationId: string;
  csrf: string;
  locale: Locale;
}) {
  const t = businessMessages[locale],
    query = useQuery({
      queryKey: ["document-settings", organizationId],
      queryFn: async () =>
        settingsSchema.parse(
          await apiRequest(
            `/organizations/${organizationId}/document-settings`,
          ),
        ),
      retry: false,
    });
  return (
    <Card className="card business-card">
      <div className="management-heading">
        <h2>{t.documentSettings}</h2>
        <p>{t.footerHint}</p>
      </div>
      {query.isPending ? (
        <LoadingState>{t.loading}</LoadingState>
      ) : query.error ? (
        <Alert variant="destructive">
          <AlertDescription>
            {businessError(query.error, locale)}
          </AlertDescription>
        </Alert>
      ) : (
        <DocumentSettingsEditor
          organizationId={organizationId}
          csrf={csrf}
          locale={locale}
          initial={query.data.settings}
          revision={query.data.revision}
          onSaved={async () => {
            await query.refetch();
          }}
        />
      )}
    </Card>
  );
}
function DocumentSettingsEditor({
  organizationId,
  csrf,
  locale,
  initial,
  revision,
  onSaved,
}: {
  organizationId: string;
  csrf: string;
  locale: Locale;
  initial: OrganizationDocumentSettings;
  revision: number;
  onSaved: () => Promise<void>;
}) {
  const t = businessMessages[locale],
    [settings, setSettings] = useState(initial),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false),
    [baseRevision, setBaseRevision] = useState(revision),
    [templateType, setTemplateType] =
      useState<(typeof supportedDocumentCodes)[number]>("QTN");
  const template = settings.templates.find(
    (row) => row.type === templateType,
  ) ?? {
    type: templateType,
    layout: "standard" as const,
    showBanks: true,
    showHistory: false,
    footer: "",
  };
  function setTemplate(update: Partial<typeof template>) {
    setSettings((old) => ({
      ...old,
      templates: [
        ...old.templates.filter((row) => row.type !== templateType),
        { ...template, ...update },
      ],
    }));
  }
  const numbers = supportedDocumentCodes.map(
    (type) =>
      settings.numbering.find((n) => n.type === type) ?? {
        type,
        prefix: type,
        padding: 6,
        includeYear: true,
      },
  );
  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = organizationDocumentSettingsSchema.safeParse({
      ...settings,
      numbering: numbers,
    });
    if (!parsed.success) {
      setError(t.invalid);
      return;
    }
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const saved = settingsSchema.parse(
        await apiRequest(`/organizations/${organizationId}/document-settings`, {
          method: "PATCH",
          csrf,
          body: { settings: parsed.data, revision: baseRevision },
        }),
      );
      setSettings(saved.settings);
      setBaseRevision(saved.revision);
      setSaved(true);
      await onSaved();
    } catch (e) {
      setError(businessError(e, locale));
    } finally {
      setBusy(false);
    }
  }
  async function logo(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const uploaded = await uploadFile(organizationId, csrf, file, "logo");
      setSettings((old) => ({ ...old, logoFileId: uploaded.id }));
    } catch (e) {
      setError(businessError(e, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="business-form document-settings-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        <section className="form-section">
          <OrganizationLogoField
            organizationId={organizationId}
            locale={locale}
            logoFileId={settings.logoFileId}
            busy={busy}
            onFile={(file) => void logo(file)}
            onRemove={() =>
              setSettings((old) => ({ ...old, logoFileId: null }))
            }
          />
          <div className="form-grid">
            <Label>
              {t.footer}
              <Textarea
                value={settings.footer}
                maxLength={1000}
                rows={3}
                onChange={(e) =>
                  setSettings((old) => ({ ...old, footer: e.target.value }))
                }
              />
            </Label>
            <Label>
              {t.accent}
              <Input
                type="color"
                value={settings.accent}
                onChange={(e) =>
                  setSettings((old) => ({ ...old, accent: e.target.value }))
                }
              />
            </Label>
          </div>
        </section>
        <section className="form-section">
          <div className="section-heading">
            <h3>{t.bankAccounts}</h3>
            <Button
              variant="outline"
              type="button"
              disabled={settings.bankAccounts.length >= 10}
              onClick={() =>
                setSettings((old) => ({
                  ...old,
                  bankAccounts: [
                    ...old.bankAccounts,
                    {
                      id: crypto.randomUUID(),
                      bank: "",
                      accountName: "",
                      accountNumber: "",
                    },
                  ],
                }))
              }
            >
              <Plus size={16} />
              {t.addBank}
            </Button>
          </div>
          {!settings.bankAccounts.length && (
            <p className="muted">{t.noBanks}</p>
          )}
          {settings.bankAccounts.map((bank) => (
            <div key={bank.id} className="bank-row">
              {(["bank", "accountName", "accountNumber"] as const).map(
                (key) => (
                  <Label key={key}>
                    {t[key]}
                    <Input
                      value={bank[key]}
                      required
                      maxLength={
                        key === "bank" ? 100 : key === "accountName" ? 200 : 50
                      }
                      onChange={(e) =>
                        setSettings((old) => ({
                          ...old,
                          bankAccounts: old.bankAccounts.map((row) =>
                            row.id === bank.id
                              ? { ...row, [key]: e.target.value }
                              : row,
                          ),
                        }))
                      }
                    />
                  </Label>
                ),
              )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t.delete}
                onClick={() =>
                  setSettings((old) => ({
                    ...old,
                    bankAccounts: old.bankAccounts.filter(
                      (row) => row.id !== bank.id,
                    ),
                  }))
                }
              >
                <Trash2 size={17} />
              </Button>
            </div>
          ))}
        </section>
        <section className="form-section">
          <h3>{t.templates}</h3>
          <div className="form-grid">
            <Label>
              {t.documentType}
              <NativeSelect
                value={templateType}
                onChange={(e) =>
                  setTemplateType(e.target.value as typeof templateType)
                }
              >
                {supportedDocumentCodes.map((type) => (
                  <option value={type} key={type}>
                    {documentLabels[locale][type]}
                  </option>
                ))}
              </NativeSelect>
            </Label>
            <Label>
              {t.layout}
              <NativeSelect
                value={template.layout}
                onChange={(e) =>
                  setTemplate({
                    layout: e.target.value as "standard" | "compact",
                  })
                }
              >
                <option value="standard">{t.standard}</option>
                <option value="compact">{t.compact}</option>
              </NativeSelect>
            </Label>
            <Label className="checkbox-label">
              <Checkbox
                checked={template.showBanks}
                onCheckedChange={(checked) =>
                  setTemplate({ showBanks: checked === true })
                }
              />
              {t.showBanks}
            </Label>
            <Label className="full-field">
              {t.footer}
              <Textarea
                value={template.footer}
                maxLength={1000}
                rows={2}
                onChange={(e) => setTemplate({ footer: e.target.value })}
              />
            </Label>
          </div>
        </section>
        <section className="form-section">
          <h3>{t.numbering}</h3>
          <p className="notice">{t.numberHint}</p>
          <div className="numbering-list">
            {numbers.map((row) => (
              <div className="numbering-row" key={row.type}>
                <strong>{documentLabels[locale][row.type]}</strong>
                <Label>
                  {t.prefix}
                  <Input
                    value={row.prefix}
                    required
                    maxLength={20}
                    pattern="(?:[A-Z0-9_]|-)+"
                    onChange={(e) =>
                      setSettings((old) => ({
                        ...old,
                        numbering: numbers.map((n) =>
                          n.type === row.type
                            ? { ...n, prefix: e.target.value.toUpperCase() }
                            : n,
                        ),
                      }))
                    }
                  />
                </Label>
                <Label>
                  {t.padding}
                  <Input
                    type="number"
                    min={3}
                    max={8}
                    value={row.padding}
                    required
                    onChange={(e) =>
                      setSettings((old) => ({
                        ...old,
                        numbering: numbers.map((n) =>
                          n.type === row.type
                            ? { ...n, padding: Number(e.target.value) }
                            : n,
                        ),
                      }))
                    }
                  />
                </Label>
                <Label className="checkbox-label">
                  <Checkbox
                    checked={row.includeYear}
                    onCheckedChange={(checked) =>
                      setSettings((old) => ({
                        ...old,
                        numbering: numbers.map((n) =>
                          n.type === row.type
                            ? { ...n, includeYear: checked === true }
                            : n,
                        ),
                      }))
                    }
                  />
                  {t.includeYear}
                </Label>
              </div>
            ))}
          </div>
        </section>
        <div className="settings-actions">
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
      {saved && (
        <p role="status" className="success-message">
          {t.saved}
        </p>
      )}
    </form>
  );
}
