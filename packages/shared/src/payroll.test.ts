import { describe, it, expect } from "vitest";
import {
  monthRange,
  payrollTotal,
  type PayrollRules,
  type WorkShift,
} from "./payroll";
const month = "2026-02",
  rule: PayrollRules = {
    basis: "monthly",
    rate: 3000000,
    minutesPerDay: 480,
    monthlyDivisor: 30,
    overtimePercent: 150,
    offDayPercent: 200,
    scheduledDays: [2, 3, 4],
    additions: 5000,
    deductions: 2000,
  };
const shift = (day: string, start: string, end: string): WorkShift => ({
  id: day + start,
  start: day + "T" + start + ":00+07:00",
  end: day + "T" + end + ":00+07:00",
});
const shifts = [
  shift("2026-02-02", "08:00", "12:00"),
  shift("2026-02-02", "13:00", "19:00"),
  shift("2026-02-03", "08:00", "12:00"),
  shift("2026-02-08", "09:00", "11:00"),
];
const run = (basis: PayrollRules["basis"], rate: number) =>
  payrollTotal(month, shifts, { ...rule, basis, rate }, monthRange(month).end);
describe("workforce payroll in satang and Bangkok local dates", () => {
  it("separates split shifts, weekday OT, off-day hours and full/partial absence", () => {
    expect(run("monthly", 3000000)).toMatchObject({
      regular: 720,
      overtime: 120,
      offDay: 120,
      missing: 720,
      base: 3000000,
      absence: 150000,
      otPay: 87500,
      net: 2940500,
    });
  });
  it("counts daily wages only on attended dates and deducts a partial day once", () => {
    expect(run("daily", 100000)).toMatchObject({
      attended: 2,
      base: 200000,
      absence: 50000,
      otPay: 87500,
      net: 240500,
    });
  });
  it("pays hourly minutes without a second absence deduction", () => {
    expect(run("hourly", 12500)).toMatchObject({
      base: 150000,
      absence: 0,
      otPay: 87500,
      net: 240500,
    });
  });
  it("splits shifts at Bangkok month-end, excludes open shifts and future absences", () => {
    const cross = {
      id: "cross",
      start: "2026-01-31T23:00:00+07:00",
      end: "2026-02-01T02:00:00+07:00",
    };
    const open = { id: "open", start: "2026-02-02T08:00:00+07:00", end: null };
    expect(
      payrollTotal(
        month,
        [cross, open],
        rule,
        Date.parse("2026-02-02T10:00:00+07:00"),
      ),
    ).toMatchObject({ offDay: 120, regular: 0, missing: 0, incomplete: true });
    expect(
      payrollTotal(
        "2026-01",
        [cross],
        { ...rule, scheduledDays: [31] },
        monthRange("2026-01").end,
      ),
    ).toMatchObject({ regular: 60, missing: 420 });
  });
  it("rounds half a satang and overtime separately before adjustments", () => {
    expect(
      payrollTotal(
        month,
        [shift("2026-02-02", "08:00", "08:31")],
        { ...rule, basis: "hourly", rate: 101, minutesPerDay: 30 },
        monthRange(month).end,
      ),
    ).toMatchObject({
      regular: 30,
      overtime: 1,
      base: 51,
      otPay: 3,
      net: 3054,
    });
  });
  it("applies approved overtime caps and tracks shift boundaries without double deduction", () => {
    const rules = { ...rule, startMinute: 480, approvedOtOnly: true };
    const day = "2026-02-02";
    const summary = payrollTotal(
      month,
      [shift(day, "08:15", "18:00"), shift("2026-02-03", "08:00", "15:30")],
      rules,
      monthRange(month).end,
      [
        {
          day,
          id: "a",
          kind: "ot",
          userId: "b",
          minutes: 60,
          note: "test",
          status: "approved",
        },
      ],
    );
    expect(summary).toMatchObject({
      late: 15,
      early: 30,
      overtime: 60,
      missing: 510,
      otPay: 18750,
    });
  });
  it("caps absence at the monthly base without removing additions", () => {
    expect(
      payrollTotal(
        month,
        [],
        { ...rule, monthlyDivisor: 1 },
        monthRange(month).end,
      ),
    ).toMatchObject({ missing: 1440, absence: 3000000, net: 3000 });
  });
});
