"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Locale } from "@pom/shared";
import { operationsMessages } from "@/i18n/operations-messages";
import { businessMessages } from "@/i18n/business-messages";
import { AppDialog } from "@/components/ui/app-dialog";
import { Button } from "@/components/ui/button";
import { apiRequest } from "@/lib/api";
type Notice = {
  id: string;
  documentId: string;
  number: string;
  time: string;
  readAt: string | null;
  event: "assigned" | "approve" | "reject" | "return";
};
export function NoticeInbox({
  org,
  locale,
  csrf,
  onSelect,
}: {
  org: string;
  locale: Locale;
  csrf: string;
  onSelect: (id: string) => void;
}) {
  const [open, setOpen] = useState(false),
    [page, setPage] = useState(1),
    [failed, setFailed] = useState(false);
  const t = operationsMessages[locale],
    b = businessMessages[locale],
    client = useQueryClient(),
    path = "/organizations/" + org + "/notifications";
  const query = useQuery({
    queryKey: ["notifications", org, page],
    queryFn: async () => (await apiRequest(path + "?page=" + page)) as Notice[],
    refetchInterval: 60000,
  });
  async function select(n: Notice) {
    try {
      setFailed(false);
      if (!n.readAt)
        await apiRequest(path + "/" + n.id + "/read", { csrf, body: {} });
      await client.invalidateQueries({ queryKey: ["notifications", org] });
      setOpen(false);
      onSelect(n.documentId);
    } catch {
      setFailed(true);
    }
  }
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          setPage(1);
          setOpen(true);
        }}
      >
        {t.notifications}
        {query.data?.some((n) => !n.readAt) && (
          <span aria-hidden="true">●</span>
        )}
      </Button>
      <AppDialog
        open={open}
        onOpenChange={setOpen}
        title={t.notifications}
        close={b.close}
      >
        {query.isPending ? (
          <p>{b.loading}</p>
        ) : query.isError || failed ? (
          <p role="alert">{b.error}</p>
        ) : !query.data?.length ? (
          <p>{b.empty}</p>
        ) : (
          <ul>
            {query.data.map((n) => (
              <li key={n.id}>
                <Button variant="ghost" onClick={() => void select(n)}>
                  {!n.readAt && "● "}
                  {n.number} · {t[n.event]}
                </Button>
                <small>
                  {new Date(n.time).toLocaleString(locale, {
                    timeZone: "Asia/Bangkok",
                  })}
                </small>
              </li>
            ))}
          </ul>
        )}
        <div className="settings-actions">
          <Button
            variant="outline"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            {b.previous}
          </Button>
          <Button
            variant="outline"
            disabled={(query.data?.length ?? 0) < 50}
            onClick={() => setPage(page + 1)}
          >
            {b.next}
          </Button>
        </div>
      </AppDialog>
    </>
  );
}
