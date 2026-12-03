import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowDownRight, ArrowUpRight, CalendarRange, Trophy } from 'lucide-react';
import type { AnalyticsPoints } from '@natija/contracts';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFormat } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Card, Skeleton } from '@/components/ui';
import { adminKeys } from '../../api';
import { useWeekly, weekChange } from '../analytics/WeeklyTabs';
import { useMinutes, usePairName } from '../common';

/**
 * This week so far (weeks run Saturday to Friday), worked out from the records, against last
 * week at the same daily pace; and who earned most points this week.
 */
export function WeekPanel() {
  const { t } = useTranslation('admin');
  const f = useFormat();
  const minutes = useMinutes();
  const name = usePairName();
  const { can } = useAuth();
  const money = can('finance.read');
  const weekly = useWeekly(2);
  const cur = weekly.data?.weeks.at(-1);
  const prev = weekly.data?.weeks.at(-2);
  const week = cur && weekly.data ? { from: cur.weekStart, to: weekly.data.today } : null;
  const points = useQuery({
    queryKey: adminKeys.analytics('points', week ?? {}),
    queryFn: () => api.get<AnalyticsPoints>('/analytics/points', week!),
    enabled: !!week,
    staleTime: 60_000,
  });
  const top = points.data?.users[0];

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <CalendarRange className="size-4 text-accent" />
          {t('dashboard.week.title')}
        </span>
      }
      description={cur ? t('dashboard.week.hint', { from: f.shortDay(cur.weekStart), n: cur.days }) : undefined}
      actions={
        <Link to="/analytics" className="text-[12.5px] font-medium text-accent hover:underline">
          {t('dashboard.week.all')}
        </Link>
      }
    >
      {!cur ? (
        <Skeleton className="h-[72px] rounded-lg" />
      ) : (
        <div className="flex flex-col gap-3">
          <div className={cn('grid grid-cols-2 gap-3 sm:grid-cols-4', money && 'lg:grid-cols-5')}>
            <Stat label={t('analytics.orders')} value={f.number(cur.orders)} change={weekChange(cur, prev, 'orders')} />
            <Stat label={t('analytics.patients')} value={f.number(cur.patients)} change={weekChange(cur, prev, 'patients')} />
            <Stat label={t('analytics.tests')} value={f.number(cur.tests)} change={weekChange(cur, prev, 'tests')} />
            <Stat label={t('analytics.weekly.tatMedian')} value={minutes(cur.tatMedian)} hint={prev ? t('analytics.weekly.lastWeek', { v: minutes(prev.tatMedian) }) : undefined} />
            {money ? <Stat label={t('analytics.weekly.revenue')} value={f.money(cur.revenue)} change={weekChange(cur, prev, 'revenue')} /> : null}
          </div>
          {top ? (
            <Link
              to="/analytics?tab=points"
              className="flex items-center gap-2 rounded-lg border border-line bg-sunken/40 px-3 py-2 text-[13px] text-ink-2 transition-colors hover:border-accent/40 hover:text-ink"
            >
              <Trophy className="size-4 shrink-0 text-amber-500" />
              <span className="min-w-0 truncate">{t('dashboard.week.top', { name: name(top.nameAr, top.nameEn), n: f.number(top.points) })}</span>
            </Link>
          ) : null}
        </div>
      )}
    </Card>
  );
}

function Stat({ label, value, change, hint }: { label: string; value: ReactNode; change?: number | null; hint?: ReactNode }) {
  const { t } = useTranslation('admin');
  const f = useFormat();
  return (
    <div className="min-w-0">
      <div className="text-[12px] text-muted">{label}</div>
      <div className="text-[19px] leading-tight font-semibold tracking-tight text-ink tabular">{value}</div>
      {change !== undefined && change !== null ? (
        <div className={cn('mt-0.5 inline-flex items-center gap-0.5 text-[11.5px]', change >= 0 ? 'text-ok' : 'text-crit')} title={t('dashboard.week.pace')}>
          {change >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
          <span className="ltr-num">{`${change >= 0 ? '+' : ''}${f.number(change, 1)}%`}</span>
        </div>
      ) : hint ? (
        <div className="mt-0.5 text-[11.5px] text-muted">{hint}</div>
      ) : null}
    </div>
  );
}
