import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog as RDialog } from 'radix-ui';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  Beaker,
  Check,
  Droplet,
  Droplets,
  FlaskConical,
  LayoutGrid,
  Microscope,
  Package,
  Search,
  ShieldPlus,
  Star,
  TestTube,
  Wind,
  X,
  type LucideIcon,
} from 'lucide-react';
import { normalizeText, testMatchRank } from '@natija/domain';
import type { FormPackage, FormTest, OrderFormData, OrderItemInput } from '@natija/contracts';
import type { Hue } from '@/app/nav';
import { useFormat } from '@/lib/format';
import { useBi } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Button, Kbd, TubeIcon } from '@/components/ui';
import { itemKey, usePricePreview } from './TestPicker';

type Tab = 'favorites' | 'packages' | 'all' | string;

/** An icon and a colour per department code, so staff find a section at a glance. */
const DEPARTMENT_LOOK: Record<string, { icon: LucideIcon; hue: Hue }> = {
  HEM: { icon: Droplet, hue: 'rose' },
  CHEM: { icon: FlaskConical, hue: 'sky' },
  IMM: { icon: ShieldPlus, hue: 'violet' },
  SER: { icon: TestTube, hue: 'teal' },
  COAG: { icon: Droplets, hue: 'amber' },
  URN: { icon: Beaker, hue: 'emerald' },
  MIC: { icon: Microscope, hue: 'rose' },
  BG: { icon: Wind, hue: 'indigo' },
};
const FALLBACK_LOOK = { icon: Activity, hue: 'slate' as Hue };

/**
 * Choosing tests at the desk, in a large window: big cards with the test's name, code, tube and
 * price; colour-coded sections; a large search box (Enter adds the first match). Tapping a card
 * adds it, tapping again removes it. The running count and total stay visible at the bottom.
 */
