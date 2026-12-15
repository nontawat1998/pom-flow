"use client";
import { RecoveryPanel } from "./recovery-panel";
import { useRouter } from "next/navigation";
import { memberProfileMessages } from "@/i18n/member-profile-messages";
import { uxMessages } from "@/i18n/ux-messages";
import { Checkbox } from "@/components/ui/checkbox";
import { LoadingState } from "@/components/ui/loading-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

import { useState, useEffect, type FormEvent } from "react";
import Link from "next/link";
import { PasswordPanel } from "./password-panel";
import { roleLabel } from "@/features/settings/settings-panel";

import { Brand } from "@/components/brand";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { Globe, Building2, LogOut } from "@/components/ui/material-icons";
import type { Locale } from "@pom/shared";
import { usePreference } from "@/hooks/use-preference";
import { authMessages } from "@/i18n/auth-messages";
import { Button } from "@/components/ui/button";
import { apiRequest, ApiClientError, getSession } from "@/lib/api";
export function AccountPage() {
  const [client] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={client}>
      <Account />
    </QueryClientProvider>
  );
}
function Account() {
  const router = useRouter();
  const [storedLocale, saveLocale] = usePreference("pom.locale", "th");
  const locale: Locale =
    storedLocale === "en" || storedLocale === "zh-CN" ? storedLocale : "th";
  const t = authMessages[locale];
  const ux = uxMessages[locale];
  const [newOwner, setNewOwner] = useState(false);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const [, saveMode] = usePreference("pom.mode", "preview");
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retryUntil, setRetryUntil] = useState(0);
  const [clock, setClock] = useState(0);
  useEffect(() => {
    if (!retryUntil) return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [retryUntil]);
  const cooldown = Math.max(0, Math.ceil((retryUntil - clock) / 1000));
  const [error, setError] = useState<unknown>(null);
  const session = useQuery({
    queryKey: ["session"],
    queryFn: getSession,
    retry: false,
    refetchOnWindowFocus: true,
  });
  const platformOrganizations = useQuery({
    queryKey: ["platform-organizations"],
    queryFn: () => apiRequest("/platform/organizations"),
    enabled:
      !!session.data?.user.isPlatformOwner &&
      !session.data.user.mustChangePassword,
    retry: false,
  });
  function message(err: unknown) {
    const code = err instanceof ApiClientError ? err.code : "";
    if (code === "MEMBER_NAMES_NOT_READY")
      return memberProfileMessages[locale].notReady;
    if (code === "OWNER_ACCOUNT_EXISTS") return ux.ownerExists;
    if (code === "OWNER_ACCOUNT_REQUIRED") return ux.ownerRequired;
    if (code === "PLATFORM_OWNER_REQUIRED") return ux.platformOnly;
    if (code === "DATABASE_NOT_CONFIGURED") return t.database;
    if (code === "NETWORK_ERROR") return t.connection;
    if (code === "INVALID_CREDENTIALS") return t.invalid;
    if (code === "ACCOUNT_UNAVAILABLE") return t.unavailable;
    if (code === "INVALID_INPUT") return t.input;
    if (code === "RATE_LIMITED") return t.limited;
    if (code === "AUTHENTICATION_REQUIRED") return t.expired;
    if (
      [
        "ORGANIZATION_ACCESS_DENIED",
        "PERMISSION_DENIED",
        "ORIGIN_REJECTED",
        "CSRF_REJECTED",
      ].includes(code)
    )
      return t.forbidden;
    return t.failed;
  }
  async function run(action: () => Promise<unknown>, enter = false) {
    setBusy(true);
    setError(null);
    try {
      await action();
      const result = await session.refetch();
      if (
        enter &&
        result.data?.activeOrganization &&
        !result.data.user.mustChangePassword
      )
        router.replace("/");
    } catch (err) {
      setError(err);
      if (err instanceof ApiClientError && err.status === 429) {
        const now = Date.now();
        setClock(now);
        setRetryUntil(now + (err.retryAfter || 60) * 1000);
      }
    } finally {
      setBusy(false);
    }
  }
  async function enterWorkspace() {
    const current = await getSession();
    if (!current || current.user.mustChangePassword) return;
    const organization = current.activeOrganization ?? current.organizations[0];
    if (!organization) return;
    if (!current.activeOrganization) {
      await apiRequest(`/organizations/${organization.organizationId}/switch`, {
        body: {},
        csrf: current.csrfToken,
      });
    }
    saveMode("live");
    router.replace("/");
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void run(async () => {
      await apiRequest(register ? "/auth/register" : "/auth/login", {
        body: { email: data.get("email"), password: data.get("password") },
      });
      form.reset();
      await enterWorkspace();
    });
  }
  function createOrganization(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void run(async () => {
      await apiRequest("/organizations", {
        body: {
          name: data.get("name"),
          ownerEmail: data.get("ownerEmail"),
          firstName: data.get("firstName"),
          lastName: data.get("lastName"),
          ...(newOwner ? { initialPassword: data.get("initialPassword") } : {}),
        },
        csrf: session.data?.csrfToken,
      });
      form.reset();
      await platformOrganizations.refetch();
    });
  }
  const configured = !session.error;
  return (
    <main className="account-shell" lang={locale}>
      <div className="account-brand">
        <span>
          <Brand />
        </span>
        <Label className="language-switcher">
          <Globe size={20} />
          <NativeSelect
            aria-label={
              locale === "th" ? "ภาษา" : locale === "en" ? "Language" : "语言"
            }
            value={locale}
            onChange={(e) => saveLocale(e.target.value)}
          >
            <option value="th">TH</option>
            <option value="en">EN</option>
            <option value="zh-CN">中文</option>
          </NativeSelect>
        </Label>
      </div>
      <Card className="card account-card">
        <h1>{session.data ? ux.chooseOrganization : t.login + " POM Flow"}</h1>
        <p className="muted">
          {session.data ? ux.workspaceHint : t.sessionInfo}
        </p>
        {session.isPending && <LoadingState>{t.pending}</LoadingState>}
        {(error || session.error) && (
          <Alert variant="destructive" className="account-error">
            <AlertDescription>
              {message(error ?? session.error)}
              {cooldown > 0 &&
                ` (${new Intl.NumberFormat(locale).format(cooldown)} ${t.seconds})`}
            </AlertDescription>
          </Alert>
        )}
        {!session.isPending && !session.data && (
          <Tabs
            value={register ? "register" : "login"}
            onValueChange={(value) => {
              setRegister(value === "register");
              setError(null);
            }}
          >
            <TabsList className="account-tabs h-auto w-full p-1">
              <TabsTrigger value="login" className="min-h-11">
                {t.login}
              </TabsTrigger>
              <TabsTrigger value="register" className="min-h-11">
                {t.register}
              </TabsTrigger>
            </TabsList>
            <TabsContent value={register ? "register" : "login"}>
              <form onSubmit={submit} className="account-form">
                <Label>
                  {t.email}
                  <Input
                    name="email"
                    type="email"
                    autoComplete="username"
                    required
                    maxLength={254}
                    disabled={busy || !configured}
                  />
                </Label>
                <Label>
                  {t.password}
                  <Input
                    key={register ? "new" : "current"}
                    name="password"
                    type="password"
                    autoComplete={
                      register ? "new-password" : "current-password"
                    }
                    required
                    minLength={register ? 12 : 1}
                    maxLength={128}
                    disabled={busy || !configured}
                  />
                </Label>
                {register && <p className="muted">{t.passwordHint}</p>}
                <Button
                  disabled={busy || !configured || cooldown > 0}
                  type="submit"
                >
                  {busy ? t.pending : register ? t.register : t.login}
                </Button>
              </form>
              {!register && <RecoveryPanel locale={locale} />}
            </TabsContent>
          </Tabs>
        )}
        {session.data?.user.mustChangePassword && (
          <PasswordPanel
            csrf={session.data.csrfToken}
            locale={locale}
            onChanged={() => run(enterWorkspace)}
          />
        )}
        {session.data && !session.data.user.mustChangePassword && (
          <>
            <div className="account-user">
              <strong>{session.data.user.email}</strong>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void run(() =>
                    apiRequest("/auth/logout", {
                      body: {},
                      csrf: session.data?.csrfToken,
                    }),
                  )
                }
              >
                <LogOut size={16} />
                {t.logout}
              </Button>
            </div>

            {!session.data.organizations.length &&
              !session.data.user.isPlatformOwner && (
                <Alert>
                  <AlertDescription>{ux.platformOnly}</AlertDescription>
                </Alert>
              )}
            <div className="organization-list">
              {session.data.organizations.map((org) => (
                <div className="workspace-option" key={org.organizationId}>
                  <span className="workspace-mark">
                    <Building2 size={23} />
                  </span>
                  <span className="workspace-identity">
                    <strong>{org.name}</strong>
                    <small>
                      {roleLabel(org.roleKey, org.roleName, locale)}
                    </small>
                  </span>
                  <Button
                    variant={
                      org.organizationId ===
                      session.data?.activeOrganization?.organizationId
                        ? "default"
                        : "outline"
                    }
                    disabled={busy}
                    onClick={() =>
                      org.organizationId ===
                      session.data?.activeOrganization?.organizationId
                        ? router.replace("/")
                        : void run(
                            () =>
                              apiRequest(
                                `/organizations/${org.organizationId}/switch`,
                                { body: {}, csrf: session.data?.csrfToken },
                              ),
                            true,
                          )
                    }
                  >
                    {ux.continue}
                  </Button>
                </div>
              ))}
            </div>
            {session.data.user.isPlatformOwner && (
              <Card className="platform-panel p-5">
                <RecoveryPanel locale={locale} csrf={session.data.csrfToken} />
                <h2>{ux.platform}</h2>
                <form onSubmit={createOrganization} className="account-form">
                  <div className="form-grid">
                    <Label>
                      {memberProfileMessages[locale].firstName}
                      <Input
                        name="firstName"
                        required
                        maxLength={100}
                        autoComplete="given-name"
                      />
                    </Label>
                    <Label>
                      {memberProfileMessages[locale].lastName}
                      <Input
                        name="lastName"
                        required
                        maxLength={100}
                        autoComplete="family-name"
                      />
                    </Label>
                  </div>
                  <Label>
                    {t.organizationName}
                    <Input
                      name="name"
                      minLength={2}
                      maxLength={120}
                      required
                      disabled={busy}
                      autoComplete="organization"
                    />
                  </Label>
                  <Label>
                    {ux.ownerEmail}
                    <Input
                      name="ownerEmail"
                      type="email"
                      required
                      defaultValue={session.data.user.email}
                      autoComplete="off"
                    />
                  </Label>
                  <Label className="checkbox-label">
                    <Checkbox
                      checked={newOwner}
                      onCheckedChange={(v) => setNewOwner(v === true)}
                    />
                    {ux.createOwner}
                  </Label>
                  {newOwner && (
                    <Label>
                      {ux.initialPassword}
                      <Input
                        name="initialPassword"
                        type="password"
                        minLength={12}
                        maxLength={128}
                        required
                        autoComplete="new-password"
                      />
                    </Label>
                  )}
                  <Button variant="outline" type="submit" disabled={busy}>
                    {busy ? t.pending : t.newOrganization}
                  </Button>
                </form>
                {Array.isArray(platformOrganizations.data) && (
                  <ul className="platform-organizations">
                    {platformOrganizations.data.map(
                      (org: {
                        organizationId: string;
                        name: string;
                        ownerEmail: string;
                      }) => (
                        <li key={org.organizationId}>
                          <strong>{org.name}</strong>
                          <span>{org.ownerEmail}</span>
                        </li>
                      ),
                    )}
                  </ul>
                )}
              </Card>
            )}
          </>
        )}
        {!session.data?.activeOrganization && (
          <Link
            className="text-link account-back"
            href="/"
            onClick={() => saveMode("live")}
          >
            {t.back}
          </Link>
        )}
      </Card>
      <p className="account-footer">Pomeranian Labs · POM Flow</p>
    </main>
  );
}
