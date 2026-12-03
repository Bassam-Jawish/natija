/**
 * Profit and loss for a range: revenue from the tests billed, the reagent and consumables cost
 * of the tests performed, the lab's expenses, and what is left. Shared by the server and mock
 * mode; each gathers the rows its own way.
 *
 * Cost of a test line = its catalog reagent cost + consumables cost. A test with no cost in the
 * catalog gets an estimate: its revenue times the cost share of revenue of the costed tests of its
 * department in the range, or of the whole lab when its department has none. The estimate is
 * reported apart so the lab can see how much of the figure rests on entered costs.
 */

export type ProfitLine = { revenue: number; cost: number; profit: number; marginPct: number | null };
export type ProfitReport = {
  from: string;
  to: string;
  revenue: {
    billed: number;
    discounts: number;
    net: number;
    patientShare: number;
    insurerShare: number;
    collected: number;
    refunds: number;
    patients: number;
    perPatient: number | null;
    tests: number;
    perTest: number | null;
  };
  costs: {
    reagents: number;
    consumables: number;
    estimated: number;
    total: number;
    costedTests: number;
    estimatedTests: number;
    costRatioPct: number | null;
  };
  grossProfit: number;
  grossMarginPct: number | null;
  expenses: number;
  expensesByCategory: Array<{ categoryId: string; nameAr: string; nameEn: string; amount: number }>;
  netProfit: number;
  netMarginPct: number | null;
  cashProfit: number;
  byDepartment: Array<ProfitLine & { departmentId: string; code: string; nameAr: string; nameEn: string; tests: number }>;
  byTest: Array<ProfitLine & { testId: string; code: string; nameAr: string; nameEn: string; tests: number; unitCost: number | null; estimated: boolean }>;
  byDay: Array<{ date: string; revenue: number; cost: number; expenses: number; net: number }>;
};

