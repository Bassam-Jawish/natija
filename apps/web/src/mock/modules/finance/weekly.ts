/**
 * Weekly metrics, staff points and profit and loss: ports of
 * apps/api/src/modules/analytics/{weekly,points}.ts and apps/api/src/modules/finance/profit.ts.
 */
import {
  POINT_ACTIONS,
  buildProfit,
  pointRules,
  pointsFor,
  rankByPoints,
  weekStartOf,
  type PointAction,
  type PointCounts,
  type ProfitLineInput,
} from '@natija/domain';
import { WEEK_STARTS_ON, type AnalyticsPoints, type AnalyticsWeek, type AnalyticsWeekly, type FinanceProfit, type MyPoints } from '@natija/contracts';
import { by, find, rows } from '../../core/db';
import { getLab } from '../../core/lib';
import { userName } from '../shared/billing';
import { resolveRange, shiftDay, tatRows, tatStats, type Range, type TatRow } from './analytics';
import { cents, labClock } from './util';

const DAY = 86_400_000;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

function window(r: Range) {
  const s = Date.parse(r.start);
  const e = Date.parse(r.end);
  return (d: Date | null | undefined): d is Date => !!d && d.getTime() >= s && d.getTime() < e;
}

/* ================================================================== weekly */

export function weeklyReport(weeks: number, showMoney: boolean): AnalyticsWeekly {
  const today = resolveRange().to;
  const first = shiftDay(weekStartOf(today, WEEK_STARTS_ON), -7 * (weeks - 1));
  const r = resolveRange(first, today);
  const has = window(r);
  const clock = labClock(r.tz);
  const weekOf = (d: Date) => weekStartOf(clock.day(d), WEEK_STARTS_ON);
  type Acc = { orders: number; patients: Set<string>; newPatients: number; tests: number; revenue: number; collected: number; expenses: number; tat: TatRow[] };
  const acc = new Map<string, Acc>();
  const of = (week: string) => {
    let a = acc.get(week);
    if (!a) acc.set(week, (a = { orders: 0, patients: new Set(), newPatients: 0, tests: 0, revenue: 0, collected: 0, expenses: 0, tat: [] }));
    return a;
  };
  for (const o of rows('orders')) {
    if (o.status === 'cancelled' || !has(o.createdAt)) continue;
    const a = of(weekOf(o.createdAt));
    a.orders += 1;
    a.patients.add(o.patientId);
    for (const item of by('orderItems', 'orderId', o.id)) if (item.status !== 'cancelled') a.tests += 1;
  }
  for (const p of rows('patients')) if (!p.deletedAt && !p.mergedIntoId && has(p.createdAt)) of(weekOf(p.createdAt)).newPatients += 1;
  if (showMoney) {
    for (const inv of rows('invoices')) if (inv.status !== 'void' && has(inv.createdAt)) of(weekOf(inv.createdAt)).revenue += inv.subtotal - inv.discountTotal;
    for (const p of rows('payments')) if (has(p.receivedAt)) of(weekOf(p.receivedAt)).collected += p.kind === 'payment' ? p.amount : -p.amount;
    for (const x of rows('expenses')) if (has(x.paidAt)) of(weekOf(x.paidAt)).expenses += x.amount;
  }
  for (const x of tatRows(r)) of(weekStartOf(x.day, WEEK_STARTS_ON)).tat.push(x);

  const out: AnalyticsWeek[] = [];
  for (let i = 0; i < weeks; i++) {
    const weekStart = shiftDay(first, 7 * i);
    const a = acc.get(weekStart);
    const stats = tatStats(a?.tat ?? []);
    out.push({
      weekStart,
      weekEnd: shiftDay(weekStart, 6),
      days: Math.min(7, daysBetween(weekStart, today) + 1),
      orders: a?.orders ?? 0,
      patients: a?.patients.size ?? 0,
      newPatients: a?.newPatients ?? 0,
      tests: a?.tests ?? 0,
      completed: stats.count,
      tatMedian: stats.median,
      onTimePct: stats.onTimePct,
      revenue: showMoney ? cents(a?.revenue ?? 0) : null,
      collected: showMoney ? cents(a?.collected ?? 0) : null,
      expenses: showMoney ? cents(a?.expenses ?? 0) : null,
    });
  }
  return { weekStartsOn: WEEK_STARTS_ON, today, weeks: out };
}

/* ================================================================== staff points */

