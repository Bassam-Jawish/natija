/**
 * Microbiology lists (organisms, antibiotics with breakpoints, culture specimens) and the culture
 * & sensitivity result. A culture is saved on its "culture" result: the full form goes into
 * results.culture and a one-line summary goes through the results engine like any value, so
 * verification, validation, reports and the audit trail work unchanged.
 */
import { and, asc, eq, inArray, ne, sql } from 'drizzle-orm';
import { microAntibiotics, microOrganisms, microSpecimens, results, type CultureData } from '@natija/db';
import type { BenchResult, CultureResult, MicroLists } from '@natija/contracts';
import { microAntibioticInput, microOrganismInput, microSpecimenInput } from '@natija/contracts';
import type { z } from 'zod';
import { cultureSummary, interpretZone } from '@natija/domain';
import { ctx, db } from '../../db';
import { audit } from '../../lib/audit';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { publish } from '../../lib/events';
import { applyResultValue } from '../../services/results-engine';
import { assertDepartments, loadBenchResults, selectResultRows } from '../results/shared';
import { assertEditable, type Scope } from '../results/service';

type OrganismIn = z.output<typeof microOrganismInput>;
type AntibioticIn = z.output<typeof microAntibioticInput>;
type SpecimenIn = z.output<typeof microSpecimenInput>;

const changed = (kind: string) => publish({ type: 'micro.changed', data: { kind } });

/* ================================================================== lists */

