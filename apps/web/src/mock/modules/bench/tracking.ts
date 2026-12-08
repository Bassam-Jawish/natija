/**
 * Order tracking behind the receipt QR (port of trackOrder in apps/api/src/modules/public): the
 * public page /t/<code> shows how far an order's tests have got, never results.
 *
 * The browser demo keeps its data in the browser that created it, so a phone scanning the QR has
 * none of it. For that case the demo's QR also carries, after "#", a short snapshot of the order
 * at the time the receipt was printed (lab, order number, initials, each test's code and stage).
 * When the code isn't found in this browser, the page shows the snapshot and says so. On a real
 * server the QR holds only the code and the page is always current.
 */
import type { PublicLabBranding, PublicTracking, PublicTrackTestStage } from '@natija/contracts';
import { buildTrackProgress, normalizeTrackCode, TRACK_CODE, trackItemStage, type ItemStatus, type TrackProgress } from '@natija/domain';
import { notFound, now, withContext } from '../../core/context';
import { by, find, rows, type Row } from '../../core/db';
import { getLab, publicUrl } from '../../core/lib';
import { route } from '../../core/router';
import { branding } from './public';
import { anonymous } from './shared';

const trackNotFound = () => notFound('track_not_found', 'No order has this tracking code');

function firstLetter(text: string | null | undefined): string {
  return Array.from(text ?? '')[0] ?? '';
}

function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}

/** Inside the order's lab: its lines with their test and tube. */
function linesOf(orderId: string) {
  return by('orderItems', 'orderId', orderId).map((item) => {
    const test = find('tests', item.testId);
    const tube = item.sampleId ? find('samples', item.sampleId) : undefined;
    return {
      code: test?.code ?? '',
      status: item.status as ItemStatus,
      nameAr: test?.nameAr ?? '',
      nameEn: test?.nameEn ?? '',
      tatMinutes: test?.tatMinutes ?? 1440,
      releasedAt: item.releasedAt ?? null,
      collectedAt: tube?.collectedAt ?? null,
      receivedAt: tube?.receivedAt ?? null,
    };
  });
}

function view(
  lab: PublicLabBranding,
  o: { accession: string; dailyNo: number; createdAt: Date; priority: PublicTracking['priority']; deliveredAt: Date | null },
  initials: string,
  p: TrackProgress,
): PublicTracking {
  return {
    lab,
    accession: o.accession,
    dailyNo: o.dailyNo,
    registeredAt: o.createdAt.toISOString(),
    patientInitials: initials,
    priority: o.priority,
    cancelled: p.cancelled,
    stage: p.stage,
    reached: { registered: iso(p.reached.registered), collected: iso(p.reached.collected), in_lab: iso(p.reached.in_lab), review: iso(p.reached.review), ready: iso(p.reached.ready) },
    expectedAt: iso(p.expectedAt),
    needsSample: p.needsSample,
    readyCount: p.readyCount,
    deliveredAt: iso(o.deliveredAt),
    tests: p.tests.map((t) => ({ nameAr: t.nameAr, nameEn: t.nameEn, stage: t.stage, readyAt: iso(t.readyAt), expectedAt: iso(t.expectedAt) })),
    checkedAt: now().toISOString(),
  };
}

function initialsOf(o: Row<'orders'>): string {
  const p = find('patients', o.patientId);
  return `${firstLetter(p?.firstNameAr)}. ${firstLetter(p?.lastNameAr)}.`;
}

/** Inside the order's lab: the tracking page's answer. */
function trackingOf(o: Row<'orders'>): PublicTracking {
  const lines = linesOf(o.id);
  const progress = buildTrackProgress({ createdAt: o.createdAt, cancelled: o.status === 'cancelled', items: lines });
  return view(branding(getLab(o.labId)), o, initialsOf(o), progress);
}

/* ------------------------------------------------------------------ the QR's snapshot (demo only) */

/** One letter per test stage in the snapshot. */
const STAGE_LETTER: Record<PublicTrackTestStage, string> = { registered: 'r', collected: 'c', in_lab: 'l', review: 'v', ready: 'd', recollect: 'x' };
/** A line status that stands for each stage when the snapshot is read back. */
const STAGE_STATUS: Record<string, ItemStatus> = { r: 'ordered', c: 'collected', l: 'received', v: 'resulted', d: 'released', x: 'rejected' };
const PRIORITY_LETTER = { routine: 'r', urgent: 'u', stat: 's' } as const;

const minutes = (d: Date) => Math.round(d.getTime() / 60_000).toString(36);
const fromMinutes = (s: string) => {
  const n = parseInt(s, 36);
  return Number.isFinite(n) && n > 0 ? new Date(n * 60_000) : null;
};

