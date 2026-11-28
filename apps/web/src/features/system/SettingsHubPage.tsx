import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  BookOpen,
  Building2,
  ChevronRight,
  Cpu,
  KeyRound,
  MessageSquare,
  Microscope,
  MonitorSmartphone,
  Ruler,
  ScrollText,
  Settings,
  Stethoscope,
  Tags,
  UserCog,
  type LucideIcon,
} from 'lucide-react';
import type { Hue } from '@/app/nav';
import { useAuth } from '@/lib/auth';
import { PageHeader } from '@/components/ui';
import { PageIcon } from '@/components/layout/PageIcon';
import { LicenseChip } from '@/features/license/components';

type Tile = { key: string; to: string; icon: LucideIcon; hue: Hue; perms: string[] | null };

/** Settings in four groups of tiles instead of a long sidebar list. Each tile shows only to users who may open it. */
const SECTIONS: Array<{ key: string; tiles: Tile[] }> = [
  {
    key: 'lab',
    tiles: [
      { key: 'profile', to: '/settings/lab', icon: Building2, hue: 'indigo', perms: ['settings.manage'] },
      { key: 'license', to: '/settings/license', icon: KeyRound, hue: 'amber', perms: null },
      { key: 'network', to: '/settings/network', icon: MonitorSmartphone, hue: 'teal', perms: ['settings.manage'] },
      { key: 'agents', to: '/instruments/agents', icon: Cpu, hue: 'sky', perms: ['instruments.manage'] },
    ],
  },
  {
    key: 'tests',
    tiles: [
      { key: 'catalog', to: '/settings/catalog', icon: BookOpen, hue: 'violet', perms: ['catalog.manage'] },
      { key: 'ranges', to: '/settings/ranges', icon: Ruler, hue: 'sky', perms: ['catalog.manage'] },
      { key: 'micro', to: '/settings/microbiology', icon: Microscope, hue: 'rose', perms: ['catalog.manage'] },
    ],
  },
  {
    key: 'people',
    tiles: [
      { key: 'staff', to: '/settings/staff', icon: UserCog, hue: 'indigo', perms: ['users.manage'] },
      { key: 'doctors', to: '/settings/doctors', icon: Stethoscope, hue: 'teal', perms: ['doctors.manage'] },
      { key: 'pricing', to: '/settings/pricing', icon: Tags, hue: 'emerald', perms: ['pricing.manage'] },
    ],
  },
  {
    key: 'records',
    tiles: [
      { key: 'messages', to: '/messages', icon: MessageSquare, hue: 'sky', perms: ['settings.manage', 'reports.deliver'] },
      { key: 'audit', to: '/audit', icon: ScrollText, hue: 'slate', perms: ['audit.read'] },
    ],
  },
];

export default function SettingsHubPage() {
  const { t } = useTranslation('system');
  const { can } = useAuth();
  const sections = SECTIONS.map((s) => ({ ...s, tiles: s.tiles.filter((x) => !x.perms || can(...x.perms)) })).filter((s) => s.tiles.length);
  return (
    <div>
      <PageHeader title={t('hub.title')} description={t('hub.description')} icon={<PageIcon icon={Settings} hue="slate" />} actions={<LicenseChip />} />
      <div className="flex flex-col gap-7">
        {sections.map((s) => (
          <section key={s.key}>
            <h2 className="mb-3 text-[12px] font-semibold tracking-wider text-faint uppercase">{t(`hub.sections.${s.key}`)}</h2>
            <div className="nt-stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {s.tiles.map((tile) => (
                <Link
                  key={tile.key}
                  to={tile.to}
                  data-hue={tile.hue}
                  className="nt-lift group relative flex items-center gap-3.5 overflow-hidden rounded-[var(--radius-card)] border border-line bg-surface p-4 shadow-card"
                >
                  <span className="nt-hue pointer-events-none absolute -end-12 -bottom-12 size-32 rounded-full opacity-[0.06] transition-transform duration-500 group-hover:scale-125" />
                  <PageIcon icon={tile.icon} hue={tile.hue} className="transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-105" />
                  <div className="relative min-w-0 flex-1">
                    <div className="text-[14.5px] font-semibold text-ink">{t(`hub.tiles.${tile.key}.title`)}</div>
                    <div className="mt-0.5 line-clamp-2 text-[12.5px] text-muted">{t(`hub.tiles.${tile.key}.description`)}</div>
                  </div>
                  <ChevronRight className="relative size-4 shrink-0 text-faint transition-transform duration-300 group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1" />
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
