import { operationsMessages } from "@/i18n/operations-messages";
import { signatureMessages } from "@/i18n/signature-messages";
import type { Locale } from "@pom/shared";
import { ApiClientError, apiRequest } from "@/lib/api";
import { businessMessages } from "@/i18n/business-messages";
import { collaborationError } from "@/features/settings/error-message";
export function businessError(error: unknown, locale: Locale) {
  const t = businessMessages[locale],
    code = error instanceof ApiClientError ? error.code : "";
  const map: Record<string, string> = {
    PAYMENT_DOCUMENT_REQUIRED: t.noReceiptPayments,
    NOTE_ADJUSTMENT_INVALID: t.invalid,
    DATE_BEFORE_PAYMENT: t.invalid,
    TAX_PARTIES_REQUIRED: t.taxPartiesRequired,
    PARTY_KIND_MISMATCH: t.partyKindMismatch,
    CREDIT_EXCEEDS_BALANCE: t.creditExceedsBalance,
    VOID_HAS_DEPENDENCIES: operationsMessages[locale].dependent,
    INVALID_INPUT: t.invalid,
    DATE_BEFORE_DOCUMENT: t.invalid,
    INVALID_CONTRACT_DATES: t.invalid,
    CONTRACT_DETAILS_REQUIRED: t.invalid,
    WITHHOLDING_DETAILS_REQUIRED: t.invalid,
    SKU_EXISTS: t.duplicateSku,
    CONFLICT: t.conflict,
    REVISION_CONFLICT: t.conflict,
    PARTY_NOT_AVAILABLE: t.unavailableParty,
    PRODUCT_NOT_AVAILABLE: t.unavailableProduct,
    CONVERSION_EXCEEDS_QUANTITY: t.overConversion,
    INVALID_CONVERSION: t.noSourceItems,
    CONVERTED_ITEMS_LOCKED: t.convertedLocked,
    PAYMENT_EXCEEDS_BALANCE: t.overPayment,
    ALLOCATION_TOTAL_MISMATCH: t.allocationMismatch,
    SOURCE_DOCUMENT_REQUIRED: t.sourceRequired,
    FILE_TOO_LARGE: t.filesTooLarge,
    INVALID_FILE: t.filesTooLarge,
    ROLE_IN_USE: t.roleInUse,
    FILE_LIMIT_REACHED: t.fileLimit,
    LOGO_RETAINED: t.logoRetained,
    SIGNATURE_RETAINED: signatureMessages[locale].hint,
    SIGNATURES_NOT_READY: signatureMessages[locale].unavailable,
  };
  return map[code] ?? collaborationError(error, locale);
}
export const apiBase = () =>
  `${process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:4000"}/api/v1`;
export function fileUrl(orgId: string, id: string) {
  return `${apiBase()}/organizations/${orgId}/files/${id}`;
}
export async function uploadFile(
  orgId: string,
  csrf: string,
  file: File,
  kind: "attachment" | "logo" | "signature",
  documentId?: string,
) {
  if (!file.size || file.size > 5242880)
    throw new ApiClientError("FILE_TOO_LARGE", 400);
  const bytes = new Uint8Array(await file.arrayBuffer());
  let data = "";
  for (let i = 0; i < bytes.length; i += 32768)
    data += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return (await apiRequest(`/organizations/${orgId}/files`, {
    csrf,
    body: {
      name: file.name,
      mime: file.type || (file.name.endsWith(".txt") ? "text/plain" : ""),
      data: btoa(data),
      kind,
      ...(documentId ? { documentId } : {}),
    },
  })) as { id: string; name: string };
}
