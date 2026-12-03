import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Award, Medal, Settings2, Trophy } from 'lucide-react';
import type { AnalyticsPoints, AnalyticsWeek, AnalyticsWeekly, StaffPoints } from '@natija/contracts';
import { POINT_ACTIONS } from '@natija/domain';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFormat } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Card, DataTable, Segmented, type ColumnDef, type DateRange } from '@/components/ui';
import { adminKeys } from '../../api';
import { BarList, ColumnChart, LineChart } from '../charts';
import { useMinutes, usePairName } from '../common';
import { Figure, FigureRow, ReportBody, useReport } from './shared';

const end = { align: 'end' as const };

/** The last weeks of the lab, worked out from the records (no range: always up to today). */
export function useWeekly(weeks: number) {
  return useQuery({
    queryKey: adminKeys.analytics('weekly', { weeks }),
    queryFn: () => api.get<AnalyticsWeekly>('/analytics/weekly', { weeks }),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
}

/** Change of this week against last week, by daily pace (the current week is not over yet). */
export function weekChange(cur: AnalyticsWeek, prev: AnalyticsWeek | undefined, key: 'orders' | 'patients' | 'tests' | 'revenue'): number | null {
  const a = cur[key];
  const b = prev?.[key];
  if (a === null || b === null || b === undefined || !prev || b === 0) return null;
  return Math.round(((a / cur.days - b / prev.days) / (b / prev.days)) * 1000) / 10;
}

export const WEEK_CHOICES = ['8', '12', '26'] as const;

/** Weeks to show, beside the export button (the weekly tab has no date range). */
export function WeeksPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const { t } = useTranslation('admin');
  return <Segmented size="sm" value={String(value)} onChange={(v) => onChange(Number(v))} options={WEEK_CHOICES.map((n) => ({ value: n, label: t('analytics.weekly.weeks', { n: Number(n) }) }))} />;
}

export function WeeklyTab({ weeks }: { weeks: number }) {
  const { t } = useTranslation('admin');
  const f = useFormat();
  const minutes = useMinutes();
  const { can } = useAuth();
  const money = can('finance.read');
  const q = useWeekly(weeks);
  const label = (w: AnalyticsWeek) => f.shortDay(w.weekStart);
  const change = (v: number | null) =>
    v === null ? undefined : <span className={v >= 0 ? 'text-ok' : 'text-crit'}>{t('analytics.weekly.change', { v: `${v >= 0 ? '+' : ''}${f.number(v, 1)}` })}</span>;

  return (
    <ReportBody query={q}>
      {(d) => {
        const cur = d.weeks[d.weeks.length - 1]!;
        const prev = d.weeks[d.weeks.length - 2];
        const columns: ColumnDef<AnalyticsWeek, unknown>[] = [
          {
            header: t('analytics.weekly.week'),
            id: 'week',
            cell: ({ row }) => (
              <span className="whitespace-nowrap">
                {f.shortDay(row.original.weekStart)} – {f.shortDay(row.original.weekEnd)}
                {row.original.days < 7 ? <span className="ms-1.5 text-[11.5px] text-warn">{t('analytics.weekly.soFar', { n: row.original.days })}</span> : null}
              </span>
            ),
          },
          { header: t('analytics.orders'), accessorKey: 'orders', meta: end, cell: ({ row }) => f.number(row.original.orders) },
          { header: t('analytics.patients'), accessorKey: 'patients', meta: end, cell: ({ row }) => f.number(row.original.patients) },
          { header: t('analytics.volume.newPatients'), accessorKey: 'newPatients', meta: end, cell: ({ row }) => f.number(row.original.newPatients) },
          { header: t('analytics.tests'), accessorKey: 'tests', meta: end, cell: ({ row }) => f.number(row.original.tests) },
          { header: t('analytics.weekly.completed'), accessorKey: 'completed', meta: end, cell: ({ row }) => f.number(row.original.completed) },
          { header: t('analytics.weekly.tatMedian'), accessorKey: 'tatMedian', meta: end, cell: ({ row }) => minutes(row.original.tatMedian) },
          { header: t('analytics.tat.onTime'), accessorKey: 'onTimePct', meta: end, cell: ({ row }) => f.percent(row.original.onTimePct, 0) },
          ...(money
            ? ([
                { header: t('analytics.weekly.revenue'), accessorKey: 'revenue', meta: end, cell: ({ row }) => f.money(row.original.revenue) },
                { header: t('analytics.weekly.collected'), accessorKey: 'collected', meta: end, cell: ({ row }) => f.money(row.original.collected) },
                { header: t('analytics.weekly.expenses'), accessorKey: 'expenses', meta: end, cell: ({ row }) => f.money(row.original.expenses) },
              ] satisfies ColumnDef<AnalyticsWeek, unknown>[])
            : []),
        ];
        return (
          <>
            <p className="text-[13px] text-muted">{t('analytics.weekly.hint', { from: f.shortDay(cur.weekStart), n: cur.days })}</p>
            <FigureRow cols={money ? 6 : 5}>
              <Figure label={t('analytics.weekly.thisWeek', { what: t('analytics.orders') })} value={f.number(cur.orders)} hint={change(weekChange(cur, prev, 'orders'))} />
              <Figure label={t('analytics.weekly.thisWeek', { what: t('analytics.patients') })} value={f.number(cur.patients)} hint={change(weekChange(cur, prev, 'patients'))} />
              <Figure label={t('analytics.weekly.thisWeek', { what: t('analytics.tests') })} value={f.number(cur.tests)} hint={change(weekChange(cur, prev, 'tests'))} />
              <Figure label={t('analytics.weekly.tatMedian')} value={minutes(cur.tatMedian)} hint={prev ? t('analytics.weekly.lastWeek', { v: minutes(prev.tatMedian) }) : undefined} />
              <Figure
                label={t('analytics.tat.onTime')}
                value={f.percent(cur.onTimePct, 0)}
                tone={cur.onTimePct === null ? undefined : cur.onTimePct >= 90 ? 'ok' : cur.onTimePct >= 75 ? 'warn' : 'crit'}
                hint={prev ? t('analytics.weekly.lastWeek', { v: f.percent(prev.onTimePct, 0) }) : undefined}
              />
              {money ? <Figure label={t('analytics.weekly.revenue')} value={f.money(cur.revenue)} hint={change(weekChange(cur, prev, 'revenue'))} /> : null}
            </FigureRow>
            <div className="grid gap-4 xl:grid-cols-2">
              <Card title={t('analytics.weekly.workload')}>
                <ColumnChart
                  data={d.weeks.map((w) => ({ ...w, label: label(w) }))}
                  x="label"
                  series={[
                    { key: 'orders', label: t('analytics.orders') },
                    { key: 'tests', label: t('analytics.tests') },
                  ]}
                  valueFormat={(v) => f.number(v)}
                  yWidth={44}
                />
              </Card>
              <Card title={t('analytics.weekly.turnaround')}>
                <LineChart
                  data={d.weeks.map((w) => ({ ...w, label: label(w) }))}
                  x="label"
                  series={[{ key: 'tatMedian', label: t('analytics.weekly.tatMedian') }]}
                  valueFormat={(v) => minutes(v)}
                  area={false}
                  yWidth={84}
                />
              </Card>
              {money ? (
                <Card title={t('analytics.weekly.money')} className="xl:col-span-2">
                  <ColumnChart
                    data={d.weeks.map((w) => ({ ...w, label: label(w) }))}
                    x="label"
                    series={[
                      { key: 'revenue', label: t('analytics.weekly.revenue') },
                      { key: 'collected', label: t('analytics.weekly.collected') },
                      { key: 'expenses', label: t('analytics.weekly.expenses') },
                    ]}
                    valueFormat={(v) => f.money(v)}
                    yWidth={84}
                  />
                </Card>
              ) : null}
            </div>
            <Card title={t('analytics.weekly.table')} padded={false}>
              <DataTable columns={columns} data={[...d.weeks].reverse()} dense className="rounded-none border-0" empty={{ title: t('analytics.empty') }} />
            </Card>
          </>
        );
      }}
    </ReportBody>
  );
}

/* ================================================================== staff points */

const MEDAL = ['text-amber-500', 'text-slate-400', 'text-orange-600'];

export function PointsTab({ range }: { range: DateRange }) {
  const { t } = useTranslation('admin');
  const f = useFormat();
  const name = usePairName();
  const { can } = useAuth();
  const q = useReport<AnalyticsPoints>('points', range);
  return (
    <ReportBody query={q}>
      {(d) => {
        const used = POINT_ACTIONS.filter((a) => d.users.some((u) => u.counts[a]));
        const top = d.users[0];
        const max = top?.points ?? 0;
        const columns: ColumnDef<StaffPoints, unknown>[] = [
          {
            header: '#',
            id: 'rank',
            size: 48,
            cell: ({ row }) =>
              row.original.rank <= 3 ? (
                <Medal className={cn('size-4', MEDAL[row.original.rank - 1])} aria-label={String(row.original.rank)} />
              ) : (
                <span className="text-muted tabular">{f.number(row.original.rank)}</span>
              ),
          },
          { header: t('analytics.productivity.person'), id: 'name', cell: ({ row }) => <span className="font-medium text-ink">{name(row.original.nameAr, row.original.nameEn)}</span> },
          {
            header: t('analytics.points.points'),
            accessorKey: 'points',
            cell: ({ row }) => (
              <div className="flex min-w-[140px] items-center gap-2">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-sunken">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${max ? (100 * row.original.points) / max : 0}%` }} />
                </div>
                <span className="w-14 text-end font-semibold tabular">{f.number(row.original.points)}</span>
              </div>
            ),
          },
          ...used.map(
            (a): ColumnDef<StaffPoints, unknown> => ({
              header: t(`points.actions.${a}`),
              id: a,
              meta: end,
              cell: ({ row }) => (row.original.counts[a] ? f.number(row.original.counts[a]!) : <span className="text-faint">—</span>),
            }),
          ),
        ];
        return (
          <>
            <FigureRow cols={4}>
              <Figure label={t('analytics.points.total')} value={f.number(d.totals.points)} />
              <Figure label={t('analytics.points.actions')} value={f.number(d.totals.actions)} />
              <Figure label={t('analytics.points.staff')} value={f.number(d.users.length)} />
              <Figure
                label={t('analytics.points.top')}
                value={
                  top ? (
                    <span className="flex items-center gap-2 text-[18px]">
                      <Trophy className="size-5 text-amber-500" />
                      {name(top.nameAr, top.nameEn)}
                    </span>
                  ) : (
                    '—'
                  )
                }
                hint={top ? t('analytics.points.topHint', { n: f.number(top.points) }) : undefined}
              />
            </FigureRow>
            <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
              <Card title={t('analytics.points.board')} description={t('analytics.points.boardHint')}>
                {d.users.length ? (
                  <BarList data={d.users.slice(0, 12)} label={(u) => name(u.nameAr, u.nameEn)} series={[{ key: 'points', label: t('analytics.points.points') }]} valueFormat={(v) => f.number(v)} labelWidth={170} />
                ) : (
                  <p className="py-6 text-center text-[13px] text-muted">{t('analytics.empty')}</p>
                )}
              </Card>
              <Card
                title={t('analytics.points.rules')}
                actions={
                  can('settings.manage') ? (
                    <Link to="/settings/lab?tab=workflow" className="inline-flex items-center gap-1 text-[12.5px] text-accent hover:underline">
                      <Settings2 className="size-3.5" />
                      {t('analytics.points.change')}
                    </Link>
                  ) : null
                }
              >
                <ul className="flex flex-col divide-y divide-line text-[13px]">
                  {POINT_ACTIONS.map((a) => (
                    <li key={a} className="flex items-center justify-between gap-3 py-1.5">
                      <span className="text-ink-2">{t(`points.actions.${a}`)}</span>
                      <span className="inline-flex items-center gap-1 font-semibold tabular text-ink">
                        <Award className="size-3.5 text-accent" />
                        {f.number(d.rules[a] ?? 0)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
            <Card title={t('analytics.points.table')} padded={false}>
              <DataTable columns={columns} data={d.users} dense className="rounded-none border-0" empty={{ title: t('analytics.empty') }} />
            </Card>
          </>
        );
      }}
    </ReportBody>
  );
}
