"use client";
import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Locale } from "@pom/shared";
import { operationsMessages } from "@/i18n/operations-messages";
import { authMessages } from "@/i18n/auth-messages";
import { uxMessages } from "@/i18n/ux-messages";
import { businessMessages } from "@/i18n/business-messages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiRequest } from "@/lib/api";
export function RecoveryPanel({
  locale,
  csrf,
}: {
  locale: Locale;
  csrf?: string;
}) {
  const t = operationsMessages[locale],
    b = businessMessages[locale];
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const requests = useQuery({
    queryKey: ["platform-recoveries", csrf],
    enabled: !!csrf,
    queryFn: async () =>
      (await apiRequest("/platform/recoveries")) as {
        id: string;
        email: string;
      }[],
  });
  async function submit(event: FormEvent<HTMLFormElement>, id?: string) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget,
      values = Object.fromEntries(new FormData(form));
    setBusy(true);
    setMessage("");
    try {
      await apiRequest(
        id ? "/platform/recoveries/" + id + "/reset" : "/auth/recovery",
        { body: values, csrf },
      );
      form.reset();
      setMessage(id ? b.saved : t.requested);
      if (id) await requests.refetch();
    } catch {
      setMessage(b.error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details>
      <summary>{csrf ? t.resets : t.recovery}</summary>
      {csrf ? (
        <>
          <p>{t.identity}</p>
          {requests.isError ? (
            <p role="alert">{b.error}</p>
          ) : requests.isPending ? (
            <p>{b.loading}</p>
          ) : requests.data?.length ? (
            requests.data.map((person) => (
              <form
                className="account-form"
                key={person.id}
                onSubmit={(e) => void submit(e, person.id)}
              >
                <strong>{person.email}</strong>
                <Label>
                  {t.confirmPassword}
                  <Input
                    required
                    name="currentPassword"
                    type="password"
                    autoComplete="current-password"
                  />
                </Label>
                <Label>
                  {uxMessages[locale].initialPassword}
                  <Input
                    required
                    name="initialPassword"
                    type="password"
                    minLength={12}
                    maxLength={128}
                    autoComplete="new-password"
                  />
                </Label>
                <Button disabled={busy}>{t.reset}</Button>
              </form>
            ))
          ) : (
            <p>{b.empty}</p>
          )}
        </>
      ) : (
        <form className="account-form" onSubmit={(e) => void submit(e)}>
          <Label>
            {authMessages[locale].email}
            <Input required type="email" name="email" maxLength={254} />
          </Label>
          <Button variant="outline" disabled={busy}>
            {t.request}
          </Button>
        </form>
      )}
      <p role="status">{message}</p>
    </details>
  );
}
