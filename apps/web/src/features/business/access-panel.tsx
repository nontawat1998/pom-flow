"use client";
import { FileText } from "@/components/ui/material-icons";
import { ActionIcon } from "@/components/ui/action-icon";
import { useConfirm } from "@/components/ui/confirmation-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { LoadingState } from "@/components/ui/loading-state";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";

import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, Pencil } from "@/components/ui/material-icons";
import { documentTypes, type Locale } from "@pom/shared";
import { documentLabels, messages } from "@/i18n/messages";
import { managementMessages } from "@/i18n/management-messages";
import { businessMessages } from "@/i18n/business-messages";
import { Button } from "@/components/ui/button";
import { AppDialog as Dialog } from "@/components/ui/app-dialog";
import { apiRequest } from "@/lib/api";
import { accessSchema } from "./contracts";
import { businessError } from "./helpers";
import type { z } from "zod";
type Data = z.infer<typeof accessSchema>;
type Role = Data["roles"][number];
const actions = [
  "view",
  "create",
  "edit",
  "delete",
  "submit",
  "approve",
  "reject",
  "cancel",
  "export",
] as const;
const resources = [
  "dashboard",
  "documents",
  "approvals",
  "master",
  "payments",
  ...documentTypes.map((d) => d.code),
];
export function resourceLabel(resource: string, locale: Locale) {
  return (
    documentLabels[locale][resource as keyof typeof documentLabels.en] ??
    messages[locale][resource as keyof typeof messages.en] ??
    businessMessages[locale][resource as "payments"] ??
    resource
  );
}
export function AccessPanel({
  organizationId,
  csrf,
  locale,
}: {
  organizationId: string;
  csrf: string;
  locale: Locale;
}) {
  const confirm = useConfirm(locale);
  const t = businessMessages[locale],
    client = useQueryClient(),
    [editor, setEditor] = useState<Role | "new" | null>(null),
    [error, setError] = useState("");
  const query = useQuery({
    queryKey: ["access", organizationId],
    queryFn: async () =>
      accessSchema.parse(
        await apiRequest(`/organizations/${organizationId}/access`),
      ),
    retry: false,
  });
  async function refresh() {
    await Promise.all([
      query.refetch(),
      client.invalidateQueries({ queryKey: ["members", organizationId] }),
      client.invalidateQueries({ queryKey: ["session"] }),
    ]);
  }
  async function remove(role: Role) {
    if (!(await confirm(t.confirmRole))) return;
    try {
      await apiRequest(`/organizations/${organizationId}/roles/${role.id}`, {
        method: "DELETE",
        csrf,
        body: {},
      });
      await refresh();
    } catch (e) {
      setError(businessError(e, locale));
    }
  }
  return (
    <section className="business-workspace">
      <Card className="card business-card">
        <div className="section-heading">
          <div>
            <h2>{t.access}</h2>
            <p className="muted">{t.customBusinessRoles}</p>
          </div>
          <Button onClick={() => setEditor("new")}>
            <Plus size={17} />
            {t.newRole}
          </Button>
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
        ) : (
          <div className="role-directory">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.roleName}</TableHead>
                  <TableHead>{t.permissions}</TableHead>
                  <TableHead>{managementMessages[locale].actions}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {query.data.roles.map((role) => (
                  <TableRow key={role.id}>
                    <TableCell>
                      <strong>{role.name}</strong>
                      {role.systemKey && (
                        <p className="muted">{t.systemRole}</p>
                      )}
                    </TableCell>
                    <TableCell>{role.grants.length}</TableCell>
                    <TableCell>
                      <div className="row-actions">
                        <ActionIcon
                          label={role.systemKey ? t.view : t.edit}
                          aria-label={`${role.systemKey ? t.view : t.edit} ${role.name}`}
                          onClick={() => setEditor(role)}
                        >
                          {role.systemKey ? (
                            <FileText size={18} />
                          ) : (
                            <Pencil size={18} />
                          )}
                        </ActionIcon>
                        {!role.systemKey && (
                          <ActionIcon
                            label={t.deleteRole}
                            aria-label={`${t.deleteRole} ${role.name}`}
                            onClick={() => void remove(role)}
                          >
                            <Trash2 size={17} />
                          </ActionIcon>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Card>
      {query.data && (
        <FeatureEditor
          key={JSON.stringify(query.data.features)}
          organizationId={organizationId}
          csrf={csrf}
          locale={locale}
          data={query.data}
          onSaved={refresh}
        />
      )}
      <Dialog
        open={editor !== null}
        onOpenChange={(v) => {
          if (!v) setEditor(null);
        }}
        title={editor === "new" ? t.newRole : t.permissions}
        close={t.close}
      >
        {editor && query.data && (
          <RoleEditor
            key={editor === "new" ? "new" : editor.id}
            initial={editor === "new" ? undefined : editor}
            organizationId={organizationId}
            csrf={csrf}
            locale={locale}
            features={query.data.features}
            onSaved={async () => {
              await refresh();
              setEditor(null);
            }}
            onCancel={() => setEditor(null)}
          />
        )}
      </Dialog>
    </section>
  );
}
function RoleEditor({
  initial,
  organizationId,
  csrf,
  locale,
  features,
  onSaved,
  onCancel,
}: {
  initial?: Role;
  organizationId: string;
  csrf: string;
  locale: Locale;
  features: Data["features"];
  onSaved: () => Promise<void>;
  onCancel: () => void;
}) {
  const t = businessMessages[locale],
    [name, setName] = useState(initial?.name ?? ""),
    [grants, setGrants] = useState(initial?.grants ?? []),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const readonly = !!initial?.systemKey;
  function change(resource: string, action: string, checked: boolean) {
    setGrants((old) => {
      let next = old.filter(
        (g) => g.resource !== resource || g.action !== action,
      );
      if (checked) {
        next.push({ resource, action });
        if (
          action !== "view" &&
          !next.some((g) => g.resource === resource && g.action === "view")
        )
          next.push({ resource, action: "view" });
        if (
          action === "create" &&
          ["REC", "PV", "CN", "DBN"].includes(resource)
        ) {
          const dependencies = [
            { resource: resource === "PV" ? "BILL" : "INV", action: "view" },
            ...(["REC", "PV"].includes(resource)
              ? [{ resource: "payments", action: "view" }]
              : []),
          ];
          for (const dep of dependencies)
            if (
              !next.some(
                (g) => g.resource === dep.resource && g.action === dep.action,
              )
            )
              next.push(dep);
        }
      } else if (action === "view") {
        next = next.filter((g) => g.resource !== resource);
        if (["INV", "BILL", "payments"].includes(resource))
          next = next.filter(
            (g) =>
              !(
                g.action === "create" &&
                (resource === "INV"
                  ? ["REC", "CN", "DBN"]
                  : resource === "BILL"
                    ? ["PV"]
                    : ["REC", "PV"]
                ).includes(g.resource)
              ),
          );
      }
      return next;
    });
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (readonly) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(
        `/organizations/${organizationId}/roles${initial ? "/" + initial.id : ""}`,
        {
          csrf,
          ...(initial ? { method: "PATCH" as const } : {}),
          body: { name, grants },
        },
      );
      await onSaved();
    } catch (e) {
      setError(businessError(e, locale));
    } finally {
      setBusy(false);
    }
  }
  const visible = documentTypes.filter(
    (d) =>
      features.find((f) => f.resource === d.code)?.enabled &&
      grants.some((g) => g.resource === d.code && g.action === "view"),
  );
  return (
    <form className="business-form access-form" onSubmit={submit}>
      <fieldset disabled={busy || readonly}>
        <Label>
          {t.roleName}
          <Input
            value={name}
            required
            minLength={2}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
        </Label>
        <div
          className="table-scroll permission-scroll"
          role="region"
          aria-label={t.permissions}
          tabIndex={0}
        >
          <Table className="permission-table">
            <TableHeader>
              <TableRow>
                <TableHead scope="col">
                  {managementMessages[locale].resource}
                </TableHead>
                {actions.map((a) => (
                  <TableHead key={a} scope="col">
                    {t[a]}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {resources.map((resource) => (
                <TableRow key={resource}>
                  <TableHead scope="row">
                    {resourceLabel(resource, locale)}
                  </TableHead>
                  {actions.map((action) => (
                    <TableCell key={action}>
                      <Checkbox
                        aria-label={`${resourceLabel(resource, locale)} ${t[action]}`}
                        checked={grants.some(
                          (g) => g.resource === resource && g.action === action,
                        )}
                        onCheckedChange={(checked) =>
                          change(resource, action, checked === true)
                        }
                      />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </fieldset>
      <section className="role-preview">
        <h3>{t.preview}</h3>
        <div>
          {visible.map((d) => (
            <Badge className="badge" key={d.code}>
              {documentLabels[locale][d.code]}
            </Badge>
          ))}
        </div>
      </section>
      {error && (
        <Alert variant="destructive" className="account-error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="settings-actions">
        <Button type="button" variant="outline" onClick={onCancel}>
          {t.close}
        </Button>
        {!readonly && (
          <Button type="submit" disabled={busy}>
            {busy ? t.loading : t.save}
          </Button>
        )}
      </div>
    </form>
  );
}
function FeatureEditor({
  organizationId,
  csrf,
  locale,
  data,
  onSaved,
}: {
  organizationId: string;
  csrf: string;
  locale: Locale;
  data: Data;
  onSaved: () => Promise<void>;
}) {
  const t = businessMessages[locale],
    [features, setFeatures] = useState(data.features),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function save() {
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/organizations/${organizationId}/features`, {
        method: "PATCH",
        csrf,
        body: {
          features: features.map(({ resource, enabled }) => ({
            resource,
            enabled,
          })),
        },
      });
      await onSaved();
    } catch (e) {
      setError(businessError(e, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="card business-card">
      <h2>{t.menus}</h2>
      <div className="feature-grid">
        {resources.map((resource) => (
          <Label key={resource} className="checkbox-label">
            <Checkbox
              disabled={busy}
              checked={
                features.find((f) => f.resource === resource)?.enabled ?? false
              }
              onCheckedChange={(checked) =>
                setFeatures((old) => [
                  ...old.filter((f) => f.resource !== resource),
                  { resource, enabled: checked === true },
                ])
              }
            />
            {resourceLabel(resource, locale)}
          </Label>
        ))}
      </div>
      {error && (
        <Alert variant="destructive" className="account-error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="settings-actions">
        <Button onClick={() => void save()} disabled={busy}>
          {busy ? t.loading : t.save}
        </Button>
      </div>
    </Card>
  );
}
