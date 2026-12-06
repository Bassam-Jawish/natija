import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Pencil, Ruler, Search, X } from 'lucide-react';
import type { CatalogAnalyte, CatalogAnalyteDetail, CatalogLookups, CatalogRange, CatalogRangeCheck } from '@natija/contracts';
import { api, ApiError } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useBi } from '@/lib/i18n';
import { cn, textDir } from '@/lib/utils';
import { Badge, Button, Card, EmptyState, Input, PageHeader, Segmented, Skeleton, toast } from '@/components/ui';
import { PageIcon } from '@/components/layout/PageIcon';
import { useAdminError } from '../components/common';
import { issuesFromErrors, RangeEditor, rowFromRange, rowToApi, type RangeRowState } from '../components/catalog/RangeEditor';
import { useAgeText } from '../components/catalog/shared';

type Filter = 'all' | 'missing' | 'numeric';

/**
 * Settings → Normal ranges. The tests on one side (with how many ranges each has), the chosen
 * test's ranges on the other, by sex, age, specimen and analyzer, as the report prints them.
 * Editing uses the same checked editor as the catalog (overlaps and age gaps are shown).
 */
export default function NormalRangesPage() {
  const { t } = useTranslation('system');
  const bi = useBi();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const selectedId = params.get('analyte');
  const analytes = useQuery({ queryKey: ['admin', 'catalog', 'analytes', 'ranges-page'], queryFn: () => api.get<CatalogAnalyte[]>('/catalog/analytes') });
  const lookups = useQuery({ queryKey: ['admin', 'catalog', 'lookups'], queryFn: () => api.get<CatalogLookups>('/catalog/lookups'), staleTime: 60_000 });

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (analytes.data ?? [])
      .filter((a) => a.resultType !== 'culture')
      .filter((a) => (filter === 'missing' ? a.rangeCount === 0 : filter === 'numeric' ? a.resultType === 'numeric' || a.resultType === 'calculated' : true))
      .filter((a) => !term || [a.code, a.nameAr, a.nameEn, ...a.testCodes].some((x) => x.toLowerCase().includes(term)));
  }, [analytes.data, q, filter]);
  const missing = (analytes.data ?? []).filter((a) => a.rangeCount === 0 && a.resultType !== 'culture').length;

  // Open the first test by default on wide screens.
  useEffect(() => {
    if (!selectedId && list[0] && window.matchMedia('(min-width: 1024px)').matches) {
      setParams((p) => {
        p.set('analyte', list[0]!.id);
        return p;
      }, { replace: true });
    }
  }, [selectedId, list, setParams]);

  const select = (id: string) =>
    setParams((p) => {
      p.set('analyte', id);
      return p;
    });

  return (
    <div>
      <PageHeader title={t('ranges.title')} description={t('ranges.description')} back="/settings" icon={<PageIcon icon={Ruler} hue="sky" />} />
      <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        <Card padded={false} className="flex max-h-[calc(100dvh-210px)] min-h-[420px] flex-col">
          <div className="flex flex-col gap-2.5 border-b border-line p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ranges.search')} className="ps-9" />
            </div>
            <Segmented<Filter>
              size="sm"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: t('ranges.filter.all') },
                { value: 'missing', label: t('ranges.filter.missing'), count: missing },
                { value: 'numeric', label: t('ranges.filter.numeric') },
              ]}
            />
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto p-1.5">
            {!analytes.data
              ? Array.from({ length: 10 }).map((_, i) => (
                  <li key={i} className="p-1">
                    <Skeleton className="h-11" />
                  </li>
                ))
              : list.map((a) => (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => select(a.id)}
                      data-hue="sky"
                      className={cn(
                        'flex w-full items-center gap-3 rounded-xl px-3 py-2 text-start transition-colors',
                        selectedId === a.id ? 'nt-hue-soft' : 'hover:bg-sunken',
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-medium text-ink">{bi(a, 'name')}</span>
                        <span className="block truncate font-mono text-[11.5px] text-muted" dir="ltr">
                          {a.code}
                          {a.unit ? ` · ${a.unit}` : ''}
                        </span>
                      </span>
                      {a.rangeCount ? (
                        <Badge tone="ok">{t('ranges.count', { count: a.rangeCount })}</Badge>
                      ) : (
                        <Badge tone="warn">
                          <AlertTriangle className="size-3" />
                          {t('ranges.none')}
                        </Badge>
                      )}
                    </button>
                  </li>
                ))}
          </ul>
        </Card>
        {selectedId ? (
          <RangesPanel key={selectedId} analyteId={selectedId} lookups={lookups.data} />
        ) : (
          <Card className="grid place-items-center">
            <EmptyState icon={Ruler} title={t('ranges.pick')} description={t('ranges.pickHint')} />
          </Card>
        )}
      </div>
    </div>
  );
}

