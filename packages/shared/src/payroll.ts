import { z } from "zod";
export const payMonth = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
export const payrollRules = z
  .object({
    basis: z.enum(["monthly", "daily", "hourly"]),
    rate: z.number().int().positive().max(999999999), // satang
    minutesPerDay: z.number().int().min(1).max(1440),
    monthlyDivisor: z.number().int().min(1).max(31),
    overtimePercent: z.number().int().min(100).max(1000),
    offDayPercent: z.number().int().min(100).max(1000),
    startMinute: z.number().int().min(0).max(1439).optional(),
    approvedOtOnly: z.boolean().optional(),
    scheduledDays: z
      .array(z.number().int().min(1).max(31))
      .max(31)
      .refine((a) => new Set(a).size === a.length),
    additions: z.number().int().min(0).max(999999999),
    deductions: z.number().int().min(0).max(999999999),
  })
  .strict();
export type PayrollRules = z.infer<typeof payrollRules>;
export const bangkokDate = (time: number) =>
  new Date(time + 7 * 3600000).toISOString().slice(0, 10);
export function monthRange(month: string) {
  const start = Date.parse(month + "-01T00:00:00+07:00");
  const days = new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0),
  ).getUTCDate();
  return { start, end: start + days * 86400000, days };
}
export type WorkShift = { id: string; start: string; end: string | null };
export type WorkEvent = {
  id: string;
  day: string;
  kind: "holiday" | "leave" | "ot";
  userId: string | null;
  note: string;
  minutes: number;
  status: "pending" | "approved" | "rejected" | "withdrawn";
};
export function payrollTotal(
  month: string,
  shifts: WorkShift[],
  rule: PayrollRules,
  now: number,
  events: WorkEvent[] = [],
) {
  const { start, end, days } = monthRange(month);
  const first = Array<number>(days).fill(Infinity),
    last = Array<number>(days).fill(0);
  const dailyMs = Array<number>(days).fill(0);
  let incomplete = false;
  for (const shift of shifts) {
    const from = Math.max(start, Date.parse(shift.start));
    const to = Math.min(end, shift.end ? Date.parse(shift.end) : now, now);
    if (!shift.end && from < end && to >= from) incomplete = true;
    if (!shift.end) continue;
    for (let t = from; t < to; ) {
      const index = Math.floor((t - start) / 86400000);
      const next = Math.min(to, start + (index + 1) * 86400000);
      first[index] = Math.min(first[index], t);
      last[index] = Math.max(last[index], next);
      dailyMs[index] += next - t;
      t = next;
    }
  }
  let regular = 0,
    overtime = 0,
    offDay = 0,
    missing = 0,
    late = 0,
    early = 0,
    attended = 0;
  dailyMs.forEach((ms, i) => {
    const minutes = Math.floor(ms / 60000);
    const day = bangkokDate(start + i * 86400000);
    const approved = events.filter(
      (e) => e.day === day && e.status === "approved",
    );
    const cap = rule.approvedOtOnly
      ? (approved.find((e) => e.kind === "ot")?.minutes ?? 0)
      : 1440;
    const scheduled = rule.scheduledDays.includes(i + 1);
    if (!scheduled || approved.some((e) => e.kind === "holiday")) {
      offDay += Math.min(minutes, cap);
      return;
    }
    if (approved.some((e) => e.kind === "leave") && !minutes) {
      if (rule.basis !== "hourly") {
        attended++;
        regular += rule.minutesPerDay;
      }
      return;
    }
    if (minutes > 0) {
      attended++;
      if (rule.startMinute !== undefined) {
        const expected = start + i * 86400000 + rule.startMinute * 60000;
        late += Math.max(0, Math.floor((first[i] - expected) / 60000));
        early += Math.max(
          0,
          Math.floor((expected + rule.minutesPerDay * 60000 - last[i]) / 60000),
        );
      }
    }
    regular += Math.min(minutes, rule.minutesPerDay);
    overtime += Math.min(cap, Math.max(0, minutes - rule.minutesPerDay));
    if (
      start + (i + 1) * 86400000 <= now &&
      (rule.basis === "monthly" || minutes > 0)
    )
      missing += Math.max(0, rule.minutesPerDay - minutes);
  });
  const divisor =
    rule.basis === "hourly"
      ? 60
      : rule.minutesPerDay *
        (rule.basis === "monthly" ? rule.monthlyDivisor : 1);
  const prorate = (minutes: number, percent = 100) => {
    const numerator = BigInt(rule.rate) * BigInt(minutes) * BigInt(percent);
    const denominator = BigInt(divisor * 100);
    return Number((numerator + denominator / 2n) / denominator);
  };
  const base =
    rule.basis === "monthly"
      ? rule.rate
      : rule.basis === "daily"
        ? rule.rate * attended
        : prorate(regular);
  const absence =
    rule.basis === "hourly" ? 0 : Math.min(base, prorate(missing));
  const otPay =
    prorate(overtime, rule.overtimePercent) +
    prorate(offDay, rule.offDayPercent);
  return {
    regular,
    late,
    early,
    overtime,
    offDay,
    missing: rule.basis === "hourly" ? 0 : missing,
    attended,
    base,
    absence,
    otPay,
    net: base + otPay + rule.additions - absence - rule.deductions,
    incomplete,
  };
}
export type PayrollStatement = ReturnType<typeof payrollTotal>;
export interface WorkforceMonth {
  events: WorkEvent[];
  shifts: WorkShift[];
  open: WorkShift | null;
  rules: PayrollRules | null;
  statement: PayrollStatement | null;
  revision: number;
  closed: boolean;
}
