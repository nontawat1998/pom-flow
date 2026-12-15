"use client";
import { apiRequest } from "@/lib/api";
import { operationsMessages } from "@/i18n/operations-messages";
import { executeDocumentCommand } from "./document-command";
import { useConfirm } from "@/components/ui/confirmation-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { ApprovalHistory } from "./approval-history";

import { useState } from "react";
import {
  Trash2,
  Download,
  FileDown,
  Send,
  Pencil,
  Check,
  X,
  Undo2,
} from "@/components/ui/material-icons";
import type { Locale } from "@pom/shared";
import { Button } from "@/components/ui/button";
import { collaborationMessages } from "@/i18n/collaboration-messages";
import { managementMessages } from "@/i18n/management-messages";
import { businessError } from "@/features/business/helpers";
import { downloadDocumentPdf, documentPdfUrl } from "@/lib/api";
import type { DocumentDetail } from "./contracts";
export function DocumentActions({
  document,
  csrf,
  locale,
  onChanged,
  onEdit,
  onRemoved,
  onReplaced,
}: {
  document: DocumentDetail;
  csrf: string;
  locale: Locale;
  onChanged: () => Promise<void>;
  onEdit: () => void;
  onReplaced: (id: string) => void;
  onRemoved: () => Promise<void>;
}) {
  const confirm = useConfirm(locale);
  const t = collaborationMessages[locale];
  const m = managementMessages[locale];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [comment, setComment] = useState("");
  const [pdfLocale, setPdfLocale] = useState<Locale>(document.outputLocale);
  const caps = document.capabilities;
  async function act(
    action: "submit" | "withdraw" | "cancel" | "approve" | "reject" | "return",
  ) {
    if (busy) return;
    if (["reject", "return"].includes(action) && !comment.trim()) {
      setError(t.commentRequired);
      return;
    }
    if (action === "cancel" && !(await confirm(t.confirmCancel))) return;
    setBusy(true);
    setError("");
    try {
      await executeDocumentCommand(document, csrf, action, comment);
      setComment("");
      await onChanged();
    } catch (err) {
      setError(businessError(err, locale));
      await onChanged();
    } finally {
      setBusy(false);
    }
  }
  const op = operationsMessages[locale];
  async function voidDocument(replace: boolean) {
    if (
      !comment.trim() ||
      busy ||
      !(await confirm(replace ? op.replace : op.void))
    )
      return;
    setBusy(true);
    setError("");
    try {
      const result = (await apiRequest(
        "/organizations/" +
          document.organizationId +
          "/documents/" +
          document.id +
          "/void",
        {
          csrf,
          body: { revision: document.revision, reason: comment, replace },
        },
      )) as { replacementId: string | null };
      await onChanged();
      if (result.replacementId) onReplaced(result.replacementId);
    } catch (e) {
      setError(businessError(e, locale));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (busy || !(await confirm(m.confirmDelete))) return;
    setBusy(true);
    setError("");
    try {
      await executeDocumentCommand(document, csrf, "delete");
      await onRemoved();
    } catch (err) {
      setError(businessError(err, locale));
    } finally {
      setBusy(false);
    }
  }
  async function pdf() {
    setBusy(true);
    setError("");
    try {
      await downloadDocumentPdf(
        document.organizationId,
        document.id,
        pdfLocale,
        document.number,
      );
    } catch (err) {
      setError(businessError(err, locale));
    } finally {
      setBusy(false);
    }
  }
  const current = document.history.find(
    (instance) => instance.status === "pending",
  );
  return (
    <section className="document-controls">
      {document.status === "approved" && <p className="notice">{t.locked}</p>}
      {document.voidReason && (
        <p>
          {op.void} · {document.voidReason}
        </p>
      )}
      {caps.voidApproved && (
        <details>
          <summary>{op.void}</summary>
          <Label>
            {t.comment}
            <Textarea
              maxLength={1000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </Label>
          <div className="settings-actions">
            <Button
              variant="outline"
              disabled={busy || !comment.trim()}
              onClick={() => void voidDocument(false)}
            >
              {op.void}
            </Button>
            {caps.replaceApproved && (
              <Button
                disabled={busy || !comment.trim()}
                onClick={() => void voidDocument(true)}
              >
                {op.replace}
              </Button>
            )}
          </div>
        </details>
      )}
      {document.status === "draft" && (
        <section className="readiness-card">
          <h3>{m.readiness}</h3>
          <p className="muted">{m.readyHint}</p>
          {document.readiness ? (
            <ol>
              {document.readiness.map((step, index) => (
                <li key={index}>
                  <strong>{step.name}</strong>
                  <span className={step.approvers.length ? "" : "danger-text"}>
                    {step.approvers.join(", ") || m.noCandidate}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="account-error">{m.noWorkflow}</p>
          )}
          {caps.configureSettings ? (
            <a
              href="/settings/"
              onClick={() => {
                localStorage.setItem("pom.settings.tab", "workflows");
                window.dispatchEvent(new Event("pom-preferences"));
              }}
            >
              {m.setup}
            </a>
          ) : (
            <p className="muted">{m.contactAdmin}</p>
          )}
        </section>
      )}
      <div className="document-action-bar">
        {caps.edit && (
          <Button variant="outline" disabled={busy} onClick={onEdit}>
            <Pencil size={16} />
            {t.edit}
          </Button>
        )}
        {caps.submit && (
          <Button
            disabled={
              busy ||
              !document.readiness?.length ||
              document.readiness.some((step) => !step.approvers.length)
            }
            onClick={() => void act("submit")}
          >
            <Send size={16} />
            {t.submit}
          </Button>
        )}
        {caps.withdraw && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => void act("withdraw")}
          >
            <Undo2 size={16} />
            {t.withdraw}
          </Button>
        )}
        {caps.cancel && (
          <Button
            variant="ghost"
            className="danger-button"
            disabled={busy}
            onClick={() => void act("cancel")}
          >
            {t.cancel}
          </Button>
        )}
        {caps.remove && (
          <Button
            variant="ghost"
            className="danger-button document-delete"
            disabled={busy}
            onClick={() => void remove()}
          >
            <Trash2 size={16} />
            {m.removeDocument}
          </Button>
        )}
      </div>
      {current && (
        <p className="notice">
          {t.version} {current.version} · {t.stepCurrent}:{" "}
          {current.steps[current.step]?.name}
        </p>
      )}
      {(caps.approve || caps.reject) && (
        <div className="approval-controls">
          <Label>
            {t.comment}
            <Textarea
              maxLength={2000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              disabled={busy}
            />
          </Label>
          <div className="document-action-bar">
            {caps.approve && (
              <Button disabled={busy} onClick={() => void act("approve")}>
                <Check size={17} />
                {t.approve}
              </Button>
            )}
            {caps.reject && (
              <>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => void act("return")}
                >
                  <Undo2 size={17} />
                  {t.return}
                </Button>
                <Button
                  variant="outline"
                  className="danger-button"
                  disabled={busy}
                  onClick={() => void act("reject")}
                >
                  <X size={17} />
                  {t.reject}
                </Button>
              </>
            )}
          </div>
        </div>
      )}
      {caps.export && (
        <div className="pdf-section">
          <h3>PDF</h3>
          <div className="pdf-controls">
            <Label>
              {t.pdfLanguage}
              <NativeSelect
                value={pdfLocale}
                onChange={(e) => setPdfLocale(e.target.value as Locale)}
                disabled={busy}
              >
                <option value="th">ไทย</option>
                <option value="en">English</option>
                <option value="zh-CN">简体中文</option>
              </NativeSelect>
            </Label>
            <a
              className="button button-outline"
              href={documentPdfUrl(
                document.organizationId,
                document.id,
                pdfLocale,
              )}
              target="_blank"
              rel="noreferrer"
            >
              <FileDown size={16} />
              {t.previewPdf}
            </a>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => void pdf()}
            >
              <Download size={16} />
              {busy ? t.saving : t.pdf}
            </Button>
          </div>
        </div>
      )}
      {error && (
        <Alert variant="destructive" className="account-error">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <section className="history-section" aria-label={t.history}>
        <h3>{t.history}</h3>
        <ApprovalHistory document={document} locale={locale} />
      </section>
    </section>
  );
}