/**
 * The order as the QR remembers it: "1~lab~accession~dailyNo~registered~taken~priority~cancelled~initials~CODE:stage,…"
 * (times in minutes, base 36). About 120 characters for five tests, so the QR stays easy to scan.
 */
function encodeSnapshot(o: Row<'orders'>): string {
  const lines = linesOf(o.id);
  const tests = lines
    .map((l) => {
      const stage = trackItemStage(l.status);
      return stage ? `${encodeURIComponent(l.code)}:${STAGE_LETTER[stage]}` : null;
    })
    .filter(Boolean)
    .join(',');
  return [
    '1',
    encodeURIComponent(getLab(o.labId).code),
    encodeURIComponent(o.accession),
    o.dailyNo,
    minutes(o.createdAt),
    minutes(now()),
    PRIORITY_LETTER[o.priority] ?? 'r',
    o.status === 'cancelled' ? '1' : '0',
    encodeURIComponent(initialsOf(o)),
    tests,
  ].join('~');
}

/** The tracking page from a snapshot made in another browser, with this browser's catalog for the names. */
function fromSnapshot(snapshot: string): PublicTracking | null {
  try {
    return readSnapshot(snapshot);
  } catch {
    // A damaged snapshot (a badly escaped field): as if there were none.
    return null;
  }
}

function readSnapshot(snapshot: string): PublicTracking | null {
  const parts = snapshot.split('~');
  if (parts[0] !== '1' || parts.length !== 10) return null;
  const [, labCode, accession, dailyNo, registered, taken, priority, cancelled, initials, list] = parts as [string, ...string[]];
  const createdAt = fromMinutes(registered!);
  const takenAt = fromMinutes(taken!);
  const code = decodeURIComponent(labCode!);
  const known = rows('labs').find((l) => l.code === code);
  // A lab made in another browser: its code as its name, and the demo catalog for the test names.
  const lab = known ?? rows('labs')[0];
  if (!createdAt || !takenAt || !lab) return null;
  const brand: PublicLabBranding = known
    ? branding(known)
    : { code, nameAr: code, nameEn: code, taglineAr: null, taglineEn: null, logoSvg: null, brandColor: '#2347B0', phone: null, addressAr: null, addressEn: null, demo: true };
  return withContext(anonymous(lab.id), () => {
    const items = (list ?? '')
      .split(',')
      .filter(Boolean)
      .map((entry) => {
        const [code = '', letter = 'r'] = entry.split(':');
        const testCode = decodeURIComponent(code);
        const test = by('tests', 'code', testCode)[0];
        return {
          status: STAGE_STATUS[letter] ?? 'ordered',
          nameAr: test?.nameAr ?? testCode,
          nameEn: test?.nameEn ?? testCode,
          tatMinutes: test?.tatMinutes ?? 1440,
          releasedAt: null,
          collectedAt: null,
          receivedAt: null,
        };
      });
    const progress = buildTrackProgress({ createdAt, cancelled: cancelled === '1', items });
    const p: PublicTracking['priority'] = priority === 'u' ? 'urgent' : priority === 's' ? 'stat' : 'routine';
    const order = { accession: decodeURIComponent(accession!), dailyNo: Number(dailyNo) || 0, createdAt, priority: p, deliveredAt: null };
    return { ...view(brand, order, decodeURIComponent(initials!), progress), snapshotAt: takenAt.toISOString() };
  });
}

/** The receipt QR: the tracking page, plus the snapshot for a phone that has none of this browser's data. */
export function trackUrl(o: Row<'orders'>): string {
  const base = publicUrl();
  const url = `${base}/t/${o.trackCode}`;
  // Offline file build (hash routes): the address can't carry a second "#", and no phone opens it anyway.
  return base.endsWith('#') ? url : `${url}#d=${encodeSnapshot(o)}`;
}

/* ------------------------------------------------------------------ lookup */

/** /t/<code>: the order in any demo lab of this browser, or else the QR's snapshot. */
export function trackOrder(code: string, snapshot?: string | null): PublicTracking {
  const normalized = normalizeTrackCode(code ?? '');
  if (!TRACK_CODE.test(normalized)) throw trackNotFound();
  for (const lab of rows('labs')) {
    if (lab.status !== 'active') continue;
    const hit = withContext(anonymous(lab.id, 'Patient tracking'), () => {
      const o = by('orders', 'trackCode', normalized)[0];
      return o ? trackingOf(o) : null;
    });
    if (hit) return hit;
  }
  const fromQr = snapshot ? fromSnapshot(snapshot) : null;
  if (fromQr) return fromQr;
  throw trackNotFound();
}

export function registerTracking(): void {
  route('GET', '/public/track/:code', { public: true }, (req) => {
    const s = req.query.s;
    return trackOrder(req.params.code ?? '', typeof s === 'string' ? s : null);
  });
}
