import { audit } from "./business.audit.js";
import {
  desc,
  isNotNull,
  gte,
  lte,
  and,
  eq,
  gt,
  isNull,
  lt,
  or,
  asc,
  sql,
} from "drizzle-orm";
import {
  workEvents,
  organizations,
  attendanceShifts as shifts,
  payrollPeriods as periods,
  members,
  users,
  memberProfiles,
} from "@pom/db";
import {
  monthRange,
  payrollRules,
  payrollTotal,
  type WorkEvent,
  type PayrollRules,
  type WorkforceMonth,
  type PayrollStatement,
} from "@pom/shared";
import type { Database, Transaction } from "../../infrastructure/database.js";
import {
  authorizeManagerTx,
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
  const events = (await tx
    .select()
    .from(workEvents)
    .where(
      and(
        eq(workEvents.organizationId, actor.organizationId),
        or(eq(workEvents.userId, id), isNull(workEvents.userId)),
        gte(workEvents.day, month + "-01"),
        lte(workEvents.day, month + "-" + monthRange(month).days),
      ),
    )
    .orderBy(asc(workEvents.day))) as WorkEvent[];
  const rules = period ? payrollRules.parse(period.rules) : null;
  const list = rows.map(dto);
  return {
    events,
    shifts: list,
    open: open ? dto(open) : null,
    rules,
    revision: period?.revision ?? 0,
    closed: !!period?.statement,
    statement:
      (period?.statement as PayrollStatement | null) ??
      (rules ? payrollTotal(month, list, rules, Date.now(), events) : null),
  };
}
export function workforceRepository(db: Database) {
  return {
    history: (actor: Actor, id: string, month?: string) =>
      db.transaction(async (tx) => {
        if (actor.userId === id) await authorizeMembershipTx(tx, actor);
        else await authorizeManagerTx(tx, actor);
        return tx
          .select({
            month: periods.month,
            statement: periods.statement,
            rules: periods.rules,
            name: sql<string>`coalesce(nullif(trim(concat_ws(' ',${memberProfiles.firstName},${memberProfiles.lastName})),''),${users.email})`,
            org: organizations.name,
          })
          .from(periods)
          .innerJoin(users, eq(users.id, periods.userId))
          .innerJoin(
            organizations,
            eq(organizations.id, periods.organizationId),
          )
          .leftJoin(
            memberProfiles,
            and(
              eq(memberProfiles.userId, users.id),
              eq(memberProfiles.organizationId, periods.organizationId),
            ),
          )
          .where(
            and(
              eq(periods.organizationId, actor.organizationId),
              eq(periods.userId, id),
              month ? eq(periods.month, month) : undefined,
              isNotNull(periods.statement),
            ),
          )
          .orderBy(desc(periods.month));
      }),
    request: (
      actor: Actor,
      input: {
        day: string;
        kind: WorkEvent["kind"];
        minutes: number;
        note: string;
      },
    ) =>
      db.transaction(async (tx) => {
        const holiday = input.kind === "holiday",
          org = actor.organizationId;
        if (holiday) await authorizeManagerTx(tx, actor);
        else await authorizeMembershipTx(tx, actor);
        const month = input.day.slice(0, 7);
        await lock(tx, actor, month);
        const [closed] = await tx
          .select({ id: periods.userId })
          .from(periods)
          .where(
            and(
              eq(periods.organizationId, org),
              eq(periods.month, month),
              holiday ? undefined : eq(periods.userId, actor.userId),
              isNotNull(periods.statement),
            ),
          )
          .limit(1);
        const [exists] = await tx
          .select({ id: workEvents.id })
          .from(workEvents)
          .where(
            and(
              eq(workEvents.organizationId, org),
              eq(workEvents.day, input.day),
              eq(workEvents.kind, input.kind),
              holiday ? undefined : eq(workEvents.userId, actor.userId),
              sql`status in ('pending','approved')`,
            ),
          );
        if (closed || exists) throw new ApiError(409, "REVISION_CONFLICT");
        const [event] = await tx
          .insert(workEvents)
          .values({
            ...input,
            organizationId: org,
            userId: holiday ? null : actor.userId,
            createdBy: actor.userId,
            status: holiday ? "approved" : "pending",
          })
          .returning();
        await audit(tx, actor, "work.request:" + event.id);
        return event;
      }),
    review: (
      actor: Actor,
      id: string,
      status: "approved" | "rejected" | "withdrawn",
    ) =>
      db.transaction(async (tx) => {
        if (status === "withdrawn") await authorizeMembershipTx(tx, actor);
        else await authorizeManagerTx(tx, actor);
        const where = and(
          eq(workEvents.organizationId, actor.organizationId),
          eq(workEvents.id, id),
          eq(workEvents.status, "pending"),
        );
        const [event] = await tx.select().from(workEvents).where(where);
        if (!event?.userId) throw new ApiError(404, "NOT_FOUND");
        if ((event.userId === actor.userId) !== (status === "withdrawn"))
          throw new ApiError(403, "PERMISSION_DENIED");
        const month = event.day.slice(0, 7);
        await lock(tx, actor, month);
        const [closed] = await tx
          .select()
          .from(periods)
          .where(periodKey(actor, event.userId, month));
        if (closed?.statement) throw new ApiError(409, "REVISION_CONFLICT");
        const [row] = await tx
          .update(workEvents)
          .set({ status, reviewedBy: actor.userId, reviewedAt: new Date() })
          .where(where)
          .returning();
        if (!row) throw new ApiError(409, "REVISION_CONFLICT");
        await audit(tx, actor, "work." + status + ":" + id);
        return row;
      }),
    people: (actor: Actor) =>
      db.transaction(async (tx) => {
        await authorizeManagerTx(tx, actor);
        const rows =
          await tx.execute(sql`select u.id,(select count(*)::int from work_events e where e.organization_id=${actor.organizationId} and e.user_id=u.id and e.status='pending') as pending, coalesce(nullif(trim(concat_ws(' ',p.first_name,p.last_name)),''),u.email) as name from ${users} u
      left join ${memberProfiles} p on p.user_id=u.id and p.organization_id=${actor.organizationId}
      where u.id in (select user_id from ${members} where organization_id=${actor.organizationId}
      union select user_id from ${shifts} where organization_id=${actor.organizationId}
      union select user_id from ${periods} where organization_id=${actor.organizationId}) order by name,u.id`);
        return rows.rows.map((r) => ({
          id: String(r.id),
          name: String(r.name),
          pending: Number(r.pending),
        }));
      }),
    month: (actor: Actor, id: string, month: string) =>
      db.transaction(
        async (tx) => {
          if (actor.userId === id) await authorizeMembershipTx(tx, actor);
          else await authorizeManagerTx(tx, actor);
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
        await authorizeManagerTx(tx, actor);
        await lock(tx, actor, month);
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
        if ((rules.startMinute ?? 0) + rules.minutesPerDay > 1440)
          throw new ApiError(400, "INVALID_INPUT");
        if (close && current.events.some((e) => e.status === "pending"))
          throw new ApiError(409, "PAYROLL_NOT_CLOSABLE");
        if (rules.scheduledDays.some((d) => d > days))
          throw new ApiError(400, "INVALID_INPUT");
        const now = Date.now(),
          statement = payrollTotal(
            month,
            current.shifts,
            rules,
            now,
            current.events,
          );
        const [person] = await tx
          .select({
            name: sql<string>`coalesce(nullif(trim(concat_ws(' ',${memberProfiles.firstName},${memberProfiles.lastName})),''),${users.email})`,
            org: organizations.name,
          })
          .from(users)
          .innerJoin(organizations, eq(organizations.id, actor.organizationId))
          .leftJoin(
            memberProfiles,
            and(
              eq(memberProfiles.userId, users.id),
              eq(memberProfiles.organizationId, actor.organizationId),
            ),
          )
          .where(eq(users.id, id));
        if (close && (end > now || statement.incomplete || statement.net < 0))
          throw new ApiError(409, "PAYROLL_NOT_CLOSABLE");
        const values = {
          rules,
          statement: close ? { ...statement, ...person } : null,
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
