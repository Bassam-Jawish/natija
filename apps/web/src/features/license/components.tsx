import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CalendarClock, CheckCircle2, Infinity as InfinityIcon, KeyRound, Lock, LogOut, RefreshCw, ShieldCheck, Sparkles, X } from 'lucide-react';
import type { LicenseCheck, LicenseStatus } from '@natija/contracts';
import { normalizeLicenseKey } from '@natija/domain';
import { useAuth } from '@/lib/auth';
import { useFormat } from '@/lib/format';
import { useBi } from '@/lib/i18n';
import { cn, safeStorage } from '@/lib/utils';
import { Button, Textarea, toast, useErrorMessage } from '@/components/ui';
import { LabLogo, NatijaMark } from '@/components/layout/LabLogo';
import { licenseApi, licenseKey, licenseTone, useLicense } from './api';

const TONE_TEXT = { ok: 'text-ok', warn: 'text-warn', crit: 'text-crit' } as const;
const TONE_STROKE = { ok: 'var(--c-ok)', warn: 'var(--c-warn)', crit: 'var(--c-crit)' } as const;
const TONE_SOFT = { ok: 'bg-ok-soft text-ok', warn: 'bg-warn-soft text-warn', crit: 'bg-crit-soft text-crit' } as const;

/** One short line for the status: "Ends in 9 days", "Perpetual license", "Trial: 12 days left"… */
export function useLicenseHeadline() {
  const { t } = useTranslation('system');
  const f = useFormat();
  return (s: LicenseStatus): string => {
    const days = s.daysLeft ?? 0;
    switch (s.state) {
      case 'active':
        return s.endsOn === null ? t('license.headline.perpetual') : t('license.headline.activeUntil', { date: f.date(s.endsOn) });
      case 'expiring':
        return days === 0 ? t('license.headline.endsToday') : t('license.headline.endsIn', { count: days, n: f.number(days) });
      case 'trial':
        return t('license.headline.trial', { count: days + 1, n: f.number(days + 1) });
      case 'expired':
        return t('license.headline.expired', { date: f.date(s.endsOn) });
      case 'missing':
        return t('license.headline.missing');
      case 'clock_behind':
        return t('license.headline.clockBehind');
    }
  };
}

/* ------------------------------------------------------------------ ring */

