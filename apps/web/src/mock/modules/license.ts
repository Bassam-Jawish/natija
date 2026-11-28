/**
 * License (port of apps/api/src/modules/license) for the in-browser demo. Keys are checked with
 * WebCrypto (Ed25519). The demo also trusts a second, public demo key pair, so each demo lab can
 * show a status (Yasmin: perpetual, Orontes: ending soon, Citadel: ended and locked) and the
 * license page can make a demo key on the spot. A real server never trusts the demo key.
 */
import { licenseKeyInput } from '@natija/contracts';
import type { LicenseCheck, LicenseKeyInfo, LicenseStatus, SystemNetwork } from '@natija/contracts';
import {
  addDays,
  assembleLicenseKey,
  base64urlDecode,
  dayInZone,
  encodeLicensePayload,
  evaluateLicense,
  LICENSE_PUBLIC_KEY,
  LICENSE_WARN_DAYS,
  licenseMatchesLab,
  licenseSigningInput,
  normalizeLicenseKey,
  readLicenseKey,
  type LicenseEvaluation,
  type LicensePayload,
} from '@natija/domain';
import { AppError, badRequest, ctx, now, withContext } from '../core/context';
import { find, insert, rows, update, type Row } from '../core/db';
import { audit, getLab, parse } from '../core/lib';
import { route, setGuard } from '../core/router';

/** Demo signing pair: public on purpose, trusted only by this in-browser demo. */
const DEMO_PUBLIC_KEY = 'n_KX5czrjLnaqaRhLze_RtjgpNz2WnFzHyft6SnaMSc';
const DEMO_PRIVATE_PKCS8 = 'MC4CAQAwBQYDK2VwBCIEIBoyonGLZZ7bWE2NIqDITz5ZWvEWG52OSHiqev2G50y2';

const keyCache = new Map<string, Promise<CryptoKey>>();
function publicKey(raw: string): Promise<CryptoKey> {
  let k = keyCache.get(raw);
  if (!k) {
    k = crypto.subtle.importKey('raw', base64urlDecode(raw)! as BufferSource, { name: 'Ed25519' }, false, ['verify']);
    keyCache.set(raw, k);
  }
  return k;
}

type Verified = { ok: true; payload: LicensePayload; key: string; demo: boolean } | { ok: false; error: 'format' | 'version' | 'payload' | 'signature'; payload: LicensePayload | null };

async function verifyKey(raw: string): Promise<Verified> {
  const key = normalizeLicenseKey(raw);
  const read = readLicenseKey(key);
  if (!read.ok) return { ok: false, error: read.error, payload: null };
  const { payload, signed, signature } = read.parts;
  for (const [pub, demo] of [[LICENSE_PUBLIC_KEY, false], [DEMO_PUBLIC_KEY, true]] as const) {
    try {
      if (await crypto.subtle.verify({ name: 'Ed25519' }, await publicKey(pub), signature as BufferSource, signed as BufferSource)) return { ok: true, payload, key, demo };
    } catch {
      /* this browser has no Ed25519, or a bad key: try the next */
    }
  }
  return { ok: false, error: 'signature', payload };
}

async function signDemo(payload: LicensePayload): Promise<string> {
  const der = base64urlDecode(DEMO_PRIVATE_PKCS8)!;
  const key = await crypto.subtle.importKey('pkcs8', der as BufferSource, { name: 'Ed25519' }, false, ['sign']);
  const encoded = encodeLicensePayload(payload);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, key, licenseSigningInput(encoded) as BufferSource));
  return assembleLicenseKey(encoded, sig);
}

/* ------------------------------------------------------------------ status */

function todayFor(lab: Row<'labs'>): string {
  return dayInZone(now(), lab.timezone);
}