function RangesPanel({ analyteId, lookups }: { analyteId: string; lookups: CatalogLookups | undefined }) {
  const { t } = useTranslation('system');
  const { t: ta } = useTranslation('admin');
  const bi = useBi();
  const f = useFormat();
  const ageText = useAgeText();
  const qc = useQueryClient();
  const adminError = useAdminError();
  const detail = useQuery({ queryKey: ['admin', 'catalog', 'analyte', analyteId], queryFn: () => api.get<CatalogAnalyteDetail>(`/catalog/analytes/${analyteId}`) });
  const [editing, setEditing] = useState(false);
  const [rows, setRows] = useState<RangeRowState[]>([]);
  const [serverIssues, setServerIssues] = useState<ReturnType<typeof issuesFromErrors>>([]);
  const a = detail.data;

  const save = useMutation({
    mutationFn: () => api.put<{ ranges: CatalogRange[]; check: CatalogRangeCheck }>(`/catalog/analytes/${analyteId}/ranges`, { rows: rows.map(rowToApi) }),
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: ['admin', 'catalog'] });
      setEditing(false);
      setServerIssues([]);
      toast.success(r.check.gaps.length ? ta('catalog.ranges.savedWithGaps', { count: r.check.gaps.length }) : t('ranges.saved'));
    },
    onError: (err) => {
      if (err instanceof ApiError) setServerIssues(issuesFromErrors(err.errors));
      toast.error(adminError(err));
    },
  });

  if (!a) return <Skeleton className="h-80 rounded-[var(--radius-card)]" />;
  const sampleName = (id: string | null | undefined) => (id ? bi(lookups?.sampleTypes.find((s) => s.id === id), 'name') || '—' : t('ranges.any'));
  const instrumentName = (id: string | null | undefined) => (id ? (lookups?.instruments.find((s) => s.id === id)?.name ?? '—') : t('ranges.any'));
  const ageRange = (r: CatalogRange) => (r.ageMinDays === 0 && (r.ageMaxDays === null || r.ageMaxDays === undefined) ? t('ranges.anyAge') : `${ageText(r.ageMinDays)} → ${ageText(r.ageMaxDays)}`);

  return (
    <Card
      padded={false}
      title={
        <span className="flex items-center gap-2">
          {bi(a, 'name')}
          <span className="font-mono text-[12px] font-normal text-muted" dir="ltr">
            {a.code}
          </span>
        </span>
      }
      description={a.tests.length ? `${t('ranges.usedIn')}: ${a.tests.map((x) => bi(x, 'name')).join('، ')}` : undefined}
      actions={
        editing ? (
          <>
            <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
              <X />
              {t('ranges.cancel')}
            </Button>
            <Button variant="primary" size="sm" onClick={() => save.mutate()} loading={save.isPending}>
              {t('ranges.save')}
            </Button>
          </>
        ) : (
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              setRows(a.ranges.map(rowFromRange));
              setServerIssues([]);
              setEditing(true);
            }}
          >
            <Pencil />
            {a.ranges.length ? t('ranges.edit') : t('ranges.add')}
          </Button>
        )
      }
    >
      {editing ? (
        <div className="animate-pop-in p-4">
          <RangeEditor analyteId={a.id} resultType={a.resultType} unit={a.unit ?? ''} rows={rows} onChange={setRows} lookups={lookups} serverIssues={serverIssues} />
        </div>
      ) : a.ranges.length === 0 ? (
        <EmptyState icon={Ruler} title={t('ranges.emptyRanges')} description={t('ranges.emptyRangesHint')} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-sunken/60 text-[12px] text-muted">
              <tr>
                <th className="px-4 py-2.5 text-start font-medium">{t('ranges.cols.sex')}</th>
                <th className="px-4 py-2.5 text-start font-medium">{t('ranges.cols.pregnancy')}</th>
                <th className="px-4 py-2.5 text-start font-medium">{t('ranges.cols.age')}</th>
                <th className="px-4 py-2.5 text-start font-medium">{t('ranges.cols.low')}</th>
                <th className="px-4 py-2.5 text-start font-medium">{t('ranges.cols.high')}</th>
                <th className="px-4 py-2.5 text-start font-medium">{t('ranges.cols.critical')}</th>
                <th className="px-4 py-2.5 text-start font-medium">{t('ranges.cols.text')}</th>
                <th className="px-4 py-2.5 text-start font-medium">{t('ranges.cols.unit')}</th>
                <th className="px-4 py-2.5 text-start font-medium">{t('ranges.cols.specimen')}</th>
                <th className="px-4 py-2.5 text-start font-medium">{t('ranges.cols.analyzer')}</th>
              </tr>
            </thead>
            <tbody className="nt-stagger">
              {a.ranges.map((r, i) => (
                <tr key={r.id ?? i} className="border-t border-line hover:bg-sunken/40">
                  <td className="px-4 py-2.5">
                    <Badge tone={r.sex === 'male' ? 'info' : r.sex === 'female' ? 'violet' : 'neutral'}>{ta(`sex.${r.sex}`)}</Badge>
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    {r.trimester ? (
                      <Badge tone="violet">{t('ranges.trimesterN', { n: r.trimester })}</Badge>
                    ) : r.pregnant ? (
                      <Badge tone="violet">{t('ranges.pregnant')}</Badge>
                    ) : (
                      <span className="text-faint">—</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-ink-2">{ageRange(r)}</td>
                  <td className="px-4 py-2.5 font-semibold text-ink tabular">{f.number(r.low)}</td>
                  <td className="px-4 py-2.5 font-semibold text-ink tabular">{f.number(r.high)}</td>
                  <td className="px-4 py-2.5 text-crit tabular">
                    {r.criticalLow !== null || r.criticalHigh !== null ? `${f.number(r.criticalLow)} / ${f.number(r.criticalHigh)}` : '—'}
                  </td>
                  <td className="max-w-[260px] px-4 py-2.5 text-ink-2">
                    <bdi dir={textDir(r.textRange)}>{r.textRange ?? '—'}</bdi>
                    {r.note ? (
                      <span className="mt-0.5 block text-[11.5px] leading-snug text-muted" dir="auto">
                        {r.note}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-2.5 text-muted" dir="ltr">
                    {a.unit ?? '—'}
                  </td>
                  <td className="px-4 py-2.5 text-muted">{sampleName(r.sampleTypeId)}</td>
                  <td className="px-4 py-2.5 text-muted">{instrumentName(r.instrumentId)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
