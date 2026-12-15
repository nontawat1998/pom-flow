"use client";
import { ActionIcon } from "@/components/ui/action-icon";
import {
  Signature,
  ManageMember,
  SuspendMember,
  ActivateMember,
} from "@/components/ui/material-icons";
import { memberProfileMessages } from "@/i18n/member-profile-messages";
import { Pencil } from "@/components/ui/material-icons";
import { MemberSignature } from "./member-signature";
import { signatureMessages } from "@/i18n/signature-messages";
import { notificationMessages } from "@/i18n/notification-messages";
import { OperationsPanel } from "@/features/business/operations-panel";
import { operationsMessages } from "@/i18n/operations-messages";
import { usePreference } from "@/hooks/use-preference";
import { uxMessages } from "@/i18n/ux-messages";
import { useConfirm } from "@/components/ui/confirmation-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

import { DocumentSettingsPanel } from "@/features/business/document-settings-panel";
import { AccessPanel } from "@/features/business/access-panel";
import { businessMessages } from "@/i18n/business-messages";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Trash2,
  Users,
  GitBranch,
  Building2,
  Search,
} from "@/components/ui/material-icons";
import { supportedDocumentCodes, type WorkflowInput } from "@pom/document-core";
import type { Locale } from "@pom/shared";
import { documentLabels } from "@/i18n/messages";
import { collaborationMessages } from "@/i18n/collaboration-messages";
import { ProfilePanel } from "./profile-panel";
import { AppDialog as Dialog } from "@/components/ui/app-dialog";
import { managementMessages } from "@/i18n/management-messages";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api";
import {
  memberDataSchema,
  workflowDataSchema,
  type MemberData,
  type WorkflowData,
} from "./contracts";
import { collaborationError } from "./error-message";
export function roleLabel(
  key: string | null | undefined,
  name: string,
  locale: Locale,
) {
  const t = collaborationMessages[locale];
  return [
    "owner",
    "admin",
    "sales",
    "purchasing",
    "approver",
    "viewer",
  ].includes(key ?? "")
    ? t[
        key as
          | "owner"
          | "admin"
          | "sales"
          | "purchasing"
          | "approver"
          | "viewer"
      ]
    : name;
}
export function SettingsPanel({
  organizationId,
  csrf,
  userId,
  roleKey,
  locale,
}: {
  organizationId: string;
  csrf: string;
  userId: string;
  roleKey: string;
  locale: Locale;
}) {
  const t = collaborationMessages[locale];
  const m = managementMessages[locale];
  const b = businessMessages[locale];
  const [tab, setTab] = usePreference("pom.settings.tab", "members");
  const members = useQuery({
    queryKey: ["members", organizationId],
    queryFn: async () =>
      memberDataSchema.parse(
        await apiRequest(`/organizations/${organizationId}/members`),
      ),
    retry: false,
  });
  const workflows = useQuery({
    queryKey: ["workflows", organizationId],
    queryFn: async () =>
      workflowDataSchema.parse(
        await apiRequest(`/organizations/${organizationId}/workflows`),
      ),
    retry: false,
  });
  return (
    <Tabs value={tab} onValueChange={setTab} className="settings-workspace">
      <Label className="mobile-settings-select">
        {b.setupOrganization}
        <NativeSelect value={tab} onChange={(e) => setTab(e.target.value)}>
          {[
            ["profile", m.profile],
            ["members", t.members],
            ["workflows", t.workflows],
            ["document-settings", b.documentSettings],
            ["access", b.access],
            ["audit", operationsMessages[locale].audit],
          ].map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </NativeSelect>
      </Label>
      <TabsList className="settings-tabs" aria-label={t.members}>
        <TabsTrigger value="profile">
          <Building2 size={18} />
          {m.profile}
        </TabsTrigger>
        <TabsTrigger value="members">
          <Users size={18} />
          {t.members}
        </TabsTrigger>
        <TabsTrigger value="workflows">
          <GitBranch size={18} />
          {t.workflows}
        </TabsTrigger>
        <TabsTrigger value="document-settings">
          {b.documentSettings}
        </TabsTrigger>
        <TabsTrigger value="access">{b.access}</TabsTrigger>
        <TabsTrigger value="audit">
          {operationsMessages[locale].audit}
        </TabsTrigger>
      </TabsList>
      <TabsContent value={tab}>
        {tab === "audit" ? (
          <OperationsPanel
            key={organizationId}
            organizationId={organizationId}
            locale={locale}
            mode="audit"
          />
        ) : tab === "document-settings" ? (
          <DocumentSettingsPanel
            organizationId={organizationId}
            csrf={csrf}
            locale={locale}
          />
        ) : tab === "access" ? (
          <AccessPanel
            organizationId={organizationId}
            csrf={csrf}
            locale={locale}
          />
        ) : tab === "profile" ? (
          <ProfilePanel
            organizationId={organizationId}
            csrf={csrf}
            locale={locale}
          />
        ) : members.isPending || workflows.isPending ? (
          <Card className="card empty" role="status">
            {t.saving}
          </Card>
        ) : members.error || workflows.error ? (
          <Card className="card empty">
            <Alert variant="destructive">
              <AlertDescription>{t.error}</AlertDescription>
            </Alert>
            <Button
              variant="outline"
              onClick={() => {
                void members.refetch();
                void workflows.refetch();
              }}
            >
              {t.back}
            </Button>
          </Card>
        ) : (
          members.data &&
          workflows.data &&
          (tab === "members" ? (
            <MemberManager
              organizationId={organizationId}
              csrf={csrf}
              userId={userId}
              roleKey={roleKey}
              locale={locale}
              data={members.data}
            />
          ) : (
            <WorkflowManager
              userId={userId}
              organizationId={organizationId}
              csrf={csrf}
              locale={locale}
              data={workflows.data}
              members={members.data}
            />
          ))
        )}
      </TabsContent>
    </Tabs>
  );
}
function MemberManager({
  organizationId,
  csrf,
  userId,
  roleKey,
  locale,
  data,
}: {
  organizationId: string;
  csrf: string;
  userId: string;
  roleKey: string;
  locale: Locale;
  data: MemberData;
}) {
  const names = memberProfileMessages[locale];
  const [nameMember, setNameMember] = useState<
    MemberData["members"][number] | null
  >(null);
  const confirm = useConfirm(locale);
  const t = collaborationMessages[locale];
  const client = useQueryClient();
  const m = managementMessages[locale];
  const b = businessMessages[locale];
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<MemberData["members"][number] | null>(
    null,
  );
  const [signatureMember, setSignatureMember] = useState<
    MemberData["members"][number] | null
  >(null);
  const [search, setSearch] = useState("");
  const [existing, setExisting] = useState(false);
  const [memberRoleId, setMemberRoleId] = useState(
    data.roles.find((role) => role.key === "sales")?.id ?? "",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const choices = data.roles.filter(
    (role) =>
      [
        "sales",
        "purchasing",
        "approver",
        "viewer",
        ...(roleKey === "owner" ? ["admin"] : []),
      ].includes(role.key ?? "") || role.key === null,
  );
  async function execute(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await action();
      await client.invalidateQueries({ queryKey: ["members", organizationId] });
      setSaved(true);
    } catch (err) {
      setError(collaborationError(err, locale));
    } finally {
      setBusy(false);
    }
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    void execute(async () => {
      await apiRequest(`/organizations/${organizationId}/members`, {
        body: {
          email: values.get("email"),
          ...(data.namesEnabled
            ? {
                firstName: values.get("firstName"),
                lastName: values.get("lastName"),
              }
            : {}),
          roleId: memberRoleId,
          existing,
          ...(!existing ? { password: values.get("password") } : {}),
        },
        csrf,
      });
      form.reset();
      setMemberRoleId(
        choices.find((role) => role.key === "sales")?.id ??
          choices[0]?.id ??
          "",
      );
      setOpen(false);
    });
  }
  return (
    <>
      <Dialog
        open={!!nameMember}
        onOpenChange={(open) => {
          if (!open) setNameMember(null);
        }}
        title={names.edit}
        close={m.close}
      >
        {nameMember && (
          <form
            className="member-form"
            onSubmit={(event) => {
              event.preventDefault();
              const values = new FormData(event.currentTarget);
              void execute(async () => {
                await apiRequest(
                  `/organizations/${organizationId}/members/${nameMember.userId}/profile`,
                  {
                    method: "PATCH",
                    csrf,
                    body: {
                      firstName: values.get("firstName"),
                      lastName: values.get("lastName"),
                    },
                  },
                );
                setNameMember(null);
              });
            }}
          >
            <p className="muted">{nameMember.email}</p>
            {!data.namesEnabled && (
              <Alert>
                <AlertDescription>{names.notReady}</AlertDescription>
              </Alert>
            )}
            <div className="form-grid">
              <Label>
                {names.firstName}
                <Input
                  name="firstName"
                  defaultValue={nameMember.firstName}
                  maxLength={100}
                  required
                />
              </Label>
              <Label>
                {names.lastName}
                <Input
                  name="lastName"
                  defaultValue={nameMember.lastName}
                  maxLength={100}
                  required
                />
              </Label>
            </div>
            <div className="settings-actions">
              <Button type="submit" disabled={busy || !data.namesEnabled}>
                {names.save}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
      <Dialog
        open={!!signatureMember}
        onOpenChange={(open) => {
          if (!open) setSignatureMember(null);
        }}
        title={signatureMessages[locale].title}
        close={m.close}
      >
        {signatureMember && (
          <MemberSignature
            organizationId={organizationId}
            userId={signatureMember.userId}
            email={signatureMember.email}
            fullName={[signatureMember.firstName, signatureMember.lastName]
              .filter(Boolean)
              .join(" ")}
            csrf={csrf}
            locale={locale}
          />
        )}
      </Dialog>
      <Dialog
        open={!!editing}
        onOpenChange={(value) => {
          if (!value) setEditing(null);
        }}
        title={m.editMember}
        close={m.close}
      >
        {editing && (
          <form
            className="member-form"
            onSubmit={(event) => {
              event.preventDefault();
              void execute(async () => {
                await apiRequest(
                  `/organizations/${organizationId}/members/${editing.userId}`,
                  {
                    method: "PATCH",
                    csrf,
                    body: { roleId: editing.roleId, active: editing.active },
                  },
                );
                setEditing(null);
              });
            }}
          >
            <p className="notice">{editing.email}</p>
            <Label>
              {t.role}
              <NativeSelect
                disabled={busy}
                name="roleId"
                value={editing.roleId}
                onChange={(event) =>
                  setEditing({ ...editing, roleId: event.target.value })
                }
              >
                {choices.map((role) => (
                  <option key={role.id} value={role.id}>
                    {roleLabel(role.key, role.name, locale)}
                  </option>
                ))}
              </NativeSelect>
            </Label>
            <Label className="checkbox-label">
              <Checkbox
                disabled={busy}
                checked={editing.active}
                onCheckedChange={(checked) =>
                  setEditing({ ...editing, active: checked === true })
                }
              />
              {m.active}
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
                onClick={() => setEditing(null)}
                disabled={busy}
              >
                {m.cancel}
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? t.saving : t.save}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={t.createMember}
        close={m.close}
      >
        <section className="settings-editor">
          <div className="section-heading">
            <h2>{t.createMember}</h2>
          </div>
          <p className="notice">{t.membersHint}</p>
          <form className="member-form" onSubmit={submit}>
            <fieldset disabled={busy}>
              {!data.namesEnabled && (
                <Alert>
                  <AlertDescription>{names.notReady}</AlertDescription>
                </Alert>
              )}

              <Label className="checkbox-label">
                <Checkbox
                  checked={existing}
                  onCheckedChange={(checked) => setExisting(checked === true)}
                />
                {t.existing}
              </Label>
              <div className="form-grid">
                {
                  <>
                    <Label>
                      {names.firstName}
                      <Input
                        name="firstName"
                        maxLength={100}
                        disabled={!data.namesEnabled}
                        required
                        autoComplete="given-name"
                      />
                    </Label>
                    <Label>
                      {names.lastName}
                      <Input
                        name="lastName"
                        maxLength={100}
                        disabled={!data.namesEnabled}
                        required
                        autoComplete="family-name"
                      />
                    </Label>
                  </>
                }

                <Label>
                  {t.email}
                  <Input
                    name="email"
                    type="email"
                    autoComplete="off"
                    required
                    maxLength={254}
                  />
                </Label>
                <Label>
                  {t.role}
                  <NativeSelect
                    name="roleId"
                    value={memberRoleId || choices[0]?.id}
                    onChange={(event) => setMemberRoleId(event.target.value)}
                  >
                    {choices.map((role) => (
                      <option key={role.id} value={role.id}>
                        {roleLabel(role.key, role.name, locale)}
                      </option>
                    ))}
                  </NativeSelect>
                </Label>
                {!existing && (
                  <Label>
                    {t.initialPassword}
                    <Input
                      name="password"
                      type="password"
                      autoComplete="new-password"
                      minLength={12}
                      maxLength={128}
                      required
                    />
                  </Label>
                )}
              </div>
              <p className="muted">{t.passwordNote}</p>
              <div className="settings-actions">
                <Button type="submit" disabled={busy || !data.namesEnabled}>
                  {busy ? t.saving : t.createMember}
                </Button>
              </div>
            </fieldset>
          </form>
          {error && (
            <Alert variant="destructive" className="account-error">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {saved && (
            <p className="success-message" role="status">
              {t.saved}
            </p>
          )}
        </section>
      </Dialog>
      <Card className="card settings-card member-directory">
        <div className="section-heading">
          <div>
            <h2>
              {t.members}{" "}
              <span className="count-badge">{data.members.length}</span>
            </h2>
            <p className="muted">{m.memberHint}</p>
          </div>
          <Button
            onClick={() => {
              setSaved(false);
              setError("");
              setOpen(true);
            }}
          >
            <Plus size={17} />
            {t.createMember}
          </Button>
        </div>
        <InputGroup className="member-search">
          <InputGroupAddon>
            <Search size={18} />
          </InputGroupAddon>
          <InputGroupInput
            aria-label={m.search}
            placeholder={m.search}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </InputGroup>
        {error && !open && (
          <Alert variant="destructive" className="account-error">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {saved && !open && (
          <p className="success-message" role="status">
            {t.saved}
          </p>
        )}
        <div className="table-scroll">
          <Table className="member-table">
            <TableHeader className="sr-only min-[601px]:not-sr-only">
              <TableRow>
                <TableHead>{t.email}</TableHead>
                <TableHead>{t.role}</TableHead>
                <TableHead>{m.status}</TableHead>
                <TableHead>{m.actions}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.members
                .filter((member) =>
                  member.email.toLowerCase().includes(search.toLowerCase()),
                )
                .map((member) => (
                  <TableRow key={member.userId}>
                    <TableCell>
                      <strong>
                        {[member.firstName, member.lastName]
                          .filter(Boolean)
                          .join(" ")}
                      </strong>
                      <div>{member.email}</div>
                    </TableCell>
                    <TableCell>
                      <Badge className="badge">
                        {roleLabel(member.roleKey, member.roleName, locale)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <span
                        className={
                          member.mustChangePassword
                            ? "badge warning-badge"
                            : "badge"
                        }
                      >
                        {!member.active
                          ? b.memberSuspended
                          : member.mustChangePassword
                            ? m.temporary
                            : m.active}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="member-actions">
                        {(member.userId === userId ||
                          (member.roleKey !== "owner" &&
                            (member.roleKey !== "admin" ||
                              roleKey === "owner"))) && (
                          <>
                            {
                              <ActionIcon
                                label={names.edit}
                                aria-label={`${names.edit} ${member.email}`}
                                onClick={() => setNameMember(member)}
                              >
                                <Pencil size={18} />
                              </ActionIcon>
                            }
                            <ActionIcon
                              label={signatureMessages[locale].title}
                              className="member-signature-button"
                              aria-label={`${signatureMessages[locale].title} ${member.email}`}
                              onClick={() => setSignatureMember(member)}
                            >
                              <Signature size={18} />
                            </ActionIcon>
                          </>
                        )}
                        {member.roleKey !== "owner" &&
                          member.userId !== userId &&
                          (member.roleKey !== "admin" ||
                            roleKey === "owner") && (
                            <div className="row-actions">
                              <ActionIcon
                                label={m.editMember}
                                disabled={busy}
                                aria-label={`${m.editMember} ${member.email}`}
                                onClick={() => {
                                  setError("");
                                  setEditing(member);
                                }}
                              >
                                <ManageMember size={18} />
                              </ActionIcon>
                              <ActionIcon
                                label={member.active ? b.suspend : b.reactivate}
                                aria-label={`${member.active ? b.suspend : b.reactivate} ${member.email}`}
                                disabled={busy}
                                onClick={async () => {
                                  if (
                                    !member.active ||
                                    (await confirm(b.confirmSuspend))
                                  )
                                    void execute(() =>
                                      apiRequest(
                                        `/organizations/${organizationId}/members/${member.userId}`,
                                        {
                                          method: "PATCH",
                                          csrf,
                                          body: { active: !member.active },
                                        },
                                      ),
                                    );
                                }}
                              >
                                {member.active ? (
                                  <SuspendMember size={18} />
                                ) : (
                                  <ActivateMember size={18} />
                                )}
                              </ActionIcon>
                              <ActionIcon
                                label={m.removeMember}
                                className="danger-button"
                                aria-label={`${m.removeMember} ${member.email}`}
                                disabled={busy}
                                onClick={async () => {
                                  if (await confirm(m.confirmMember))
                                    void execute(() =>
                                      apiRequest(
                                        `/organizations/${organizationId}/members/${member.userId}`,
                                        { method: "DELETE", csrf, body: {} },
                                      ),
                                    );
                                }}
                              >
                                <Trash2 size={17} />
                              </ActionIcon>
                            </div>
                          )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        </div>
      </Card>
    </>
  );
}
function WorkflowManager({
  userId,
  organizationId,
  csrf,
  locale,
  data,
  members,
}: {
  userId: string;
  organizationId: string;
  csrf: string;
  locale: Locale;
  data: WorkflowData;
  members: MemberData;
}) {
  const t = collaborationMessages[locale];
  const [type, setType] = useState<string>("QTN");
  const existing = data.find((row) => row.documentType === type);
  return (
    <Card className="card settings-card">
      <div className="section-heading">
        <h2>{t.workflows}</h2>
        <Label className="workflow-type-filter">
          {t.documentType}
          <NativeSelect value={type} onChange={(e) => setType(e.target.value)}>
            {supportedDocumentCodes.map((code) => (
              <option key={code} value={code}>
                {documentLabels[locale][code]}
              </option>
            ))}
          </NativeSelect>
        </Label>
      </div>
      <p className="muted">{managementMessages[locale].workflowHint}</p>
      <p className="notice">{t.versionNote}</p>
      <WorkflowEditor
        userId={userId}
        key={type + ":" + (existing?.version ?? 0)}
        organizationId={organizationId}
        csrf={csrf}
        locale={locale}
        type={type as WorkflowInput["documentType"]}
        initial={existing}
        members={members}
      />
    </Card>
  );
}
function WorkflowEditor({
  userId,
  organizationId,
  csrf,
  locale,
  type,
  initial,
  members,
}: {
  userId: string;
  organizationId: string;
  csrf: string;
  locale: Locale;
  type: WorkflowInput["documentType"];
  initial?: WorkflowData[number];
  members: MemberData;
}) {
  const t = collaborationMessages[locale];
  const ux = uxMessages[locale];
  const client = useQueryClient();
  const m = managementMessages[locale];
  const approverRoles = members.roles.filter((role) =>
    role.approveTypes.includes(type),
  );
  const approverMembers = members.members.filter(
    (member) =>
      member.active && approverRoles.some((role) => role.id === member.roleId),
  );
  const [name, setName] = useState(
    initial?.name ?? documentLabels[locale][type],
  );
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [steps, setSteps] = useState(
    (
      initial?.steps ?? [
        {
          name: t.step + " 1",
          userId:
            approverMembers.find(
              (member) =>
                member.roleId ===
                approverRoles.find((role) => role.key === "approver")?.id,
            )?.userId ??
            approverMembers.find((member) => member.userId !== userId)
              ?.userId ??
            approverMembers[0]?.userId,
        },
      ]
    ).map((step) => ({ ...step, key: crypto.randomUUID() })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(`/organizations/${organizationId}/workflows`, {
        csrf,
        body: {
          documentType: type,
          name,
          enabled,
          steps: steps.map((step) => ({
            name: step.name,
            minimum: step.minimum || undefined,
            parallel: step.parallel,
            ...(step.roleId
              ? { roleId: step.roleId }
              : { userId: step.userId }),
          })),
        },
      });
      await client.invalidateQueries({
        queryKey: ["workflows", organizationId],
      });
    } catch (err) {
      setError(collaborationError(err, locale));
    } finally {
      setBusy(false);
    }
  }
  function setTabToMembers() {
    localStorage.setItem("pom.settings.tab", "members");
    window.dispatchEvent(new Event("pom-preferences"));
  }
  const change = (key: string, update: Partial<(typeof steps)[number]>) =>
    setSteps((previous) =>
      previous.map((step) =>
        step.key === key ? { ...step, ...update } : step,
      ),
    );
  return (
    <form className="workflow-form" onSubmit={submit}>
      {!approverMembers.length && (
        <Alert variant="destructive">
          <AlertDescription>{ux.noApprover}</AlertDescription>
        </Alert>
      )}
      {steps.some((step) => {
        const matching = approverMembers.filter((member) =>
          step.userId
            ? member.userId === step.userId
            : member.roleId === step.roleId,
        );
        return matching.length === 1 && matching[0].userId === userId;
      }) && (
        <Alert variant="destructive">
          <AlertDescription>
            {notificationMessages[locale].selfOnly}
          </AlertDescription>
        </Alert>
      )}
      <Button type="button" variant="outline" onClick={() => setTabToMembers()}>
        {notificationMessages[locale].members}
      </Button>
      <fieldset disabled={busy}>
        <div className="form-grid">
          <Label>
            {t.workflowName}
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              maxLength={120}
            />
          </Label>
          <Label className="checkbox-label">
            <Checkbox
              checked={enabled}
              onCheckedChange={(checked) => setEnabled(checked === true)}
            />
            {t.enabled}
          </Label>
        </div>
        {initial && (
          <p className="muted">
            {t.version} {initial.version}
          </p>
        )}
        <div className="workflow-steps">
          {steps.map((step, index) => (
            <div className="workflow-step" key={step.key}>
              <span className="step-number">{index + 1}</span>
              <Label>
                {t.step}
                <Input
                  value={step.name}
                  onChange={(e) => change(step.key, { name: e.target.value })}
                  required
                  maxLength={80}
                />
              </Label>
              <Label>
                {ux.chooseApprover}
                <NativeSelect
                  value={
                    step.userId
                      ? "user:" + step.userId
                      : step.roleId
                        ? "role:" + step.roleId
                        : ""
                  }
                  required
                  onChange={(event) => {
                    const [mode, id] = event.target.value.split(":");
                    change(
                      step.key,
                      mode === "user"
                        ? { userId: id, roleId: undefined }
                        : { roleId: id, userId: undefined },
                    );
                  }}
                >
                  <option value="" disabled>
                    {ux.chooseApprover}
                  </option>
                  <optgroup label={t.byUser}>
                    {approverMembers.map((member) => (
                      <option
                        key={member.userId}
                        value={"user:" + member.userId}
                      >
                        {member.email}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label={t.byRole}>
                    {approverRoles.map((role) => (
                      <option
                        key={role.id}
                        value={"role:" + role.id}
                        disabled={
                          !approverMembers.some(
                            (member) => member.roleId === role.id,
                          )
                        }
                      >
                        {roleLabel(role.key, role.name, locale)}
                      </option>
                    ))}
                  </optgroup>
                </NativeSelect>
              </Label>

              <Label>
                {operationsMessages[locale].minimum}
                <Input
                  type="number"
                  min="0"
                  max="999999999.99"
                  step="0.01"
                  placeholder="0"
                  value={step.minimum ?? ""}
                  onChange={(e) =>
                    change(step.key, { minimum: e.target.value })
                  }
                />
              </Label>
              {index > 0 && (
                <Label className="checkbox-label">
                  <Checkbox
                    checked={!!step.parallel}
                    onCheckedChange={(v) =>
                      change(step.key, { parallel: v === true })
                    }
                  />
                  {operationsMessages[locale].parallel}
                </Label>
              )}
              <p className="workflow-candidates">
                <strong>{m.candidates}</strong>
                <span>
                  {approverMembers
                    .filter((member) =>
                      step.userId
                        ? member.userId === step.userId
                        : member.roleId === step.roleId,
                    )
                    .map((member) => member.email)
                    .join(", ") || m.noMembers}
                </span>
                <small>{m.readyHint}</small>
              </p>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`${t.remove} ${index + 1}`}
                disabled={steps.length === 1}
                onClick={() =>
                  setSteps((old) => old.filter((item) => item.key !== step.key))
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
          disabled={steps.length >= 5}
          onClick={() =>
            setSteps((old) => [
              ...old,
              {
                key: crypto.randomUUID(),
                name: t.step + " " + (old.length + 1),
                userId:
                  approverMembers.find(
                    (member) =>
                      member.roleId ===
                      approverRoles.find((role) => role.key === "approver")?.id,
                  )?.userId ??
                  approverMembers.find((member) => member.userId !== userId)
                    ?.userId ??
                  approverMembers[0]?.userId,
              },
            ])
          }
        >
          <Plus size={17} />
          {t.addStep}
        </Button>
        <div className="settings-actions">
          <Button
            type="submit"
            disabled={
              busy ||
              !steps.length ||
              steps.some(
                (step) =>
                  !approverMembers.some((member) =>
                    step.userId
                      ? member.userId === step.userId
                      : member.roleId === step.roleId,
                  ),
              )
            }
          >
            {busy ? t.saving : t.save}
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
