import { useEffect, useMemo, useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { groupOfPath, NAV, type NavGroup } from '@/app/nav';
import { useAuth } from '@/lib/auth';
import { useBi } from '@/lib/i18n';
import { cn, safeStorage } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger, Tooltip } from '@/components/ui';
import { LicenseChip } from '@/features/license/components';
import { LabLogo, NatijaMark } from './LabLogo';
import { HueTile } from './PageIcon';

const OPEN_KEY = 'natija.sidebar.open';

/**
 * Seven entries, each in its own colour. Areas with several pages open and close; only one is
 * open at a time (the one of the current page, unless the user opens another), so the list stays
 * short. Collapsed, each area is an icon whose pages open in a small menu.
 */
export function Sidebar({ collapsed, onToggle, onNavigate }: { collapsed: boolean; onToggle?: () => void; onNavigate?: () => void }) {
  const { t } = useTranslation();
  const { me, can } = useAuth();
  const bi = useBi();
  const { pathname } = useLocation();
  const groups = useMemo(() => NAV.map((g) => ({ ...g, items: g.items.filter((i) => can(...i.perms)) })).filter((g) => g.items.length), [can]);
  const current = groupOfPath(pathname);
  const [open, setOpen] = useState<string | null>(() => current ?? safeStorage().get(OPEN_KEY));
  // Moving to a page in another area opens that area.
  useEffect(() => {
    if (current) setOpen(current);
  }, [current]);
  if (!me) return null;
  const labName = bi(me.lab, 'name');
  const toggle = (key: string) => {
    const next = open === key ? null : key;
    setOpen(next);
    safeStorage().set(OPEN_KEY, next ?? '');
  };

  return (
    <aside className={cn('flex h-full shrink-0 flex-col border-e border-line bg-surface transition-[width] duration-300 ease-[cubic-bezier(.2,.7,.2,1)]', collapsed ? 'w-[76px]' : 'w-[264px]')}>
      {/* Lab identity on the lab's own brand colour. */}
      <div className="p-2.5">
        <div
          className={cn('relative flex items-center gap-3 overflow-hidden rounded-2xl p-2.5 text-white shadow-lift', collapsed && 'justify-center p-2')}
          style={{ backgroundImage: 'linear-gradient(135deg, var(--c-brand), color-mix(in oklab, var(--c-brand) 55%, #8b5cf6))' }}
        >
          <span className="pointer-events-none absolute -end-6 -top-8 size-24 animate-float rounded-full bg-white/15 blur-xl" />
          <LabLogo svg={me.lab.logoSvg} name={labName} className="relative ring-2 ring-white/30" />
          {!collapsed ? (
            <div className="relative min-w-0">
              <div className="truncate text-[13.5px] leading-tight font-semibold">{labName}</div>
              <div className="truncate text-[11.5px] text-white/75">{bi(me.lab, 'tagline') || me.lab.code}</div>
            </div>
          ) : null}
        </div>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3" aria-label={t('topbar.menu')}>
        <ul className="flex flex-col gap-1">
          {groups.map((g) => (
            <li key={g.key}>
              {g.items.length === 1 ? (
                <SingleLink group={g} collapsed={collapsed} onNavigate={onNavigate} />
              ) : collapsed ? (
                <Flyout group={g} active={current === g.key} onNavigate={onNavigate} />
              ) : (
                <Section group={g} open={open === g.key} active={current === g.key} onToggle={() => toggle(g.key)} onNavigate={onNavigate} />
              )}
            </li>
          ))}
        </ul>
      </nav>

      <div className={cn('flex items-center gap-2 border-t border-line p-2.5', collapsed ? 'flex-col' : 'justify-between')}>
        {!collapsed ? (
          <span className="flex min-w-0 items-center gap-2 ps-1 text-[12px] text-muted">
            <NatijaMark className="size-5 shrink-0" />
            <span className="font-semibold text-ink-2">Natija</span>
          </span>
        ) : null}
        <LicenseChip collapsed={collapsed} />
        {onToggle ? (
          <button type="button" onClick={onToggle} className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunken hover:text-ink" aria-label={t('topbar.toggleSidebar')}>
            {collapsed ? <PanelLeftOpen className="size-4 rtl:rotate-180" /> : <PanelLeftClose className="size-4 rtl:rotate-180" />}
          </button>
        ) : null}
      </div>
    </aside>
  );
}