export async function lists(): Promise<MicroLists> {
  const [organisms, antibiotics, specimens, used] = await Promise.all([
    db().select().from(microOrganisms).orderBy(asc(microOrganisms.sortOrder), asc(microOrganisms.name)),
    db().select().from(microAntibiotics).orderBy(asc(microAntibiotics.sortOrder), asc(microAntibiotics.name)),
    db().select().from(microSpecimens).orderBy(asc(microSpecimens.sortOrder), asc(microSpecimens.nameEn)),
    db()
      .select({ id: sql<string>`o->>'organismId'`, n: sql<number>`count(*)::int` })
      .from(sql`${results}, jsonb_array_elements(${results.culture}->'organisms') o`)
      .where(sql`${results.culture} is not null`)
      .groupBy(sql`o->>'organismId'`),
  ]);
  const counts = new Map(used.map((u) => [u.id, Number(u.n)]));
  return {
    organisms: organisms.map((o) => ({
      id: o.id,
      code: o.code,
      name: o.name,
      nameAr: o.nameAr,
      gram: o.gram,
      breakpointGroup: o.breakpointGroup,
      isActive: o.isActive,
      sortOrder: o.sortOrder,
      useCount: counts.get(o.id) ?? 0,
    })),
    antibiotics: antibiotics.map((a) => ({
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
    specimens: specimens.map((s) => ({ id: s.id, code: s.code, nameAr: s.nameAr, nameEn: s.nameEn, isActive: s.isActive, sortOrder: s.sortOrder })),
  };
}

async function assertCodeFree(kind: 'organism' | 'specimen', code: string, exceptId?: string) {
  const table = kind === 'organism' ? microOrganisms : microSpecimens;
  const where = exceptId ? and(eq(table.code, code), ne(table.id, exceptId)) : eq(table.code, code);
  const [hit] = await db().select({ id: table.id }).from(table).where(where).limit(1);
  if (hit) throw badRequest('validation', 'Code already used', { code: ['duplicate'] });
}

async function assertAntibioticFree(code: string, group: string, exceptId?: string) {
  const conds = [eq(microAntibiotics.code, code), eq(microAntibiotics.breakpointGroup, group as AntibioticIn['breakpointGroup'])];
  if (exceptId) conds.push(ne(microAntibiotics.id, exceptId));
  const [hit] = await db().select({ id: microAntibiotics.id }).from(microAntibiotics).where(and(...conds)).limit(1);
  if (hit) throw badRequest('validation', 'This antibiotic already has a row for that group', { breakpointGroup: ['duplicate'] });
}

/* ------------------------------------------------------------------ organisms */

export async function createOrganism(input: OrganismIn) {
  await assertCodeFree('organism', input.code);
  const [row] = await db().insert(microOrganisms).values({ ...input, labId: ctx().labId }).returning();
  await audit({ action: 'micro.organism.created', entityType: 'micro_organism', entityId: row!.id, summary: row!.name, after: input });
  changed('organism');
  return row!;
}

export async function updateOrganism(id: string, input: OrganismIn) {
  const [before] = await db().select().from(microOrganisms).where(eq(microOrganisms.id, id));
  if (!before) throw notFound();
  await assertCodeFree('organism', input.code, id);
  const [row] = await db().update(microOrganisms).set(input).where(eq(microOrganisms.id, id)).returning();
  await audit({ action: 'micro.organism.updated', entityType: 'micro_organism', entityId: id, summary: row!.name, before, after: input });
  changed('organism');
  return row!;
}

export async function deleteOrganism(id: string) {
  const [before] = await db().select().from(microOrganisms).where(eq(microOrganisms.id, id));
  if (!before) throw notFound();
  const [used] = await db()
    .select({ n: sql<number>`count(*)::int` })
    .from(sql`${results}, jsonb_array_elements(${results.culture}->'organisms') o`)
    .where(sql`o->>'organismId' = ${id}`);
  if (Number(used?.n ?? 0) > 0) throw conflict('in_use', 'Reported in cultures: make it inactive instead');
  await db().delete(microOrganisms).where(eq(microOrganisms.id, id));
  await audit({ action: 'micro.organism.deleted', entityType: 'micro_organism', entityId: id, summary: before.name, before });
  changed('organism');
  return { ok: true };
}

/* ------------------------------------------------------------------ antibiotics */

export async function createAntibiotic(input: AntibioticIn) {
  await assertAntibioticFree(input.code, input.breakpointGroup);
  const [row] = await db().insert(microAntibiotics).values({ ...input, labId: ctx().labId }).returning();
  await audit({ action: 'micro.antibiotic.created', entityType: 'micro_antibiotic', entityId: row!.id, summary: `${row!.code} ${row!.name}`, after: input });
  changed('antibiotic');
  return row!;
}

export async function updateAntibiotic(id: string, input: AntibioticIn) {
  const [before] = await db().select().from(microAntibiotics).where(eq(microAntibiotics.id, id));
  if (!before) throw notFound();
  await assertAntibioticFree(input.code, input.breakpointGroup, id);
  const [row] = await db().update(microAntibiotics).set(input).where(eq(microAntibiotics.id, id)).returning();
  await audit({ action: 'micro.antibiotic.updated', entityType: 'micro_antibiotic', entityId: id, summary: `${row!.code} ${row!.name}`, before, after: input });
  changed('antibiotic');
  return row!;
}

/** Saved cultures keep their own copy of names and limits, so a list row can always be removed. */
export async function deleteAntibiotic(id: string) {
  const [before] = await db().select().from(microAntibiotics).where(eq(microAntibiotics.id, id));
  if (!before) throw notFound();
  await db().delete(microAntibiotics).where(eq(microAntibiotics.id, id));
  await audit({ action: 'micro.antibiotic.deleted', entityType: 'micro_antibiotic', entityId: id, summary: `${before.code} ${before.name}`, before });
  changed('antibiotic');
  return { ok: true };
}

/* ------------------------------------------------------------------ specimens */

export async function createSpecimen(input: SpecimenIn) {
  await assertCodeFree('specimen', input.code);
  const [row] = await db().insert(microSpecimens).values({ ...input, labId: ctx().labId }).returning();
  await audit({ action: 'micro.specimen.created', entityType: 'micro_specimen', entityId: row!.id, summary: row!.nameEn, after: input });
  changed('specimen');
  return row!;
}

export async function updateSpecimen(id: string, input: SpecimenIn) {
  const [before] = await db().select().from(microSpecimens).where(eq(microSpecimens.id, id));
  if (!before) throw notFound();
  await assertCodeFree('specimen', input.code, id);
  const [row] = await db().update(microSpecimens).set(input).where(eq(microSpecimens.id, id)).returning();
  await audit({ action: 'micro.specimen.updated', entityType: 'micro_specimen', entityId: id, summary: row!.nameEn, before, after: input });
  changed('specimen');
  return row!;
}

export async function deleteSpecimen(id: string) {
  const [before] = await db().select().from(microSpecimens).where(eq(microSpecimens.id, id));
  if (!before) throw notFound();
  await db().delete(microSpecimens).where(eq(microSpecimens.id, id));
  await audit({ action: 'micro.specimen.deleted', entityType: 'micro_specimen', entityId: id, summary: before.nameEn, before });
  changed('specimen');
  return { ok: true };
}

/* ================================================================== culture result */

/**
 * Tidy a culture before saving: S/I/R follows the zone unless chosen by hand, rows with nothing
 * entered are dropped, and organisms only stay when something grew.
 */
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

export async function saveCulture(resultId: string, input: CultureResult, scope: Scope = {}): Promise<BenchResult> {
  const [row] = await selectResultRows(eq(results.id, resultId), { forUpdate: true });
  if (!row) throw notFound('result_not_found');
  assertDepartments([row.t.departmentId], scope.departmentIds);
  if (row.a.resultType !== 'culture') throw badRequest('not_culture', `${row.a.code} is not a culture`);
  assertEditable(row);
  const data = normalizeCulture(input);
  // Organisms and specimens must be this lab's (ids from another lab never resolve here).
  const organismIds = data.organisms.map((o) => o.organismId).filter((x): x is string => !!x);
  if (organismIds.length) {
    const found = await db().select({ id: microOrganisms.id }).from(microOrganisms).where(inArray(microOrganisms.id, organismIds));
    if (found.length !== new Set(organismIds).size) throw badRequest('validation', 'Unknown organism', { organisms: ['not_found'] });
  }
  if (data.specimenId) {
    const [sp] = await db().select({ id: microSpecimens.id }).from(microSpecimens).where(eq(microSpecimens.id, data.specimenId));
    if (!sp) throw badRequest('validation', 'Unknown specimen', { specimenId: ['not_found'] });
  }
  await db().update(results).set({ culture: data, updatedAt: new Date() }).where(eq(results.id, resultId));
  await applyResultValue({ resultId, value: cultureSummary(data), source: 'manual' });
  const [out] = await loadBenchResults([resultId]);
  return out!;
}
