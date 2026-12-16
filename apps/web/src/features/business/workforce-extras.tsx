"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Locale, WorkforceMonth } from "@pom/shared";
import { apiRequest } from "@/lib/api";
import { p5Messages } from "@/i18n/p5-messages";
import { operationsMessages } from "@/i18n/operations-messages";
import { businessMessages } from "@/i18n/business-messages";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Card } from "@/components/ui/card";
import { monthRange } from "@pom/shared";
type Base = { root: string; id: string; locale: Locale };
export function TimeRequests({
  root,
  id,
  locale,
  csrf,
  month,
  v,
  self,
  manager,
}: Base & {
  month: string;
  csrf: string;
  v: WorkforceMonth;
  self: string;
  manager: boolean;
}) {
  const p = p5Messages[locale],
    t = operationsMessages[locale],
    client = useQueryClient();
  const [kind, setKind] = useState(id === self ? "leave" : "holiday"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  async function save(body: object, eventId?: string) {
    setBusy(true);
    setError(false);
    try {
      await apiRequest(root + "/events" + (eventId ? "/" + eventId : ""), {
        body,
        csrf,
      });
      await client.invalidateQueries({
        queryKey: ["workforce-people", root.split("/")[2]],
      });
      await client.invalidateQueries({
        queryKey: ["workforce", root.split("/")[2]],
      });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="card business-card">
      <h2>
        {p.leave} · OT · {p.holiday}
      </h2>
      <p className="muted">{p.policy}</p>
      {!v.closed && (id === self || manager) && (
        <form
          className="form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void save({
              kind,
              day: f.get("day"),
              note: f.get("note"),
              minutes: Number(f.get("minutes")),
            });
          }}
        >
          <label>
            {t.type}
            <NativeSelect
              value={kind}
              onChange={(e) => setKind(e.target.value)}
            >
              {id === self && <option value="leave">{p.leave}</option>}
              {id === self && <option value="ot">{p.ot}</option>}
              {manager && <option value="holiday">{p.holiday}</option>}
            </NativeSelect>
          </label>
          <label>
            {t.date}
            <Input
              type="date"
              name="day"
              min={month + "-01"}
              max={month + "-" + monthRange(month).days}
              required
            />
          </label>
          {kind === "ot" && (
            <label>
              {p.ot}
              <Input name="minutes" type="number" required min={1} max={1440} />
            </label>
          )}
          <label>
            {p.reason}
            <Input name="note" required maxLength={250} />
          </label>
          <Button disabled={busy} type="submit">
            {p.send}
          </Button>
        </form>
      )}
      {error && <p role="alert">{businessMessages[locale].error}</p>}
      {v.events?.map((e) => (
        <div
          key={e.id}
          className="flex flex-wrap items-center gap-3 border-t py-2"
        >
          <strong>{e.day}</strong>
          <span>
            {p[e.kind]} {e.minutes || ""} · {e.note}
          </span>
          <span className="badge">{p[e.status]}</span>
          {e.status === "pending" && id === self && (
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => save({ status: "withdrawn" }, e.id)}
            >
              {p.withdraw}
            </Button>
          )}
          {manager && id !== self && e.status === "pending" && (
            <>
              <Button
                disabled={busy}
                onClick={() => save({ status: "approved" }, e.id)}
              >
                {p.approve}
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => save({ status: "rejected" }, e.id)}
              >
                {p.reject}
              </Button>
            </>
          )}
        </div>
      ))}
    </Card>
  );
}
export function PayHistory({
  root,
  id,
  locale,
  revision,
}: Base & { revision: number }) {
  const path = root + "/history?userId=" + id;
  const history = useQuery({
    queryKey: ["pay-history", path, revision],
    queryFn: async () =>
      (await apiRequest(path)) as { month: string; net: number }[],
  });
  const [failed, setFailed] = useState(false);
  async function download(month: string) {
    setFailed(false);
    try {
      const res = await fetch(
        (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:4000") +
          "/api/v1" +
          path +
          "&pdf=" +
          month +
          "&locale=" +
          locale,
        { credentials: "include" },
      );
      if (
        !res.ok ||
        !res.headers.get("content-type")?.includes("application/pdf")
      )
        throw Error();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await res.blob());
      a.download = "payslip-" + month + ".pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch {
      setFailed(true);
    }
  }
  return (
    <Card className="card business-card">
      <h2>{p5Messages[locale].history}</h2>
      {(history.error || failed) && (
        <p role="alert">{businessMessages[locale].error}</p>
      )}
      {history.data?.length === 0 && <p>{businessMessages[locale].empty}</p>}
      {history.data?.map((r) => (
        <div
          key={r.month}
          className="flex flex-wrap justify-between gap-2 items-center"
        >
          <strong>{r.month}</strong>
          <span>
            {(r.net / 100).toLocaleString(locale, {
              style: "currency",
              currency: "THB",
            })}
          </span>
          <Button variant="outline" onClick={() => download(r.month)}>
            PDF · {r.month}
          </Button>
        </div>
      ))}
    </Card>
  );
}
