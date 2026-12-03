import {
  Activity,
  AlertCircle,
  BadgeCheck,
  BarChart3,
  ClipboardList,
  Coins,
  Cpu,
  FlaskConical,
  LayoutDashboard,
  Microscope,
  Receipt,
  Send,
  Settings,
  ShieldCheck,
  Syringe,
  TestTubes,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

/** Area colours (see styles/index.css, [data-hue]). */
export type Hue = 'indigo' | 'sky' | 'violet' | 'rose' | 'teal' | 'emerald' | 'amber' | 'slate';

export type NavItem = { to: string; labelKey: string; icon: LucideIcon; perms: string[]; end?: boolean };
/**
 * A sidebar entry. With one item it is a plain link; with several it opens and closes, so the
 * sidebar stays short: seven entries, one area open at a time.
 */
export type NavGroup = { key: string; labelKey: string; icon: LucideIcon; hue: Hue; items: NavItem[] };

/** Everything the settings hub links to: the sidebar shows "Settings" when the user may open any of it. */
export const SETTINGS_PERMS = ['settings.manage', 'catalog.manage', 'pricing.manage', 'doctors.manage', 'users.manage', 'audit.read', 'reports.deliver'];

/** Sidebar navigation. Items show only when the user holds one of `perms`. */
export const NAV: NavGroup[] = [
  {
    key: 'overview',
    labelKey: 'nav.dashboard',
    icon: LayoutDashboard,
    hue: 'indigo',
    items: [{ to: '/dashboard', labelKey: 'nav.dashboard', icon: LayoutDashboard, perms: ['analytics.read'] }],
  },
  {
    key: 'desk',
    labelKey: 'nav.groups.desk',
    icon: UserPlus,
    hue: 'sky',
    items: [
      { to: '/reception', labelKey: 'nav.reception', icon: UserPlus, perms: ['orders.create'] },
      { to: '/patients', labelKey: 'nav.patients', icon: Users, perms: ['patients.read'] },
      { to: '/orders', labelKey: 'nav.orders', icon: ClipboardList, perms: ['orders.read'] },
    ],
  },
  {
    key: 'lab',
    labelKey: 'nav.groups.lab',
    icon: FlaskConical,
    hue: 'violet',
    items: [
      { to: '/collection', labelKey: 'nav.collection', icon: Syringe, perms: ['samples.collect'] },
      { to: '/samples', labelKey: 'nav.samples', icon: TestTubes, perms: ['samples.receive'] },
      { to: '/worklists', labelKey: 'nav.worklists', icon: FlaskConical, perms: ['results.enter'] },
      { to: '/microbiology', labelKey: 'nav.microbiology', icon: Microscope, perms: ['results.enter'] },
      { to: '/validation', labelKey: 'nav.validation', icon: ShieldCheck, perms: ['results.validate'] },
      { to: '/delivery', labelKey: 'nav.delivery', icon: Send, perms: ['reports.deliver'] },
    ],
  },
  {
    key: 'analyzers',
    labelKey: 'nav.groups.analyzers',
    icon: Cpu,
    hue: 'teal',
    items: [
      { to: '/instruments', labelKey: 'nav.instruments', icon: Cpu, perms: ['instruments.read'] },
      { to: '/integration/review', labelKey: 'nav.review', icon: AlertCircle, perms: ['integration.review'] },
      { to: '/qc', labelKey: 'nav.qc', icon: Activity, perms: ['qc.read'] },
    ],
  },
  {
    key: 'finance',
    labelKey: 'nav.groups.finance',
    icon: Wallet,
    hue: 'emerald',
    items: [
      { to: '/finance', labelKey: 'nav.cashier', icon: Wallet, perms: ['finance.cash', 'finance.payment'], end: true },
      { to: '/finance/invoices', labelKey: 'nav.invoices', icon: Receipt, perms: ['finance.read'] },
      { to: '/finance/approvals', labelKey: 'nav.approvals', icon: BadgeCheck, perms: ['finance.approve'] },
      { to: '/finance/expenses', labelKey: 'nav.expenses', icon: Coins, perms: ['finance.expenses'] },
      { to: '/finance/profit', labelKey: 'nav.profit', icon: TrendingUp, perms: ['finance.read'] },
    ],
  },
  {
    key: 'insights',
    labelKey: 'nav.analytics',
    icon: BarChart3,
    hue: 'amber',
    items: [{ to: '/analytics', labelKey: 'nav.analytics', icon: BarChart3, perms: ['analytics.read'] }],
  },
  {
    key: 'settings',
    labelKey: 'nav.groups.settings',
    icon: Settings,
    hue: 'slate',
    items: [{ to: '/settings', labelKey: 'nav.groups.settings', icon: Settings, perms: SETTINGS_PERMS }],
  },
];

/** Which group a path belongs to (settings pages, messages and the audit log open "Settings"). */
export function groupOfPath(pathname: string): string | null {
  if (pathname.startsWith('/settings') || pathname.startsWith('/messages') || pathname.startsWith('/audit')) return 'settings';
  for (const g of NAV) {
    for (const i of g.items) {
      if (pathname === i.to || (!i.end && pathname.startsWith(`${i.to}/`))) return g.key;
    }
  }
  return null;
}

/** Where each role lands after signing in: the first page it can open, in this order. */
export const HOME_ORDER: Array<{ to: string; perms: string[] }> = [
  { to: '/dashboard', perms: ['analytics.read'] },
  { to: '/reception', perms: ['orders.create'] },
  { to: '/worklists', perms: ['results.enter'] },
  { to: '/validation', perms: ['results.validate'] },
  { to: '/finance', perms: ['finance.cash', 'finance.payment'] },
  { to: '/patients', perms: ['patients.read'] },
];
