import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Bug, Eye, EyeOff, FlaskRound, Info, Lock, Microscope, Pill, Plus, Trash2 } from 'lucide-react';
import type { BenchResult, CultureDirectExam, CultureResult, MicroAntibioticRow, MicroGroupKey } from '@natija/contracts';
import { antibioticsForGroup, COLONY_COUNTS, interpretZone, type SirResult } from '@natija/domain';
import { useAuth } from '@/lib/auth';
import { useBi } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { Badge, Button, Combobox, Dialog, Input, Segmented, Switch, Textarea, toast, useErrorMessage } from '@/components/ui';
import { microApi, useMicroLists } from './api';
import { MicroListEditor, type MicroListKind } from './MicroListsPage';

type Sens = { zone: string; manual: SirResult | null };
type OrgState = {
  key: string;
  organismId: string | null;
  name: string;
  group: MicroGroupKey;
  colonyCount: string;
  note: string;
  showAll: boolean;
  /** Entered values by antibiotic code (one row per drug on the form). */
  sens: Record<string, Sens>;
  /** Rows saved earlier whose antibiotic is no longer on the list: kept as they were. */
  saved: CultureResult['organisms'][number]['sensitivities'];
};

const OUTCOMES = ['pending', 'no_growth', 'growth', 'normal_flora', 'contaminated'] as const;
const EXAM_KEYS = ['wbc', 'rbc', 'epithelial', 'gram', 'other'] as const;
type Exam = Record<(typeof EXAM_KEYS)[number], string>;
const EMPTY_EXAM: Exam = { wbc: '', rbc: '', epithelial: '', gram: '', other: '' };
/** Usual readings per high-power field, offered as suggestions. */
const HPF_HINTS = ['0-1', '1-3', '3-5', '5-10', '10-20', '20-30', 'Many', 'Full field'];
const SIR_TONE: Record<SirResult, string> = {
  S: 'bg-ok text-white',
  I: 'bg-warn text-white',
  R: 'bg-crit text-white',
};
const SIR_SOFT: Record<SirResult, string> = {
  S: 'bg-ok-soft text-ok',
  I: 'bg-warn-soft text-warn',
  R: 'bg-crit-soft text-crit',
};
/** Default specimen by culture test code. */
const SPECIMEN_BY_TEST: Record<string, string> = { UCULT: 'URINE_MS', SCULT: 'STOOL', TSCULT: 'THROAT', WCULT: 'WOUND', HVSCULT: 'HVS', SPCULT: 'SPUTUM' };

let seq = 0;
const newKey = () => `o${Date.now().toString(36)}${(seq++).toString(36)}`;

type FormState = Omit<CultureResult, 'organisms' | 'directExam'> & { organisms: OrgState[]; exam: Exam; printDirectExam: boolean };

function fromResult(culture: CultureResult | null): FormState {
  const exam = culture?.directExam;
  return {
    exam: exam ? { wbc: exam.wbc ?? '', rbc: exam.rbc ?? '', epithelial: exam.epithelial ?? '', gram: exam.gram ?? '', other: exam.other ?? '' } : { ...EMPTY_EXAM },
    printDirectExam: culture?.printDirectExam ?? true,
    specimenId: culture?.specimenId ?? null,
    specimen: culture?.specimen ?? null,
    outcome: culture?.outcome ?? 'pending',
    incubation: culture?.incubation ?? null,
    remarks: culture?.remarks ?? null,
    printRemarks: culture?.printRemarks ?? true,
    printTradeNames: culture?.printTradeNames ?? true,
    organisms: (culture?.organisms ?? []).map((o) => ({
      key: o.key,
      organismId: o.organismId,
      name: o.name,
      group: o.group,
      colonyCount: o.colonyCount ?? '',
      note: o.note ?? '',
      showAll: false,
      sens: Object.fromEntries(o.sensitivities.map((s) => [s.code.toUpperCase(), { zone: s.zone === null ? '' : String(s.zone), manual: s.manual ? s.result : null }])),
      saved: o.sensitivities,
    })),
  };
}

