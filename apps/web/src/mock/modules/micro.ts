/**
 * Microbiology (port of apps/api/src/modules/micro): organisms, antibiotics with breakpoints,
 * culture specimens, and the culture & sensitivity form saved on a "culture" result.
 */
import { microAntibioticInput, microOrganismInput, microSpecimenInput, cultureDataSchema } from '@natija/contracts';
import type { BenchResult, CultureResult, MicroLists } from '@natija/contracts';
import { cultureSummary, interpretZone } from '@natija/domain';
import type { CultureData } from '@natija/db/schema';
import { badRequest, conflict, notFound, now } from '../core/context';
import { find, insert, remove, rows, update } from '../core/db';
import { audit, parse, publish } from '../core/lib';
import { route } from '../core/router';
import { assertEditable, type Scope } from './bench/results';
import { assertDepartments, loadBenchResults, resultRowsByIds } from './bench/shared';
import { applyResultValue } from './shared/results-engine';

const changed = (kind: string) => publish({ type: 'micro.changed', data: { kind } });
const bySort = <T extends { sortOrder: number }>(a: T, b: T, name: (x: T) => string) => a.sortOrder - b.sortOrder || name(a).localeCompare(name(b));

export function lists(): MicroLists {
  const used = new Map<string, number>();
  for (const r of rows('results')) {
    for (const o of r.culture?.organisms ?? []) if (o.organismId) used.set(o.organismId, (used.get(o.organismId) ?? 0) + 1);
  }
  return {
    organisms: [...rows('microOrganisms')]
      .sort((a, b) => bySort(a, b, (x) => x.name))
      .map((o) => ({ id: o.id, code: o.code, name: o.name, nameAr: o.nameAr, gram: o.gram, breakpointGroup: o.breakpointGroup, isActive: o.isActive, sortOrder: o.sortOrder, useCount: used.get(o.id) ?? 0 })),
    antibiotics: [...rows('microAntibiotics')]
      .sort((a, b) => bySort(a, b, (x) => x.name))
      .map((a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        nameAr: a.nameAr,
        drugClass: a.drugClass,
        tradeNames: a.tradeNames,
        diskContent: a.diskContent,
        breakpointGroup: a.breakpointGroup,
        resistantMax: a.resistantMax,
        susceptibleMin: a.susceptibleMin,
        urineOnly: a.urineOnly,
        standard: a.standard,
        isActive: a.isActive,
        sortOrder: a.sortOrder,
      })),
    specimens: [...rows('microSpecimens')]
      .sort((a, b) => bySort(a, b, (x) => x.nameEn))
      .map((s) => ({ id: s.id, code: s.code, nameAr: s.nameAr, nameEn: s.nameEn, isActive: s.isActive, sortOrder: s.sortOrder })),
  };
}

function duplicate(field: string): never {
  throw badRequest('validation', 'Already used', { [field]: ['duplicate'] });
}

/* ------------------------------------------------------------------ organisms, antibiotics, specimens */

function saveOrganism(id: string | null, body: unknown) {
  const input = parse(microOrganismInput, body);
  if (rows('microOrganisms').some((o) => o.code.toLowerCase() === input.code.toLowerCase() && o.id !== id)) duplicate('code');
  if (!id) {
    const row = insert('microOrganisms', { ...input });
    audit({ action: 'micro.organism.created', entityType: 'micro_organism', entityId: row.id, summary: row.name, after: input });
    changed('organism');
    return row;
  }
  const row = find('microOrganisms', id);
  if (!row) throw notFound();
  const before = { ...row };
  update('microOrganisms', row, input);
  audit({ action: 'micro.organism.updated', entityType: 'micro_organism', entityId: id, summary: row.name, before, after: input });
  changed('organism');
  return row;
}

function deleteOrganism(id: string) {
  const row = find('microOrganisms', id);
  if (!row) throw notFound();
  if (rows('results').some((r) => r.culture?.organisms.some((o) => o.organismId === id))) throw conflict('in_use', 'Reported in cultures: make it inactive instead');
  remove('microOrganisms', (x) => x.id === id);
  audit({ action: 'micro.organism.deleted', entityType: 'micro_organism', entityId: id, summary: row.name, before: row });
  changed('organism');
  return { ok: true };
}

function saveAntibiotic(id: string | null, body: unknown) {
  const input = parse(microAntibioticInput, body);
  if (rows('microAntibiotics').some((a) => a.code.toLowerCase() === input.code.toLowerCase() && a.breakpointGroup === input.breakpointGroup && a.id !== id)) {
    duplicate('breakpointGroup');
  }
  if (!id) {
    const row = insert('microAntibiotics', { ...input });
    audit({ action: 'micro.antibiotic.created', entityType: 'micro_antibiotic', entityId: row.id, summary: `${row.code} ${row.name}`, after: input });
    changed('antibiotic');
    return row;
  }
  const row = find('microAntibiotics', id);
  if (!row) throw notFound();
  const before = { ...row };
  update('microAntibiotics', row, input);
  audit({ action: 'micro.antibiotic.updated', entityType: 'micro_antibiotic', entityId: id, summary: `${row.code} ${row.name}`, before, after: input });
  changed('antibiotic');
  return row;
}

