"use client";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";

import { useState, type FormEvent } from "react";
import type { Locale } from "@pom/shared";
import { Button } from "@/components/ui/button";
import { collaborationMessages } from "@/i18n/collaboration-messages";
import { collaborationError } from "@/features/settings/error-message";
import { apiRequest } from "@/lib/api";
export function PasswordPanel({
  csrf,
  locale,
  onChanged,
}: {
  csrf: string;
  locale: Locale;
  onChanged: () => Promise<unknown>;
}) {
  const t = collaborationMessages[locale];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setBusy(true);
    setError("");
    try {
      await apiRequest("/auth/password", {
        csrf,
        body: {
          currentPassword: values.get("currentPassword"),
          newPassword: values.get("newPassword"),
        },
      });
      form.reset();
      await onChanged();
    } catch (err) {
      setError(collaborationError(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="password-panel">
      <h2>{t.passwordRequired}</h2>
      <form className="account-form" onSubmit={submit}>
        <Label>
          {t.currentPassword}
          <Input
            name="currentPassword"
            type="password"
            autoComplete="current-password"
            required
            maxLength={128}
            disabled={busy}
          />
        </Label>
        <Label>
          {t.newPassword}
          <Input
            name="newPassword"
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
            disabled={busy}
          />
        </Label>
        <Button type="submit" disabled={busy}>
          {busy ? t.saving : t.changePassword}
        </Button>
      </form>
      {error && (
        <Alert variant="destructive" className="account-error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </section>
  );
}
