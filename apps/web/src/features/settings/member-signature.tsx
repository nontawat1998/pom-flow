"use client";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import type { Locale } from "@pom/shared";
import { signatureMessages } from "@/i18n/signature-messages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { LoadingState } from "@/components/ui/loading-state";
import { apiRequest } from "@/lib/api";
import {
  uploadFile,
  fileUrl,
  businessError,
} from "@/features/business/helpers";
const schema = z.object({ fileId: z.uuid(), name: z.string() }).nullable();
export function MemberSignature({
  organizationId,
  userId,
  email,
  fullName,
  csrf,
  locale,
}: {
  organizationId: string;
  userId: string;
  email: string;
  fullName?: string;
  csrf: string;
  locale: Locale;
}) {
  const query = useQuery({
    queryKey: ["member-signature", organizationId, userId],
    queryFn: async () =>
      schema.parse(
        await apiRequest(
          `/organizations/${organizationId}/members/${userId}/signature`,
        ),
      ),
    retry: false,
  });
  if (query.isPending)
    return <LoadingState>{signatureMessages[locale].title}</LoadingState>;
  if (query.error)
    return (
      <Alert variant="destructive">
        <AlertDescription>
          {businessError(query.error, locale)}
        </AlertDescription>
      </Alert>
    );
  return (
    <SignatureForm
      key={query.data?.fileId ?? "none"}
      {...{ organizationId, userId, email, fullName, csrf, locale }}
      initial={query.data}
      onSaved={async () => {
        await query.refetch();
      }}
    />
  );
}
function SignatureForm({
  organizationId,
  userId,
  email,
  fullName,
  csrf,
  locale,
  initial,
  onSaved,
}: {
  organizationId: string;
  userId: string;
  email: string;
  fullName?: string;
  csrf: string;
  locale: Locale;
  initial: z.infer<typeof schema>;
  onSaved: () => Promise<void>;
}) {
  const t = signatureMessages[locale],
    [name, setName] = useState(fullName || initial?.name || email),
    [file, setFile] = useState<File>(),
    [preview, setPreview] = useState<string>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  async function save(event?: FormEvent, remove = false) {
    event?.preventDefault();
    if (busy) return;
    setError("");
    if (!remove && !file && !initial) {
      setError(t.required);
      return;
    }
    setBusy(true);
    try {
      const fileId = remove
        ? null
        : file
          ? (await uploadFile(organizationId, csrf, file, "signature")).id
          : initial!.fileId;
      await apiRequest(
        `/organizations/${organizationId}/members/${userId}/signature`,
        { method: "PATCH", csrf, body: { fileId, name } },
      );
      await onSaved();
    } catch (e) {
      setError(businessError(e, locale));
    } finally {
      setBusy(false);
    }
  }
  const src =
    preview || (initial ? fileUrl(organizationId, initial.fileId) : undefined);
  return (
    <form className="signature-form" onSubmit={save}>
      <p className="muted">{email}</p>
      <p>{t.hint}</p>
      <fieldset disabled={busy}>
        <Label>
          {t.name}
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            maxLength={120}
          />
        </Label>
        <div className="signature-preview">
          {src ? (
            <Image
              src={src}
              width={280}
              height={100}
              unoptimized
              crossOrigin="use-credentials"
              alt={t.title}
            />
          ) : (
            <span className="muted">{t.none}</span>
          )}
        </div>
        <Label>
          {t.upload}
          <Input
            type="file"
            accept="image/png,image/jpeg"
            onChange={(event) => {
              const selected = event.target.files?.[0];
              setFile(selected);
              setPreview(selected ? URL.createObjectURL(selected) : undefined);
              event.target.value = "";
            }}
          />
        </Label>
        <div className="settings-actions">
          {initial && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void save(undefined, true)}
            >
              {t.remove}
            </Button>
          )}
          <Button type="submit">{t.save}</Button>
        </div>
      </fieldset>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </form>
  );
}
