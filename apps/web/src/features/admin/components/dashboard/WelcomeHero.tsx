import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { FlaskConical, Microscope, ShieldCheck, UserPlus, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { useFormat } from '@/lib/format';
import { useBi, useLang } from '@/lib/i18n';

const ACTIONS: Array<{ to: string; icon: LucideIcon; labelKey: string; perms: string[] }> = [
  { to: '/reception', icon: UserPlus, labelKey: 'nav.reception', perms: ['orders.create'] },
  { to: '/worklists', icon: FlaskConical, labelKey: 'nav.worklists', perms: ['results.enter'] },
  { to: '/microbiology', icon: Microscope, labelKey: 'nav.microbiology', perms: ['results.enter'] },
  { to: '/validation', icon: ShieldCheck, labelKey: 'nav.validation', perms: ['results.validate'] },
];

/** Greeting band at the top of the dashboard: the time of day, today's date and one-click shortcuts. */
export function WelcomeHero() {
  const { t } = useTranslation();
  const { me, can } = useAuth();
  const bi = useBi();
  const lang = useLang();
  const f = useFormat();
  if (!me) return null;
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: f.timeZone }).format(new Date()));
  const greeting = hour < 12 ? t('greeting.morning') : hour < 17 ? t('greeting.afternoon') : t('greeting.evening');
  const firstName = bi(me.user, 'fullName').split(' ')[0];
  const today = new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SY-u-nu-latn' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: f.timeZone }).format(new Date());
  const actions = ACTIONS.filter((a) => can(...a.perms));

  return (
    <section
      className="relative mb-5 animate-gradient overflow-hidden rounded-[calc(var(--radius-card)+4px)] p-5 text-white shadow-lift sm:p-6"
      style={{ backgroundImage: 'linear-gradient(120deg, var(--c-hue-indigo), var(--c-hue-violet-2), var(--c-hue-sky-2), var(--c-hue-indigo))', backgroundSize: '300% 300%' }}
    >
      <span className="pointer-events-none absolute -end-10 -top-16 size-56 animate-float rounded-full bg-white/15 blur-2xl" />
      <span className="pointer-events-none absolute -bottom-20 start-1/3 size-64 animate-float rounded-full bg-white/10 blur-3xl [animation-delay:-5s]" />
      <div className="relative flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[13px] text-white/80">{today}</p>
          <h2 className="mt-1 text-[24px] leading-tight font-semibold tracking-tight">
            {greeting}
            {lang === 'ar' ? '، ' : ', '}
            {firstName} 👋
          </h2>
          <p className="mt-1 text-[13.5px] text-white/85">{bi(me.lab, 'name')}</p>
        </div>
        {actions.length ? (
          <div className="flex flex-wrap gap-2">
            {actions.map((a) => (
              <Link
                key={a.to}
                to={a.to}
                className="group inline-flex items-center gap-2 rounded-xl border border-white/25 bg-white/15 px-3.5 py-2 text-[13px] font-medium backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:bg-white/25"
              >
                <a.icon className="size-4 transition-transform group-hover:scale-110" />
                {t(a.labelKey)}
              </Link>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  );
}
