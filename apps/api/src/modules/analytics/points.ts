/**
 * Staff points: each piece of work the records attribute to a user (registering a patient,
 * creating an order, taking a payment, collecting or receiving a sample, entering, verifying or
 * validating a result, calling a critical value, releasing or sending a report, running QC)
 * earns the points the lab set for that action. Worked out from the records, so nothing can be
 * claimed twice and nothing needs to be logged separately.
 */
import { sql } from 'drizzle-orm';
import { POINT_ACTIONS, pointRules, pointsFor, rankByPoints, weekStartOf, type PointCounts } from '@natija/domain';
import { WEEK_STARTS_ON, type AnalyticsPoints, type MyPoints } from '@natija/contracts';
import { ctx } from '../../db';
import { getLab } from '../../lib/lab';
import { num, rowsOf } from '../audit/kit';
import { inRange, resolveRange, type Range } from './service';

type Row = { u: string; action: string; n: string };

export async function pointsReport(r: Range): Promise<AnalyticsPoints> {
  const lab = await getLab(ctx().labId);
  const rules = pointRules(lab.settings.pointRules);
  const rows = await rowsOf<Row>(sql`
    select created_by as u, 'patient.create'::text as action, count(*) as n from patients where ${inRange('created_at', r)} and created_by is not null group by 1
    union all select created_by, 'order.create', count(*) from orders where ${inRange('created_at', r)} and created_by is not null group by 1
    union all select received_by, 'payment.create', count(*) from payments where ${inRange('received_at', r)} and kind = 'payment' and received_by is not null group by 1
    union all select collected_by, 'sample.collect', count(*) from samples where ${inRange('collected_at', r)} and collected_by is not null group by 1
    union all select received_by, 'sample.receive', count(*) from samples where ${inRange('received_at', r)} and received_by is not null group by 1
    union all select entered_by, 'result.enter', count(*) from results where ${inRange('entered_at', r)} and entered_by is not null group by 1
    union all select verified_by, 'result.verify', count(*) from results where ${inRange('verified_at', r)} and verified_by is not null group by 1
    union all select validated_by, 'result.validate', count(*) from results where ${inRange('validated_at', r)} and validated_by is not null group by 1
    union all select called_by, 'result.critical_call', count(*) from critical_calls where ${inRange('called_at', r)} and called_by is not null group by 1
    union all select released_by, 'report.release', count(*) from reports where ${inRange('released_at', r)} and released_by is not null group by 1
    union all select created_by, 'report.deliver', count(*) from deliveries where ${inRange('created_at', r)} and created_by is not null group by 1
    union all select user_id, 'qc.run', count(*) from qc_runs where ${inRange('run_at', r)} and user_id is not null group by 1`);

  const counts = new Map<string, PointCounts>();
  for (const x of rows) {
    if (!(POINT_ACTIONS as readonly string[]).includes(x.action)) continue;
    let c = counts.get(x.u);
    if (!c) counts.set(x.u, (c = {}));
    c[x.action as keyof PointCounts] = (c[x.action as keyof PointCounts] ?? 0) + num(x.n);
  }
  const ids = [...counts.keys()];
  const names = ids.length
    ? await rowsOf<{ id: string; full_name_ar: string | null; full_name_en: string | null }>(
        sql`select id, full_name_ar, full_name_en from users where id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`,
      )
    : [];
  const nameOf = new Map(names.map((n) => [n.id, n]));
  const users = rankByPoints(
    ids.map((userId) => {
      const c = counts.get(userId)!;
      const n = nameOf.get(userId);
      return { userId, nameAr: n?.full_name_ar ?? null, nameEn: n?.full_name_en ?? null, counts: c as Record<string, number>, points: pointsFor(c, rules) };
    }),
    (u) => u.nameEn ?? u.nameAr ?? u.userId,
  );
  let actions = 0;
  for (const c of counts.values()) for (const v of Object.values(c)) actions += v ?? 0;
  return { from: r.from, to: r.to, rules, users, totals: { points: users.reduce((a, u) => a + u.points, 0), actions } };
}

/** The signed-in user's points and rank in the range, and their points so far this week. */
export async function myPoints(userId: string, r: Range): Promise<MyPoints> {
  const report = await pointsReport(r);
  const week = await pointsReport(await resolveRange(weekStartOf(r.to, WEEK_STARTS_ON), r.to));
  return {
    from: r.from,
    to: r.to,
    rules: report.rules,
    me: report.users.find((u) => u.userId === userId) ?? null,
    staff: report.users.length,
    thisWeek: week.users.find((u) => u.userId === userId)?.points ?? 0,
  };
}