/** A one-page area (Dashboard, Reports, Settings): a plain link with its colour tile. */
function SingleLink({ group, collapsed, onNavigate }: { group: NavGroup; collapsed: boolean; onNavigate?: () => void }) {
  const { t } = useTranslation();
  const item = group.items[0]!;
  const link = (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      data-hue={group.hue}
      className={({ isActive }) =>
        cn(
          'group flex h-11 items-center gap-3 rounded-xl px-1.5 text-[13.5px] font-medium transition-colors',
          collapsed && 'justify-center px-0',
          isActive ? 'nt-hue-soft' : 'text-ink-2 hover:bg-sunken hover:text-ink',
        )
      }
    >
      <HueTile icon={group.icon} hue={group.hue} size="sm" className="transition-transform duration-300 group-hover:scale-110" />
      {!collapsed ? <span className="truncate">{t(group.labelKey)}</span> : null}
    </NavLink>
  );
  return collapsed ? (
    <Tooltip content={t(group.labelKey)} side="right">
      {link}
    </Tooltip>
  ) : (
    link
  );
}

/** An area with several pages: a header that opens and closes, then the pages under it. */
function Section({ group, open, active, onToggle, onNavigate }: { group: NavGroup; open: boolean; active: boolean; onToggle: () => void; onNavigate?: () => void }) {
  const { t } = useTranslation();
  return (
    <div data-hue={group.hue}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={cn(
          'group flex h-11 w-full items-center gap-3 rounded-xl px-1.5 text-start text-[13.5px] font-medium transition-colors',
          active && !open ? 'nt-hue-soft' : 'text-ink-2 hover:bg-sunken hover:text-ink',
        )}
      >
        <HueTile icon={group.icon} hue={group.hue} size="sm" className="transition-transform duration-300 group-hover:scale-110" />
        <span className="min-w-0 flex-1 truncate">{t(group.labelKey)}</span>
        <ChevronDown className={cn('me-1.5 size-4 shrink-0 text-faint transition-transform duration-300', open && 'rotate-180')} />
      </button>
      {/* Height animates through the grid-rows trick (0fr → 1fr). */}
      <div className={cn('grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(.2,.7,.2,1)]', open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')}>
        <ul className="relative ms-[22px] flex min-h-0 flex-col gap-0.5 overflow-hidden border-s border-line ps-2.5" inert={!open}>
          {group.items.map((item) => (
            <li key={item.to} className={cn(open && 'py-px first:pt-1.5 last:pb-1.5')}>
              <NavLink
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'relative flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors',
                    isActive ? 'nt-hue-soft font-semibold' : 'text-muted hover:bg-sunken hover:text-ink',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive ? <span className="nt-hue-bar absolute -start-[11.5px] top-1.5 bottom-1.5 w-[3px] rounded-full" /> : null}
                    <item.icon className="size-4 shrink-0" />
                    <span className="truncate">{t(item.labelKey)}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Collapsed sidebar: the area icon opens its pages in a small menu beside it. */
function Flyout({ group, active, onNavigate }: { group: NavGroup; active: boolean; onNavigate?: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-hue={group.hue}
          aria-label={t(group.labelKey)}
          className={cn('group flex h-11 w-full items-center justify-center rounded-xl transition-colors', active ? 'nt-hue-soft' : 'hover:bg-sunken')}
        >
          <HueTile icon={group.icon} hue={group.hue} size="sm" className="transition-transform duration-300 group-hover:scale-110" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" side="inline-end" className="w-56 p-1.5">
        <div data-hue={group.hue} className="nt-hue-text px-2.5 pt-1.5 pb-1 text-[12px] font-semibold">
          {t(group.labelKey)}
        </div>
        {group.items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            data-hue={group.hue}
            onClick={() => {
              setOpen(false);
              onNavigate?.();
            }}
            className={({ isActive }) => cn('flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-medium', isActive ? 'nt-hue-soft' : 'text-ink-2 hover:bg-sunken')}
          >
            <item.icon className="size-4" />
            {t(item.labelKey)}
          </NavLink>
        ))}
      </PopoverContent>
    </Popover>
  );
}
