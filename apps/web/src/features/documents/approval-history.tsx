"use client";
import type { Locale } from "@pom/shared";
import { Badge } from "@/components/ui/badge";
import { collaborationMessages } from "@/i18n/collaboration-messages";
import { messages } from "@/i18n/messages";
import type { DocumentDetail } from "./contracts";
export function ApprovalHistory({
  document,
  locale,
}: {
  document: DocumentDetail;
  locale: Locale;
}) {
  const t = collaborationMessages[locale];
  return (
    <div>
      {" "}
      {!document.history.length ? (
        <p className="muted">{t.none}</p>
      ) : (
        <ol className="approval-history">
          {document.history.map((instance) => (
            <li key={instance.id}>
              <strong>
                {t.version} {instance.version}
              </strong>
              <Badge className="badge">
                {[
                  "draft",
                  "pending",
                  "approved",
                  "rejected",
                  "cancelled",
                  "completed",
                ].includes(instance.status)
                  ? messages[locale][instance.status as "pending"]
                  : instance.status === "returned"
                    ? t.return
                    : t.cancel}
              </Badge>
              {instance.actions.map((action) => (
                <div key={action.id}>
                  <strong>{instance.steps[action.step]?.name}</strong>
                  <span>
                    {action.actorEmail} ·{" "}
                    {action.action === "approve"
                      ? t.approve
                      : action.action === "reject"
                        ? t.reject
                        : t.return}
                  </span>
                  <time>
                    {new Intl.DateTimeFormat(locale, {
                      dateStyle: "medium",
                      timeStyle: "short",
                      timeZone: "Asia/Bangkok",
                    }).format(new Date(action.createdAt))}
                  </time>
                  {action.comment && <p>{action.comment}</p>}
                </div>
              ))}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
