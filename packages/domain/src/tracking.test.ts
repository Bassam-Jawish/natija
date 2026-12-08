import { describe, expect, it } from 'vitest';
import { buildTrackProgress, newTrackCode, normalizeTrackCode, TRACK_CODE, trackCode, trackItemStage, trackOrderStage, type TrackInputItem } from './index';

const at = (hhmm: string) => new Date(`2026-12-08T${hhmm}:00Z`);
const item = (p: Partial<TrackInputItem>): TrackInputItem => ({
  status: 'ordered',
  nameAr: 'سكر الدم',
  nameEn: 'Glucose',
  tatMinutes: 120,
  releasedAt: null,
  collectedAt: null,
  receivedAt: null,
  ...p,
});

describe('tracking codes', () => {
  it('makes 12 unambiguous characters from random bytes', () => {
    expect(trackCode(new Uint8Array(12))).toBe('222222222222');
    expect(trackCode(Uint8Array.from([0, 1, 31, 32, 255, 8, 9, 10, 11, 12, 13, 14]))).toBe('23Z2ZABCDEFG');
    expect(() => trackCode(new Uint8Array(4))).toThrow();
  });

  it('draws new codes from the secure random source', () => {
    const codes = new Set(Array.from({ length: 200 }, () => newTrackCode()));
    expect(codes.size).toBe(200);
    for (const c of codes) expect(c).toMatch(TRACK_CODE);
  });

  it('reads codes typed in any case and with spaces', () => {
    expect(normalizeTrackCode(' abcd efgh-2345 ')).toBe('ABCDEFGH2345');
  });
});

describe('tracking stages', () => {
  it('maps every line status to what the patient sees', () => {
    expect(trackItemStage('ordered')).toBe('registered');
    expect(trackItemStage('collected')).toBe('collected');
    expect(trackItemStage('received')).toBe('in_lab');
    expect(trackItemStage('in_analysis')).toBe('in_lab');
    expect(trackItemStage('resulted')).toBe('review');
    expect(trackItemStage('verified')).toBe('review');
    expect(trackItemStage('validated')).toBe('review');
    expect(trackItemStage('released')).toBe('ready');
    expect(trackItemStage('rejected')).toBe('recollect');
    expect(trackItemStage('cancelled')).toBeNull();
  });

  it('puts the order at its least advanced test', () => {
    expect(trackOrderStage(['ready', 'review', 'in_lab'])).toBe('in_lab');
    expect(trackOrderStage(['ready', 'ready'])).toBe('ready');
    expect(trackOrderStage(['ready', 'recollect'])).toBe('registered');
    expect(trackOrderStage([])).toBe('registered');
  });
});

describe('buildTrackProgress', () => {
  it('waits for the sample, expecting each test its turnaround after registration', () => {
    const p = buildTrackProgress({ createdAt: at('08:00'), cancelled: false, items: [item({}), item({ nameEn: 'TSH', tatMinutes: 240 })] });
    expect(p.stage).toBe('registered');
    expect(p.cancelled).toBe(false);
    expect(p.reached).toEqual({ registered: at('08:00'), collected: null, in_lab: null, review: null, ready: null });
    expect(p.tests.map((t) => t.expectedAt)).toEqual([at('10:00'), at('12:00')]);
    expect(p.expectedAt).toEqual(at('12:00'));
    expect(p.readyCount).toBe(0);
  });

  it('counts from the time the sample was taken and records when each stage was reached', () => {
    const p = buildTrackProgress({
      createdAt: at('08:00'),
      cancelled: false,
      items: [
        item({ status: 'released', collectedAt: at('08:30'), receivedAt: at('08:40'), releasedAt: at('10:15') }),
        item({ status: 'verified', nameEn: 'TSH', tatMinutes: 240, collectedAt: at('08:35'), receivedAt: at('08:45') }),
      ],
    });
    expect(p.stage).toBe('review');
    expect(p.reached.collected).toEqual(at('08:35'));
    expect(p.reached.in_lab).toEqual(at('08:45'));
    expect(p.reached.ready).toBeNull();
    expect(p.tests[0]).toMatchObject({ stage: 'ready', readyAt: at('10:15'), expectedAt: null });
    expect(p.tests[1]).toMatchObject({ stage: 'review', readyAt: null, expectedAt: at('12:35') });
    expect(p.expectedAt).toEqual(at('12:35'));
    expect(p.readyCount).toBe(1);
  });

  it('is ready when every test is released', () => {
    const p = buildTrackProgress({
      createdAt: at('08:00'),
      cancelled: false,
      items: [item({ status: 'released', collectedAt: at('08:10'), receivedAt: at('08:20'), releasedAt: at('09:00') }), item({ status: 'cancelled' })],
    });
    expect(p.stage).toBe('ready');
    expect(p.reached.ready).toEqual(at('09:00'));
    expect(p.expectedAt).toBeNull();
    expect(p.tests).toHaveLength(1);
  });

  it('asks for a new sample when one was rejected, without a time to expect', () => {
    const p = buildTrackProgress({ createdAt: at('08:00'), cancelled: false, items: [item({ status: 'rejected', collectedAt: at('08:10') }), item({ status: 'received', collectedAt: at('08:10') })] });
    expect(p.needsSample).toBe(true);
    expect(p.stage).toBe('registered');
    expect(p.expectedAt).toBeNull();
    expect(p.tests[0]!.stage).toBe('recollect');
  });

  it('shows a cancelled order without its tests', () => {
    expect(buildTrackProgress({ createdAt: at('08:00'), cancelled: true, items: [item({})] })).toMatchObject({ cancelled: true, tests: [], expectedAt: null });
    expect(buildTrackProgress({ createdAt: at('08:00'), cancelled: false, items: [item({ status: 'cancelled' })] }).cancelled).toBe(true);
  });
});
