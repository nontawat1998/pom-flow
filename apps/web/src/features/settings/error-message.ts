import { memberProfileMessages } from "@/i18n/member-profile-messages";
import { managementMessages } from "@/i18n/management-messages";
import { ApiClientError } from "@/lib/api";
import { collaborationMessages } from "@/i18n/collaboration-messages";
import type { Locale } from "@pom/shared";
export function collaborationError(error: unknown, locale: Locale) {
  const t = collaborationMessages[locale];
  const code = error instanceof ApiClientError ? error.code : "";
  const mapping: Record<string, string> = {
    MEMBER_NAMES_NOT_READY: memberProfileMessages[locale].notReady,
    MEMBER_HAS_PENDING_APPROVAL: managementMessages[locale].pendingMember,
    ACCOUNT_EXISTS: t.accountExists,
    ACCOUNT_NOT_FOUND: t.accountMissing,
    MEMBER_EXISTS: t.memberExists,
    PROTECTED_ROLE: t.protected,
    PERMISSION_DENIED: t.permissionDenied,
    INVALID_APPROVER: t.invalidApprover,
    REVISION_CONFLICT: t.revisionConflict,
    WORKFLOW_REQUIRED: t.workflowRequired,
    NO_APPROVER_AVAILABLE: t.noApprover,
    SELF_APPROVAL_DENIED: t.selfApproval,
    NOT_ASSIGNED_APPROVER: t.notAssigned,
    INVALID_TRANSITION: t.invalidState,
    PASSWORD_CHANGE_REQUIRED: t.passwordRequired,
    PASSWORD_UNCHANGED: t.passwordUnchanged,
    PDF_BUSY: t.pdfBusy,
  };
  return mapping[code] ?? t.error;
}
