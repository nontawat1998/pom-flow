"use client";
import Image from "next/image";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Locale } from "@pom/shared";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { businessMessages } from "@/i18n/business-messages";
import { apiRequest } from "@/lib/api";
import { settingsSchema } from "./contracts";
import { businessError, fileUrl, uploadFile } from "./helpers";

export function OrganizationLogoField({
  organizationId,
  locale,
  logoFileId,
  busy,
  onFile,
  onRemove,
}: {
  organizationId: string;
  locale: Locale;
  logoFileId: string | null;
  busy?: boolean;
  onFile: (file?: File) => void;
  onRemove: () => void;
}) {
  const t = businessMessages[locale];
  const fileInput = useRef<HTMLInputElement>(null);
  return (
    <section className="organization-logo-field">
      <div>
        <h3>{t.logo}</h3>
        <p className="muted">{t.logoHint}</p>
      </div>
      <div className="logo-field-controls">
        {logoFileId && (
          <Image
            src={fileUrl(organizationId, logoFileId)}
            width={72}
            height={72}
            unoptimized
            crossOrigin="use-credentials"
            alt={t.logo}
          />
        )}
        <div className="logo-field-actions">
          <Input
            ref={fileInput}
            tabIndex={-1}
            hidden
            style={{ display: "none" }}
            aria-label={t.uploadLogo}
            type="file"
            accept="image/png,image/jpeg"
            disabled={busy}
            onChange={(event) => {
              onFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => fileInput.current?.click()}
          >
            {t.uploadLogo}
          </Button>
          {logoFileId && (
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onRemove}
            >
              {t.removeLogo}
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

export function OrganizationLogo({
  organizationId,
  csrf,
  locale,
}: {
  organizationId: string;
  csrf: string;
  locale: Locale;
}) {
  const client = useQueryClient(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const query = useQuery({
    queryKey: ["document-settings", organizationId],
    queryFn: async () =>
      settingsSchema.parse(
        await apiRequest(`/organizations/${organizationId}/document-settings`),
      ),
    retry: false,
  });
  async function update(file?: File, remove = false) {
    if (busy || !query.data || (!file && !remove)) return;
    setBusy(true);
    setError("");
    try {
      const logoFileId = remove
        ? null
        : (await uploadFile(organizationId, csrf, file!, "logo")).id;
      const saved = settingsSchema.parse(
        await apiRequest(`/organizations/${organizationId}/document-settings`, {
          method: "PATCH",
          csrf,
          body: {
            settings: { ...query.data.settings, logoFileId },
            revision: query.data.revision,
          },
        }),
      );
      client.setQueryData(["document-settings", organizationId], saved);
    } catch (e) {
      setError(businessError(e, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="profile-logo-panel">
      {query.data && (
        <OrganizationLogoField
          organizationId={organizationId}
          locale={locale}
          logoFileId={query.data.settings.logoFileId}
          busy={busy}
          onFile={(file) => void update(file)}
          onRemove={() => void update(undefined, true)}
        />
      )}
      {(error || query.error) && (
        <Alert variant="destructive">
          <AlertDescription>
            {error || businessError(query.error, locale)}
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
