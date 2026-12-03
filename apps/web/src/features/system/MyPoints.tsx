import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Award, Trophy } from 'lucide-react';
import { WEEK_STARTS_ON, type MyPoints } from '@natija/contracts';
import { POINT_ACTIONS, weekStartOf } from '@natija/domain';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useFormat } from '@/lib/format';
import { Card, Skeleton } from '@/components/ui';

/** The signed-in person's points this month and this week, and their place among the staff. */
export function MyPointsCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const { can } = useAuth();
  const today = f.today();
  const range = { from: `${today.slice(0, 8)}01`, to: today };
  const q = useQuery({
    queryKey: ['account', 'my-points', range],
    queryFn: () => api.get<MyPoints>('/analytics/my-points', range),
    staleTime: 60_000,
  });
  const d = q.data;
  const me = d?.me;
  const done = me ? POINT_ACTIONS.filter((a) => me.counts[a]) : [];

  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <Trophy className="size-4 text-amber-500" />
          {t('account.points.title')}
        </span>
      }
      description={t('account.points.hint')}
      actions={
        can('analytics.read') ? (
          <Link to="/analytics?tab=points" className="text-[12.5px] font-medium text-accent hover:underline">
            {t('account.points.board')}
          </Link>
        ) : null
      }
    >
      {!d ? (
        q.error ? (
          <p className="text-[13px] text-muted">{t('account.points.unavailable')}</p>
        ) : (
          <Skeleton className="h-[64px] rounded-lg" />
        )
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-3 gap-3">
            <Big label={t('account.points.month')} value={f.number(me?.points ?? 0)} hint={t('account.points.since', { date: f.shortDay(range.from) })} />
            <Big label={t('account.points.week')} value={f.number(d.thisWeek)} hint={t('account.points.since', { date: f.shortDay(weekStartOf(today, WEEK_STARTS_ON)) })} />
            <Big label={t('account.points.rank')} value={me ? t('account.points.rankOf', { rank: f.number(me.rank), of: f.number(d.staff) }) : '—'} />
          </div>
          {done.length ? (
            <ul className="grid gap-x-6 gap-y-1 text-[13px] sm:grid-cols-2">
              {done.map((a) => (
                <li key={a} className="flex items-center justify-between gap-3 border-b border-line py-1 last:border-0">
                  <span className="text-ink-2">{t(`admin:points.actions.${a}`)}</span>
                  <span className="inline-flex items-center gap-2 tabular">
                    <span className="text-muted">× {f.number(me!.counts[a]!)}</span>
                    <span className="inline-flex items-center gap-0.5 font-semibold text-ink">
                      <Award className="size-3.5 text-accent" />
                      {f.number(me!.counts[a]! * (d.rules[a] ?? 0))}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-muted">{t('account.points.none')}</p>
          )}
        </div>
      )}
    </Card>
  );
}

function Big({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-sunken/40 px-3 py-2">
      <div className="text-[12px] text-muted">{label}</div>
      <div className="truncate text-[20px] leading-tight font-semibold tracking-tight text-ink tabular">{value}</div>
      {hint ? <div className="text-[11.5px] text-muted">{hint}</div> : null}
    </div>
  );
}
