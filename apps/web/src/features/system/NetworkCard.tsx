import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Cable, Copy, Info, Router, ShieldAlert, Wifi, Zap } from 'lucide-react';
import type { SystemNetwork } from '@natija/contracts';
import { api } from '@/lib/api';
import { copyToClipboard } from '@/lib/lan';
import { MOCK } from '@/lib/mode';
import { cn } from '@/lib/utils';
import { Button, Card, QrCode, Skeleton, toast } from '@/components/ui';

export function useNetwork() {
  return useQuery({ queryKey: ['system', 'network'], queryFn: () => api.get<SystemNetwork>('/system/network'), staleTime: 60_000 });
}

/**
 * The address(es) staff type on every PC, laptop and tablet in the lab, with a QR code for phones.
 * On a lab server these are its private network addresses (wired first), e.g. http://192.168.1.100.
 */
export function NetworkCard({ compact }: { compact?: boolean }) {
  const { t } = useTranslation('system');
  const query = useNetwork();
  const net = query.data;
  const main = net?.addresses[0];
  const copy = async (url: string) => {
    if (await copyToClipboard(url)) toast.success(t('network.copied'));
  };

  return (
    <Card title={t('network.title')} description={t('network.description')} padded={false}>
      {!net ? (
        <div className="p-4">
          <Skeleton className="h-24" />
        </div>
      ) : (
        <div className={cn('flex flex-col gap-4 p-4', !compact && 'lg:flex-row')}>
          <div className="min-w-0 flex-1">
            {net.addresses.length ? (
              <ul className="flex flex-col gap-2">
                {net.addresses.map((a) => (
                  <li key={a.url} className="flex items-center gap-3 rounded-xl border border-line bg-sunken/50 p-2.5">
                    <span className={cn('nt-hue grid size-9 shrink-0 place-items-center rounded-xl')} data-hue={a.kind === 'wired' ? 'teal' : 'sky'}>
                      {a.kind === 'wired' ? <Cable className="size-4" /> : <Wifi className="size-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-mono text-[15px] font-semibold text-ink" dir="ltr">
                        {a.url}
                      </div>
                      <div className="truncate text-[12px] text-muted">
                        {a.kind === 'wired' ? t('network.wired') : t('network.wifi')} · {a.adapter}
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => void copy(a.url)}>
                      <Copy />
                      {t('network.copy')}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-start gap-2 rounded-xl bg-sunken p-3 text-[13px] text-muted">
                <Info className="mt-0.5 size-4 shrink-0" />
                {MOCK ? t('network.demo') : net.listensOnNetwork ? t('network.demo') : t('network.notListening')}
              </p>
            )}
            {!compact ? (
              <div className="mt-4">
                <div className="mb-2 text-[12.5px] font-semibold text-ink-2">{t('network.tips.title')}</div>
                <ul className="grid gap-2 text-[12.5px] text-muted sm:grid-cols-2">
                  {(
                    [
                      ['fixedIp', Router],
                      ['cable', Cable],
                      ['ups', Zap],
                      ['guest', ShieldAlert],
                    ] as const
                  ).map(([k, Icon]) => (
                    <li key={k} className="flex items-start gap-2">
                      <Icon className="mt-0.5 size-3.5 shrink-0 text-faint" />
                      {t(`network.tips.${k}`)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
          {main ? (
            <div className="flex shrink-0 flex-col items-center gap-2 rounded-xl border border-line p-3 text-center">
              <QrCode value={main.url} size={112} className="rounded-md bg-white p-1.5" />
              <p className="max-w-[160px] text-[11.5px] text-muted">{t('network.qr')}</p>
            </div>
          ) : null}
        </div>
      )}
    </Card>
  );
}
