import type { FastifyInstance } from 'fastify';
import { adminIdParam, microAntibioticInput, microOrganismInput, microSpecimenInput } from '@natija/contracts';
import { parse } from '../../lib/http';
import * as svc from './service';

/**
 * Microbiology lists: organisms (bacteria), antibiotics with breakpoints, culture specimens.
 * Any signed-in user can read them (the culture form needs them); changes need catalog.manage.
 * The culture result itself is saved through PUT /results/:id/culture.
 */
export default async function microRoutes(app: FastifyInstance) {
  const manage = { config: { perm: 'catalog.manage' as const } };
  const id = (req: { params: unknown }) => parse(adminIdParam, req.params).id;

  app.get('/lists', async () => svc.lists());

  app.post('/organisms', manage, async (req) => svc.createOrganism(parse(microOrganismInput, req.body)));
  app.put('/organisms/:id', manage, async (req) => svc.updateOrganism(id(req), parse(microOrganismInput, req.body)));
  app.delete('/organisms/:id', manage, async (req) => svc.deleteOrganism(id(req)));

  app.post('/antibiotics', manage, async (req) => svc.createAntibiotic(parse(microAntibioticInput, req.body)));
  app.put('/antibiotics/:id', manage, async (req) => svc.updateAntibiotic(id(req), parse(microAntibioticInput, req.body)));
  app.delete('/antibiotics/:id', manage, async (req) => svc.deleteAntibiotic(id(req)));

  app.post('/specimens', manage, async (req) => svc.createSpecimen(parse(microSpecimenInput, req.body)));
  app.put('/specimens/:id', manage, async (req) => svc.updateSpecimen(id(req), parse(microSpecimenInput, req.body)));
  app.delete('/specimens/:id', manage, async (req) => svc.deleteSpecimen(id(req)));
}
