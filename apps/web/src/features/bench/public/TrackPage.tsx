import { useEffect, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  Check,
  CircleCheck,
  CircleX,
  ClipboardCheck,
  FileCheck,
  FlaskConical,
  Hourglass,
  Info,
  MapPin,
  Phone,
  RefreshCw,
  SearchX,
  Stethoscope,
  Syringe,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import type { PublicTracking, PublicTrackStage, PublicTrackTestStage } from '@natija/contracts';
import { ApiError } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useBi } from '@/lib/i18n';
import { HASH_ROUTER, loadMock, MOCK } from '@/lib/mode';
import { cn } from '@/lib/utils';
import { Badge, Button, buttonVariants, ErrorState, Spinner, type Tone } from '@/components/ui';
import { benchApi } from '../api';
import { ltr } from '../components/common';
import { PublicShell } from './PublicShell';

const STEPS: Array<{ stage: PublicTrackStage; icon: LucideIcon }> = [
  { stage: 'registered', icon: ClipboardCheck },
  { stage: 'collected', icon: Syringe },
  { stage: 'in_lab', icon: FlaskConical },
  { stage: 'review', icon: Stethoscope },
  { stage: 'ready', icon: FileCheck },
];

const TEST_TONE: Record<PublicTrackTestStage, Tone> = {
  registered: 'muted',
  collected: 'info',
  in_lab: 'accent',
  review: 'violet',
  ready: 'ok',
  recollect: 'crit',
};

/** How often the open page asks again while the tests are still in progress. */
const REFRESH_MS = 30_000;

/** Browser demo: the progress the receipt's QR carries after "#d=" (see mock/modules/bench/tracking.ts). */
function qrSnapshot(): string | null {
  if (!MOCK || HASH_ROUTER) return null;
  const hash = window.location.hash;
  return hash.startsWith('#d=') ? hash.slice(3) : null;
}

/**
 * /t/:code, the page behind the receipt's QR: how far the patient's tests have got, each test's
 * stage and when it should be ready. No sign-in and no results; once results are released the
 * patient opens them with the access code printed on the receipt.
 */
