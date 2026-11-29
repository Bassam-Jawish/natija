import type { LucideIcon } from 'lucide-react';
import type { Hue } from '@/app/nav';
import { cn } from '@/lib/utils';

/** The coloured tile shown beside a page title (one colour per area of the app). */
export function PageIcon({ icon: Icon, hue, className }: { icon: LucideIcon; hue: Hue; className?: string }) {
  return (
    <span className={cn('nt-hue grid size-11 shrink-0 place-items-center rounded-2xl shadow-lift', className)} data-hue={hue}>
      <Icon className="size-5" strokeWidth={2.2} />
    </span>
  );
}

/** Small version for cards, list rows and the sidebar. */
export function HueTile({ icon: Icon, hue, className, size = 'md' }: { icon: LucideIcon; hue: Hue; className?: string; size?: 'sm' | 'md' }) {
  return (
    <span className={cn('nt-hue grid shrink-0 place-items-center', size === 'sm' ? 'size-7 rounded-lg' : 'size-9 rounded-xl', className)} data-hue={hue}>
      <Icon className={size === 'sm' ? 'size-[15px]' : 'size-[18px]'} strokeWidth={2.2} />
    </span>
  );
}
