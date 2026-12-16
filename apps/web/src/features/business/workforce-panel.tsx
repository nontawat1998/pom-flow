"use client";
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  bangkokDate,
  monthRange,
  payrollRules,
  type Locale,
  type PayrollRules,
  type WorkforceMonth,
} from "@pom/shared";
import { apiRequest, ApiClientError } from "@/lib/api";
import { businessError } from "./helpers";
import { p5Messages } from "@/i18n/p5-messages";
import { TimeRequests, PayHistory } from "./workforce-extras";
import { workforceMessages } from "@/i18n/workforce-messages";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { useConfirm } from "@/components/ui/confirmation-provider";
type Props = {
  organizationId: string;
  self: string;
  csrf: string;
  manager: boolean;
  locale: Locale;
};
function failure(e: unknown, locale: Locale) {
  const t = workforceMessages[locale];
  if (e instanceof ApiClientError) {
    if (e.code === "WORKFORCE_NOT_READY") return t.unavailable;
    if (e.code === "PAYROLL_NOT_CLOSABLE") return t.notClosable;
    if (e.code === "ATTENDANCE_CHANGED") return t.changed;
  }
  return businessError(e, locale);
}
export function WorkforcePanel({
  organizationId,
  self,
  csrf,
  manager,
  locale,
}: Props) {
  const t = workforceMessages[locale],
    client = useQueryClient();
  const [month, setMonth] = useState(() => bangkokDate(Date.now()).slice(0, 7)),
    [id, setId] = useState(self);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const root = "/organizations/" + organizationId + "/workforce";
  const people = useQuery({
    queryKey: ["workforce-people", organizationId, self],
    enabled: manager,
    queryFn: async () =>
      (await apiRequest(root + "/people")) as {
        id: string;
        name: string;
        pending: number;
      }[],
    retry: false,
  });
  const key = ["workforce", organizationId, id, month];
  const view = useQuery({
    queryKey: key,
    enabled: !!month,
    queryFn: async () =>
      (await apiRequest(
        root + "/month?" + new URLSearchParams({ month, userId: id }),
      )) as WorkforceMonth,
    retry: false,
  });
  const v = view.data;
  const format = (s: string) =>
    new Intl.DateTimeFormat(locale, {
      dateStyle: "short",
      timeStyle: "short",
      timeZone: "Asia/Bangkok",
    }).format(new Date(s));
  const currency = (n: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "THB",
    }).format(n / 100);
  async function punch() {
    if (!v) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(root + (v.open ? "/clock-out" : "/clock-in"), {
        csrf,
        body: v.open ? { shiftId: v.open.id } : {},
      });
    } catch (e) {
      setError(failure(e, locale));
    } finally {
      await client.invalidateQueries({
        queryKey: ["workforce", organizationId, self],
      });
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-4">
      <Card className="card business-card">
        <div className="section-heading">
          <div>
            <h2>{t.attendance}</h2>
            <p className="muted">{t.time}</p>
          </div>
          {id === self && v && (
            <Button disabled={busy} onClick={punch}>
              {v.open ? t.end : t.start}
            </Button>
          )}
        </div>
        {v?.open && (
          <p>
            {t.open} · {format(v.open.start)}
          </p>
        )}
        <div className="form-grid">
          <Label>
            {t.month}
            <Input
              type="month"
              min="2000-01"
              max="2099-12"
              value={month}
              onChange={(e) => {
                setMonth(e.target.value);
                setError("");
              }}
            />
          </Label>
          {manager && people.data && (
            <Label>
              {t.employee}
              <NativeSelect
                value={id}
                onChange={(e) => {
                  setId(e.target.value);
                  setError("");
                }}
              >
                {people.data.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.pending
                      ? " · " + p5Messages[locale].pending + " " + p.pending
                      : ""}
                  </option>
                ))}
              </NativeSelect>
            </Label>
          )}
        </div>
        {(error || people.error || view.error) && (
          <p role="alert">
            {error || failure(view.error ?? people.error, locale)}
          </p>
        )}
        {view.isLoading && <p role="status">{t.loading}</p>}
        {v &&
          (v.shifts.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr>
                    <th>{t.start}</th>
                    <th>{t.end}</th>
                  </tr>
                </thead>
                <tbody>
                  {v.shifts.map((s) => (
                    <tr key={s.id}>
                      <td>{format(s.start)}</td>
                      <td>{s.end ? format(s.end) : t.open}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">{t.empty}</p>
          ))}
      </Card>
      {v && (
        <TimeRequests
          key={id + month}
          {...{ root, id, self, csrf, manager, locale, month, v }}
        />
      )}
      {manager && v && !v.closed && (
        <PayRules
          key={[id, month, v.revision].join("/")}
          {...{ root, id, month, csrf, locale, v }}
          saved={(next) => client.setQueryData(key, next)}
        />
      )}
      <PayHistory
        key={id}
        {...{ root, id, locale }}
        revision={v?.revision ?? 0}
      />
      {v && (
        <Card className="card business-card">
          <div className="section-heading">
            <h2>{t.summary}</h2>
            {v.statement && (
              <span className="badge">{v.closed ? t.final : t.draft}</span>
            )}
          </div>
          {v.statement && v.rules ? (
            <>
              <dl className="grid gap-2">
                {[
                  [p5Messages[locale].late, v.statement.late ?? "—"],
                  [p5Messages[locale].early, v.statement.early ?? "—"],
                  [t.regular, v.statement.regular],
                  [t.ot, v.statement.overtime + " / " + v.statement.offDay],
                  [t.base, currency(v.statement.base)],
                  [t.otPay, currency(v.statement.otPay)],
                  [t.additions, currency(v.rules.additions)],
                  [
                    t.absence,
                    currency(v.statement.absence) +
                      " · " +
                      v.statement.missing +
                      " " +
                      t.minutes,
                  ],
                  [t.deductions, currency(v.rules.deductions)],
                  [t.net, currency(v.statement.net)],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-3">
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              {v.statement.incomplete && <p role="status">{t.incomplete}</p>}
            </>
          ) : (
            <p>{t.noPay}</p>
          )}
        </Card>
      )}
    </div>
  );
}
function PayRules({
  root,
  id,
  month,
  csrf,
  locale,
  v,
  saved,
}: {
  root: string;
  id: string;
  month: string;
  csrf: string;
  locale: Locale;
  v: WorkforceMonth;
  saved: (next: WorkforceMonth) => void;
}) {
  const t = workforceMessages[locale],
    confirm = useConfirm(locale);
  const [basis, setBasis] = useState<PayrollRules["basis"]>(
    v.rules?.basis ?? "monthly",
  );
  const [days, setDays] = useState(v.rules?.scheduledDays ?? []);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [canCloseMonth] = useState(() => monthRange(month).end <= Date.now());
  const daysInMonth = monthRange(month).days;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const close =
      ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement)?.value ===
      "close";
    const form = new FormData(e.currentTarget);
    const num = (key: string) => Number(form.get(key));
    const amount = (key: string) => Math.round(num(key) * 100);
    const rules = payrollRules.safeParse({
      basis,
      rate: amount("rate"),
      minutesPerDay: num("minutesPerDay"),
      monthlyDivisor: basis === "monthly" ? num("monthlyDivisor") : 1,
      overtimePercent: num("overtimePercent"),
      offDayPercent: num("offDayPercent"),
      scheduledDays: days,
      approvedOtOnly: form.has("approvedOtOnly"),
      startMinute: form.get("shift")
        ? String(form.get("shift"))
            .split(":")
            .reduce((a, b) => a * 60 + Number(b), 0)
        : undefined,
      additions: amount("additions"),
      deductions: amount("deductions"),
    });
    if (!rules.success) {
      setError(t.invalid);
      return;
    }
    if (close && !(await confirm(t.confirm))) return;
    setBusy(true);
    setError("");
    try {
      saved(
        (await apiRequest(root + "/payroll", {
          csrf,
          body: {
            userId: id,
            month,
            rules: rules.data,
            revision: v.revision,
            close,
          },
        })) as WorkforceMonth,
      );
    } catch (e) {
      setError(failure(e, locale));
    } finally {
      setBusy(false);
    }
  }
  function field(
    key:
      | "rate"
      | "minutesPerDay"
      | "monthlyDivisor"
      | "overtimePercent"
      | "offDayPercent"
      | "additions"
      | "deductions",
    def: number | string,
    min: number,
    max: number,
    money = false,
  ) {
    const value = v.rules?.[key];
    return (
      <Label>
        {t[key]}
        <Input
          name={key}
          type="number"
          required
          min={min}
          max={max}
          step={money ? "0.01" : "1"}
          defaultValue={value === undefined ? def : money ? value / 100 : value}
        />
      </Label>
    );
  }
  return (
    <Card className="card business-card">
      <h2>{t.rules}</h2>
      <form className="grid gap-4" onSubmit={submit}>
        <div className="form-grid">
          <Label>
            {t.basis}
            <NativeSelect
              value={basis}
              onChange={(e) =>
                setBasis(e.target.value as PayrollRules["basis"])
              }
            >
              {(["monthly", "daily", "hourly"] as const).map((b) => (
                <option key={b} value={b}>
                  {t[b]}
                </option>
              ))}
            </NativeSelect>
          </Label>
          {field("rate", "", 0.01, 9999999.99, true)}
          {field("minutesPerDay", 480, 1, 1440)}
          {basis === "monthly" && field("monthlyDivisor", 30, 1, 31)}
          {field("overtimePercent", "", 100, 1000)}
          {field("offDayPercent", "", 100, 1000)}
        </div>
        <fieldset>
          <legend>{t.days}</legend>
          <p className="muted">{t.hint}</p>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => (
              <Button
                type="button"
                key={d}
                variant={days.includes(d) ? "default" : "outline"}
                aria-pressed={days.includes(d)}
                onClick={() =>
                  setDays(
                    days.includes(d)
                      ? days.filter((n) => n !== d)
                      : [...days, d].sort((a, b) => a - b),
                  )
                }
              >
                {d}
              </Button>
            ))}
          </div>
        </fieldset>
        <div className="form-grid">
          <Label>
            {p5Messages[locale].shift}
            <Input
              type="time"
              name="shift"
              defaultValue={
                v.rules?.startMinute === undefined
                  ? ""
                  : new Date(v.rules.startMinute * 60000)
                      .toISOString()
                      .slice(11, 16)
              }
            />
          </Label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              name="approvedOtOnly"
              defaultChecked={v.rules?.approvedOtOnly}
            />
            {p5Messages[locale].only}
          </label>
        </div>
        <p className="muted">{t.policy}</p>
        <div className="form-grid">
          {field("additions", 0, 0, 9999999.99, true)}
          {field("deductions", 0, 0, 9999999.99, true)}
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>
            {t.save}
          </Button>
          {v.revision > 0 && canCloseMonth && (
            <Button
              variant="outline"
              type="submit"
              value="close"
              disabled={busy}
            >
              {t.close}
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}