function deleteAntibiotic(id: string) {
  const row = find('microAntibiotics', id);
  if (!row) throw notFound();
  remove('microAntibiotics', (x) => x.id === id);
  audit({ action: 'micro.antibiotic.deleted', entityType: 'micro_antibiotic', entityId: id, summary: `${row.code} ${row.name}`, before: row });
  changed('antibiotic');
  return { ok: true };
}

function saveSpecimen(id: string | null, body: unknown) {
  const input = parse(microSpecimenInput, body);
  if (rows('microSpecimens').some((s) => s.code.toLowerCase() === input.code.toLowerCase() && s.id !== id)) duplicate('code');
  if (!id) {
    const row = insert('microSpecimens', { ...input });
    audit({ action: 'micro.specimen.created', entityType: 'micro_specimen', entityId: row.id, summary: row.nameEn, after: input });
    changed('specimen');
    return row;
  }
  const row = find('microSpecimens', id);
  if (!row) throw notFound();
  const before = { ...row };
  update('microSpecimens', row, input);
  audit({ action: 'micro.specimen.updated', entityType: 'micro_specimen', entityId: id, summary: row.nameEn, before, after: input });
  changed('specimen');
  return row;
}

function deleteSpecimen(id: string) {
  const row = find('microSpecimens', id);
  if (!row) throw notFound();
  remove('microSpecimens', (x) => x.id === id);
  audit({ action: 'micro.specimen.deleted', entityType: 'micro_specimen', entityId: id, summary: row.nameEn, before: row });
  changed('specimen');
  return { ok: true };
}

/* ------------------------------------------------------------------ culture result */

export function normalizeCulture(input: CultureResult): CultureData {
  const growth = input.outcome === 'growth';
  return {
    specimenId: input.specimenId,
    specimen: input.specimen,
    outcome: input.outcome,
    incubation: input.incubation,
    organisms: growth
      ? input.organisms.map((o) => ({
          key: o.key,
          organismId: o.organismId,
          name: o.name,
          group: o.group,
          colonyCount: o.colonyCount,
          note: o.note,
          sensitivities: o.sensitivities
            .map((s) => ({ ...s, result: s.manual ? s.result : (interpretZone(s.zone, s.resistantMax, s.susceptibleMin) ?? s.result) }))
            .filter((s) => s.zone !== null || s.result !== null || s.mic),
        }))
      : [],
    remarks: input.remarks,
    printRemarks: input.printRemarks,
    printTradeNames: input.printTradeNames,
    // Only kept when something was written.
    directExam: input.directExam && Object.values(input.directExam).some((v) => v) ? input.directExam : null,
    printDirectExam: input.printDirectExam ?? true,
  };
}

export function saveCulture(resultId: string, input: CultureResult, scope: Scope = {}): BenchResult {
  const [row] = resultRowsByIds([resultId]);
  if (!row) throw notFound('result_not_found');
  assertDepartments([row.t.departmentId], scope.departmentIds);
  if (row.a.resultType !== 'culture') throw badRequest('not_culture', `${row.a.code} is not a culture`);
  assertEditable(row);
  const data = normalizeCulture(input);
  for (const o of data.organisms) if (o.organismId && !find('microOrganisms', o.organismId)) throw badRequest('validation', 'Unknown organism', { organisms: ['not_found'] });
  if (data.specimenId && !find('microSpecimens', data.specimenId)) throw badRequest('validation', 'Unknown specimen', { specimenId: ['not_found'] });
  update('results', row.r, { culture: data, updatedAt: now() });
  applyResultValue({ resultId, value: cultureSummary(data), source: 'manual' });
  return loadBenchResults([resultId])[0]!;
}

export function registerMicro(): void {
  const manage = { perm: 'catalog.manage' };
  route('GET', '/micro/lists', () => lists());
  route('POST', '/micro/organisms', manage, (req) => saveOrganism(null, req.body));
  route('PUT', '/micro/organisms/:id', manage, (req) => saveOrganism(req.params.id!, req.body));
  route('DELETE', '/micro/organisms/:id', manage, (req) => deleteOrganism(req.params.id!));
  route('POST', '/micro/antibiotics', manage, (req) => saveAntibiotic(null, req.body));
  route('PUT', '/micro/antibiotics/:id', manage, (req) => saveAntibiotic(req.params.id!, req.body));
  route('DELETE', '/micro/antibiotics/:id', manage, (req) => deleteAntibiotic(req.params.id!));
  route('POST', '/micro/specimens', manage, (req) => saveSpecimen(null, req.body));
  route('PUT', '/micro/specimens/:id', manage, (req) => saveSpecimen(req.params.id!, req.body));
  route('DELETE', '/micro/specimens/:id', manage, (req) => deleteSpecimen(req.params.id!));
  route('PUT', '/results/:id/culture', { perm: 'results.enter' }, (req) =>
    saveCulture(req.params.id!, parse(cultureDataSchema, req.body), { departmentIds: req.auth!.user.departmentIds }),
  );
}