/** The antibiotic rows to show for an organism: its group's list, or every drug once ("show all"). */
function rowsFor(all: MicroAntibioticRow[], org: OrgState, urine: boolean): MicroAntibioticRow[] {
  const active = all.filter((a) => a.isActive);
  const forGroup = antibioticsForGroup(active, org.group);
  if (!org.showAll) {
    const entered = new Set(Object.entries(org.sens).filter(([, v]) => v.zone || v.manual).map(([k]) => k));
    return forGroup.filter((a) => urine || !a.urineOnly || entered.has(a.code.toUpperCase()));
  }
  const byCode = new Map<string, MicroAntibioticRow>();
  for (const a of forGroup) byCode.set(a.code.toUpperCase(), a);
  for (const a of active) if (!byCode.has(a.code.toUpperCase())) byCode.set(a.code.toUpperCase(), a);
  return [...byCode.values()].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

/**
 * Culture & sensitivity form for one "culture" result: specimen, growth, organism(s) with colony
 * count, and the antibiotics with their zone diameters. S/I/R follows the zone and the lab's
 * breakpoints; a letter can also be chosen by hand. Saved as one result, validated like any other.
 */
export function CultureDialog({ result, open, onOpenChange }: { result: BenchResult; open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t } = useTranslation('micro');
  const bi = useBi();
  const qc = useQueryClient();
  const errorMessage = useErrorMessage();
  const lists = useMicroLists();
  const locked = result.status === 'validated' || result.status === 'released';
  const [form, setForm] = useState(() => fromResult(result.culture));
  const [tab, setTab] = useState(0);
  const [showError, setShowError] = useState(false);
  const { can } = useAuth();
  const canManageLists = can('catalog.manage');
  // Like the paper form: the direct exam and the notes open on demand, and stay open when filled.
  const [showExam, setShowExam] = useState(() => Object.values(fromResult(result.culture).exam).some(Boolean));
  const [showNotes, setShowNotes] = useState(() => !!result.culture?.remarks || !!result.culture?.organisms.some((o) => o.note));
  const [adding, setAdding] = useState<MicroListKind | null>(null);

  const specimens = lists.data?.specimens.filter((s) => s.isActive) ?? [];
  const organisms = lists.data?.organisms.filter((o) => o.isActive) ?? [];
  const antibiotics = lists.data?.antibiotics ?? [];
  // A new culture starts on the specimen its test is for.
  const specimenCount = specimens.length;
  useEffect(() => {
    if (result.culture || !specimenCount) return;
    const sp = lists.data?.specimens.find((s) => s.code === SPECIMEN_BY_TEST[result.test.code]);
    if (sp) setForm((f) => (f.specimenId || f.specimen ? f : { ...f, specimenId: sp.id, specimen: sp.nameEn }));
  }, [specimenCount, result.culture, result.test.code, lists.data]);
  const urine = (specimens.find((s) => s.id === form.specimenId)?.code ?? '').startsWith('URINE');

  const setOrg = (key: string, patch: Partial<OrgState>) => setForm((f) => ({ ...f, organisms: f.organisms.map((o) => (o.key === key ? { ...o, ...patch } : o)) }));
  const setSens = (org: OrgState, code: string, patch: Partial<Sens>) =>
    setOrg(org.key, { sens: { ...org.sens, [code]: { ...(org.sens[code] ?? { zone: '', manual: null }), ...patch } } });
  const addOrganism = () => {
    const o: OrgState = { key: newKey(), organismId: null, name: '', group: 'other', colonyCount: urine ? COLONY_COUNTS[5] : '', note: '', showAll: false, sens: {}, saved: [] };
    setForm((f) => ({ ...f, organisms: [...f.organisms, o] }));
    setTab(form.organisms.length);
  };
  // "Growth" always shows at least one organism to fill in.
  const needsOrganism = form.outcome === 'growth' && form.organisms.length === 0;
  useEffect(() => {
    if (needsOrganism) addOrganism();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsOrganism]);

  const pickOrganism = (org: OrgState, id: string | null) => {
    const row = organisms.find((o) => o.id === id);
    setOrg(org.key, row ? { organismId: row.id, name: row.name, group: row.breakpointGroup } : { organismId: null, name: '', group: 'other' });
  };

  const examOut = (): CultureDirectExam | null => {
    const e = Object.fromEntries(EXAM_KEYS.map((k) => [k, form.exam[k].trim() || null])) as CultureDirectExam;
    return Object.values(e).some(Boolean) ? e : null;
  };
  const payload = (): CultureResult => ({
    directExam: examOut(),
    printDirectExam: form.printDirectExam,
    specimenId: form.specimenId,
    specimen: form.specimen,
    outcome: form.outcome,
    incubation: form.incubation?.trim() || null,
    remarks: form.remarks?.trim() || null,
    printRemarks: form.printRemarks,
    printTradeNames: form.printTradeNames,
    organisms:
      form.outcome === 'growth'
        ? form.organisms
            .filter((o) => o.name)
            .map((o) => {
              const shown = rowsFor(antibiotics, { ...o, showAll: true }, true);
              const byCode = new Map(shown.map((a) => [a.code.toUpperCase(), a]));
              const savedByCode = new Map(o.saved.map((s) => [s.code.toUpperCase(), s]));
              const sensitivities = Object.entries(o.sens)
                .filter(([, v]) => v.zone.trim() !== '' || v.manual)
                .map(([code, v]) => {
                  const a = byCode.get(code);
                  const prev = savedByCode.get(code);
                  const zone = v.zone.trim() === '' ? null : Number(v.zone.replace(',', '.'));
                  const r = a ? a.resistantMax : (prev?.resistantMax ?? null);
                  const s = a ? a.susceptibleMin : (prev?.susceptibleMin ?? null);
                  return {
                    antibioticId: a?.id ?? prev?.antibioticId ?? null,
                    code: a?.code ?? prev?.code ?? code,
                    name: a?.name ?? prev?.name ?? code,
                    tradeNames: a ? a.tradeNames : (prev?.tradeNames ?? null),
                    zone: zone !== null && Number.isFinite(zone) ? zone : null,
                    mic: null,
                    resistantMax: r ?? null,
                    susceptibleMin: s ?? null,
                    result: v.manual ?? interpretZone(zone, r, s),
                    manual: !!v.manual,
                  };
                });
              return { key: o.key, organismId: o.organismId, name: o.name, group: o.group, colonyCount: o.colonyCount.trim() || null, note: o.note.trim() || null, sensitivities };
            })
        : [],
  });

  const save = useMutation({
    mutationFn: () => microApi.saveCulture(result.id, payload()),
    onSuccess: () => {
      for (const key of [['worklists'], ['results'], ['orders'], ['validation'], ['micro']]) void qc.invalidateQueries({ queryKey: key });
      toast.success(t('culture.saved'));
      onOpenChange(false);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const missingOrganism = form.outcome === 'growth' && !form.organisms.some((o) => o.name);
  const submit = () => {
    if (missingOrganism) {
      setShowError(true);
      return;
    }
    save.mutate();
  };

  const org = form.organisms[Math.min(tab, Math.max(0, form.organisms.length - 1))];

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      title={
        <span className="flex items-center gap-2">
          <span className="nt-hue grid size-7 place-items-center rounded-lg" data-hue="rose">
            <Bug className="size-4" />
          </span>
          {t('culture.title')} · {bi(result.test, 'name')}
        </span>
      }
      footer={
        locked ? null : (
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              {t('common:actions.cancel')}
            </Button>
            <Button variant="primary" onClick={submit} loading={save.isPending}>
              {t('culture.save')}
            </Button>
          </>
        )
      }
    >
      {locked ? (
        <p className="mb-4 flex items-center gap-2 rounded-xl bg-warn-soft px-3 py-2 text-[13px] text-warn">
          <Lock className="size-4" />
          {t('culture.locked')}
        </p>
      ) : null}
      <fieldset disabled={locked} className="flex flex-col gap-5">
        {/* Specimen, outcome, incubation */}
        <div className="grid gap-4 md:grid-cols-[1.2fr_1fr]">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-ink-2">{t('culture.specimen')}</span>
            <Combobox
              value={form.specimenId}
              onChange={(id) => {
                const sp = specimens.find((s) => s.id === id);
                setForm((f) => ({ ...f, specimenId: id, specimen: sp ? sp.nameEn : null }));
              }}
              options={specimens.map((s) => ({ value: s.id, label: bi(s, 'name'), hint: s.code }))}
              placeholder={t('culture.specimenPlaceholder')}
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-ink-2">{t('culture.incubation')}</span>
            <Input value={form.incubation ?? ''} onChange={(e) => setForm((f) => ({ ...f, incubation: e.target.value }))} placeholder={t('culture.incubationPlaceholder')} list="nt-incubation" />
            <datalist id="nt-incubation">
              {['24 hours', '48 hours', '72 hours', '5 days'].map((x) => (
                <option key={x} value={x} />
              ))}
            </datalist>
          </label>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[12.5px] font-medium text-ink-2">{t('culture.outcome')}</span>
          <div className="flex flex-wrap gap-2">
            {OUTCOMES.map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => setForm((f) => ({ ...f, outcome: o }))}
                className={cn(
                  'rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition-all',
                  form.outcome === o
                    ? o === 'growth'
                      ? 'border-transparent bg-crit text-white shadow-sm'
                      : o === 'no_growth' || o === 'normal_flora'
                        ? 'border-transparent bg-ok text-white shadow-sm'
                        : 'border-transparent bg-accent text-accent-ink shadow-sm'
                    : 'border-line bg-surface text-ink-2 hover:border-line-strong',
                )}
              >
                {t(`outcome.${o}`)}
              </button>
            ))}
          </div>
        </div>

        {/* What to show, and quick additions to the lab's lists (as on the paper form) */}
        <div className="flex flex-wrap items-center gap-2">
          <ToggleChip on={showExam} onClick={() => setShowExam((v) => !v)} icon={<Microscope className="size-3.5" />} label={t('culture.showDirectExam')} />
          <ToggleChip on={showNotes} onClick={() => setShowNotes((v) => !v)} label={t('culture.showNotes')} />
          {canManageLists && !locked ? (
            <span className="ms-auto flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setAdding('organisms')}>
                <Bug />
                {t('culture.addBacteria')}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setAdding('antibiotics')}>
                <Pill />
                {t('culture.addAntibiotic')}
              </Button>
            </span>
          ) : null}
        </div>

        {showExam ? (
          <div className="animate-pop-in rounded-2xl border border-line p-4">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-2 text-[13px] font-semibold text-ink">
                <Microscope className="size-4 text-accent" />
                {t('culture.directExam')}
              </span>
              <span className="ms-auto">
                <Switch checked={form.printDirectExam} onCheckedChange={(v) => setForm((f) => ({ ...f, printDirectExam: v }))} label={t('culture.printDirectExam')} />
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              {(['wbc', 'rbc', 'epithelial'] as const).map((k) => (
                <label key={k} className="flex flex-col gap-1.5">
                  <span className="text-[12.5px] font-medium text-ink-2">{t(`culture.${k}`)}</span>
                  <div className="flex items-center gap-1.5">
                    <Input value={form.exam[k]} onChange={(e) => setForm((f) => ({ ...f, exam: { ...f.exam, [k]: e.target.value } }))} list="nt-hpf" ltr className="tabular" />
                    <span className="shrink-0 text-[12px] text-muted ltr-num">{t('culture.perHpf')}</span>
                  </div>
                </label>
              ))}
              <datalist id="nt-hpf">
                {HPF_HINTS.map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
              <label className="flex flex-col gap-1.5 sm:col-span-3 md:col-span-1">
                <span className="text-[12.5px] font-medium text-ink-2">{t('culture.gram')}</span>
                <Input value={form.exam.gram} onChange={(e) => setForm((f) => ({ ...f, exam: { ...f.exam, gram: e.target.value } }))} placeholder={t('culture.gramPlaceholder')} />
              </label>
              <label className="flex flex-col gap-1.5 sm:col-span-3 md:col-span-2">
                <span className="text-[12.5px] font-medium text-ink-2">{t('culture.other')}</span>
                <Input value={form.exam.other} onChange={(e) => setForm((f) => ({ ...f, exam: { ...f.exam, other: e.target.value } }))} placeholder={t('culture.otherPlaceholder')} />
              </label>
            </div>
          </div>
        ) : null}

        {/* Organisms */}
        {form.outcome === 'growth' ? (
          <div className="animate-pop-in rounded-2xl border border-line">
            <div className="flex flex-wrap items-center gap-1 border-b border-line px-3 pt-2">
              {form.organisms.map((o, i) => (
                <button
                  key={o.key}
                  type="button"
                  onClick={() => setTab(i)}
                  className={cn('-mb-px inline-flex h-9 items-center gap-1.5 border-b-2 px-3 text-[13px] font-medium', org?.key === o.key ? 'border-accent text-ink' : 'border-transparent text-muted hover:text-ink')}
                >
                  <FlaskRound className="size-3.5" />
                  {o.name ? <i className="not-italic">{o.name}</i> : t('culture.organismN', { n: i + 1 })}
                </button>
              ))}
              {form.organisms.length < 4 ? (
                <Button size="sm" variant="ghost" onClick={addOrganism} className="mb-1 ms-auto">
                  <Plus />
                  {t('culture.addOrganism')}
                </Button>
              ) : null}
            </div>
            {org ? (
              <div className="flex flex-col gap-4 p-4">
                <div className="grid gap-4 md:grid-cols-[1.4fr_1fr_auto]">
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12.5px] font-medium text-ink-2">{t('culture.organism')}</span>
                    <Combobox
                      value={org.organismId}
                      onChange={(id) => pickOrganism(org, id)}
                      invalid={showError && !org.name}
                      options={organisms.map((o) => ({ value: o.id, label: o.name, hint: t(`groups.${o.breakpointGroup}`) }))}
                      placeholder={t('culture.organismPlaceholder')}
                    />
                    {showError && !org.name ? <span className="text-[12px] text-crit">{t('culture.noOrganism')}</span> : null}
                  </label>
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12.5px] font-medium text-ink-2">{t('culture.colonyCount')}</span>
                    <Input value={org.colonyCount} onChange={(e) => setOrg(org.key, { colonyCount: e.target.value })} placeholder={t('culture.colonyPlaceholder')} list="nt-colonies" ltr />
                    <datalist id="nt-colonies">
                      {COLONY_COUNTS.map((x) => (
                        <option key={x} value={x} />
                      ))}
                    </datalist>
                  </label>
                  {form.organisms.length > 1 ? (
                    <Button
                      variant="ghost"
                      className="self-end text-crit"
                      onClick={() => {
                        setForm((f) => ({ ...f, organisms: f.organisms.filter((o) => o.key !== org.key) }));
                        setTab(0);
                      }}
                    >
                      <Trash2 />
                      {t('culture.removeOrganism')}
                    </Button>
                  ) : null}
                </div>

                <AgentsTable
                  org={org}
                  rows={rowsFor(antibiotics, org, urine)}
                  printTrade={form.printTradeNames}
                  onZone={(code, zone) => setSens(org, code, { zone })}
                  onManual={(code, manual) => setSens(org, code, { manual })}
                  onShowAll={(showAll) => setOrg(org.key, { showAll })}
                />
                {showNotes ? (
                  <label className="flex flex-col gap-1.5">
                    <span className="text-[12.5px] font-medium text-ink-2">{t('culture.note')}</span>
                    <Input value={org.note} onChange={(e) => setOrg(org.key, { note: e.target.value })} />
                  </label>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Remarks */}
        <div className="grid gap-3 md:grid-cols-[1fr_auto]">
          {showNotes ? (
            <label className="flex flex-col gap-1.5">
              <span className="text-[12.5px] font-medium text-ink-2">{t('culture.remarks')}</span>
              <Textarea rows={2} value={form.remarks ?? ''} onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))} placeholder={t('culture.remarksPlaceholder')} />
            </label>
          ) : (
            <span />
          )}
          <div className="flex flex-col justify-end gap-2.5 pb-1">
            <Switch checked={form.printRemarks} onCheckedChange={(v) => setForm((f) => ({ ...f, printRemarks: v }))} label={t('culture.printRemarks')} />
            <Switch checked={form.printTradeNames} onCheckedChange={(v) => setForm((f) => ({ ...f, printTradeNames: v }))} label={t('culture.printTrade')} />
          </div>
        </div>
      </fieldset>
      {adding ? (
        <MicroListEditor
          kind={adding}
          row={null}
          initial={adding === 'antibiotics' && org && org.group !== 'other' ? { breakpointGroup: org.group } : undefined}
          onClose={() => setAdding(null)}
          onSaved={(saved) => {
            // A new bacteria goes straight onto the organism being filled in.
            if (adding === 'organisms' && org && !org.name && typeof saved.id === 'string') {
              setOrg(org.key, { organismId: saved.id, name: String(saved.name ?? ''), group: (saved.breakpointGroup as MicroGroupKey) ?? 'other' });
            }
          }}
        />
      ) : null}
    </Dialog>
  );
}

