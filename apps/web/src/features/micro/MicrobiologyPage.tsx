import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Clock, Microscope, Search } from 'lucide-react';
import type { BenchResult, WorklistGroup } from '@natija/contracts';
import { useFormat } from '@/lib/format';
import { useBi } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Segmented, Skeleton, StatusChip } from '@/components/ui';
import { PageIcon } from '@/components/layout/PageIcon';
import { benchApi, benchKeys } from '@/features/bench/api';
import { CultureDialog } from './CultureDialog';

type Tab = 'pending' | 'to_verify' | 'all';
type Row = { group: WorklistGroup; result: BenchResult };

/**
 * The microbiology bench: every culture waiting for a result (or entered and waiting for
 * verification), from the same worklist as the other departments. Open one to fill the culture form.
 */
export default function MicrobiologyPage() {
  const { t } = useTranslation('micro');
  const f = useFormat();
  const bi = useBi();
  const [tab, setTab] = useState<Tab>('pending');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<BenchResult | null>(null);
  // Cultures take days: "All" looks back a week (outstanding work has no date limit anyway).
  const today = f.today();
  const weekAgo = new Date(Date.parse(`${today}T12:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
  const range = tab === 'all' ? { from: weekAgo, to: today } : {};
  const query = useQuery({
    queryKey: benchKeys.worklist({ status: tab, micro: 1, ...range }),
    queryFn: () => benchApi.worklist({ status: tab, limit: 500, ...range }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    for (const g of query.data?.groups ?? []) {
      for (const r of g.results) if (r.analyte.resultType === 'culture') out.push({ group: g, result: r });
    }
    const term = q.trim().toLowerCase();
    return term
      ? out.filter(({ group }) =>
          [group.patient.fullNameAr, group.patient.fullNameEn ?? '', group.order.accession, group.sample.barcode, group.patient.mrn].some((x) => x?.toLowerCase().includes(term)),
        )
      : out;
  }, [query.data, q]);

  return (
    <div>
      <PageHeader title={t('page.title')} description={t('page.description')} icon={<PageIcon icon={Microscope} hue="rose" />} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'pending', label: t('page.tabs.pending') },
            { value: 'to_verify', label: t('page.tabs.resulted') },
            { value: 'all', label: t('page.tabs.all') },
          ]}
        />
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('page.search')} className="ps-9" />
        </div>
      </div>

      {query.error && !query.data ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null}
      {!query.data && !query.error ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-36 rounded-[var(--radius-card)]" />
          ))}
        </div>
      ) : null}
      {query.data && rows.length === 0 ? (
        <Card>
          <EmptyState icon={Microscope} title={t('page.empty')} description={t('page.emptyHint')} />
        </Card>
      ) : null}
      {rows.length ? (
        <div className="nt-stagger grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ group, result }) => {
            const growth = result.culture?.outcome === 'growth';
            return (
              <article key={result.id} data-hue={growth ? 'rose' : result.culture ? 'emerald' : 'violet'} className="nt-lift group relative overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface p-4 shadow-card">
                <span className="nt-hue-bar absolute inset-y-0 start-0 w-1" />
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link to={`/orders/${group.order.id}`} className="block truncate text-[14.5px] font-semibold text-ink hover:underline">
                      {bi(group.patient, 'fullName')}
                    </Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-muted">
                      <span className="font-mono" dir="ltr">
                        {group.order.accession}
                      </span>
                      <span>·</span>
                      <span className="font-mono" dir="ltr">
                        {group.sample.barcode}
                      </span>
                    </div>
                  </div>
                  <StatusChip kind="result" status={result.status} />
                </div>
                <div className="mt-3 flex items-center gap-2 text-[13px] text-ink-2">
                  <Microscope className="size-4 text-faint" />
                  <span className="truncate font-medium">{bi(result.test, 'name')}</span>
                </div>
                <p className={cn('mt-1.5 line-clamp-2 min-h-[2.5em] text-[13px]', result.value ? 'text-ink' : 'text-faint')}>
                  {result.value ?? t('outcome.pending')}
                </p>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[12px] text-muted">
                    <Clock className="size-3.5" />
                    {f.relative(group.waitingSince)}
                  </span>
                  {group.order.priority !== 'routine' ? <StatusChip kind="priority" status={group.order.priority} /> : null}
                  <Button size="sm" variant={result.culture ? 'secondary' : 'primary'} onClick={() => setOpen(result)}>
                    {t('page.open')}
                  </Button>
                </div>
                {result.culture?.organisms.length ? (
                  <div className="mt-3 flex flex-wrap gap-1">
                    {result.culture.organisms.map((o) => (
                      <Badge key={o.key} tone="crit" className="italic">
                        {o.name}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : null}
      {open ? <CultureDialog key={open.id} result={open} open onOpenChange={(v) => !v && setOpen(null)} /> : null}
    </div>
  );
}