/** Days-left ring: fills with the time left in the current period; ∞ for a perpetual license. */
export function LicenseRing({ status, size = 132 }: { status: LicenseStatus; size?: number }) {
  const { t } = useTranslation('system');
  const f = useFormat();
  const tone = licenseTone(status);
  const r = (size - 14) / 2;
  const c = 2 * Math.PI * r;
  const perpetual = status.endsOn === null && !status.locked && status.state === 'active';
  const fraction = perpetual ? 1 : status.locked ? 0 : status.totalDays && status.daysLeft !== null ? Math.min(1, Math.max(0.03, (status.daysLeft + 1) / status.totalDays)) : 1;
  const [shown, setShown] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(fraction));
    return () => cancelAnimationFrame(id);
  }, [fraction]);
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--c-sunken)" strokeWidth={10} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={TONE_STROKE[tone]}
          strokeWidth={10}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - shown)}
          style={{ transition: 'stroke-dashoffset 1.1s cubic-bezier(.2,.7,.2,1)' }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          {perpetual ? (
            <InfinityIcon className={cn('mx-auto size-10', TONE_TEXT[tone])} />
          ) : status.locked ? (
            <Lock className={cn('mx-auto size-9', TONE_TEXT[tone])} />
          ) : (
            <div className={cn('text-[34px] leading-none font-semibold tabular', TONE_TEXT[tone])}>{f.number(Math.max(0, status.daysLeft ?? 0))}</div>
          )}
          <div className="mt-1 text-[11.5px] text-muted">
            {perpetual ? t('license.ring.forever') : status.locked ? t('license.ring.locked') : t('license.ring.daysLeft')}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ key form */

const ERROR_KEYS: Record<string, string> = {
  format: 'license.check.format',
  version: 'license.check.version',
  payload: 'license.check.format',
  signature: 'license.check.signature',
  other_lab: 'license.check.otherLab',
  ended: 'license.check.ended',
  already_active: 'license.check.already',
};

/**
 * Paste a key, see what it is before activating (plan, days, lab), then activate. In the demo,
 * a button makes a demo key for this lab so the flow can be tried end to end.
 */
export function LicenseKeyForm({ demo, onDone, autoFocus }: { demo?: boolean; onDone?: () => void; autoFocus?: boolean }) {
  const { t } = useTranslation('system');
  const f = useFormat();
  const qc = useQueryClient();
  const errorMessage = useErrorMessage();
  const [key, setKey] = useState('');
  const [check, setCheck] = useState<LicenseCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const clean = useMemo(() => normalizeLicenseKey(key), [key]);

  useEffect(() => {
    setCheck(null);
    if (clean.length < 40) return;
    let alive = true;
    setChecking(true);
    const timer = setTimeout(() => {
      licenseApi
        .check(clean)
        .then((r) => alive && setCheck(r))
        .catch(() => alive && setCheck(null))
        .finally(() => alive && setChecking(false));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [clean]);

  const activate = useMutation({
    mutationFn: () => licenseApi.activate(clean),
    onSuccess: (status) => {
      qc.setQueryData(licenseKey, status);
      void qc.invalidateQueries();
      setKey('');
      toast.success(t('license.activated'));
      onDone?.();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const demoKey = useMutation({
    mutationFn: (perpetual: boolean) => licenseApi.demoKey({ months: 12, perpetual }),
    onSuccess: (r) => setKey(r.key),
    onError: (err) => toast.error(errorMessage(err)),
  });

  const info = check?.key ?? null;
  return (
    <div className="flex flex-col gap-3">
      <Textarea
        value={key}
        onChange={(e) => setKey(e.target.value)}
        placeholder={t('license.form.placeholder')}
        rows={4}
        dir="ltr"
        spellCheck={false}
        autoFocus={autoFocus}
        className="font-mono text-[12px] break-all"
      />
      {checking ? <p className="text-[12.5px] text-muted">{t('license.form.checking')}</p> : null}
      {check && info ? (
        <div className={cn('animate-pop-in rounded-xl border p-3 text-[13px]', check.ok ? 'border-ok/30 bg-ok-soft/60' : 'border-crit/30 bg-crit-soft/60')}>
          <div className={cn('flex items-center gap-2 font-medium', check.ok ? 'text-ok' : 'text-crit')}>
            {check.ok ? <CheckCircle2 className="size-4" /> : <AlertTriangle className="size-4" />}
            {check.ok ? t('license.check.ok') : t(ERROR_KEYS[check.error] ?? 'license.check.format')}
          </div>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-ink-2">
            <dt className="text-muted">{t('license.fields.id')}</dt>
            <dd className="font-mono text-[12px]" dir="ltr">{info.licenseId}</dd>
            <dt className="text-muted">{t('license.fields.lab')}</dt>
            <dd className="font-mono text-[12px]" dir="ltr">{info.labCode}</dd>
            <dt className="text-muted">{t('license.fields.plan')}</dt>
            <dd>{t(`license.plan.${info.plan}`)}</dd>
            <dt className="text-muted">{t('license.fields.period')}</dt>
            <dd className="tabular">{info.endsOn ? `${f.date(info.startsOn)} → ${f.date(info.endsOn)}` : t('license.fields.from', { date: f.date(info.startsOn) })}</dd>
          </dl>
        </div>
      ) : null}
      {check && !info && !check.ok ? (
        <p className="flex items-center gap-1.5 text-[13px] text-crit">
          <AlertTriangle className="size-4" />
          {t(ERROR_KEYS[check.error] ?? 'license.check.format')}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={() => activate.mutate()} loading={activate.isPending} disabled={!check?.ok}>
          <KeyRound />
          {t('license.form.activate')}
        </Button>
        {demo ? (
          <>
            <Button variant="subtle" onClick={() => demoKey.mutate(false)} loading={demoKey.isPending && demoKey.variables === false}>
              <Sparkles />
              {t('license.form.demoYear')}
            </Button>
            <Button variant="ghost" onClick={() => demoKey.mutate(true)} loading={demoKey.isPending && demoKey.variables === true}>
              <InfinityIcon />
              {t('license.form.demoPerpetual')}
            </Button>
          </>
        ) : null}
      </div>
      {demo ? <p className="text-[12px] text-muted">{t('license.form.demoHint')}</p> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ sidebar chip */

export function LicenseChip({ collapsed }: { collapsed?: boolean }) {
  const { t } = useTranslation('system');
  const { data } = useLicense();
  const f = useFormat();
  if (!data) return null;
  const tone = licenseTone(data);
  const label =
    data.state === 'active' && data.endsOn === null
      ? t('license.chip.perpetual')
      : data.state === 'trial'
        ? t('license.chip.trial', { count: (data.daysLeft ?? 0) + 1, n: f.number((data.daysLeft ?? 0) + 1) })
        : data.locked
          ? t('license.chip.locked')
          : t('license.chip.days', { count: data.daysLeft ?? 0, n: f.number(data.daysLeft ?? 0) });
  return (
    <Link
      to="/settings/license"
      title={t('license.title')}
      className={cn(
        'flex items-center gap-1.5 rounded-full px-2 py-1 text-[11.5px] font-medium transition-transform hover:scale-[1.03]',
        TONE_SOFT[tone],
        collapsed && 'justify-center px-1.5',
      )}
    >
      <span className="relative grid size-2 place-items-center">
        {tone !== 'ok' ? <span className="absolute inline-flex size-2 animate-ping-soft rounded-full bg-current opacity-60" /> : null}
        <span className="relative inline-flex size-2 rounded-full bg-current" />
      </span>
      {collapsed ? null : <span className="truncate">{label}</span>}
    </Link>
  );
}

/* ------------------------------------------------------------------ banner */

/** Strip under the top bar while the trial runs or the subscription ends soon (hidden for the day when closed). */
export function LicenseBanner() {
  const { t } = useTranslation('system');
  const { data } = useLicense();
  const headline = useLicenseHeadline();
  const f = useFormat();
  const dismissKey = `natija.license.banner.${f.today()}`;
  const [hidden, setHidden] = useState(() => safeStorage().get(dismissKey) === '1');
  if (!data || hidden || (data.state !== 'expiring' && data.state !== 'trial')) return null;
  const tone = licenseTone(data);
  return (
    <div className={cn('no-print flex animate-fade-in items-center gap-3 border-b px-4 py-2 text-[13px] lg:px-6', tone === 'warn' ? 'border-warn/25 bg-warn-soft text-warn' : 'border-crit/25 bg-crit-soft text-crit')}>
      <CalendarClock className="size-4 shrink-0 animate-wiggle" />
      <span className="min-w-0 flex-1 truncate font-medium">
        {headline(data)}
        <span className="font-normal opacity-80"> · {data.canManage ? t('license.banner.manager') : t('license.banner.staff')}</span>
      </span>
      {data.canManage ? (
        <Link to="/settings/license" className="shrink-0 rounded-md bg-surface/70 px-2.5 py-1 text-[12.5px] font-semibold hover:bg-surface">
          {t('license.banner.action')}
        </Link>
      ) : null}
      <button
        type="button"
        className="grid size-6 shrink-0 place-items-center rounded-md hover:bg-surface/60"
        aria-label={t('common:actions.close')}
        onClick={() => {
          safeStorage().set(dismissKey, '1');
          setHidden(true);
        }}
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ lock screen */

/** Shown instead of the workspace while the license is ended (or the clock is behind). */
export function LicenseLockScreen({ status }: { status: LicenseStatus }) {
  const { t } = useTranslation('system');
  const { me, logout } = useAuth();
  const bi = useBi();
  const headline = useLicenseHeadline();
  const qc = useQueryClient();
  if (!me) return null;
  const labName = bi(me.lab, 'name');
  return (
    <div className="relative grid min-h-dvh place-items-center overflow-hidden bg-paper px-4 py-10">
      <div className="pointer-events-none absolute -top-32 -start-24 size-[420px] animate-float rounded-full bg-[radial-gradient(circle,var(--c-hue-rose)_0%,transparent_65%)] opacity-25 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-40 -end-24 size-[480px] animate-float rounded-full bg-[radial-gradient(circle,var(--c-hue-indigo)_0%,transparent_65%)] opacity-25 blur-2xl [animation-delay:-6s]" />
      <div className="relative w-full max-w-[560px] animate-pop-in rounded-2xl border border-line bg-surface p-6 shadow-pop sm:p-8">
        <div className="flex items-center gap-3">
          <LabLogo svg={me.lab.logoSvg} name={labName} />
          <div className="min-w-0">
            <div className="truncate text-[15px] font-semibold text-ink">{labName}</div>
            <div className="text-[12.5px] text-muted" dir="ltr">
              {me.lab.code}
            </div>
          </div>
          <span className="ms-auto grid size-11 place-items-center rounded-2xl bg-crit-soft text-crit">
            <Lock className="size-5" />
          </span>
        </div>
        <h1 className="mt-6 text-[22px] leading-tight font-semibold text-ink">{headline(status)}</h1>
        <p className="mt-2 text-[14px] text-muted">
          {status.state === 'clock_behind' ? t('license.lock.clockHelp') : status.canManage ? t('license.lock.managerHelp') : t('license.lock.staffHelp')}
        </p>
        {status.canManage && status.state !== 'clock_behind' ? (
          <div className="mt-5">
            <LicenseKeyForm demo={status.demo} autoFocus />
          </div>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <Button variant="ghost" size="sm" onClick={() => void qc.invalidateQueries({ queryKey: licenseKey })}>
            <RefreshCw />
            {t('license.lock.retry')}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => void logout()}>
            <LogOut />
            {t('common:actions.signOut')}
          </Button>
          <span className="ms-auto flex items-center gap-1.5 text-[12px] text-faint">
            <NatijaMark className="size-4" />
            <ShieldCheck className="size-3.5" />
            {t('license.lock.offline')}
          </span>
        </div>
      </div>
    </div>
  );
}
