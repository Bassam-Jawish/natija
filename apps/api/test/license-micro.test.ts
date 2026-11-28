import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { labs } from '@natija/db';
import { appDb } from '../src/db';
import { invalidateLab } from '../src/lib/lab';
import { invalidateLicense } from '../src/modules/license/service';
import { createTestOrder, labIdOf } from './bench-fixtures';
import { login, type Client } from './helpers';

/** Move a lab's creation date (the trial starts there) and forget cached status. */
async function setLabAge(labId: string, daysAgo: number) {
  await appDb
    .update(labs)
    .set({ createdAt: new Date(Date.now() - daysAgo * 86_400_000), licenseSeenOn: null })
    .where(eq(labs.id, labId));
  invalidateLab(labId);
  invalidateLicense(labId);
}

describe('license: trial, lock and keys', () => {
  let owner: Client;
  let reception: Client;
  let labId: string;

  beforeAll(async () => {
    labId = await labIdOf('orontes');
    [owner, reception] = await Promise.all([login('orontes', 'owner'), login('orontes', 'reception')]);
  });

  afterAll(async () => {
    await setLabAge(labId, 0);
  });

  it('a new lab runs a 14-day trial and every user can see the status', async () => {
    await setLabAge(labId, 0);
    const res = await reception.get('/license');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ state: 'trial', locked: false, labCode: 'orontes', canManage: false, history: [] });
    expect((await owner.get('/license')).json().canManage).toBe(true);
    expect((await reception.get('/patients')).statusCode).toBe(200);
  });

  it('after the trial, work stops with 402 while signing in and the license stay open', async () => {
    await setLabAge(labId, 30);
    const status = (await reception.get('/license')).json();
    expect(status).toMatchObject({ state: 'missing', locked: true });
    const blocked = await reception.get('/patients');
    expect(blocked.statusCode).toBe(402);
    expect(blocked.json().code).toBe('license_locked');
    expect((await reception.get('/auth/me')).statusCode).toBe(200);
    expect((await reception.get('/system/network')).statusCode).toBe(200);
  });

  it('refuses keys that are not real Natija keys, and staff cannot enter keys', async () => {
    const bad = await owner.post('/license/check', { key: 'NTJ1.not-a-real.key-at-all-not-real-at-all' });
    expect(bad.statusCode).toBe(200);
    expect(bad.json()).toMatchObject({ ok: false });
    const forged = await owner.post('/license', { key: `NTJ1.${Buffer.from(JSON.stringify({ v: 1, id: 'X', lab: 'orontes', plan: 'perpetual', issued: 'x', starts: '2026-01-01', ends: null })).toString('base64url')}.${'A'.repeat(86)}` });
    expect(forged.statusCode).toBe(400);
    expect(forged.json().code).toBe('license_signature');
    expect((await reception.post('/license/check', { key: 'x'.repeat(40) })).statusCode).toBe(403);
  });

  it('the server clock set back before a day it already saw locks the lab', async () => {
    await setLabAge(labId, 0);
    await appDb.update(labs).set({ licenseSeenOn: '2099-01-01' }).where(eq(labs.id, labId));
    invalidateLab(labId);
    invalidateLicense(labId);
    expect((await reception.get('/license')).json()).toMatchObject({ state: 'clock_behind', locked: true });
    expect((await reception.get('/orders')).statusCode).toBe(402);
  });
});

describe('microbiology: lists and the culture form', () => {
  let tech: Client;
  let owner: Client;

  beforeAll(async () => {
    [tech, owner] = await Promise.all([login('yasmin', 'tech'), login('yasmin', 'owner')]);
  });

  it('every lab starts with antibiotics, bacteria and specimens', async () => {
    const res = await tech.get('/micro/lists');
    expect(res.statusCode).toBe(200);
    const lists = res.json();
    expect(lists.antibiotics.length).toBeGreaterThan(50);
    expect(lists.organisms.find((o: { code: string }) => o.code === 'ECOLI')).toMatchObject({ name: 'Escherichia coli', breakpointGroup: 'enterobacterales' });
    expect(lists.specimens.find((s: { code: string }) => s.code === 'URINE_MS')).toBeTruthy();
    const amc = lists.antibiotics.find((a: { code: string; breakpointGroup: string }) => a.code === 'AMC' && a.breakpointGroup === 'all');
    expect(amc).toMatchObject({ resistantMax: 13, susceptibleMin: 18 });
  });

  it('only catalog managers change the lists, and limits must be in order', async () => {
    const body = { code: 'TST', name: 'Testomycin', breakpointGroup: 'all', resistantMax: 14, susceptibleMin: 19 };
    expect((await tech.post('/micro/antibiotics', body)).statusCode).toBe(403);
    const created = await owner.post('/micro/antibiotics', body);
    expect(created.statusCode).toBe(200);
    const wrong = await owner.put(`/micro/antibiotics/${created.json().id}`, { ...body, resistantMax: 20, susceptibleMin: 19 });
    expect(wrong.statusCode).toBe(400);
    expect((await owner.del(`/micro/antibiotics/${created.json().id}`)).statusCode).toBe(200);
  });

  it('saves a culture: zones read as S/I/R, a one-line summary, and an abnormal flag', async () => {
    const fx = await createTestOrder('yasmin', { tests: ['UCULT'], sex: 'female', birthDate: '1985-03-03' });
    const resultId = fx.results.CULTURE!;
    expect(resultId).toBeTruthy();
    const lists = (await tech.get('/micro/lists')).json();
    const ecoli = lists.organisms.find((o: { code: string }) => o.code === 'ECOLI');
    const urine = lists.specimens.find((s: { code: string }) => s.code === 'URINE_MS');
    const row = (code: string) => lists.antibiotics.find((a: { code: string; breakpointGroup: string }) => a.code === code && a.breakpointGroup === 'all');
    const sens = (code: string, zone: number) => {
      const a = row(code);
      return { antibioticId: a.id, code, name: a.name, tradeNames: a.tradeNames, zone, mic: null, resistantMax: a.resistantMax, susceptibleMin: a.susceptibleMin, result: null, manual: false };
    };
    const res = await tech.put(`/results/${resultId}/culture`, {
      specimenId: urine.id,
      specimen: urine.nameEn,
      outcome: 'growth',
      incubation: '24 hours',
      organisms: [{ key: 'o1', organismId: ecoli.id, name: ecoli.name, group: 'enterobacterales', colonyCount: '> 10^5 CFU/mL', note: null, sensitivities: [sens('AMP', 10), sens('AMC', 16), sens('CRO', 26)] }],
      remarks: 'ESBL screen negative',
      printRemarks: true,
      printTradeNames: true,
    });
    expect(res.statusCode).toBe(200);
    const result = res.json();
    expect(result.status).toBe('resulted');
    expect(result.value).toBe('Growth of Escherichia coli (> 10^5 CFU/mL)');
    expect(result.flag).toBe('A');
    expect(result.culture.organisms[0].sensitivities.map((s: { code: string; result: string }) => `${s.code}:${s.result}`)).toEqual(['AMP:R', 'AMC:I', 'CRO:S']);
  });

  it('refuses a culture form on a result that is not a culture', async () => {
    const fx = await createTestOrder('yasmin', { tests: ['GLU'] });
    const res = await tech.put(`/results/${fx.results.GLU}/culture`, { outcome: 'no_growth' });
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('not_culture');
  });
});