export default function TrackPage() {
  const { t } = useTranslation('bench');
  const { code = '' } = useParams();
  const snapshot = qrSnapshot();
  const query = useQuery({
    queryKey: ['public', 'track', code, snapshot],
    queryFn: () => benchApi.publicTrack(code, snapshot),
    retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
    refetchOnWindowFocus: true,
    refetchInterval: (q) => {
      const d = q.state.data;
      return d && !d.snapshotAt && !d.cancelled && d.stage !== 'ready' ? REFRESH_MS : false;
    },
  });
  const { refetch } = query;

  // Browser demo: when the lab's tab saves a change, show it at once.
  useEffect(() => {
    if (!MOCK) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    void loadMock().then((m) => {
      if (!cancelled) stop = m.onMockSynced(() => void refetch());
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [refetch]);

  if (query.isLoading) {
    return (
      <PublicShell title={t('track.title')}>
        <div className="grid min-h-[40vh] place-items-center">
          <Spinner className="size-6" />
        </div>
      </PublicShell>
    );
  }
  if (query.isError || !query.data) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return (
        <PublicShell title={t('track.title')}>
          <div className="mt-8 rounded-[var(--radius-card)] border border-line bg-surface p-6 text-center">
            <span className="mx-auto mb-3 grid size-12 place-items-center rounded-full bg-warn-soft text-warn">
              <SearchX className="size-6" />
            </span>
            <h1 className="text-[18px] font-semibold text-ink">{t('track.notFoundTitle')}</h1>
            <p className="mt-1 text-[13.5px] text-muted">{t('track.notFoundHint')}</p>
          </div>
        </PublicShell>
      );
    }
    return (
      <PublicShell title={t('track.title')}>
        <ErrorState className="mt-8" error={query.error} onRetry={() => void refetch()} />
      </PublicShell>
    );
  }
  return <TrackView data={query.data} refreshing={query.isFetching} onRefresh={() => void refetch()} />;
}

function TrackView({ data, refreshing, onRefresh }: { data: PublicTracking; refreshing: boolean; onRefresh: () => void }) {
  const { t } = useTranslation('bench');
  const f = useFormat();
  const bi = useBi();
  const when = useWhen();
  const ready = !data.cancelled && data.stage === 'ready';
  const partial = !data.cancelled && !ready && data.readyCount > 0;
  const canOpen = data.readyCount > 0 && !data.cancelled && !data.snapshotAt;
  const resultsLink = `/r?lab=${encodeURIComponent(data.lab.code)}&order=${encodeURIComponent(data.accession)}`;
  const state = data.cancelled ? 'cancelled' : data.needsSample ? 'needsSample' : data.stage;
  const overdue = data.expectedAt ? new Date(data.expectedAt).getTime() < Date.now() : false;

  return (
    <PublicShell lab={data.lab}>
      {data.snapshotAt ? (
        <div className="mt-2 mb-3 flex gap-2.5 rounded-[var(--radius-card)] border border-info/30 bg-info-soft px-4 py-3 text-[12.5px] text-ink-2">
          <Info className="mt-0.5 size-4 shrink-0 text-info" />
          <p>{t('track.snapshotNote', { time: when(data.snapshotAt) })}</p>
        </div>
      ) : null}

      <section className="mt-2 overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface shadow-card">
        <div className="h-1 bg-brand" />
        <div className="flex flex-col items-center px-5 pt-6 pb-5 text-center">
          <HeroIcon state={state} />
          <h1 className="mt-3 text-[20px] leading-tight font-semibold text-ink">{t(`track.headline.${state}`)}</h1>
          <p className="mt-1.5 max-w-sm text-[13.5px] text-muted">{t(`track.detail.${state}`)}</p>
          {partial ? (
            <Badge tone="ok" className="mt-3">
              {t('track.partial', { ready: data.readyCount, total: data.tests.length })}
            </Badge>
          ) : null}
          {!data.cancelled && !ready && !data.needsSample && data.expectedAt ? (
            <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-sunken px-3.5 py-1.5 text-[13px] text-ink-2">
              <Hourglass className="size-4 text-muted" />
              {overdue ? t('track.soon') : t('track.expected', { when: when(data.expectedAt) })}
            </div>
          ) : null}
        </div>
        {canOpen ? (
          <div className="border-t border-line bg-ok-soft/40 px-5 py-4">
            <Link
              to={resultsLink}
              className={cn(buttonVariants({ variant: 'success', size: 'lg' }), 'w-full font-semibold')}
            >
              <FileCheck />
              {ready ? t('track.openResults') : t('track.openReady', { count: data.readyCount })}
            </Link>
            <p className="mt-2 text-center text-[12px] text-muted">{t('track.openHint')}</p>
          </div>
        ) : null}
      </section>

      {!data.cancelled ? (
        <section className="mt-3 rounded-[var(--radius-card)] border border-line bg-surface px-5 py-5 shadow-card">
          <h2 className="mb-4 text-[14px] font-semibold text-ink">{t('track.stepsTitle')}</h2>
          <Steps data={data} />
        </section>
      ) : null}

      {data.tests.length ? (
        <section className="mt-3 rounded-[var(--radius-card)] border border-line bg-surface shadow-card">
          <h2 className="border-b border-line px-5 py-3 text-[14px] font-semibold text-ink">{t('track.testsTitle', { count: data.tests.length })}</h2>
          <ul className="divide-y divide-line">
            {data.tests.map((test, i) => (
              <li key={i} className="flex items-center gap-3 px-5 py-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-medium text-ink">{bi(test, 'name')}</div>
                  <div className="text-[12px] text-muted">
                    {test.stage === 'ready' && test.readyAt
                      ? t('track.readyAt', { when: when(test.readyAt) })
                      : test.stage !== 'ready' && test.stage !== 'recollect' && test.expectedAt
                        ? new Date(test.expectedAt).getTime() < Date.now()
                          ? t('track.soon')
                          : t('track.expected', { when: when(test.expectedAt) })
                        : null}
                  </div>
                </div>
                <Badge tone={TEST_TONE[test.stage]} dot className="shrink-0">
                  {t(`track.testStage.${test.stage}`)}
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-3 rounded-[var(--radius-card)] border border-line bg-surface px-5 py-4 shadow-card">
        <div className="flex items-center gap-4">
          <div className="shrink-0 text-center">
            <div className="text-[11.5px] text-muted">{t('track.orderNo')}</div>
            <div className="ltr-num mt-0.5 text-[30px] leading-none font-bold text-ink">{data.dailyNo}</div>
            <div className="ltr-num mt-1 font-mono text-[11.5px] text-muted">{data.accession}</div>
          </div>
          <dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-4 gap-y-2 border-s border-line ps-4 text-[13px]">
            <Fact label={t('track.patient')} value={<bdi dir="auto">{data.patientInitials}</bdi>} />
            <Fact label={t('track.registered')} value={<span className="ltr-num">{when(data.registeredAt)}</span>} />
            {data.priority !== 'routine' ? (
              <Fact
                label={t('track.priority')}
                value={
                  <Badge tone={data.priority === 'stat' ? 'crit' : 'warn'} className="h-[20px]">
                    {t(`track.priorityValue.${data.priority}`)}
                  </Badge>
                }
              />
            ) : null}
          </dl>
        </div>
      </section>

      {data.lab.phone || data.lab.addressAr || data.lab.addressEn ? (
        <section className="mt-3 flex flex-col gap-2 rounded-[var(--radius-card)] border border-line bg-surface px-5 py-4 shadow-card">
          <div className="text-[13px] text-muted">{t('track.contact')}</div>
          {data.lab.phone ? (
            <a href={`tel:${data.lab.phone.replace(/[^\d+]/g, '')}`} className="inline-flex items-center gap-2 text-[14.5px] font-semibold text-accent">
              <Phone className="size-4" />
              <span className="ltr-num">{ltr(data.lab.phone)}</span>
            </a>
          ) : null}
          {data.lab.addressAr || data.lab.addressEn ? (
            <div className="inline-flex items-start gap-2 text-[13px] text-ink-2">
              <MapPin className="mt-0.5 size-4 shrink-0 text-muted" />
              {bi({ nameAr: data.lab.addressAr ?? data.lab.addressEn ?? '', nameEn: data.lab.addressEn ?? data.lab.addressAr ?? '' })}
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[12px] text-faint">
        <span>{data.snapshotAt ? t('track.snapshotAt', { time: when(data.snapshotAt) }) : t('track.updated', { time: f.time(data.checkedAt) })}</span>
        {!data.snapshotAt ? (
          <Button variant="ghost" size="sm" onClick={onRefresh} loading={refreshing}>
            <RefreshCw />
            {t('track.refresh')}
          </Button>
        ) : null}
      </div>
    </PublicShell>
  );
}

function HeroIcon({ state }: { state: string }) {
  const map: Record<string, { icon: LucideIcon; cls: string }> = {
    cancelled: { icon: CircleX, cls: 'bg-crit-soft text-crit' },
    needsSample: { icon: TriangleAlert, cls: 'bg-warn-soft text-warn' },
    ready: { icon: CircleCheck, cls: 'bg-ok-soft text-ok' },
  };
  const step = STEPS.find((s) => s.stage === state);
  const { icon: Icon, cls } = map[state] ?? { icon: step?.icon ?? ClipboardCheck, cls: 'bg-accent-soft text-accent' };
  const working = !map[state];
  return (
    <span className="relative grid size-16 place-items-center">
      {working ? <span className="absolute inset-0 animate-ping rounded-full bg-accent-soft opacity-60 motion-reduce:animate-none" /> : null}
      <span className={cn('relative grid size-16 place-items-center rounded-full', cls)}>
        <Icon className="size-8" />
      </span>
    </span>
  );
}

function Steps({ data }: { data: PublicTracking }) {
  const { t } = useTranslation('bench');
  const when = useWhen();
  const rank = STEPS.findIndex((s) => s.stage === data.stage);
  const allDone = data.stage === 'ready';
  return (
    <ol>
      {STEPS.map(({ stage, icon: Icon }, i) => {
        const status = allDone || i < rank ? 'done' : i === rank ? 'current' : 'todo';
        const at = i <= rank ? data.reached[stage] : null;
        const delivered = stage === 'ready' && allDone && data.deliveredAt;
        return (
          <li key={stage} className="relative flex gap-3 pb-5 last:pb-0">
            {i < STEPS.length - 1 ? (
              <span aria-hidden className={cn('absolute start-[15px] top-8 bottom-0 w-0.5', allDone || i < rank ? 'bg-ok' : 'bg-line')} />
            ) : null}
            <span
              className={cn(
                'relative z-10 grid size-8 shrink-0 place-items-center rounded-full',
                status === 'done' && 'bg-ok text-white',
                status === 'current' && 'bg-accent text-white ring-4 ring-accent-soft',
                status === 'todo' && 'border border-line bg-sunken text-faint',
              )}
            >
              {status === 'done' ? <Check className="size-4" strokeWidth={3} /> : <Icon className="size-4" />}
            </span>
            <div className="min-w-0 pt-1">
              <div className={cn('text-[14px] font-semibold', status === 'todo' ? 'text-muted' : 'text-ink')}>{t(`track.steps.${stage}`)}</div>
              {status === 'current' ? <div className="text-[12.5px] text-accent">{t(`track.now.${stage}`)}</div> : null}
              {at ? <div className="ltr-num text-[12px] text-muted">{when(at)}</div> : null}
              {delivered ? <div className="text-[12px] text-muted">{t('track.delivered', { when: when(data.deliveredAt!) })}</div> : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Fact({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11.5px] text-muted">{label}</dt>
      <dd className="truncate text-ink">{value}</dd>
    </div>
  );
}

/** "14:30" today, "9 Dec 14:30" another day. */
function useWhen() {
  const f = useFormat();
  return (d: string) => (f.date(d) === f.date(new Date()) ? f.time(d) : `${f.shortDay(d)} ${f.time(d)}`);
}
