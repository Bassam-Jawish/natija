/**
 * The patient's view of an order's progress, behind the QR code on the receipt: each test's stage
 * in words a patient understands, the stage of the whole order, and when the tests should be
 * ready. The tracking code is the secret in the QR; it shows progress only, never results.
 */
import type { ItemStatus } from './status';

/** Unambiguous to read (no 0/O or 1/I/L), as for the report verify codes. */
const TRACK_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const TRACK_CODE_LENGTH = 12;
export const TRACK_CODE = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$/;

/** A tracking code from random bytes: 12 characters of 32, 60 random bits. */
export function trackCode(randomBytes: Uint8Array): string {
  if (randomBytes.length < TRACK_CODE_LENGTH) throw new Error('trackCode needs 12 random bytes');
  let out = '';
  for (let i = 0; i < TRACK_CODE_LENGTH; i++) out += TRACK_ALPHABET[randomBytes[i]! % TRACK_ALPHABET.length];
  return out;
}

/** A new tracking code from the platform's secure random source (browser or Node). */
export function newTrackCode(): string {
  const bytes = new Uint8Array(TRACK_CODE_LENGTH);
  globalThis.crypto.getRandomValues(bytes);
  return trackCode(bytes);
}

/** "abcd efgh 2345" → "ABCDEFGH2345": codes are typed or scanned in any case, with spaces. */
export function normalizeTrackCode(code: string): string {
  return code.replace(/[\s-]/g, '').toUpperCase();
}

/** The steps a patient sees, in order. */
export const TRACK_STAGES = ['registered', 'collected', 'in_lab', 'review', 'ready'] as const;
export type TrackStage = (typeof TRACK_STAGES)[number];
/** A test's stage, or "recollect" when its sample was rejected and must be taken again. */
export type TrackItemStage = TrackStage | 'recollect';

const RANK: Record<TrackItemStage, number> = { recollect: 0, registered: 0, collected: 1, in_lab: 2, review: 3, ready: 4 };

/** The stage a patient sees for an order line; null for a cancelled line (not shown). */
export function trackItemStage(status: ItemStatus): TrackItemStage | null {
  switch (status) {
    case 'cancelled':
      return null;
    case 'rejected':
      return 'recollect';
    case 'ordered':
      return 'registered';
    case 'collected':
      return 'collected';
    case 'received':
    case 'in_analysis':
      return 'in_lab';
    case 'resulted':
    case 'verified':
    case 'validated':
      return 'review';
    case 'released':
      return 'ready';
  }
}

/** The order's stage: that of its least advanced test (a sample to take again counts as not taken). */
export function trackOrderStage(stages: TrackItemStage[]): TrackStage {
  if (!stages.length) return 'registered';
  const min = Math.min(...stages.map((s) => RANK[s]));
  return TRACK_STAGES[min]!;
}

export type TrackInputItem = {
  status: ItemStatus;
  nameAr: string;
  nameEn: string;
  /** The test's turnaround target. */
  tatMinutes: number;
  releasedAt: Date | null;
  /** The line's tube, when it has one. */
  collectedAt: Date | null;
  receivedAt: Date | null;
};

export type TrackInput = { createdAt: Date; cancelled: boolean; items: TrackInputItem[] };

export type TrackTest = { nameAr: string; nameEn: string; stage: TrackItemStage; readyAt: Date | null; expectedAt: Date | null };

export type TrackProgress = {
  /** The order or every one of its tests is cancelled. */
  cancelled: boolean;
  stage: TrackStage;
  /** When every test had reached each stage (null: not yet, or the time isn't recorded). */
  reached: Record<TrackStage, Date | null>;
  /** When the last unfinished test should be ready; null when all are ready or a sample must be taken again. */
  expectedAt: Date | null;
  /** A sample was rejected: the patient should come back or call the lab. */
  needsSample: boolean;
  readyCount: number;
  tests: TrackTest[];
};

function latest(dates: Array<Date | null>): Date | null {
  let out: Date | null = null;
  for (const d of dates) if (d && (!out || d.getTime() > out.getTime())) out = d;
  return out;
}

/**
 * Progress of an order for its tracking page. A test should be ready its turnaround target after
 * its sample was taken (or after registration, while the sample is still to be taken).
 */
export function buildTrackProgress(input: TrackInput): TrackProgress {
  const active = input.items
    .map((item) => ({ item, stage: trackItemStage(item.status) }))
    .filter((x): x is { item: TrackInputItem; stage: TrackItemStage } => x.stage !== null);
  const cancelled = input.cancelled || !active.length;
  const stage = trackOrderStage(active.map((x) => x.stage));
  const rank = RANK[stage];

  const tests: TrackTest[] = active.map(({ item, stage: s }) => {
    const start = item.collectedAt && item.collectedAt.getTime() > input.createdAt.getTime() ? item.collectedAt : input.createdAt;
    const open = s !== 'ready' && s !== 'recollect';
    return {
      nameAr: item.nameAr,
      nameEn: item.nameEn,
      stage: s,
      readyAt: s === 'ready' ? item.releasedAt : null,
      expectedAt: open ? new Date(start.getTime() + Math.max(0, item.tatMinutes) * 60_000) : null,
    };
  });
  const needsSample = tests.some((t) => t.stage === 'recollect');
  const items = active.map((x) => x.item);

  return {
    cancelled,
    stage,
    reached: {
      registered: input.createdAt,
      collected: rank >= RANK.collected ? latest(items.map((i) => i.collectedAt)) : null,
      in_lab: rank >= RANK.in_lab ? latest(items.map((i) => i.receivedAt)) : null,
      review: null,
      ready: rank >= RANK.ready ? latest(items.map((i) => i.releasedAt)) : null,
    },
    expectedAt: cancelled || needsSample ? null : latest(tests.map((t) => t.expectedAt)),
    needsSample: !cancelled && needsSample,
    readyCount: tests.filter((t) => t.stage === 'ready').length,
    tests: cancelled ? [] : tests,
  };
}
