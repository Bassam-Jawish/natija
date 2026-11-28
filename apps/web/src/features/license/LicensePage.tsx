import { useTranslation } from 'react-i18next';
import { BadgeCheck, CalendarRange, Clock3, Fingerprint, History, Info, KeyRound, ShieldCheck, WifiOff } from 'lucide-react';
import { useFormat } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Badge, Card, ErrorState, PageHeader, Skeleton } from '@/components/ui';
import { PageIcon } from '@/components/layout/PageIcon';
import { licenseTone, useLicense } from './api';
import { LicenseKeyForm, LicenseRing, useLicenseHeadline } from './components';

const TONE_BADGE = { ok: 'ok', warn: 'warn', crit: 'crit' } as const;

/** Settings → License: what the lab has paid for, until when, and where to enter a new key. */
export default function LicensePage() {
  const { t } = useTranslation('system');
  const f = useFormat();
  const query = useLicense();
  const headline = useLicenseHeadline();
  const s = query.data;

  return (
    <div>
      <PageHeader title={t('license.title')} description={t('license.description')} back="/settings" icon={<PageIcon icon={KeyRound} hue="amber" />} />
      {query.error && !s ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null}
      {!s && !query.error ? <Skeleton className="h-56 rounded-[var(--radius-card)]" /> : null}
      {s ? (
        <div className="nt-stagger grid gap-4 xl:grid-cols-3">
          <Card className="xl:col-span-2" padded={false}>
            <div className="flex flex-col gap-6 p-5 sm:flex-row sm:items-center">
              <LicenseRing status={s} />
              <div className="min-w-0 flex-1">
                <Badge tone={TONE_BADGE[licenseTone(s)]} dot>
                  {t(`license.state.${s.state}`)}
                </Badge>
                <h2 className="mt-2 text-[20px] leading-snug font-semibold text-ink">{headline(s)}</h2>
                <dl className="mt-4 grid gap-x-6 gap-y-3 text-[13.5px] sm:grid-cols-2">
                  <Fact icon={Fingerprint} label={t('license.fields.id')} value={s.current?.licenseId ?? '—'} mono />
                  <Fact icon={BadgeCheck} label={t('license.fields.plan')} value={s.current ? t(`license.plan.${s.current.plan}`) : s.state === 'trial' ? t('license.plan.trial') : '—'} />
                  <Fact
                    icon={CalendarRange}
                    label={t('license.fields.period')}
                    value={
                      s.current
                        ? s.current.endsOn
                          ? `${f.date(s.current.startsOn)} → ${f.date(s.current.endsOn)}`
                          : t('license.fields.from', { date: f.date(s.current.startsOn) })
                        : s.trialEndsOn
                          ? t('license.fields.trialUntil', { date: f.date(s.trialEndsOn) })
                          : '—'
                    }
                  />
                  <Fact icon={ShieldCheck} label={t('license.fields.lab')} value={s.labCode} mono />
                  {s.next ? (
                    <Fact
                      icon={Clock3}
                      label={t('license.fields.next')}
                      value={s.next.endsOn ? `${f.date(s.next.startsOn)} → ${f.date(s.next.endsOn)}` : t('license.fields.from', { date: f.date(s.next.startsOn) })}
                      wide
                    />
                  ) : null}
                </dl>
              </div>
            </div>
          </Card>

          <Card title={t('license.how.title')} className="row-span-2">
            <ul className="flex flex-col gap-3 text-[13px] text-ink-2">
              {(['offline', 'bound', 'renew', 'perpetual', 'clock'] as const).map((k, i) => (
                <li key={k} className="flex gap-2.5">
                  <span className={cn('nt-hue mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg text-[11px] font-semibold')} data-hue={(['sky', 'violet', 'emerald', 'amber', 'rose'] as const)[i]}>
                    {i + 1}
                  </span>
                  <span>{t(`license.how.${k}`)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 flex items-start gap-2 rounded-lg bg-sunken p-3 text-[12.5px] text-muted">
              <WifiOff className="mt-0.5 size-4 shrink-0" />
              {t('license.how.noInternet')}
            </p>
          </Card>

          {s.canManage ? (
            <Card title={t('license.form.title')} description={t('license.form.description')} className="xl:col-span-2">
              <LicenseKeyForm demo={s.demo} />
            </Card>
          ) : (
            <Card className="xl:col-span-2">
              <p className="flex items-center gap-2 text-[13.5px] text-muted">
                <Info className="size-4" />
                {t('license.form.staffOnly')}
              </p>
            </Card>
          )}

          {s.canManage && s.history.length ? (
            <Card title={t('license.history.title')} className="xl:col-span-3" padded={false}>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px]">
                  <thead className="bg-sunken/60 text-start text-[12px] text-muted">
                    <tr>
                      <th className="px-4 py-2 text-start font-medium">{t('license.fields.id')}</th>
                      <th className="px-4 py-2 text-start font-medium">{t('license.fields.plan')}</th>
                      <th className="px-4 py-2 text-start font-medium">{t('license.fields.period')}</th>
                      <th className="px-4 py-2 text-start font-medium">{t('license.history.activated')}</th>
                      <th className="px-4 py-2 text-start font-medium">{t('license.history.by')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.history.map((h) => (
                      <tr key={h.licenseId} className="border-t border-line">
                        <td className="px-4 py-2.5 font-mono text-[12px]" dir="ltr">
                          <span className="inline-flex items-center gap-1.5">
                            <History className="size-3.5 text-faint" />
                            {h.licenseId}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">{t(`license.plan.${h.plan}`)}</td>
                        <td className="px-4 py-2.5 tabular">{h.endsOn ? `${f.date(h.startsOn)} → ${f.date(h.endsOn)}` : t('license.fields.from', { date: f.date(h.startsOn) })}</td>
                        <td className="px-4 py-2.5 tabular">{f.dateTime(h.activatedAt)}</td>
                        <td className="px-4 py-2.5">{h.activatedBy ?? t('license.history.vendor')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Fact({ icon: Icon, label, value, mono, wide }: { icon: typeof Info; label: string; value: string; mono?: boolean; wide?: boolean }) {
  return (
    <div className={cn('flex min-w-0 items-start gap-2.5', wide && 'sm:col-span-2')}>
      <Icon className="mt-0.5 size-4 shrink-0 text-faint" />
      <div className="min-w-0">
        <dt className="text-[12px] text-muted">{label}</dt>
        <dd className={cn('truncate text-ink', mono && 'font-mono text-[12.5px]')} dir={mono ? 'ltr' : undefined}>
          {value}
        </dd>
      </div>
    </div>
  );
}