/** Every calendar day of the range (YYYY-MM-DD, inclusive), missing days filled by `empty`. */
function everyDay<T extends { date: string }>(from: string, to: string, rows: T[], empty: (date: string) => T): T[] {
  const map = new Map(rows.map((r) => [r.date, r]));
  const out: T[] = [];
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (d <= end) {
    const key = d.toISOString().slice(0, 10);
    out.push(map.get(key) ?? empty(key));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((1000 * part) / whole) / 10 : null);
const cents = (v: number) => Math.round(v * 100) / 100;

export type ProfitLineInput = {
  testId: string;
  code: string;
  nameAr: string;
  nameEn: string;
  departmentId: string;
  departmentCode: string;
  departmentNameAr: string;
  departmentNameEn: string;
  reagentCost: number | null;
  consumablesCost: number | null;
  day: string;
  /** Lines billed and lines performed (not cancelled). */
  lines: number;
  performed: number;
  revenue: number;
};

export type ProfitMoney = {
  billed: number;
  discounts: number;
  patientShare: number;
  insurerShare: number;
  collected: number;
  refunds: number;
  patients: number;
  expenses: Array<{ categoryId: string; nameAr: string; nameEn: string; amount: number }>;
  expenseDays: Array<{ date: string; amount: number }>;
};

/** The report from billed test lines (grouped by test and day) and the range's money totals. */
export function buildProfit(r: { from: string; to: string }, input: ProfitLineInput[], m: ProfitMoney): ProfitReport {
  const unitCost = (x: ProfitLineInput) => (x.reagentCost === null && x.consumablesCost === null ? null : (x.reagentCost ?? 0) + (x.consumablesCost ?? 0));
  // Cost share of revenue of costed tests, by department and lab-wide.
  const share = new Map<string, { cost: number; revenue: number }>();
  const lab = { cost: 0, revenue: 0 };
  for (const x of input) {
    const u = unitCost(x);
    if (u === null || x.performed === 0) continue;
    const revenue = (x.revenue * x.performed) / x.lines;
    const s = share.get(x.departmentId) ?? { cost: 0, revenue: 0 };
    s.cost += u * x.performed;
    s.revenue += revenue;
    share.set(x.departmentId, s);
    lab.cost += u * x.performed;
    lab.revenue += revenue;
  }
  const ratio = (deptId: string) => {
    const s = share.get(deptId);
    if (s && s.revenue > 0) return s.cost / s.revenue;
    return lab.revenue > 0 ? lab.cost / lab.revenue : 0;
  };

  let reagents = 0;
  let consumables = 0;
  let estimated = 0;
  let costedTests = 0;
  let estimatedTests = 0;
  let revenue = 0;
  let tests = 0;
  type Acc = { revenue: number; cost: number; tests: number };
  const depts = new Map<string, Acc & { code: string; nameAr: string; nameEn: string }>();
  const byTestAcc = new Map<string, Acc & { code: string; nameAr: string; nameEn: string; unitCost: number | null }>();
  const days = new Map<string, { revenue: number; cost: number }>();
  for (const x of input) {
    const u = unitCost(x);
    let cost: number;
    if (u !== null) {
      cost = u * x.performed;
      reagents += (x.reagentCost ?? 0) * x.performed;
      consumables += (x.consumablesCost ?? 0) * x.performed;
      costedTests += x.performed;
    } else {
      cost = ((x.revenue * x.performed) / Math.max(x.lines, 1)) * ratio(x.departmentId);
      estimated += cost;
      estimatedTests += x.performed;
    }
    revenue += x.revenue;
    tests += x.performed;
    const d = depts.get(x.departmentId) ?? { revenue: 0, cost: 0, tests: 0, code: x.departmentCode, nameAr: x.departmentNameAr, nameEn: x.departmentNameEn };
    d.revenue += x.revenue;
    d.cost += cost;
    d.tests += x.performed;
    depts.set(x.departmentId, d);
    const t = byTestAcc.get(x.testId) ?? { revenue: 0, cost: 0, tests: 0, code: x.code, nameAr: x.nameAr, nameEn: x.nameEn, unitCost: u };
    t.revenue += x.revenue;
    t.cost += cost;
    t.tests += x.performed;
    byTestAcc.set(x.testId, t);
    const day = days.get(x.day) ?? { revenue: 0, cost: 0 };
    day.revenue += x.revenue;
    day.cost += cost;
    days.set(x.day, day);
  }
  const line = (a: Acc): ProfitLine => ({ revenue: cents(a.revenue), cost: cents(a.cost), profit: cents(a.revenue - a.cost), marginPct: pct(a.revenue - a.cost, a.revenue) });

  const net = cents(m.billed - m.discounts);
  const totalCost = cents(reagents + consumables + estimated);
  const expenses = cents(m.expenses.reduce((a, e) => a + e.amount, 0));
  const grossProfit = cents(net - totalCost);
  const expenseDays = new Map(m.expenseDays.map((e) => [e.date, e.amount]));
  for (const date of expenseDays.keys()) if (!days.has(date)) days.set(date, { revenue: 0, cost: 0 });

  return {
    from: r.from,
    to: r.to,
    revenue: {
      billed: cents(m.billed),
      discounts: cents(m.discounts),
      net,
      patientShare: cents(m.patientShare),
      insurerShare: cents(m.insurerShare),
      collected: cents(m.collected - m.refunds),
      refunds: cents(m.refunds),
      patients: m.patients,
      perPatient: m.patients ? cents(net / m.patients) : null,
      tests,
      perTest: tests ? cents(revenue / tests) : null,
    },
    costs: {
      reagents: cents(reagents),
      consumables: cents(consumables),
      estimated: cents(estimated),
      total: totalCost,
      costedTests,
      estimatedTests,
      costRatioPct: lab.revenue > 0 ? Math.round((1000 * lab.cost) / lab.revenue) / 10 : null,
    },
    grossProfit,
    grossMarginPct: pct(grossProfit, net),
    expenses,
    expensesByCategory: m.expenses.map((e) => ({ ...e, amount: cents(e.amount) })).sort((a, b) => b.amount - a.amount),
    netProfit: cents(grossProfit - expenses),
    netMarginPct: pct(grossProfit - expenses, net),
    cashProfit: cents(m.collected - m.refunds - expenses),
    byDepartment: [...depts]
      .map(([departmentId, d]) => ({ departmentId, code: d.code, nameAr: d.nameAr, nameEn: d.nameEn, tests: d.tests, ...line(d) }))
      .sort((a, b) => b.revenue - a.revenue || a.code.localeCompare(b.code)),
    byTest: [...byTestAcc]
      .map(([testId, t]) => ({ testId, code: t.code, nameAr: t.nameAr, nameEn: t.nameEn, tests: t.tests, unitCost: t.unitCost, estimated: t.unitCost === null, ...line(t) }))
      .sort((a, b) => b.revenue - a.revenue || a.code.localeCompare(b.code))
      .slice(0, 60),
    byDay: everyDay(
      r.from,
      r.to,
      [...days].map(([date, d]) => {
        const exp = expenseDays.get(date) ?? 0;
        return { date, revenue: cents(d.revenue), cost: cents(d.cost), expenses: cents(exp), net: cents(d.revenue - d.cost - exp) };
      }),
      (date) => ({ date, revenue: 0, cost: 0, expenses: 0, net: 0 }),
    ),
  };
}

