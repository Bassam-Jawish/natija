import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Bug, FlaskConical, Pencil, Pill, Plus, Search, TestTube2, Trash2 } from 'lucide-react';
import { MICRO_GRAMS, MICRO_GROUPS, type MicroAntibioticRow, type MicroOrganismRow, type MicroSpecimenRow } from '@natija/contracts';
import { breakpointLabel } from '@natija/domain';
import { useBi } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Dialog,
  ErrorState,
  Field,
  Input,
  PageHeader,
  Select,
  Skeleton,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  toast,
  useErrorMessage,
} from '@/components/ui';
import { PageIcon } from '@/components/layout/PageIcon';
import { useTabParam } from '@/features/admin/components/common';
import { microApi, microKeys, useMicroLists } from './api';

const TABS = ['antibiotics', 'organisms', 'specimens'] as const;
export type MicroListKind = (typeof TABS)[number];
type Kind = MicroListKind;

/** Settings → Microbiology: antibiotics (with breakpoints and trade names), bacteria and culture specimens. */
export default function MicroListsPage() {
  const { t } = useTranslation('micro');
  const [tab, setTab] = useTabParam(TABS, 'antibiotics');
  const lists = useMicroLists();
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<{ kind: Kind; row: Record<string, unknown> | null } | null>(null);
  const [deleting, setDeleting] = useState<{ kind: Kind; id: string; name: string } | null>(null);
  const qc = useQueryClient();
  const errorMessage = useErrorMessage();
  const remove = useMutation({
    mutationFn: (d: { kind: Kind; id: string }) => microApi.remove(d.kind, d.id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: microKeys.lists });
      toast.success(t('lists.deleted'));
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  // The "in use" switch on each row saves the row as it is with the new flag.
  const toggle = useMutation({
    mutationFn: (d: { kind: Kind; row: Record<string, unknown>; isActive: boolean }) =>
      microApi.update(d.kind, String(d.row.id), { ...fromDraft(d.kind, toDraft(d.kind, d.row)), isActive: d.isActive }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: microKeys.lists }),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const data = lists.data;
  const term = q.trim().toLowerCase();
  const match = (...values: Array<string | null | undefined>) => !term || values.some((v) => v?.toLowerCase().includes(term));

  return (
    <div>
      <PageHeader
        title={t('lists.title')}
        description={t('lists.description')}
        back="/settings"
        icon={<PageIcon icon={Bug} hue="rose" />}
        actions={
          <Button variant="primary" onClick={() => setEditing({ kind: tab, row: null })}>
            <Plus />
            {t(`lists.add.${tab === 'antibiotics' ? 'antibiotic' : tab === 'organisms' ? 'organism' : 'specimen'}`)}
          </Button>
        }
      />
      {lists.error && !data ? <ErrorState error={lists.error} onRetry={() => void lists.refetch()} /> : null}
      {!data && !lists.error ? <Skeleton className="h-96 rounded-[var(--radius-card)]" /> : null}
      {data ? (
        <Tabs value={tab} onValueChange={(v) => setTab(v as Kind)}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <TabsList>
              <TabsTrigger value="antibiotics" count={data.antibiotics.length}>
                <Pill className="size-4" />
                {t('lists.tabs.antibiotics')}
              </TabsTrigger>
              <TabsTrigger value="organisms" count={data.organisms.length}>
                <Bug className="size-4" />
                {t('lists.tabs.organisms')}
              </TabsTrigger>
              <TabsTrigger value="specimens" count={data.specimens.length}>
                <TestTube2 className="size-4" />
                {t('lists.tabs.specimens')}
              </TabsTrigger>
            </TabsList>
            <div className="relative mb-2 w-full max-w-xs">
              <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('lists.search')} className="ps-9" />
            </div>
          </div>

          <TabsContent value="antibiotics">
            <p className="mb-3 flex items-start gap-2 rounded-xl border border-warn/25 bg-warn-soft px-3 py-2.5 text-[12.5px] text-warn">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              {t('lists.warning')}
            </p>
            <AntibioticsTable
              rows={data.antibiotics.filter((a) => match(a.name, a.code, a.tradeNames, a.drugClass))}
              onEdit={(row) => setEditing({ kind: 'antibiotics', row })}
              onDelete={(row) => setDeleting({ kind: 'antibiotics', id: row.id, name: row.name })}
              onToggle={(row, isActive) => toggle.mutate({ kind: 'antibiotics', row, isActive })}
            />
          </TabsContent>
          <TabsContent value="organisms">
            <OrganismsTable
              rows={data.organisms.filter((o) => match(o.name, o.code, o.nameAr))}
              onEdit={(row) => setEditing({ kind: 'organisms', row })}
              onDelete={(row) => setDeleting({ kind: 'organisms', id: row.id, name: row.name })}
              onToggle={(row, isActive) => toggle.mutate({ kind: 'organisms', row, isActive })}
            />
          </TabsContent>
          <TabsContent value="specimens">
            <SpecimensTable
              rows={data.specimens.filter((s) => match(s.nameAr, s.nameEn, s.code))}
              onEdit={(row) => setEditing({ kind: 'specimens', row })}
              onDelete={(row) => setDeleting({ kind: 'specimens', id: row.id, name: row.nameEn })}
            />
          </TabsContent>
        </Tabs>
      ) : null}
      {editing ? <MicroListEditor kind={editing.kind} row={editing.row} onClose={() => setEditing(null)} /> : null}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={t('lists.deleteConfirm', { name: deleting?.name ?? '' })}
        tone="danger"
        confirmLabel={t('common:actions.delete')}
        onConfirm={() => (deleting ? remove.mutateAsync({ kind: deleting.kind, id: deleting.id }) : undefined)}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ tables */

function Th({ children, className }: { children?: React.ReactNode; className?: string }) {
  return <th className={cn('px-3 py-2.5 text-start text-[12px] font-medium text-muted', className)}>{children}</th>;
}

function RowActions({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  const { t } = useTranslation('common');
  return (
    <div className="flex justify-end gap-1 opacity-70 transition-opacity group-hover:opacity-100">
      <Button size="icon-sm" variant="ghost" onClick={onEdit} aria-label={t('actions.edit')}>
        <Pencil />
      </Button>
      <Button size="icon-sm" variant="ghost" onClick={onDelete} aria-label={t('actions.delete')} className="text-crit">
        <Trash2 />
      </Button>
    </div>
  );
}

type RowProps<R> = { rows: R[]; onEdit: (r: R) => void; onDelete: (r: R) => void; onToggle: (r: R, isActive: boolean) => void };

function AntibioticsTable({ rows, onEdit, onDelete, onToggle }: RowProps<MicroAntibioticRow>) {
  const { t } = useTranslation('micro');
  return (
    <Card padded={false}>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="bg-sunken/60">
            <tr>
              <Th>{t('lists.antibiotic.name')}</Th>
              <Th>{t('lists.antibiotic.code')}</Th>
              <Th>{t('lists.antibiotic.trade')}</Th>
              <Th>{t('lists.antibiotic.group')}</Th>
              <Th className="ltr-num">{t('lists.antibiotic.rShort')}</Th>
              <Th className="ltr-num">{t('lists.antibiotic.sShort')}</Th>
              <Th>{t('lists.antibiotic.sort')}</Th>
              <Th>{t('lists.antibiotic.active')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className={cn('group border-t border-line transition-colors hover:bg-sunken/40', !a.isActive && 'opacity-55')}>
                <td className="px-3 py-2">
                  <div className="font-medium text-ink">{a.name}</div>
                  <div className="text-[11.5px] text-muted">
                    {a.drugClass}
                    {a.diskContent ? ` · ${a.diskContent}` : ''}
                  </div>
                </td>
                <td className="px-3 py-2">
                  <span className="rounded-md bg-sunken px-1.5 py-0.5 font-mono text-[12px] font-semibold text-ink-2" dir="ltr">
                    {a.code}
                  </span>
                </td>
                <td className="max-w-[280px] px-3 py-2 text-[12.5px] text-ink-2">{a.tradeNames ?? '—'}</td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1">
                    <Badge tone={a.breakpointGroup === 'all' ? 'neutral' : 'violet'}>{t(`groups.${a.breakpointGroup}`)}</Badge>
                    {a.urineOnly ? <Badge tone="info">{t('lists.urineOnly')}</Badge> : null}
                    {!a.isActive ? <Badge tone="muted">{t('lists.inactive')}</Badge> : null}
                  </div>
                </td>
                <td className="px-3 py-2 font-semibold text-crit tabular">{a.resistantMax ?? '—'}</td>
                <td className="px-3 py-2 font-semibold text-ok tabular">{a.susceptibleMin ?? '—'}</td>
                <td className="px-3 py-2 tabular text-muted">{a.sortOrder}</td>
                <td className="px-3 py-2">
                  <Switch checked={a.isActive} onCheckedChange={(v) => onToggle(a, v)} aria-label={t('lists.antibiotic.active')} />
                </td>
                <td className="px-3 py-2">
                  <RowActions onEdit={() => onEdit(a)} onDelete={() => onDelete(a)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function OrganismsTable({ rows, onEdit, onDelete, onToggle }: RowProps<MicroOrganismRow>) {
  const { t } = useTranslation('micro');
  return (
    <Card padded={false}>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="bg-sunken/60">
            <tr>
              <Th>{t('lists.organism.name')}</Th>
              <Th>{t('lists.organism.code')}</Th>
              <Th>{t('lists.organism.gram')}</Th>
              <Th>{t('lists.organism.group')}</Th>
              <Th>{t('lists.organism.uses')}</Th>
              <Th>{t('lists.organism.sort')}</Th>
              <Th>{t('lists.organism.active')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr key={o.id} className={cn('group border-t border-line transition-colors hover:bg-sunken/40', !o.isActive && 'opacity-55')}>
                <td className="px-3 py-2">
                  <div className="font-medium text-ink italic">{o.name}</div>
                  {o.nameAr ? <div className="text-[11.5px] text-muted">{o.nameAr}</div> : null}
                </td>
                <td className="px-3 py-2 font-mono text-[12px] text-ink-2" dir="ltr">
                  {o.code}
                </td>
                <td className="px-3 py-2">
                  <Badge tone={o.gram === 'positive' ? 'violet' : o.gram === 'negative' ? 'crit' : o.gram === 'fungus' ? 'warn' : 'neutral'}>{t(`gram.${o.gram}`)}</Badge>
                </td>
                <td className="px-3 py-2 text-ink-2">{t(`groups.${o.breakpointGroup}`)}</td>
                <td className="px-3 py-2 tabular text-muted">{o.useCount}</td>
                <td className="px-3 py-2 tabular text-muted">{o.sortOrder}</td>
                <td className="px-3 py-2">
                  <Switch checked={o.isActive} onCheckedChange={(v) => onToggle(o, v)} aria-label={t('lists.organism.active')} />
                </td>
                <td className="px-3 py-2">
                  <RowActions onEdit={() => onEdit(o)} onDelete={() => onDelete(o)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function SpecimensTable({ rows, onEdit, onDelete }: { rows: MicroSpecimenRow[]; onEdit: (r: MicroSpecimenRow) => void; onDelete: (r: MicroSpecimenRow) => void }) {
  const { t } = useTranslation('micro');
  return (
    <Card padded={false}>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="bg-sunken/60">
            <tr>
              <Th>{t('lists.specimen.nameAr')}</Th>
              <Th>{t('lists.specimen.nameEn')}</Th>
              <Th>{t('lists.specimen.code')}</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id} className={cn('group border-t border-line transition-colors hover:bg-sunken/40', !s.isActive && 'opacity-55')}>
                <td className="px-3 py-2 font-medium text-ink">{s.nameAr}</td>
                <td className="px-3 py-2 text-ink-2" dir="ltr">
                  {s.nameEn}
                </td>
                <td className="px-3 py-2 font-mono text-[12px] text-muted" dir="ltr">
                  {s.code}
                </td>
                <td className="px-3 py-2">
                  <RowActions onEdit={() => onEdit(s)} onDelete={() => onDelete(s)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ editor */

type Draft = Record<string, string | boolean>;

const EMPTY: Record<Kind, Draft> = {
  antibiotics: { code: '', name: '', nameAr: '', drugClass: '', tradeNames: '', diskContent: '', breakpointGroup: 'all', resistantMax: '', susceptibleMin: '', urineOnly: false, standard: 'CLSI M100', isActive: true, sortOrder: '0' },
  organisms: { code: '', name: '', nameAr: '', gram: 'negative', breakpointGroup: 'enterobacterales', isActive: true, sortOrder: '0' },
  specimens: { code: '', nameAr: '', nameEn: '', isActive: true, sortOrder: '0' },
};

function toDraft(kind: Kind, row: Record<string, unknown> | null): Draft {
  const base = { ...EMPTY[kind] };
  if (!row) return base;
  for (const k of Object.keys(base)) {
    const v = row[k];
    base[k] = typeof base[k] === 'boolean' ? Boolean(v) : v === null || v === undefined ? '' : String(v);
  }
  return base;
}

function fromDraft(kind: Kind, d: Draft): Record<string, unknown> {
  const num = (v: string | boolean) => (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
  const text = (v: string | boolean) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  if (kind === 'antibiotics') {
    return {
      code: String(d.code).trim(),
      name: String(d.name).trim(),
      nameAr: text(d.nameAr),
      drugClass: text(d.drugClass),
      tradeNames: text(d.tradeNames),
      diskContent: text(d.diskContent),
      breakpointGroup: d.breakpointGroup,
      resistantMax: num(d.resistantMax),
      susceptibleMin: num(d.susceptibleMin),
      urineOnly: !!d.urineOnly,
      standard: text(d.standard),
      isActive: !!d.isActive,
      sortOrder: num(d.sortOrder) ?? 0,
    };
  }
  if (kind === 'organisms') {
    return { code: String(d.code).trim(), name: String(d.name).trim(), nameAr: text(d.nameAr), gram: d.gram, breakpointGroup: d.breakpointGroup, isActive: !!d.isActive, sortOrder: num(d.sortOrder) ?? 0 };
  }
  return { code: String(d.code).trim(), nameAr: String(d.nameAr).trim(), nameEn: String(d.nameEn).trim(), isActive: !!d.isActive, sortOrder: num(d.sortOrder) ?? 0 };
}

/**
 * Add or edit one antibiotic, bacteria or specimen. Also opened from the culture form ("Add new
 * bacteria", "Add new antibiotic"), which passes starting values and takes the saved row back.
 */
export function MicroListEditor({
  kind,
  row,
  initial,
  onClose,
  onSaved,
}: {
  kind: Kind;
  row: Record<string, unknown> | null;
  initial?: Record<string, unknown>;
  onClose: () => void;
  onSaved?: (saved: { id?: string } & Record<string, unknown>) => void;
}) {
  const { t } = useTranslation('micro');
  const qc = useQueryClient();
  const errorMessage = useErrorMessage();
  const [d, setD] = useState<Draft>(() => toDraft(kind, row ?? (initial ? { ...EMPTY[kind], ...initial } : null)));
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const set = (k: string, v: string | boolean) => setD((x) => ({ ...x, [k]: v }));
  const save = useMutation({
    mutationFn: () => (row ? microApi.update(kind, String(row.id), fromDraft(kind, d)) : microApi.create(kind, fromDraft(kind, d))),
    onSuccess: (saved) => {
      void qc.invalidateQueries({ queryKey: microKeys.lists });
      toast.success(t('lists.saved'));
      onSaved?.((saved ?? {}) as { id?: string } & Record<string, unknown>);
      onClose();
    },
    onError: (err) => {
      const e = err as { errors?: Record<string, string[]> };
      if (e.errors) setErrors(e.errors);
      toast.error(errorMessage(err));
    },
  });
  const single = kind === 'antibiotics' ? 'antibiotic' : kind === 'organisms' ? 'organism' : 'specimen';
  const fieldError = (k: string) => (errors[k]?.length ? errors[k]!.join(', ') : null);
  const groupOptions = useMemo(() => MICRO_GROUPS.map((g) => ({ value: g, label: t(`groups.${g}`) })), [t]);
  const preview = kind === 'antibiotics' ? breakpointLabel(Number(d.resistantMax) || null, Number(d.susceptibleMin) || null) : '';

  return (
    <Dialog
      open
      onOpenChange={(v) => !v && onClose()}
      size="lg"
      title={row ? t(`lists.edit.${single}`) : t(`lists.add.${single}`)}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('common:actions.cancel')}
          </Button>
          <Button variant="primary" onClick={() => save.mutate()} loading={save.isPending}>
            {t('common:actions.save')}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {kind === 'antibiotics' ? (
          <>
            <Field label={t('lists.antibiotic.name')} required error={fieldError('name')} className="sm:col-span-2">
              <Input value={String(d.name)} onChange={(e) => set('name', e.target.value)} ltr />
            </Field>
            <Field label={t('lists.antibiotic.code')} required error={fieldError('code')}>
              <Input value={String(d.code)} onChange={(e) => set('code', e.target.value.toUpperCase())} ltr className="font-mono" />
            </Field>
            <Field label={t('lists.antibiotic.class')}>
              <Input value={String(d.drugClass)} onChange={(e) => set('drugClass', e.target.value)} ltr />
            </Field>
            <Field label={t('lists.antibiotic.trade')} hint={t('lists.antibiotic.tradeHint')} className="sm:col-span-2">
              <Input value={String(d.tradeNames)} onChange={(e) => set('tradeNames', e.target.value)} ltr />
            </Field>
            <Field label={t('lists.antibiotic.group')} error={fieldError('breakpointGroup')}>
              <Select value={String(d.breakpointGroup)} onValueChange={(v) => set('breakpointGroup', v)} options={[{ value: 'all', label: t('groups.all') }, ...groupOptions]} />
            </Field>
            <Field label={t('lists.antibiotic.disk')}>
              <Input value={String(d.diskContent)} onChange={(e) => set('diskContent', e.target.value)} ltr />
            </Field>
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-line bg-sunken/40 p-3 sm:col-span-2">
              <Field label={<span className="text-crit">{t('lists.antibiotic.r')}</span>} error={fieldError('resistantMax')}>
                <Input value={String(d.resistantMax)} onChange={(e) => set('resistantMax', e.target.value)} inputMode="decimal" ltr />
              </Field>
              <Field label={<span className="text-ok">{t('lists.antibiotic.s')}</span>} error={fieldError('susceptibleMin')}>
                <Input value={String(d.susceptibleMin)} onChange={(e) => set('susceptibleMin', e.target.value)} inputMode="decimal" ltr />
              </Field>
              <p className="col-span-2 flex items-center gap-2 text-[12px] text-muted">
                <FlaskConical className="size-3.5" />
                {t('lists.antibiotic.between')} <span className="font-mono ltr-num">{preview}</span>
              </p>
            </div>
            <Field label={t('lists.antibiotic.standard')}>
              <Input value={String(d.standard)} onChange={(e) => set('standard', e.target.value)} ltr />
            </Field>
            <Field label={t('lists.antibiotic.sort')}>
              <Input value={String(d.sortOrder)} onChange={(e) => set('sortOrder', e.target.value)} inputMode="numeric" ltr />
            </Field>
            <div className="flex flex-wrap gap-5 sm:col-span-2">
              <Switch checked={!!d.urineOnly} onCheckedChange={(v) => set('urineOnly', v)} label={t('lists.antibiotic.urine')} />
              <Switch checked={!!d.isActive} onCheckedChange={(v) => set('isActive', v)} label={t('lists.antibiotic.active')} />
            </div>
          </>
        ) : kind === 'organisms' ? (
          <>
            <Field label={t('lists.organism.name')} required error={fieldError('name')} className="sm:col-span-2">
              <Input value={String(d.name)} onChange={(e) => set('name', e.target.value)} ltr className="italic" />
            </Field>
            <Field label={t('lists.organism.code')} required error={fieldError('code')}>
              <Input value={String(d.code)} onChange={(e) => set('code', e.target.value.toUpperCase())} ltr className="font-mono" />
            </Field>
            <Field label={t('lists.organism.nameAr')}>
              <Input value={String(d.nameAr)} onChange={(e) => set('nameAr', e.target.value)} />
            </Field>
            <Field label={t('lists.organism.gram')}>
              <Select value={String(d.gram)} onValueChange={(v) => set('gram', v)} options={MICRO_GRAMS.map((g) => ({ value: g, label: t(`gram.${g}`) }))} />
            </Field>
            <Field label={t('lists.organism.group')} hint={t('lists.organism.groupHint')}>
              <Select value={String(d.breakpointGroup)} onValueChange={(v) => set('breakpointGroup', v)} options={groupOptions} />
            </Field>
            <Field label={t('lists.organism.sort')}>
              <Input value={String(d.sortOrder)} onChange={(e) => set('sortOrder', e.target.value)} inputMode="numeric" ltr />
            </Field>
            <div className="flex items-end">
              <Switch checked={!!d.isActive} onCheckedChange={(v) => set('isActive', v)} label={t('lists.organism.active')} />
            </div>
          </>
        ) : (
          <>
            <Field label={t('lists.specimen.nameAr')} required error={fieldError('nameAr')}>
              <Input value={String(d.nameAr)} onChange={(e) => set('nameAr', e.target.value)} />
            </Field>
            <Field label={t('lists.specimen.nameEn')} required error={fieldError('nameEn')}>
              <Input value={String(d.nameEn)} onChange={(e) => set('nameEn', e.target.value)} ltr />
            </Field>
            <Field label={t('lists.specimen.code')} required error={fieldError('code')}>
              <Input value={String(d.code)} onChange={(e) => set('code', e.target.value.toUpperCase())} ltr className="font-mono" />
            </Field>
            <Field label={t('lists.specimen.sort')}>
              <Input value={String(d.sortOrder)} onChange={(e) => set('sortOrder', e.target.value)} inputMode="numeric" ltr />
            </Field>
            <Switch checked={!!d.isActive} onCheckedChange={(v) => set('isActive', v)} label={t('lists.specimen.active')} />
          </>
        )}
      </div>
    </Dialog>
  );
}
