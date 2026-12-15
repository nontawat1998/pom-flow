import { and, eq, gt, isNull, lt, or, asc, sql } from "drizzle-orm";
import {
  attendanceShifts as shifts,
  payrollPeriods as periods,
  members,
  users,
  memberProfiles,
} from "@pom/db";
import {
  canManageMembers,
  monthRange,
  payrollRules,
  payrollTotal,
  type PayrollRules,
  type WorkforceMonth,
  type PayrollStatement,
} from "@pom/shared";
import type { Database, Transaction } from "../../infrastructure/database.js";
import {
  authorizeTx,
  authorizeMembershipTx,
  type Actor,
} from "../auth/auth.guards.js";
import { ApiError } from "../auth/auth.service.js";
const scope = (actor: Actor, id: string) =>
  and(eq(shifts.organizationId, actor.organizationId), eq(shifts.userId, id));
const periodKey = (actor: Actor, id: string, month: string) =>
  and(
    eq(periods.organizationId, actor.organizationId),
    eq(periods.userId, id),
    eq(periods.month, month),
  );
const dto = (s: typeof shifts.$inferSelect) => ({
  id: s.id,
  start: s.start.toISOString(),
  end: s.end?.toISOString() ?? null,
});
async function manager(tx: Transaction, actor: Actor) {
  const role = await authorizeTx(tx, actor, "settings", "configure");
  if (!canManageMembers(role.roleKey))
    throw new ApiError(403, "PERMISSION_DENIED");
}
async function lock(tx: Transaction, actor: Actor, id: string) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${actor.organizationId + ":" + id},0))`,
  );
}
async function load(
  tx: Transaction,
  actor: Actor,
  id: string,
  month: string,
): Promise<WorkforceMonth> {
  const { start, end } = monthRange(month);
  const rows = await tx
    .select()
    .from(shifts)
    .where(
      and(
        scope(actor, id),
        lt(shifts.start, new Date(end)),
        or(isNull(shifts.end), gt(shifts.end, new Date(start))),
      ),
    )
    .orderBy(asc(shifts.start));
  const [open] = await tx
    .select()
    .from(shifts)
    .where(and(scope(actor, id), isNull(shifts.end)));
  const [period] = await tx
    .select()
    .from(periods)
    .where(periodKey(actor, id, month));
  const rules = period ? payrollRules.parse(period.rules) : null;
  const list = rows.map(dto);
  return {
    shifts: list,
    open: open ? dto(open) : null,
    rules,
    revision: period?.revision ?? 0,
    closed: !!period?.statement,
    statement:
      (period?.statement as PayrollStatement | null) ??
      (rules ? payrollTotal(month, list, rules, Date.now()) : null),
  };
}
export function workforceRepository(db: Database) {
  return {
    people: (actor: Actor) =>
      db.transaction(async (tx) => {
        await manager(tx, actor);
        const rows =
          await tx.execute(sql`select u.id, coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),u.email) as name from ${users} u
      left join ${memberProfiles} p on p.user_id=u.id and p.organization_id=${actor.organizationId}
      where u.id in (select user_id from ${members} where organization_id=${actor.organizationId}
      union select user_id from ${shifts} where organization_id=${actor.organizationId}
      union select user_id from ${periods} where organization_id=${actor.organizationId}) order by name,u.id`);
        return rows.rows.map((r) => ({
          id: String(r.id),
          name: String(r.name),
        }));
      }),
    month: (actor: Actor, id: string, month: string) =>
      db.transaction(
        async (tx) => {
          if (actor.userId === id) await authorizeMembershipTx(tx, actor);
          else await manager(tx, actor);
          return load(tx, actor, id, month);
        },
        { isolationLevel: "repeatable read" },
      ),
    punch: (actor: Actor, shiftId?: string) =>
      db.transaction(async (tx) => {
        await authorizeMembershipTx(tx, actor);
        await lock(tx, actor, actor.userId);
        const now = new Date();
        if (shiftId) {
          const [row] = await tx
            .update(shifts)
            .set({ end: now })
            .where(
              and(
                scope(actor, actor.userId),
                eq(shifts.id, shiftId),
                isNull(shifts.end),
              ),
            )
            .returning();
          if (!row) throw new ApiError(409, "ATTENDANCE_CHANGED");
          return dto(row);
        }
        const [row] = await tx
          .insert(shifts)
          .values({
            organizationId: actor.organizationId,
            userId: actor.userId,
            start: now,
          })
          .onConflictDoNothing()
          .returning();
        if (!row) throw new ApiError(409, "ATTENDANCE_CHANGED");
        return dto(row);
      }),
    save: (
      actor: Actor,
      id: string,
      month: string,
      rules: PayrollRules,
      revision: number,
      close: boolean,
    ) =>
      db.transaction(async (tx) => {
        await manager(tx, actor);
        await lock(tx, actor, id);
        const [member] = await tx
          .select({ id: members.userId })
          .from(members)
          .where(
            and(
              eq(members.userId, id),
              eq(members.organizationId, actor.organizationId),
            ),
          )
          .for("share");
        const current = await load(tx, actor, id, month);
        if (!member && !current.shifts.length && !current.revision)
          throw new ApiError(404, "MEMBER_NOT_FOUND");
        if (current.closed || revision !== current.revision)
          throw new ApiError(409, "REVISION_CONFLICT");
        const { days, end } = monthRange(month);
        if (rules.scheduledDays.some((d) => d > days))
          throw new ApiError(400, "INVALID_INPUT");
        const now = Date.now(),
          statement = payrollTotal(month, current.shifts, rules, now);
        if (close && (end > now || statement.incomplete || statement.net < 0))
          throw new ApiError(409, "PAYROLL_NOT_CLOSABLE");
        const values = {
          rules,
          statement: close ? statement : null,
          updatedBy: actor.userId,
          revision: revision + 1,
        };
        await tx
          .insert(periods)
          .values({
            organizationId: actor.organizationId,
            userId: id,
            month,
            ...values,
          })
          .onConflictDoUpdate({
            target: [periods.organizationId, periods.userId, periods.month],
            set: values,
          });
        return load(tx, actor, id, month);
      }),
  };
}
