import { beforeAll, describe, expect, it } from 'vitest';
import { TRACK_CODE } from '@natija/domain';
import { anon, login, type Client } from './helpers';
import { createOrderViaApi } from './bench-fixtures';

type Tracking = {
  accession: string;
  stage: string;
  cancelled: boolean;
  needsSample: boolean;
  readyCount: number;
  expectedAt: string | null;
  patientInitials: string;
  reached: Record<string, string | null>;
  lab: { code: string };
  tests: Array<{ nameEn: string; stage: string; readyAt: string | null; expectedAt: string | null }>;
};

describe('order tracking behind the receipt QR', () => {
  let reception: Client;
  let tech: Client;
  let doctor: Client;
  let manager: Client;

  beforeAll(async () => {
    [reception, tech, doctor, manager] = await Promise.all([
      login('yasmin', 'reception'),
      login('yasmin', 'tech'),
      login('yasmin', 'doctor'),
      login('yasmin', 'manager'),
    ]);
  });

  /** The receipt's tracking code for an order. */
  async function trackCodeOf(orderId: string): Promise<string> {
    const receipt = await reception.get(`/orders/${orderId}/receipt`);
    expect(receipt.statusCode).toBe(200);
    return receipt.json().order.trackCode;
  }

  async function track(code: string): Promise<Tracking> {
    const res = await anon('GET', `/public/track/${encodeURIComponent(code)}`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    return res.json();
  }

  async function release(analyte: string, resultId: string, value: string, orderId: string) {
    expect((await tech.put(`/results/${resultId}`, { value })).statusCode).toBe(200);
    expect((await tech.post('/results/verify', { resultIds: [resultId] })).json().done).toHaveLength(1);
    expect((await doctor.post('/results/validate', { resultIds: [resultId], password: 'Natija@2026' })).statusCode).toBe(200);
    const released = await doctor.post(`/reports/orders/${orderId}/release`, { resultIds: [resultId] });
    expect(released.statusCode, `release ${analyte}`).toBe(200);
  }

  it('prints a tracking QR on the receipt and follows the tests from registration to release', async () => {
    const fx = await createOrderViaApi(reception, { tests: ['GLU', 'TSH'] });
    const receipt = (await reception.get(`/orders/${fx.orderId}/receipt`)).json();
    const code: string = receipt.order.trackCode;
    expect(code).toMatch(TRACK_CODE);
    expect(receipt.trackUrl).toMatch(new RegExp(`^https?://[^/]+/t/${code}$`));

    let t = await track(code);
    expect(t).toMatchObject({ accession: fx.accession, stage: 'registered', cancelled: false, needsSample: false, readyCount: 0 });
    expect(t.lab.code).toBe('yasmin');
    expect(t.patientInitials).toBe('ن. م.');
    expect(t.tests.map((x) => [x.nameEn, x.stage])).toEqual([
      [expect.any(String), 'registered'],
      [expect.any(String), 'registered'],
    ]);
    expect(t.expectedAt).not.toBeNull();
    expect(t.reached.registered).not.toBeNull();
    expect(t.reached.collected).toBeNull();

    // Only progress: no name, no access code, no results.
    const body = JSON.stringify(t);
    for (const secret of ['نور', 'Nour', 'portalCode', fx.portalCode, '"value"', 'phone":"0933']) expect(body).not.toContain(secret);

    // Typed by hand: lower case and dashes are fine.
    const typed = `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`.toLowerCase();
    expect((await track(typed)).accession).toBe(fx.accession);

    expect((await reception.post('/samples/collect', { sampleIds: fx.tubes.map((x) => x.id) })).statusCode).toBe(200);
    t = await track(code);
    expect(t.stage).toBe('collected');
    expect(t.reached.collected).not.toBeNull();

    expect((await tech.post('/samples/receive', { barcodes: fx.tubes.map((x) => x.barcode) })).statusCode).toBe(200);
    t = await track(code);
    expect(t.stage).toBe('in_lab');
    expect(t.reached.in_lab).not.toBeNull();

    // A result waiting for review: that test moves on, the order waits for the slower one.
    expect((await tech.put(`/results/${fx.results.GLU}`, { value: '92' })).statusCode).toBe(200);
    t = await track(code);
    expect(t.stage).toBe('in_lab');
    expect(t.tests.map((x) => x.stage).sort()).toEqual(['in_lab', 'review']);

    expect((await tech.post('/results/verify', { resultIds: [fx.results.GLU] })).json().done).toHaveLength(1);
    expect((await doctor.post('/results/validate', { resultIds: [fx.results.GLU], password: 'Natija@2026' })).statusCode).toBe(200);
    expect((await doctor.post(`/reports/orders/${fx.orderId}/release`, { resultIds: [fx.results.GLU] })).statusCode).toBe(200);
    t = await track(code);
    expect(t).toMatchObject({ stage: 'in_lab', readyCount: 1 });
    const glu = t.tests.find((x) => x.stage === 'ready')!;
    expect(glu.readyAt).not.toBeNull();
    expect(glu.expectedAt).toBeNull();
    expect(t.reached.ready).toBeNull();

    await release('TSH', fx.results.TSH!, '2.1', fx.orderId);
    t = await track(code);
    expect(t).toMatchObject({ stage: 'ready', readyCount: 2, expectedAt: null });
    expect(t.reached.ready).not.toBeNull();
    expect(t.tests.every((x) => x.stage === 'ready')).toBe(true);
  });

  it('answers 404 for unknown and malformed codes', async () => {
    for (const code of ['ABCDEFGHJKMN', 'xyz', '0000-0000-0000', 'A'.repeat(40)]) {
      const res = await anon('GET', `/public/track/${code}`);
      expect(res.statusCode, code).toBe(404);
      expect(res.json().code).toBe('track_not_found');
    }
  });

  it('shows a cancelled order without its tests', async () => {
    const fx = await createOrderViaApi(reception, { tests: ['GLU'] });
    const code = await trackCodeOf(fx.orderId);
    expect((await manager.post(`/orders/${fx.orderId}/cancel`, { reason: 'Patient left' })).statusCode).toBe(200);
    const t = await track(code);
    expect(t).toMatchObject({ cancelled: true, expectedAt: null, tests: [] });
  });

  it('asks the patient for a new sample when a tube is rejected without recollection', async () => {
    const fx = await createOrderViaApi(reception, { tests: ['GLU'] });
    const code = await trackCodeOf(fx.orderId);
    const meta = (await tech.get('/samples/meta')).json();
    const reasonId = meta.rejectionReasons.find((r: { code: string }) => r.code === 'HEMOLYZED').id;
    await reception.post('/samples/collect', { sampleIds: fx.tubes.map((x) => x.id) });
    expect((await tech.post(`/samples/${fx.tubes[0]!.id}/reject`, { reasonId, recollect: false })).statusCode).toBe(200);
    const t = await track(code);
    expect(t).toMatchObject({ needsSample: true, expectedAt: null });
    expect(t.tests[0]!.stage).toBe('recollect');
  });

  it('sends a patient whose report is not ready from the results lookup to the tracking page', async () => {
    const fx = await createOrderViaApi(reception, { tests: ['GLU'] });
    const code = await trackCodeOf(fx.orderId);
    const res = await anon('POST', '/public/report/lookup', { labCode: 'yasmin', accession: fx.accession, code: fx.portalCode });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ code: 'report_not_ready', errors: { track: [code] } });
  });
});
