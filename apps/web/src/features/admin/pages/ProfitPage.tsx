import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Calculator } from 'lucide-react';
import type { FinanceProfit } from '@natija/contracts';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFormat } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Badge, Card, DataTable, Money, PageHeader, type ColumnDef } from '@/components/ui';
import { financeKeys } from '../api';
import { BarList, ColumnChart } from '../components/charts';
import { Code, FilterBar, usePairName, useRangeParam } from '../components/common';
import { Figure, FigureRow, ReportBody } from '../components/analytics/shared';

const end = { align: 'end' as const };
type Dept = FinanceProfit['byDepartment'][number];
type TestRow = FinanceProfit['byTest'][number];

/** Margin in colour: a loss in red, a thin margin (under 30%) in amber. */
function Margin({ value }: { value: number | null }) {
  const f = useFormat();
  if (value === null) return <span className="text-faint">—</span>;
  return <span className={cn('tabular ltr-num', value < 0 ? 'text-crit' : value < 30 ? 'text-warn' : 'text-ok')}>{f.percent(value, 1)}</span>;
}

const tone = (v: number): 'crit' | 'ok' => (v < 0 ? 'crit' : 'ok');

/**
 * Profit and loss: what the tests brought in, what their reagents and consumables cost, the
 * lab's expenses and what is left, for a range of days.
 */