function ToggleChip({ on, onClick, label, icon }: { on: boolean; onClick: () => void; label: string; icon?: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors',
        on ? 'border-accent/40 bg-accent-soft text-accent' : 'border-line bg-surface text-ink-2 hover:border-line-strong',
      )}
    >
      {icon}
      {on ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
      {label}
    </button>
  );
}

/** The antibiotics of one organism: zone in, S/I/R out (or chosen by hand). */
function AgentsTable({
  org,
  rows,
  printTrade,
  onZone,
  onManual,
  onShowAll,
}: {
  org: OrgState;
  rows: MicroAntibioticRow[];
  printTrade: boolean;
  onZone: (code: string, zone: string) => void;
  onManual: (code: string, manual: SirResult | null) => void;
  onShowAll: (v: boolean) => void;
}) {
  const { t } = useTranslation('micro');
  const tested = Object.values(org.sens).filter((v) => v.zone || v.manual).length;
  // Saved rows for drugs that are no longer on the list stay visible (read-only zone).
  const extra = org.saved.filter((s) => !rows.some((a) => a.code.toUpperCase() === s.code.toUpperCase()));
  return (
    <div className="overflow-hidden rounded-xl border border-line">
      <div className="flex flex-wrap items-center gap-2 bg-gradient-to-r from-accent/90 to-[color-mix(in_oklab,var(--c-accent)_55%,#8b5cf6)] px-3 py-2 text-white">
        <span className="text-[13px] font-semibold">{t('culture.agents')}</span>
        <Badge tone="neutral" className="bg-white/20 text-white">
          {t('culture.tested', { count: tested })}
        </Badge>
        <span className="ms-auto">
          <Segmented
            size="sm"
            value={org.showAll ? 'all' : 'group'}
            onChange={(v) => onShowAll(v === 'all')}
            options={[
              { value: 'group', label: t('culture.showGroup') },
              { value: 'all', label: t('culture.showAll') },
            ]}
          />
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="flex items-center gap-2 p-4 text-[13px] text-muted">
          <Info className="size-4" />
          {t('culture.noAgents')}
        </p>
      ) : (
        <div className="max-h-[42vh] overflow-y-auto">
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 z-10 bg-sunken text-[11.5px] text-muted">
              <tr>
                <th className="px-3 py-2 text-start font-medium">{t('report.agent')}</th>
                <th className="w-24 px-2 py-2 text-start font-medium">{t('culture.zone')}</th>
                <th className="w-20 px-2 py-2 text-start font-medium">{t('culture.rBelow')}</th>
                <th className="w-20 px-2 py-2 text-start font-medium">{t('culture.sOver')}</th>
                <th className="w-36 px-2 py-2 text-start font-medium">{t('culture.result')}</th>
                {printTrade ? <th className="hidden px-3 py-2 text-start font-medium lg:table-cell">{t('culture.trade')}</th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const code = a.code.toUpperCase();
                const v = org.sens[code] ?? { zone: '', manual: null };
                const zone = v.zone.trim() === '' ? null : Number(v.zone.replace(',', '.'));
                const auto = interpretZone(zone, a.resistantMax, a.susceptibleMin);
                const shown = v.manual ?? auto;
                return (
                  <tr key={a.id} className={cn('border-t border-line transition-colors', shown ? 'bg-surface' : 'hover:bg-sunken/40')}>
                    <td className="px-3 py-1.5">
                      <div className="flex items-center gap-2">
                        <span className="w-12 shrink-0 font-mono text-[11.5px] font-semibold text-faint" dir="ltr">
                          {a.code}
                        </span>
                        <span className="font-medium text-ink">{a.name}</span>
                        {a.urineOnly ? <Badge tone="info">U</Badge> : null}
                      </div>
                    </td>
                    <td className="px-2 py-1.5">
                      <Input value={v.zone} onChange={(e) => onZone(code, e.target.value.replace(/[^\d.,]/g, ''))} inputMode="decimal" ltr className="h-8 w-20 px-2 text-center tabular" />
                    </td>
                    <td className="px-2 py-1.5 text-[12px] font-semibold text-crit tabular">{a.resistantMax ?? '—'}</td>
                    <td className="px-2 py-1.5 text-[12px] font-semibold text-ok tabular">{a.susceptibleMin ?? '—'}</td>
                    <td className="px-2 py-1.5">
                      <div className="flex gap-1">
                        {(['S', 'I', 'R'] as const).map((x) => (
                          <button
                            key={x}
                            type="button"
                            title={`${t(`sir.${x}`)}${v.manual === x ? ` · ${t('culture.manual')}` : ''}`}
                            onClick={() => onManual(code, v.manual === x ? null : x)}
                            className={cn(
                              'grid size-7 place-items-center rounded-lg text-[12px] font-bold transition-all',
                              shown === x ? cn(SIR_TONE[x], 'scale-105 shadow-sm') : 'bg-sunken text-faint hover:text-ink',
                              v.manual === x && 'ring-2 ring-offset-1 ring-offset-surface ring-current',
                            )}
                          >
                            {x}
                          </button>
                        ))}
                      </div>
                    </td>
                    {printTrade ? <td className="hidden max-w-[260px] truncate px-3 py-1.5 text-[12px] text-muted lg:table-cell">{a.tradeNames}</td> : null}
                  </tr>
                );
              })}
              {extra.map((s) => (
                <tr key={`saved-${s.code}`} className="border-t border-line bg-sunken/30">
                  <td className="px-3 py-1.5 text-ink-2">
                    <span className="me-2 font-mono text-[11.5px] text-faint">{s.code}</span>
                    {s.name}
                  </td>
                  <td className="px-2 py-1.5 tabular">{s.zone ?? '—'}</td>
                  <td className="px-2 py-1.5 text-[12px] text-muted tabular">{s.resistantMax ?? '—'}</td>
                  <td className="px-2 py-1.5 text-[12px] text-muted tabular">{s.susceptibleMin ?? '—'}</td>
                  <td className="px-2 py-1.5">{s.result ? <span className={cn('rounded-md px-2 py-0.5 text-[12px] font-bold', SIR_SOFT[s.result])}>{s.result}</span> : '—'}</td>
                  {printTrade ? <td className="hidden px-3 py-1.5 text-[12px] text-muted lg:table-cell">{s.tradeNames}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line bg-sunken/40 px-3 py-2 text-[11.5px] text-muted">
        <span className="flex items-center gap-2" aria-label={t('culture.legend')}>
          {(['S', 'I', 'R'] as const).map((x) => (
            <span key={x} className="inline-flex items-center gap-1">
              <span className={cn('grid size-5 place-items-center rounded-md text-[11px] font-bold', SIR_TONE[x])}>{x}</span>
              {t(`sir.${x}`)}
            </span>
          ))}
        </span>
        <span>{t('culture.autoHint')}</span>
      </div>
    </div>
  );
}

