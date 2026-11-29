import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bug, Eye } from 'lucide-react';
import type { BenchResult } from '@natija/contracts';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui';
import { CultureDialog } from './CultureDialog';

/**
 * A culture in a result table: the one-line summary and a button that opens the full culture &
 * sensitivity form (read-only once validated).
 */
export function CultureCell({ result, editable }: { result: BenchResult; editable: boolean }) {
  const { t } = useTranslation('micro');
  const [open, setOpen] = useState(false);
  const growth = result.culture?.outcome === 'growth';
  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className={cn('min-w-0 truncate text-[13px]', result.value ? (growth ? 'font-medium text-crit' : 'text-ink') : 'text-faint')} title={result.value ?? undefined}>
        {result.value ?? t('outcome.pending')}
      </span>
      <Button size="sm" variant={editable && !result.culture ? 'primary' : 'secondary'} onClick={() => setOpen(true)} className="shrink-0">
        {editable ? <Bug /> : <Eye />}
        {editable ? t('page.open') : t('common:actions.view')}
      </Button>
      {open ? <CultureDialog result={result} open onOpenChange={setOpen} /> : null}
    </div>
  );
}
