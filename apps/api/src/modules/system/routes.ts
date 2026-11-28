import { hostname, networkInterfaces } from 'node:os';
import type { FastifyInstance } from 'fastify';
import type { SystemNetwork } from '@natija/contracts';
import { config } from '../../config';

/** Private IPv4 ranges a lab network uses (10/8, 172.16/12, 192.168/16). */
function isPrivate(ip: string): boolean {
  if (ip.startsWith('10.') || ip.startsWith('192.168.')) return true;
  const m = /^172\.(\d+)\./.exec(ip);
  return !!m && Number(m[1]) >= 16 && Number(m[1]) <= 31;
}

/**
 * The addresses other devices in the lab use to open Natija: every private IPv4 address of this
 * PC with the port the server listens on. Wired adapters are listed before Wi-Fi ones.
 */
export function lanAddresses(): SystemNetwork['addresses'] {
  const out: SystemNetwork['addresses'] = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal || !isPrivate(a.address)) continue;
      const wifi = /wi-?fi|wlan|wireless/i.test(name);
      const port = config.port === 80 ? '' : `:${config.port}`;
      out.push({ adapter: name, address: a.address, url: `http://${a.address}${port}`, kind: wifi ? 'wifi' : 'wired' });
    }
  }
  return out.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'wired' ? -1 : 1));
}

/** Facts about the server itself, for the "connect devices" card in settings. */
export default async function systemRoutes(app: FastifyInstance) {
  app.get('/network', { config: { tenant: false } }, async (): Promise<SystemNetwork> => {
    const listening = config.host === '0.0.0.0' || config.host === '::';
    return {
      hostname: hostname(),
      port: config.port,
      https: config.https,
      labServer: config.labServer,
      listensOnNetwork: listening,
      publicUrl: config.publicUrl,
      addresses: listening ? lanAddresses() : [],
    };
  });
}
