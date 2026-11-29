import { useQuery } from '@tanstack/react-query';
import type { LicenseCheck, LicenseStatus } from '@natija/contracts';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export const licenseKey = ['license'] as const;

/** The lab's license status; refreshed every few minutes so a lab locks or warns without a reload. */
export function useLicense() {
  const { me } = useAuth();
  return useQuery({
    queryKey: licenseKey,
    queryFn: () => api.get<LicenseStatus>('/license'),
    enabled: !!me,
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: true,
  });
}

export const licenseApi = {
  check: (key: string) => api.post<LicenseCheck>('/license/check', { key }),
  activate: (key: string) => api.post<LicenseStatus>('/license', { key }),
  /** Demo build only: a key made with the public demo key for the signed-in lab. */
  demoKey: (body: { months?: number; perpetual?: boolean }) => api.post<{ key: string }>('/license/demo-key', body),
};

/** How urgent the status is, for colours: ok, warn (ending soon / trial), crit (locked). */
export function licenseTone(s: Pick<LicenseStatus, 'state'>): 'ok' | 'warn' | 'crit' {
  if (s.state === 'active') return 'ok';
  if (s.state === 'expiring' || s.state === 'trial') return 'warn';
  return 'crit';
}
