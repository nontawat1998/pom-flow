import { apiRequest } from "@/lib/api";
import type { DocumentDetail } from "./contracts";
export type DocumentCommand =
  | "submit"
  | "withdraw"
  | "cancel"
  | "approve"
  | "reject"
  | "return"
  | "delete";
export function executeDocumentCommand(
  document: DocumentDetail,
  csrf: string,
  action: DocumentCommand,
  comment = "",
) {
  const decision = ["approve", "reject", "return"].includes(action);
  return apiRequest(
    `/organizations/${document.organizationId}/documents/${document.id}${action === "delete" ? "" : "/" + (decision ? "decision" : action)}`,
    {
      csrf,
      ...(action === "delete" ? { method: "DELETE" as const } : {}),
      body: {
        revision: document.revision,
        ...(decision ? { action, comment } : {}),
      },
    },
  );
}