export function TestChooserDialog({
  open,
  onOpenChange,
  form,
  payerGroupId,
  selected,
  onToggle,
  inOrderTestIds,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  form: OrderFormData;
  payerGroupId: string | null;
  selected: OrderItemInput[];
  onToggle: (item: OrderItemInput) => void;
  inOrderTestIds?: Set<string>;
}) {
  const { t } = useTranslation('frontdesk');
  const bi = useBi();
  const f = useFormat();
  const price = usePricePreview(form, payerGroupId);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<Tab>('favorites');
  const searchRef = useRef<HTMLInputElement>(null);

  // Each opening starts with an empty search on the favourites.
  useEffect(() => {
    if (open) setQ('');
  }, [open]);

  const chosen = useMemo(() => new Set(selected.map(itemKey)), [selected]);
  const inPackage = useMemo(() => {
    const m = new Map<string, FormPackage>();
    for (const s of selected) {
      if (!('packageId' in s)) continue;
      const p = form.packages.find((x) => x.id === s.packageId);
      p?.testIds.forEach((id) => m.set(id, p));
    }
    return m;
  }, [selected, form.packages]);

  const term = normalizeText(q);
  const match = (code: string, ar: string, en: string) => !term || code.toLowerCase().startsWith(term) || normalizeText(`${ar} ${en} ${code}`).includes(term);
  const tests = useMemo(() => {
    // Codes, short names, other names and abbreviations (aliases) and both names; best matches first.
    if (term)
      return form.tests
        .map((x) => [x, testMatchRank(x, q)] as const)
        .filter(([, rank]) => rank > 0)
        .sort((a, b) => b[1] - a[1])
        .map(([x]) => x);
    if (tab === 'favorites') return form.tests.filter((x) => x.isFavorite);
    if (tab === 'packages') return [];
    if (tab === 'all') return form.tests;
    return form.tests.filter((x) => x.departmentId === tab);
  }, [form.tests, term, tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const packages = useMemo(() => {
    if (term) return form.packages.filter((p) => match(p.code, p.nameAr, p.nameEn));
    return tab === 'packages' || tab === 'favorites' ? form.packages : [];
  }, [form.packages, term, tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const departments = form.departments.filter((d) => form.tests.some((x) => x.departmentId === d.id));
  const tabs: Array<{ value: Tab; label: string; icon: LucideIcon; hue: Hue; count: number }> = [
    { value: 'favorites', label: t('tests.favorites'), icon: Star, hue: 'amber', count: form.tests.filter((x) => x.isFavorite).length },
    { value: 'packages', label: t('tests.packages'), icon: Package, hue: 'violet', count: form.packages.length },
    { value: 'all', label: t('tests.all'), icon: LayoutGrid, hue: 'slate', count: form.tests.length },
    ...departments.map((d) => {
      const look = DEPARTMENT_LOOK[d.code] ?? FALLBACK_LOOK;
      return { value: d.id, label: bi(d), icon: look.icon, hue: look.hue, count: form.tests.filter((x) => x.departmentId === d.id).length };
    }),
  ];
  const lookOf = (departmentId: string) => DEPARTMENT_LOOK[form.departments.find((d) => d.id === departmentId)?.code ?? ''] ?? FALLBACK_LOOK;

  const first = (): OrderItemInput | null => {
    const p = packages[0];
    const x = tests.find((tt) => !inOrderTestIds?.has(tt.id) && !inPackage.has(tt.id));
    if (x && (!p || testMatchRank(x, q) >= 3)) return { testId: x.id };
    return p ? { packageId: p.id } : null;
  };

  // Count and total of what is picked, priced with the payer's prices (the server's quote bills).
  const summary = useMemo(() => {
    let total = 0;
    for (const s of selected) {
      if ('testId' in s) {
        const x = form.tests.find((tt) => tt.id === s.testId);
        total += x ? (price.test(x) ?? 0) : 0;
      } else {
        const p = form.packages.find((pp) => pp.id === s.packageId);
        total += p ? (price.pkg(p) ?? 0) : 0;
      }
    }
    return { count: selected.length, total };
  }, [selected, form, price]);

  const codesOf = (p: FormPackage) =>
    p.testIds
      .map((id) => form.tests.find((x) => x.id === id)?.code)
      .filter(Boolean)
      .join(' · ');

  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[2px] data-[state=open]:animate-fade-in" />
        <RDialog.Content
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            searchRef.current?.focus();
          }}
          className="fixed inset-x-0 top-[3vh] z-50 mx-auto flex h-[94vh] w-[min(1320px,calc(100vw-1.5rem))] animate-pop-in flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-pop"
        >
          {/* Header: title and the big search box. */}
          <div className="flex flex-col gap-3 border-b border-line bg-gradient-to-b from-accent-soft/70 to-surface px-5 pt-4 pb-3 sm:px-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <RDialog.Title className="flex items-center gap-2.5 text-[20px] font-semibold text-ink">
                  <span className="nt-hue grid size-9 place-items-center rounded-xl" data-hue="sky">
                    <FlaskConical className="size-5" />
                  </span>
                  {t('chooser.title')}
                </RDialog.Title>
                <RDialog.Description className="mt-1 text-[14px] text-muted">{t('chooser.hint')}</RDialog.Description>
              </div>
              <RDialog.Close asChild>
                <Button variant="ghost" size="icon" aria-label={t('common:actions.close')}>
                  <X className="size-5" />
                </Button>
              </RDialog.Close>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-faint" />
              <input
                ref={searchRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t('tests.search')}
                aria-label={t('tests.search')}
                className="h-14 w-full rounded-2xl border-2 border-line bg-surface ps-12 pe-12 text-[17px] text-ink shadow-sm transition-colors outline-none placeholder:text-faint focus:border-accent"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const it = first();
                    if (it) {
                      onToggle(it);
                      setQ('');
                    }
                  } else if (e.key === 'Escape' && q) {
                    e.preventDefault();
                    e.stopPropagation();
                    setQ('');
                  }
                }}
              />
              {q ? (
                <button
                  type="button"
                  className="absolute end-3 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink"
                  onClick={() => {
                    setQ('');
                    searchRef.current?.focus();
                  }}
                  aria-label={t('common:actions.clear')}
                >
                  <X className="size-4" />
                </button>
              ) : null}
            </div>
            {!term ? (
              // Wide screens show every section at once (two rows if needed); narrow ones scroll sideways.
              <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:thin] lg:flex-wrap lg:overflow-visible" role="tablist" aria-label={t('tests.categories')}>
                {tabs.map((x) => {
                  const active = tab === x.value;
                  return (
                    <button
                      key={x.value}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-hue={x.hue}
                      onClick={() => setTab(x.value)}
                      className={cn(
                        'inline-flex h-11 shrink-0 items-center gap-2 rounded-xl border-2 px-3.5 text-[15px] font-medium whitespace-nowrap transition-all',
                        active ? 'nt-hue border-transparent shadow-md' : 'border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink',
                      )}
                    >
                      <x.icon className={cn('size-[18px]', active ? '' : 'nt-hue-text')} />
                      {x.label}
                      <span className={cn('rounded-full px-1.5 text-[12px] tabular', active ? 'bg-white/25' : 'bg-sunken text-muted')}>{f.number(x.count)}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[13.5px] text-muted">{t('chooser.results', { count: tests.length + packages.length, n: f.number(tests.length + packages.length) })}</p>
            )}
          </div>

          {/* The cards. */}
          <div className="min-h-0 flex-1 overflow-y-auto bg-paper/60 px-5 py-4 sm:px-6">
            {packages.length === 0 && tests.length === 0 ? (
              <div className="grid h-full place-items-center text-center">
                <div>
                  <Search className="mx-auto size-10 text-faint" />
                  <p className="mt-3 text-[16px] font-medium text-ink">{t('tests.noMatch')}</p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {packages.map((p) => (
                  <PackageCard key={p.id} name={bi(p)} code={p.code} codes={codesOf(p)} price={price.pkg(p)} on={chosen.has(`p:${p.id}`)} onClick={() => onToggle({ packageId: p.id })} />
                ))}
                {tests.map((x) => {
                  const pkg = inPackage.get(x.id);
                  return (
                    <TestCard
                      key={x.id}
                      test={x}
                      name={bi(x)}
                      second={bi(x) === x.nameAr ? x.nameEn : x.nameAr}
                      price={price.test(x)}
                      look={lookOf(x.departmentId)}
                      on={chosen.has(`t:${x.id}`)}
                      note={pkg ? t('tests.inPackage', { name: bi(pkg) }) : inOrderTestIds?.has(x.id) ? t('tests.inOrder') : null}
                      onClick={() => onToggle({ testId: x.id })}
                    />
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer: what is picked so far. */}
          <div className="flex flex-wrap items-center gap-3 border-t border-line bg-surface px-5 py-3 sm:px-6">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-2xl bg-accent text-[18px] font-bold text-accent-ink tabular shadow-sm">{f.number(summary.count)}</span>
              <div>
                <div className="text-[13px] text-muted">{t('chooser.picked')}</div>
                <div className="text-[18px] font-semibold text-ink tabular ltr-num">{f.money(summary.total)}</div>
              </div>
            </div>
            <span className="hidden items-center gap-1.5 text-[12.5px] text-muted md:inline-flex">
              <Kbd>Enter</Kbd> {t('chooser.enterHint')} · <Kbd>Esc</Kbd> {t('chooser.escHint')}
            </span>
            <Button variant="primary" size="lg" className="ms-auto min-w-[160px] text-[16px]" onClick={() => onOpenChange(false)}>
              <Check className="size-5" />
              {t('chooser.done')}
            </Button>
          </div>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

/* ------------------------------------------------------------------ cards */

function Tick({ on, muted }: { on: boolean; muted?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-7 shrink-0 place-items-center rounded-full border-2 transition-all',
        on ? (muted ? 'border-line-strong bg-line-strong text-surface' : 'scale-110 border-accent bg-accent text-accent-ink shadow-sm') : 'border-line-strong bg-surface',
      )}
    >
      {on ? <Check className="size-4" strokeWidth={3} /> : null}
    </span>
  );
}

function TestCard({
  test,
  name,
  second,
  price,
  look,
  on,
  note,
  onClick,
}: {
  test: FormTest;
  name: string;
  second: string;
  price: number | null;
  look: { icon: LucideIcon; hue: Hue };
  on: boolean;
  note: string | null;
  onClick: () => void;
}) {
  const f = useFormat();
  const bi = useBi();
  const blocked = !!note && !on;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={blocked}
      aria-pressed={on}
      data-hue={look.hue}
      className={cn(
        'group relative flex min-h-[132px] flex-col gap-2 overflow-hidden rounded-2xl border-2 bg-surface p-4 text-start transition-all disabled:cursor-default',
        on ? 'border-accent bg-accent-soft/70 shadow-md' : blocked ? 'border-line bg-sunken/70 opacity-70' : 'border-line hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift',
      )}
    >
      <span className="nt-hue-bar absolute inset-y-0 start-0 w-1.5" />
      <div className="flex items-center gap-2">
        <span className="nt-hue grid size-8 shrink-0 place-items-center rounded-lg">
          <look.icon className="size-4" />
        </span>
        <span className="font-mono text-[13px] font-semibold text-ink-2 ltr-num">{test.code}</span>
        {test.isFavorite ? <Star className="size-4 fill-current text-warn" /> : null}
        <span className="ms-auto">
          <Tick on={on || blocked} muted={!on} />
        </span>
      </div>
      <div className="min-w-0">
        <div className="line-clamp-2 text-[16.5px] leading-snug font-semibold text-ink">{name}</div>
        {second && second !== name ? <div className="mt-0.5 truncate text-[13px] text-muted">{second}</div> : null}
      </div>
      <div className="mt-auto flex items-center gap-2">
        <TubeIcon cap={test.capColor} title={bi({ nameAr: test.containerNameAr, nameEn: test.containerNameEn })} className="h-5 w-3" />
        <span className="truncate text-[12.5px] text-muted">{note ?? bi({ nameAr: test.sampleTypeNameAr, nameEn: test.sampleTypeNameEn })}</span>
        {price !== null ? <span className="ms-auto shrink-0 text-[16px] font-bold text-ink tabular ltr-num">{f.money(price)}</span> : null}
      </div>
    </button>
  );
}

function PackageCard({ name, code, codes, price, on, onClick }: { name: string; code: string; codes: string; price: number | null; on: boolean; onClick: () => void }) {
  const { t } = useTranslation('frontdesk');
  const f = useFormat();
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      data-hue="violet"
      className={cn(
        'group relative flex min-h-[132px] flex-col gap-2 overflow-hidden rounded-2xl border-2 p-4 text-start transition-all',
        on ? 'border-violet bg-violet-soft shadow-md' : 'border-violet/30 bg-gradient-to-br from-violet-soft/70 to-surface hover:-translate-y-0.5 hover:shadow-lift',
      )}
    >
      <div className="flex items-center gap-2">
        <span className="nt-hue grid size-8 shrink-0 place-items-center rounded-lg">
          <Package className="size-4" />
        </span>
        <span className="rounded-full bg-violet px-2 py-0.5 text-[12px] font-semibold text-white">{t('chooser.package')}</span>
        <span className="font-mono text-[13px] font-semibold text-ink-2 ltr-num">{code}</span>
        <span className="ms-auto">
          <Tick on={on} />
        </span>
      </div>
      <div className="line-clamp-2 text-[16.5px] leading-snug font-semibold text-ink">{name}</div>
      <div className="mt-auto flex items-end gap-2">
        <span className="line-clamp-2 min-w-0 flex-1 font-mono text-[12px] text-muted ltr-num">{codes}</span>
        {price !== null ? <span className="shrink-0 text-[16px] font-bold text-ink tabular ltr-num">{f.money(price)}</span> : null}
      </div>
    </button>
  );
}
