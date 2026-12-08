import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { PublicLabBranding } from '@natija/contracts';
import { applyLanguage, useBi, useLang } from '@/lib/i18n';
import { Segmented } from '@/components/ui';
import { LabLogo, NatijaMark } from '@/components/layout/LabLogo';

export function LanguageToggle() {
  const lang = useLang();
  return (
    <Segmented
      size="sm"
      value={lang}
      onChange={(v) => applyLanguage(v)}
      options={[
        { value: 'ar', label: 'عربي' },
        { value: 'en', label: 'English' },
      ]}
    />
  );
}

/** Frame of the patients' pages: the lab's logo, name and colour, the language switch and the footer. */
export function PublicShell({ lab, children, wide, title }: { lab?: PublicLabBranding | null; children: ReactNode; wide?: boolean; title?: ReactNode }) {
  const { t } = useTranslation('bench');
  const bi = useBi();
  return (
    <div className="min-h-dvh bg-paper" style={lab ? ({ '--c-brand': lab.brandColor } as CSSProperties) : undefined}>
      <div className="h-1 bg-brand no-print" />
      <header className="no-print mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4">
        <div className="flex min-w-0 items-center gap-3">
          {lab ? <LabLogo svg={lab.logoSvg} name={bi(lab, 'name')} className="size-11" /> : <NatijaMark className="size-9" />}
          <div className="min-w-0">
            <div className="truncate text-[16px] font-semibold text-ink">{lab ? bi(lab, 'name') : (title ?? t('portal.title'))}</div>
            {lab ? <div className="truncate text-[12.5px] text-muted">{bi(lab, 'tagline')}</div> : null}
          </div>
        </div>
        <LanguageToggle />
      </header>
      <main className={wide ? 'mx-auto max-w-5xl px-4 pb-10' : 'mx-auto max-w-md px-4 pb-10'}>{children}</main>
      <footer className="no-print mx-auto flex max-w-5xl items-center justify-center gap-2 px-4 pb-6 text-[12px] text-faint">
        <NatijaMark className="size-4" />
        {t('portal.poweredBy')}
        {lab?.demo ? <span className="font-medium text-warn">· {t('portal.demo')}</span> : null}
      </footer>
    </div>
  );
}
