"use client";
import { ApprovalHistory } from "./approval-history";
import { AppDialog } from "@/components/ui/app-dialog";
import { documentPdfUrl, downloadDocumentPdf } from "@/lib/api";
import { FileDown, Download, Clock } from "@/components/ui/material-icons";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Locale } from "@pom/shared";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import {
  Ellipsis,
  FileText,
  Pencil,
  Trash2,
  Send,
  Settings,
  Check,
} from "@/components/ui/material-icons";
import { useConfirm } from "@/components/ui/confirmation-provider";
import { apiRequest } from "@/lib/api";
import { businessError } from "@/features/business/helpers";
import { uxMessages } from "@/i18n/ux-messages";
import { collaborationMessages } from "@/i18n/collaboration-messages";
import { businessMessages } from "@/i18n/business-messages";
import { detailSchema, type DocumentDetail } from "./contracts";
import { executeDocumentCommand } from "./document-command";
export interface RowMenuContext {
  organizationId: string;
  csrf: string;
  ids: Record<string, string>;
  onEdit: (doc: DocumentDetail) => void;
  onChanged: () => Promise<void>;
}
export function DocumentRowMenu({
  id,
  number,
  locale,
  context,
  onPreview,
}: {
  id: string;
  number: string;
  locale: Locale;
  context: RowMenuContext;
  onPreview: () => void;
}) {
  const router = useRouter();
  const [historyOpen, setHistoryOpen] = useState(false);
  const c = collaborationMessages[locale];
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const confirm = useConfirm(locale),
    t = uxMessages[locale],
    b = businessMessages[locale];
  const query = useQuery({
    queryKey: ["document", context.organizationId, id],
    queryFn: async () =>
      detailSchema.parse(
        await apiRequest(
          `/organizations/${context.organizationId}/documents/${id}`,
        ),
      ),
    enabled: open || historyOpen,
    retry: false,
  });
  async function run(action: "submit" | "delete") {
    if (!query.data || busy) return;
    if (action === "submit" && !query.data.capabilities.submit) {
      onPreview();
      setOpen(false);
      return;
    }
    if (action === "delete" && !(await confirm(t.remove + " " + number + "?")))
      return;
    setBusy(true);
    setError("");
    try {
      await executeDocumentCommand(query.data, context.csrf, action);
      await context.onChanged();
      setOpen(false);
    } catch (e) {
      setError(businessError(e, locale));
    } finally {
      setBusy(false);
    }
  }
  const doc = query.data;
  async function download() {
    if (!doc || busy) return;
    setBusy(true);
    setError("");
    try {
      await downloadDocumentPdf(
        context.organizationId,
        id,
        doc.outputLocale,
        number,
      );
      setOpen(false);
    } catch (err) {
      setError(businessError(err, locale));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="document-menu-trigger"
            aria-label={`${t.actions} ${number}`}
          >
            <Ellipsis size={18} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel>{number}</DropdownMenuLabel>
          <DropdownMenuItem onSelect={onPreview}>
            <FileText />
            {t.preview}
          </DropdownMenuItem>
          {query.isPending && (
            <DropdownMenuLabel className="text-muted-foreground">
              {b.loading}
            </DropdownMenuLabel>
          )}
          {doc && (
            <>
              {doc.capabilities.export && (
                <>
                  <DropdownMenuItem asChild>
                    <a
                      href={documentPdfUrl(
                        context.organizationId,
                        id,
                        doc.outputLocale,
                      )}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <FileDown />
                      {c.previewPdf}
                    </a>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={busy}
                    onSelect={(event) => {
                      event.preventDefault();
                      void download();
                    }}
                  >
                    <Download />
                    {c.pdf}
                  </DropdownMenuItem>
                </>
              )}
              <DropdownMenuItem onSelect={() => setHistoryOpen(true)}>
                <Clock />
                {c.history}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={busy || !doc.capabilities.edit}
                onSelect={() => context.onEdit(doc)}
              >
                <Pencil />
                {t.edit}
              </DropdownMenuItem>
              {doc.status === "draft" && (
                <DropdownMenuItem
                  disabled={busy}
                  onSelect={(event) => {
                    event.preventDefault();
                    void run("submit");
                  }}
                >
                  <Send />
                  {t.submit}
                </DropdownMenuItem>
              )}
              {doc.status === "draft" &&
                !doc.capabilities.submit &&
                doc.readiness?.some((s) => !s.approvers.length) && (
                  <DropdownMenuLabel className="whitespace-normal text-xs font-normal text-muted-foreground">
                    {t.noApprover}
                  </DropdownMenuLabel>
                )}
              {doc.capabilities.configureSettings &&
                doc.status === "draft" &&
                !doc.capabilities.submit && (
                  <DropdownMenuItem
                    onSelect={() => {
                      localStorage.setItem("pom.settings.tab", "workflows");
                      window.dispatchEvent(new Event("pom-preferences"));
                      router.push("/settings/");
                    }}
                  >
                    <Settings />
                    {collaborationMessages[locale].workflows}
                  </DropdownMenuItem>
                )}
              {doc.capabilities.approve && (
                <DropdownMenuItem onSelect={onPreview}>
                  <Check />
                  {collaborationMessages[locale].approve}
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive"
                disabled={busy || !doc.capabilities.remove}
                onSelect={(event) => {
                  event.preventDefault();
                  void run("delete");
                }}
              >
                <Trash2 />
                {t.remove}
              </DropdownMenuItem>
            </>
          )}
          {(error || query.error) && (
            <DropdownMenuLabel className="whitespace-normal text-destructive">
              {error || businessError(query.error, locale)}
            </DropdownMenuLabel>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <AppDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        title={c.history}
        description={number}
        close={b.close}
      >
        {doc && <ApprovalHistory document={doc} locale={locale} />}
      </AppDialog>
    </>
  );
}