export function pointsReport(r: Range): AnalyticsPoints {
  const rules = pointRules(getLab().settings.pointRules);
  const has = window(r);
  const counts = new Map<string, PointCounts>();
  const add = (userId: string | null | undefined, action: PointAction, at: Date | null | undefined) => {
    if (!userId || !has(at)) return;
    let c = counts.get(userId);
    if (!c) counts.set(userId, (c = {}));
    c[action] = (c[action] ?? 0) + 1;
  };
  for (const p of rows('patients')) add(p.createdBy, 'patient.create', p.createdAt);
  for (const o of rows('orders')) add(o.createdBy, 'order.create', o.createdAt);
  for (const p of rows('payments')) if (p.kind === 'payment') add(p.receivedBy, 'payment.create', p.receivedAt);
  for (const s of rows('samples')) {
    add(s.collectedBy, 'sample.collect', s.collectedAt);
    add(s.receivedBy, 'sample.receive', s.receivedAt);
  }
  for (const x of rows('results')) {
    add(x.enteredBy, 'result.enter', x.enteredAt);
    add(x.verifiedBy, 'result.verify', x.verifiedAt);
    add(x.validatedBy, 'result.validate', x.validatedAt);
  }
  for (const c of rows('criticalCalls')) add(c.calledBy, 'result.critical_call', c.calledAt);
  for (const rep of rows('reports')) add(rep.releasedBy, 'report.release', rep.releasedAt);
  for (const d of rows('deliveries')) add(d.createdBy, 'report.deliver', d.createdAt);
  for (const q of rows('qcRuns')) add(q.userId, 'qc.run', q.runAt);

  const users = rankByPoints(
    [...counts].map(([userId, c]) => {
      const u = userName(userId);
      return { userId, nameAr: u?.fullNameAr ?? null, nameEn: u?.fullNameEn ?? null, counts: c as Record<string, number>, points: pointsFor(c, rules) };
    }),
    (u) => u.nameEn ?? u.nameAr ?? u.userId,
  );
  let actions = 0;
  for (const c of counts.values()) for (const a of POINT_ACTIONS) actions += c[a] ?? 0;
  return { from: r.from, to: r.to, rules, users, totals: { points: users.reduce((a, u) => a + u.points, 0), actions } };
}

export function myPoints(userId: string, r: Range): MyPoints {
  const report = pointsReport(r);
  const week = pointsReport(resolveRange(weekStartOf(r.to, WEEK_STARTS_ON), r.to));
  return {
    from: r.from,
    to: r.to,
    rules: report.rules,
    me: report.users.find((u) => u.userId === userId) ?? null,
    staff: report.users.length,
    thisWeek: week.users.find((u) => u.userId === userId)?.points ?? 0,
  };
}

/* ================================================================== profit and loss */

export function profitReport(r: Range): FinanceProfit {
  const has = window(r);
  const clock = labClock(r.tz);
  const groups = new Map<string, ProfitLineInput>();
  const patients = new Set<string>();
  let billed = 0;
  let discounts = 0;
  let patientShare = 0;
  let insurerShare = 0;
  for (const inv of rows('invoices')) {
    if (inv.status === 'void' || !has(inv.createdAt)) continue;
    billed += inv.subtotal;
    discounts += inv.discountTotal;
    patientShare += inv.patientTotal;
    insurerShare += inv.insurerTotal;
    const order = find('orders', inv.orderId);
    if (order) patients.add(order.patientId);
    const day = clock.day(inv.createdAt);
    for (const line of by('invoiceLines', 'invoiceId', inv.id)) {
      const item = line.orderItemId ? find('orderItems', line.orderItemId) : undefined;
      const te = item ? find('tests', item.testId) : undefined;
      const dept = te ? find('departments', te.departmentId) : undefined;
      if (!item || !te || !dept) continue;
      const key = `${te.id}|${day}`;
      let g = groups.get(key);
      if (!g) {
        groups.set(
          key,
          (g = {
            testId: te.id,
            code: te.code,
            nameAr: te.nameAr,
            nameEn: te.nameEn,
            departmentId: dept.id,
            departmentCode: dept.code,
            departmentNameAr: dept.nameAr,
            departmentNameEn: dept.nameEn,
            reagentCost: te.reagentCost,
            consumablesCost: te.consumablesCost,
            day,
            lines: 0,
            performed: 0,
            revenue: 0,
          }),
        );
      }
      g.lines += 1;
      if (item.status !== 'cancelled') g.performed += 1;
      g.revenue += line.price - line.discount;
    }
  }
  let collected = 0;
  let refunds = 0;
  for (const p of rows('payments')) {
    if (!has(p.receivedAt)) continue;
    if (p.kind === 'payment') collected += p.amount;
    else refunds += p.amount;
  }
  const cats = new Map<string, number>();
  const expenseDays = new Map<string, number>();
  for (const x of rows('expenses')) {
    if (!has(x.paidAt)) continue;
    cats.set(x.categoryId, (cats.get(x.categoryId) ?? 0) + x.amount);
    const day = clock.day(x.paidAt);
    expenseDays.set(day, (expenseDays.get(day) ?? 0) + x.amount);
  }
  return buildProfit(r, [...groups.values()], {
    billed,
    discounts,
    patientShare,
    insurerShare,
    collected,
    refunds,
    patients: patients.size,
    expenses: [...cats].flatMap(([id, amount]) => {
      const c = find('expenseCategories', id);
      return c ? [{ categoryId: c.id, nameAr: c.nameAr, nameEn: c.nameEn, amount }] : [];
    }),
    expenseDays: [...expenseDays].map(([date, amount]) => ({ date, amount })),
  });
}
