import type { FastifyInstance } from 'fastify';
import { licenseKeyInput } from '@natija/contracts';
import { parse } from '../../lib/http';
import * as svc from './service';

/**
 * The lab's license. Every signed-in user sees the status (so staff know why work is closed);
 * entering keys needs settings.manage. These routes stay open while the license is locked.
 */
export default async function licenseRoutes(app: FastifyInstance) {
  const manage = { config: { perm: 'settings.manage' as const } };

  app.get('/', async (req) => svc.licenseStatus(req.auth!.labId, req.auth!.permissions.has('settings.manage')));
  app.post('/check', manage, async (req) => svc.checkLicense(req.auth!.labId, parse(licenseKeyInput, req.body).key));
  app.post('/', manage, async (req) => {
    await svc.activateLicense(req.auth!.labId, req.auth!.userId, parse(licenseKeyInput, req.body).key);
    return svc.licenseStatus(req.auth!.labId, true);
  });
}