/** Keys were checked when entered; the demo store is the browser's own, so rows are trusted here. */
function evaluateCurrent(): { e: LicenseEvaluation; lab: Row<'labs'>; today: string; keys: Array<Row<'labLicenses'>> } {
  const lab = getLab();
  const today = todayFor(lab);
  const keys = [...rows('labLicenses')].sort((a, b) => +new Date(b.activatedAt) - +new Date(a.activatedAt));
  const e = evaluateLicense({
    keys: keys.map((k) => ({ licenseId: k.licenseId, plan: k.plan, startsOn: k.startsOn, endsOn: k.endsOn })),
    today,
    trialStartedOn: dayInZone(new Date(lab.createdAt), lab.timezone),
    lastSeenOn: lab.licenseSeenOn,
  });
  if (e.state !== 'clock_behind' && (!lab.licenseSeenOn || lab.licenseSeenOn < today)) update('labs', lab, { licenseSeenOn: today });
  return { e, lab, today, keys };
}

function rowInfo(r: Row<'labLicenses'>): LicenseKeyInfo {
  return { licenseId: r.licenseId, plan: r.plan, startsOn: r.startsOn, endsOn: r.endsOn, labName: r.labName, note: r.note, issuedAt: r.issuedAt ? new Date(r.issuedAt).toISOString() : null };
}

function payloadInfo(p: LicensePayload): LicenseKeyInfo & { labCode: string } {
  return { licenseId: p.id, plan: p.plan, startsOn: p.starts, endsOn: p.ends, labName: p.name ?? null, note: p.note ?? null, issuedAt: p.issued ?? null, labCode: p.lab };
}

export function licenseStatus(canManage: boolean): LicenseStatus {
  const { e, lab, today, keys } = evaluateCurrent();
  const byId = new Map(keys.map((k) => [k.licenseId, k]));
  const describe = (k: { licenseId: string } | null) => (k && byId.get(k.licenseId) ? rowInfo(byId.get(k.licenseId)!) : null);
  return {
    state: e.state,
    locked: e.locked,
    labCode: lab.code,
    today,
    current: describe(e.current),
    next: describe(e.next),
    endsOn: e.endsOn,
    daysLeft: e.daysLeft,
    totalDays: e.totalDays,
    trialEndsOn: e.trialEndsOn,
    warnDays: LICENSE_WARN_DAYS,
    canManage,
    history: canManage
      ? keys.map((k) => ({ ...rowInfo(k), activatedAt: new Date(k.activatedAt).toISOString(), activatedBy: k.activatedBy ? (find('users', k.activatedBy)?.fullNameEn ?? null) : null }))
      : [],
    demo: true,
  };
}

async function checkKey(raw: string): Promise<LicenseCheck> {
  const lab = getLab();
  const v = await verifyKey(raw);
  const key = v.payload ? payloadInfo(v.payload) : null;
  if (!v.ok) return { ok: false, error: v.error, key };
  if (!licenseMatchesLab(v.payload, lab.code)) return { ok: false, error: 'other_lab', key };
  if (rows('labLicenses').some((r) => r.licenseId === v.payload.id)) return { ok: false, error: 'already_active', key };
  if (v.payload.ends !== null && v.payload.ends < todayFor(lab)) return { ok: false, error: 'ended', key };
  return { ok: true, key: key! };
}

async function activate(raw: string): Promise<LicenseStatus> {
  const check = await checkKey(raw);
  if (!check.ok && check.error !== 'already_active') throw badRequest(`license_${check.error}`);
  if (check.ok) {
    const v = await verifyKey(raw);
    if (!v.ok) throw badRequest('license_signature');
    const p = v.payload;
    insert('labLicenses', {
      licenseId: p.id,
      key: v.key,
      plan: p.plan,
      startsOn: p.starts,
      endsOn: p.ends,
      issuedAt: Number.isNaN(Date.parse(p.issued)) ? null : new Date(p.issued),
      labName: p.name ?? null,
      note: p.note ?? null,
      activatedBy: ctx().userId,
      activatedAt: now(),
    });
    audit({
      action: 'license.activated',
      entityType: 'license',
      summary: `${p.id} · ${p.plan === 'perpetual' ? `perpetual from ${p.starts}` : `${p.starts} → ${p.ends}`}`,
      after: { licenseId: p.id, plan: p.plan, startsOn: p.starts, endsOn: p.ends },
    });
  }
  return licenseStatus(true);
}

