"use client";
import { OrganizationLogo } from "@/features/business/organization-logo";
import { LoadingState } from "@/components/ui/loading-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { issuerProfileSchema } from "@pom/document-core";
import type { Locale } from "@pom/shared";
import { apiRequest } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { managementMessages } from "@/i18n/management-messages";
import { collaborationError } from "./error-message";
export function ProfilePanel({
  organizationId,
  csrf,
  locale,
}: {
  organizationId: string;
  csrf: string;
  locale: Locale;
}) {
  const t = managementMessages[locale],
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [saved, setSaved] = useState(false);
  const profile = useQuery({
    queryKey: ["profile", organizationId],
    queryFn: async () =>
      issuerProfileSchema.parse(
        await apiRequest(`/organizations/${organizationId}/profile`),
      ),
    retry: false,
  });
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await apiRequest(`/organizations/${organizationId}/profile`, {
        method: "PATCH",
        csrf,
        body: Object.fromEntries(values),
      });
      await profile.refetch();
      setSaved(true);
    } catch (e) {
      setError(collaborationError(e, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="card settings-card profile-card">
      <div className="management-heading">
        <h2>{t.profile}</h2>
        <p>{t.profileHint}</p>
      </div>
      <OrganizationLogo
        organizationId={organizationId}
        csrf={csrf}
        locale={locale}
      />
      {profile.isPending ? (
        <LoadingState>{t.loading}</LoadingState>
      ) : profile.error ? (
        <Alert variant="destructive">
          <AlertDescription>
            {collaborationError(profile.error, locale)}
          </AlertDescription>
        </Alert>
      ) : (
        profile.data && (
          <form onSubmit={submit} className="profile-form">
            <fieldset disabled={busy}>
              <div className="form-grid">
                {(
                  ["legalName", "taxId", "branch", "phone", "email"] as const
                ).map((key) => (
                  <Label key={key}>
                    {t[key]}
                    <Input
                      name={key}
                      type={key === "email" ? "email" : "text"}
                      defaultValue={profile.data[key]}
                      maxLength={
                        key === "email"
                          ? 254
                          : key === "legalName"
                            ? 200
                            : key === "taxId"
                              ? 30
                              : key === "phone"
                                ? 60
                                : 100
                      }
                    />
                  </Label>
                ))}
                <Label className="full-field">
                  {t.address}
                  <Textarea
                    name="address"
                    defaultValue={profile.data.address}
                    maxLength={1000}
                    rows={4}
                  />
                </Label>
              </div>
              <div className="settings-actions">
                <Button type="submit" disabled={busy}>
                  {busy ? t.loading : t.save}
                </Button>
              </div>
            </fieldset>
          </form>
        )
      )}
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
    </Card>
  );
}
