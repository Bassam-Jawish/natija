/**
 * Weekly metrics: the last weeks (Saturday to Friday, lab time) of orders, patients, tests,
 * turnaround and, for finance readers, money. Worked out from the records on request, so the
 * current week fills in as the lab works and needs no scheduled job.
 */
import { sql, type SQL } from 'drizzle-orm';
import { WEEK_STARTS_ON, type AnalyticsWeek, type AnalyticsWeekly } from '@natija/contracts';
import { weekStartOf } from '@natija/domain';
import { num, rowsOf } from '../audit/kit';
import { resolveRange, shiftDay, tatRows, tatStats, type Range } from './service';

const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** The first day of the lab-time week of a timestamp column, as text. */
const weekOf = (col: SQL, r: Range) =>
  sql`to_char((${col} at time zone ${r.tz})::date - ((extract(dow from ${col} at time zone ${r.tz})::int - ${WEEK_STARTS_ON} + 7) % 7), 'YYYY-MM-DD')`;
const within = (col: SQL, r: Range) => sql`${col} >= ${r.start}::timestamptz and ${col} < ${r.end}::timestamptz`;

export async function weeklyReport(weeks: number, showMoney: boolean): Promise<AnalyticsWeekly> {
  const today = (await resolveRange()).to;
  const first = shiftDay(weekStartOf(today, WEEK_STARTS_ON), -7 * (weeks - 1));
  const r = await resolveRange(first, today);

  const orders = await rowsOf<Record<string, string>>(sql`
    select ${weekOf(sql`o.created_at`, r)} as week, count(*) as orders, count(distinct o.patient_id) as patients
    from orders o where ${within(sql`o.created_at`, r)} and o.status <> 'cancelled' group by 1`);
  const tests = await rowsOf<Record<string, string>>(sql`
    select ${weekOf(sql`o.created_at`, r)} as week, count(*) as n
    from order_items oi join orders o on o.id = oi.order_id
    where ${within(sql`o.created_at`, r)} and o.status <> 'cancelled' and oi.status <> 'cancelled' group by 1`);
  const newPatients = await rowsOf<Record<string, string>>(sql`
    select ${weekOf(sql`p.created_at`, r)} as week, count(*) as n
    from patients p where ${within(sql`p.created_at`, r)} and p.deleted_at is null and p.merged_into_id is null group by 1`);
  const money = showMoney
    ? await rowsOf<Record<string, string>>(sql`
        with m as (
          select ${weekOf(sql`i.created_at`, r)} as week, sum(i.subtotal - i.discount_total) as revenue, 0::numeric as collected, 0::numeric as expenses
          from invoices i where ${within(sql`i.created_at`, r)} and i.status <> 'void' group by 1
          union all
          select ${weekOf(sql`p.received_at`, r)}, 0, sum(case when p.kind = 'payment' then p.amount else -p.amount end), 0
          from payments p where ${within(sql`p.received_at`, r)} group by 1
          union all
          select ${weekOf(sql`e.paid_at`, r)}, 0, 0, sum(e.amount)
          from expenses e where ${within(sql`e.paid_at`, r)} group by 1
        )
        select week, sum(revenue) as revenue, sum(collected) as collected, sum(expenses) as expenses from m group by week`)
    : [];
  const tat = await tatRows(r);

  const byWeek = <T extends { week?: string }>(list: T[]) => new Map(list.map((x) => [x.week!, x]));
  const orderMap = byWeek(orders);
  const testMap = byWeek(tests);
  const newMap = byWeek(newPatients);
  const moneyMap = byWeek(money);
  const tatMap = new Map<string, typeof tat>();
  for (const x of tat) {
    const key = weekStartOf(x.day, WEEK_STARTS_ON);
    const list = tatMap.get(key);
    if (list) list.push(x);
    else tatMap.set(key, [x]);
  }

  const out: AnalyticsWeek[] = [];
  for (let i = 0; i < weeks; i++) {
    const weekStart = shiftDay(first, 7 * i);
    const o = orderMap.get(weekStart);
    const m = moneyMap.get(weekStart);
    const stats = tatStats(tatMap.get(weekStart) ?? []);
    out.push({
      weekStart,
      weekEnd: shiftDay(weekStart, 6),
      days: Math.min(7, daysBetween(weekStart, today) + 1),
      orders: num(o?.orders),
      patients: num(o?.patients),
      newPatients: num(newMap.get(weekStart)?.n),
      tests: num(testMap.get(weekStart)?.n),
      completed: stats.count,
      tatMedian: stats.median,
      onTimePct: stats.onTimePct,
      revenue: showMoney ? num(m?.revenue) : null,
      collected: showMoney ? num(m?.collected) : null,
      expenses: showMoney ? num(m?.expenses) : null,
    });
  }
  return { weekStartsOn: WEEK_STARTS_ON, today, weeks: out };
}