/** Demo only: a key signed with the demo key for the signed-in lab. */
async function demoKey(body: { months?: number; perpetual?: boolean }): Promise<{ key: string }> {
  const lab = getLab();
  const today = todayFor(lab);
  const months = Math.min(Math.max(Number(body?.months) || 12, 1), 60);
  const ends = body?.perpetual ? null : addDays(today, Math.round(months * 30.44) - 1);
  const id = `DEMO-${today.replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
  return { key: await signDemo({ v: 1, id, lab: lab.code, name: lab.nameEn, plan: ends ? 'subscription' : 'perpetual', issued: now().toISOString(), starts: today, ends, note: 'Demo key' }) };
}

/* ------------------------------------------------------------------ demo labs */

/** Gives the three demo labs their license states. Runs once when the demo data is created. */
export async function seedLicenses(): Promise<void> {
  for (const lab of rows('labs')) {
    const today = dayInZone(new Date(), lab.timezone);
    const plan: Record<string, { starts: string; ends: string | null }> = {
      yasmin: { starts: addDays(today, -300), ends: null },
      orontes: { starts: addDays(today, -355), ends: addDays(today, 9) },
      citadel: { starts: addDays(today, -369), ends: addDays(today, -4) },
    };
    const p = plan[lab.code];
    if (!p) continue;
    const payload: LicensePayload = {
      v: 1,
      id: `DEMO-${lab.code.toUpperCase()}-${p.starts.slice(0, 4)}`,
      lab: lab.code,
      name: lab.nameEn,
      plan: p.ends ? 'subscription' : 'perpetual',
      issued: new Date(`${p.starts}T08:00:00Z`).toISOString(),
      starts: p.starts,
      ends: p.ends,
      note: 'Demo key',
    };
    const key = await signDemo(payload);
    withContext({ labId: lab.id, userId: null, actorName: null, auth: null }, () => {
      insert('labLicenses', {
        licenseId: payload.id,
        key,
        plan: payload.plan,
        startsOn: payload.starts,
        endsOn: payload.ends,
        issuedAt: new Date(payload.issued),
        labName: payload.name ?? null,
        note: payload.note ?? null,
        activatedBy: null,
        activatedAt: new Date(`${p.starts}T09:00:00Z`),
      });
    });
  }
}

/* ------------------------------------------------------------------ routes */

const LICENSE_FREE = ['/auth/', '/license', '/system/'];

export function registerLicense(): void {
  route('GET', '/license', (req) => licenseStatus(req.auth!.permissions.has('settings.manage')));
  route('POST', '/license/check', { perm: 'settings.manage' }, async (req) => checkKey(parse(licenseKeyInput, req.body).key ?? ''));
  route('POST', '/license', { perm: 'settings.manage' }, async (req) => activate(parse(licenseKeyInput, req.body).key ?? ''));
  route('POST', '/license/demo-key', { perm: 'settings.manage' }, async (req) => demoKey(req.body ?? {}));
  route('GET', '/system/network', (): SystemNetwork => ({
    hostname: window.location.hostname,
    port: Number(window.location.port || (window.location.protocol === 'https:' ? 443 : 80)),
    https: window.location.protocol === 'https:',
    labServer: false,
    listensOnNetwork: false,
    publicUrl: window.location.origin,
    addresses: [],
  }));
  // An ended license closes everything except signing in and out and the license itself.
  setGuard((req) => {
    if (!req.auth || LICENSE_FREE.some((p) => req.path.startsWith(p))) return;
    const { e } = evaluateCurrent();
    if (e.locked) throw new AppError(402, 'license_locked', e.state);
  });
}