export default function ProfitPage() {
  const { t } = useTranslation('admin');
  const f = useFormat();
  const dayOfMonth = Number(f.today().slice(8, 10));
  const [range, setRange] = useRangeParam(dayOfMonth - 1);
  const q = useQuery({
    queryKey: financeKeys.profit(range),
    queryFn: () => api.get<FinanceProfit>('/finance/profit', range),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  return (
    <div>
      <PageHeader title={t('finance.profit.title')} description={t('finance.profit.description')} />
      <FilterBar range={range} onRange={setRange} />
      <ReportBody query={q}>{(d) => <ProfitBody d={d} />}</ReportBody>
    </div>
  );
}

function ProfitBody({ d }: { d: FinanceProfit }) {
  const { t } = useTranslation('admin');
  const f = useFormat();
  const name = usePairName();
  const { can } = useAuth();
  const r = d.revenue;
  const c = d.costs;
  const deptColumns: ColumnDef<Dept, unknown>[] = [
    { header: t('analytics.department'), id: 'name', cell: ({ row }) => <span className="font-medium text-ink">{name(row.original.nameAr, row.original.nameEn)}</span> },
    { header: t('analytics.tests'), accessorKey: 'tests', meta: end, cell: ({ row }) => f.number(row.original.tests) },
    { header: t('finance.profit.revenue'), accessorKey: 'revenue', meta: end, cell: ({ row }) => <Money value={row.original.revenue} /> },
    { header: t('finance.profit.cost'), accessorKey: 'cost', meta: end, cell: ({ row }) => <Money value={row.original.cost} className="text-ink-2" /> },
    { header: t('finance.profit.profit'), accessorKey: 'profit', meta: end, cell: ({ row }) => <Money value={row.original.profit} className={cn('font-medium', row.original.profit < 0 && 'text-crit')} /> },
    { header: t('finance.profit.margin'), accessorKey: 'marginPct', meta: end, cell: ({ row }) => <Margin value={row.original.marginPct} /> },
  ];
  const testColumns: ColumnDef<TestRow, unknown>[] = [
    { header: t('catalog.tests.cols.code'), accessorKey: 'code', cell: ({ row }) => <Code className="font-medium text-ink">{row.original.code}</Code>, size: 100 },
    { header: t('analytics.test'), id: 'name', cell: ({ row }) => name(row.original.nameAr, row.original.nameEn) },
    { header: t('analytics.count'), accessorKey: 'tests', meta: end, cell: ({ row }) => f.number(row.original.tests) },
    {
      header: t('finance.profit.unitCost'),
      accessorKey: 'unitCost',
      meta: end,
      cell: ({ row }) => (row.original.estimated ? <Badge tone="warn">{t('finance.profit.estimated')}</Badge> : <Money value={row.original.unitCost} className="text-ink-2" />),
    },
    { header: t('finance.profit.revenue'), accessorKey: 'revenue', meta: end, cell: ({ row }) => <Money value={row.original.revenue} /> },
    { header: t('finance.profit.cost'), accessorKey: 'cost', meta: end, cell: ({ row }) => <Money value={row.original.cost} className="text-ink-2" /> },
    { header: t('finance.profit.profit'), accessorKey: 'profit', meta: end, cell: ({ row }) => <Money value={row.original.profit} className={cn('font-medium', row.original.profit < 0 && 'text-crit')} /> },
    { header: t('finance.profit.margin'), accessorKey: 'marginPct', meta: end, cell: ({ row }) => <Margin value={row.original.marginPct} /> },
  ];
  const allTests = c.costedTests + c.estimatedTests;

  return (
    <>
      <FigureRow cols={5}>
        <Figure label={t('finance.profit.netRevenue')} value={f.money(r.net)} hint={t('finance.profit.netRevenueHint', { billed: f.money(r.billed), discounts: f.money(r.discounts) })} />
        <Figure
          label={t('finance.profit.testCost')}
          value={f.money(c.total)}
          hint={c.estimated ? t('finance.profit.testCostEstimated', { amount: f.money(c.estimated) }) : t('finance.profit.testCostHint')}
        />
        <Figure label={t('finance.profit.grossProfit')} value={f.money(d.grossProfit)} tone={tone(d.grossProfit)} hint={t('finance.profit.marginHint', { v: f.percent(d.grossMarginPct, 1) })} />
        <Figure label={t('finance.profit.expenses')} value={f.money(d.expenses)} hint={t('finance.profit.expensesHint', { count: d.expensesByCategory.length })} />
        <Figure label={t('finance.profit.netProfit')} value={f.money(d.netProfit)} tone={tone(d.netProfit)} hint={t('finance.profit.marginHint', { v: f.percent(d.netMarginPct, 1) })} />
      </FigureRow>
      <FigureRow cols={5}>
        <Figure label={t('analytics.patients')} value={f.number(r.patients)} />
        <Figure label={t('finance.profit.perPatient')} value={f.money(r.perPatient)} hint={t('finance.profit.perPatientHint')} />
        <Figure label={t('finance.profit.testsDone')} value={f.number(r.tests)} />
        <Figure label={t('finance.profit.perTest')} value={f.money(r.perTest)} />
        <Figure label={t('finance.profit.collected')} value={f.money(r.collected)} hint={t('finance.profit.cashHint', { amount: f.money(d.cashProfit) })} />
      </FigureRow>

      {c.estimatedTests > 0 ? (
        <div className="flex items-start gap-3 rounded-[var(--radius-card)] border border-warn/30 bg-warn-soft px-4 py-3 text-[13px] text-ink-2">
          <Calculator className="mt-0.5 size-4 shrink-0 text-warn" />
          <p>
            {t('finance.profit.estimateNote', {
              n: f.number(c.estimatedTests),
              of: f.number(allTests),
              ratio: f.percent(c.costRatioPct, 1),
            })}{' '}
            {can('catalog.manage') ? (
              <Link to="/settings/catalog" className="font-medium text-accent hover:underline">
                {t('finance.profit.setCosts')}
              </Link>
            ) : null}
          </p>
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[1fr_1.4fr]">
        <Card title={t('finance.profit.statement')} description={t('finance.profit.statementHint', { from: f.date(d.from), to: f.date(d.to) })}>
          <dl className="flex flex-col text-[13px]">
            <Line label={t('finance.profit.billed')} value={r.billed} />
            <Line label={t('finance.profit.discounts')} value={-r.discounts} />
            <Line label={t('finance.profit.netRevenue')} value={r.net} total />
            <Line label={t('finance.profit.patientShare')} value={r.patientShare} sub />
            <Line label={t('finance.profit.insurerShare')} value={r.insurerShare} sub />
            <Line label={t('finance.profit.reagents')} value={-c.reagents} />
            <Line label={t('finance.profit.consumables')} value={-c.consumables} />
            {c.estimated ? <Line label={t('finance.profit.estimatedCost', { n: f.number(c.estimatedTests) })} value={-c.estimated} /> : null}
            <Line label={t('finance.profit.grossProfit')} value={d.grossProfit} total extra={<Margin value={d.grossMarginPct} />} />
            {d.expensesByCategory.length ? (
              d.expensesByCategory.map((e) => <Line key={e.categoryId} label={name(e.nameAr, e.nameEn)} value={-e.amount} />)
            ) : (
              <Line label={t('finance.profit.expenses')} value={0} />
            )}
            <Line label={t('finance.profit.netProfit')} value={d.netProfit} total strong extra={<Margin value={d.netMarginPct} />} />
          </dl>
          <h3 className="mt-5 mb-1 text-[12.5px] font-semibold text-ink-2">{t('finance.profit.cash')}</h3>
          <dl className="flex flex-col text-[13px]">
            <Line label={t('finance.profit.collectedNet')} value={r.collected} />
            <Line label={t('finance.profit.expenses')} value={-d.expenses} />
            <Line label={t('finance.profit.cashLeft')} value={d.cashProfit} total />
          </dl>
        </Card>
        <div className="flex min-w-0 flex-col gap-4">
          <Card title={t('finance.profit.byDay')} description={t('finance.profit.byDayHint')}>
            <ColumnChart
              data={d.byDay}
              x="date"
              xFormat={(v) => f.shortDay(String(v))}
              series={[
                { key: 'revenue', label: t('finance.profit.revenue') },
                { key: 'cost', label: t('finance.profit.cost') },
                { key: 'expenses', label: t('finance.profit.expenses') },
              ]}
              valueFormat={(v) => f.money(v)}
              yWidth={84}
            />
          </Card>
          <Card title={t('finance.profit.profitByDept')}>
            {d.byDepartment.length ? (
              <BarList
                data={d.byDepartment}
                label={(x) => name(x.nameAr, x.nameEn)}
                series={[
                  { key: 'revenue', label: t('finance.profit.revenue') },
                  { key: 'profit', label: t('finance.profit.profit') },
                ]}
                valueFormat={(v) => f.money(v)}
                labelWidth={150}
              />
            ) : (
              <p className="py-6 text-center text-[13px] text-muted">{t('analytics.empty')}</p>
            )}
          </Card>
        </div>
      </div>

      <Card title={t('finance.profit.departments')} padded={false}>
        <DataTable columns={deptColumns} data={d.byDepartment} dense className="rounded-none border-0" empty={{ title: t('analytics.empty') }} />
      </Card>
      <Card title={t('finance.profit.tests')} description={t('finance.profit.testsHint')} padded={false}>
        <DataTable columns={testColumns} data={d.byTest} dense className="rounded-none border-0" empty={{ title: t('analytics.empty') }} maxHeight="70vh" />
      </Card>
    </>
  );
}

/** One line of the statement: amounts taken away show with a minus sign. */
function Line({ label, value, total, strong, sub, extra }: { label: ReactNode; value: number; total?: boolean; strong?: boolean; sub?: boolean; extra?: ReactNode }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 py-1.5', total && 'border-t border-line font-semibold text-ink', strong && 'text-[14.5px]', sub && 'ps-4 text-[12.5px] text-muted')}>
      <dt className="min-w-0">{label}</dt>
      <dd className="flex items-baseline gap-3">
        {extra ? <span className="text-[12px] font-normal">{extra}</span> : null}
        <Money value={value} className={cn(total && value < 0 && 'text-crit', !total && !sub && value < 0 && 'text-ink-2')} />
      </dd>
    </div>
  );
}
