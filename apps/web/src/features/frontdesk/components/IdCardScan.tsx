import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScanLine } from 'lucide-react';
import { PATIENT_CONDITIONS, type PatientCondition } from '@natija/contracts';
import { parseIdCard, type IdCardFields } from '@natija/domain';
import { useFormat } from '@/lib/format';
import { useDebounced } from '@/lib/hooks';
import { cn } from '@/lib/utils';
import { Badge, Button, Checkbox, Dialog, Textarea } from '@/components/ui';

const FIELD_ORDER: Array<keyof IdCardFields> = ['nationalId', 'firstNameAr', 'fatherNameAr', 'motherNameAr', 'lastNameAr', 'firstNameEn', 'lastNameEn', 'birthDate', 'birthPlace', 'sex', 'address'];

/**
 * Reads the barcode of a national ID card (or a passport's machine-readable lines) with the
 * USB or Bluetooth scanner the reception already has: the scanner types into the box like a
 * keyboard, so it works on the lab network without a camera. The fields read are shown before
 * they fill the form.
 */
export function IdCardScanDialog({ open, onOpenChange, onApply }: { open: boolean; onOpenChange: (v: boolean) => void; onApply: (fields: IdCardFields) => void }) {
  const { t } = useTranslation('frontdesk');
  const f = useFormat();
  const [raw, setRaw] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!open) return;
    setRaw('');
    const id = setTimeout(() => box.current?.focus(), 60);
    return () => clearTimeout(id);
  }, [open]);
  // Scanners type fast; read once they pause.
  const settled = useDebounced(raw, 300);
  const read = useMemo(() => parseIdCard(settled), [settled]);
  const entries = FIELD_ORDER.filter((k) => read.fields[k]).map((k) => [k, read.fields[k]!] as const);
  const label = (k: keyof IdCardFields) =>
    k === 'sex' ? t('common:common.sex') : k === 'birthPlace' ? t('idCard.birthPlace') : k === 'address' ? t('idCard.address') : t(`patient.${k}`);
  const value = (k: keyof IdCardFields, v: string) => (k === 'sex' ? t(`common:common.${v}`) : k === 'birthDate' ? f.date(v) : v);
  const apply = () => {
    onApply(read.fields);
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={
        <span className="flex items-center gap-2">
          <span className="nt-hue grid size-7 place-items-center rounded-lg" data-hue="sky">
            <ScanLine className="size-4" />
          </span>
          {t('idCard.title')}
        </span>
      }
      description={t('idCard.hint')}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t('common:actions.cancel')}
          </Button>
          <Button variant="primary" disabled={!entries.length} onClick={apply}>
            {t('idCard.apply')}
          </Button>
        </>
      }
    >
      <Textarea
        ref={box}
        rows={4}
        dir="auto"
        value={raw}
        className="font-mono text-[12.5px]"
        placeholder={t('idCard.placeholder')}
        onChange={(e) => setRaw(e.target.value)}
        onKeyDown={(e) => {
          // Some scanners separate fields with Tab: keep it in the box instead of moving focus.
          if (e.key === 'Tab') {
            e.preventDefault();
            const el = e.currentTarget;
            const at = el.selectionStart ?? raw.length;
            setRaw(`${raw.slice(0, at)}\t${raw.slice(el.selectionEnd ?? at)}`);
          }
        }}
      />
      {settled.trim() ? (
        entries.length ? (
          <div className="mt-4 animate-pop-in">
            <div className="mb-2 flex items-center gap-2">
              <span className="text-[12.5px] font-medium text-ink-2">{t('idCard.found')}</span>
              <Badge tone="info">{t(`idCard.format.${read.format}`)}</Badge>
            </div>
            <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 rounded-xl border border-line bg-sunken/40 p-3 text-[13px] sm:grid-cols-2">
              {entries.map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted">{label(k)}</dt>
                  <dd className="font-medium text-ink" dir="auto">
                    {value(k, v)}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ) : (
          <p className="mt-3 rounded-lg bg-warn-soft px-3 py-2 text-[12.5px] text-warn">{t('idCard.nothing')}</p>
        )
      ) : null}
    </Dialog>
  );
}

/** Tick boxes for the common conditions, beside the medical history. */
export function ConditionPicker({ value, onChange, sex }: { value: string[]; onChange: (v: string[]) => void; sex: string }) {
  const { t } = useTranslation('frontdesk');
  const shown = PATIENT_CONDITIONS.filter((c) => c !== 'pregnancy' || sex !== 'male');
  const toggle = (c: PatientCondition, on: boolean) => onChange(on ? [...new Set([...value, c])] : value.filter((x) => x !== c));
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-[12.5px] font-medium text-ink-2">{t('patient.conditions.title')}</legend>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-line p-3 sm:grid-cols-3">
        {shown.map((c) => (
          <Checkbox key={c} checked={value.includes(c)} onCheckedChange={(on) => toggle(c, on)} label={t(`patient.conditions.items.${c}`)} />
        ))}
      </div>
    </fieldset>
  );
}

/** The ticked conditions as small chips (reception, patient page, bench). */
export function ConditionChips({ conditions, className }: { conditions: readonly string[] | null | undefined; className?: string }) {
  const { t } = useTranslation('frontdesk');
  if (!conditions?.length) return null;
  return (
    <span className={cn('flex flex-wrap gap-1', className)}>
      {conditions.map((c) => (
        <Badge key={c} tone={c === 'anticoagulant' || c === 'pregnancy' ? 'warn' : 'neutral'}>
          {t(`patient.conditions.items.${c}`, { defaultValue: c })}
        </Badge>
      ))}
    </span>
  );
}
