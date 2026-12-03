/** Profit and loss for a range: gathers the rows; the arithmetic is buildProfit in @natija/domain. */
import { sql } from 'drizzle-orm';
import { buildProfit } from '@natija/domain';
import type { FinanceProfit } from '@natija/contracts';
import { num, rowsOf } from '../audit/kit';
import { inRange, type Range } from '../analytics/service';

export async function profitReport(r: Range): Promise<FinanceProfit> {
  const invRange = inRange('i.created_at', r);
  const lines = await rowsOf<Record<string, string | null>>(sql`
    select te.id as test_id, te.code, te.name_ar, te.name_en, te.reagent_cost, te.consumables_cost,
      d.id as dept_id, d.code as dept_code, d.name_ar as dept_name_ar, d.name_en as dept_name_en,
      to_char((i.created_at at time zone ${r.tz})::date, 'YYYY-MM-DD') as day,
      count(*) as n, count(*) filter (where oi.status <> 'cancelled') as performed, sum(l.price - l.discount) as net
    from invoice_lines l join invoices i on i.id = l.invoice_id join order_items oi on oi.id = l.order_item_id
    join tests te on te.id = oi.test_id join departments d on d.id = te.department_id
    where ${invRange} and i.status <> 'void'
    group by te.id, d.id, day`);
  const [inv] = await rowsOf<Record<string, string>>(sql`
    select coalesce(sum(i.subtotal), 0) as billed, coalesce(sum(i.discount_total), 0) as discounts,
      coalesce(sum(i.patient_total), 0) as patient, coalesce(sum(i.insurer_total), 0) as insurer, count(distinct o.patient_id) as patients
    from invoices i join orders o on o.id = i.order_id where ${invRange} and i.status <> 'void'`);
  const [pay] = await rowsOf<Record<string, string>>(sql`
    select coalesce(sum(p.amount) filter (where p.kind = 'payment'), 0) as collected, coalesce(sum(p.amount) filter (where p.kind = 'refund'), 0) as refunds
    from payments p where ${inRange('p.received_at', r)}`);
  const cats = await rowsOf<Record<string, string>>(sql`
    select c.id, c.name_ar, c.name_en, sum(e.amount) as amount
    from expenses e join expense_categories c on c.id = e.category_id where ${inRange('e.paid_at', r)} group by c.id`);
  const expDays = await rowsOf<Record<string, string>>(sql`
    select to_char((e.paid_at at time zone ${r.tz})::date, 'YYYY-MM-DD') as day, sum(e.amount) as amount
    from expenses e where ${inRange('e.paid_at', r)} group by 1`);
  const money = (v: string | null | undefined) => (v === null || v === undefined ? null : num(v));
  return buildProfit(
    r,
    lines.map((x) => ({
      testId: x.test_id!,
      code: x.code!,
      nameAr: x.name_ar!,
      nameEn: x.name_en!,
      departmentId: x.dept_id!,
      departmentCode: x.dept_code!,
      departmentNameAr: x.dept_name_ar!,
      departmentNameEn: x.dept_name_en!,
      reagentCost: money(x.reagent_cost),
      consumablesCost: money(x.consumables_cost),
      day: x.day!,
      lines: num(x.n),
      performed: num(x.performed),
      revenue: num(x.net),
    })),
    {
      billed: num(inv?.billed),
      discounts: num(inv?.discounts),
      patientShare: num(inv?.patient),
      insurerShare: num(inv?.insurer),
      collected: num(pay?.collected),
      refunds: num(pay?.refunds),
      patients: num(inv?.patients),
      expenses: cats.map((c) => ({ categoryId: c.id!, nameAr: c.name_ar!, nameEn: c.name_en!, amount: num(c.amount) })),
      expenseDays: expDays.map((e) => ({ date: e.day!, amount: num(e.amount) })),
    },
  );
}
