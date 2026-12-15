import { sessionSchema } from "@pom/shared";
export class ApiClientError extends Error {
  constructor(
    public code: string,
    public status: number,
    public retryAfter = 0,
  ) {
    super(code);
  }
}
export async function apiRequest(
  path: string,
  options: {
    body?: unknown;
    csrf?: string;
    idempotencyKey?: string;
    method?: "POST" | "PATCH" | "DELETE";
  } = {},
) {
  const mutation =
    (options.method !== undefined || options.body !== undefined) &&
    !path.endsWith("/preview");
  const report = (error?: ApiClientError) => {
    if (mutation && typeof window !== "undefined")
      window.dispatchEvent(
        new CustomEvent("pom-api-status", {
          detail: {
            path,
            error,
            method: options.method,
            action:
              typeof options.body === "object" &&
              options.body !== null &&
              "action" in options.body
                ? options.body.action
                : undefined,
          },
        }),
      );
  };
  let response: Response;
  try {
    response = await fetch(
      `${process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:4000"}/api/v1${path}`,
      {
        method: options.method ?? (options.body === undefined ? "GET" : "POST"),
        credentials: "include",
        headers:
          options.body === undefined
            ? undefined
            : {
                "Content-Type": "application/json",
                ...(options.csrf ? { "x-csrf-token": options.csrf } : {}),
                ...(options.idempotencyKey
                  ? { "idempotency-key": options.idempotencyKey }
                  : {}),
              },
        body:
          options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: AbortSignal.timeout(15000),
        cache: "no-store",
      },
    );
  } catch {
    const error = new ApiClientError("NETWORK_ERROR", 0);
    report(error);
    throw error;
  }
  if (response.status === 204) {
    report();
    return null;
  }
  const result = await response.json();
  if (!response.ok) {
    const error = new ApiClientError(
      result.error?.code ?? "UNKNOWN_ERROR",
      response.status,
      Math.min(
        900,
        Math.max(0, Number(response.headers.get("retry-after")) || 0),
      ),
    );
    report(error);
    throw error;
  }
  report();
  return result.data as unknown;
}
export async function getSession() {
  try {
    return sessionSchema.parse(await apiRequest("/auth/session"));
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) return null;
    throw error;
  }
}

export function documentPdfUrl(
  organizationId: string,
  id: string,
  locale: string,
  download = false,
) {
  return `${process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:4000"}/api/v1/organizations/${organizationId}/documents/${id}/pdf?${new URLSearchParams({ locale, ...(download ? { download: "1" } : {}) })}`;
}
export async function downloadDocumentPdf(
  organizationId: string,
  id: string,
  locale: string,
  number: string,
) {
  let response: Response;
  try {
    response = await fetch(documentPdfUrl(organizationId, id, locale, true), {
      credentials: "include",
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new ApiClientError("NETWORK_ERROR", 0);
  }
  if (!response.ok) {
    const result = await response.json();
    throw new ApiClientError(
      result.error?.code ?? "PDF_ERROR",
      response.status,
    );
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = number + ".pdf";
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
