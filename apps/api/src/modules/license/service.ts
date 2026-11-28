/**
 * License (subscription) of a lab: checking keys, the status shown to staff, and the gate that
 * closes the workspace when the license has ended. Works offline: keys carry an Ed25519
 * signature that is checked with the vendor's public key built into the server.
 */
import { createPublicKey, verify, type KeyObject } from 'node:crypto';
import { desc, eq, inArray } from 'drizzle-orm';
import { labLicenses, labs, users } from '@natija/db';
import {
  dayInZone,
  evaluateLicense,
  LICENSE_PUBLIC_KEY,
  LICENSE_WARN_DAYS,
  licenseMatchesLab,
  normalizeLicenseKey,
  readLicenseKey,
  type LicenseEvaluation,
  type LicensePayload,
  type StoredLicense,
} from '@natija/domain';
import type { LicenseCheck, LicenseKeyInfo, LicenseStatus } from '@natija/contracts';
import { appDb, db, withLab } from '../../db';
import { audit } from '../../lib/audit';
import { AppError, badRequest } from '../../lib/errors';
import { getLab, invalidateLab } from '../../lib/lab';

let publicKey: KeyObject | null = null;
function vendorKey(): KeyObject {
  publicKey ??= createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: LICENSE_PUBLIC_KEY }, format: 'jwk' });
  return publicKey;
}

type Verified = { ok: true; payload: LicensePayload; key: string } | { ok: false; error: 'format' | 'version' | 'payload' | 'signature'; payload: LicensePayload | null };

/** Decode a pasted key and check the vendor's signature. */
export function verifyLicenseKey(raw: string): Verified {
  const key = normalizeLicenseKey(raw);
  const read = readLicenseKey(key);
  if (!read.ok) return { ok: false, error: read.error, payload: null };
  const { payload, signed, signature } = read.parts;
  let good = false;
  try {
    good = verify(null, signed, vendorKey(), signature);
  } catch {
    good = false;
  }
  return good ? { ok: true, payload, key } : { ok: false, error: 'signature', payload };
}

function info(p: LicensePayload): LicenseKeyInfo {
  return { licenseId: p.id, plan: p.plan, startsOn: p.starts, endsOn: p.ends, labName: p.name ?? null, note: p.note ?? null, issuedAt: p.issued ?? null };
}

function rowInfo(r: typeof labLicenses.$inferSelect): LicenseKeyInfo {
  return { licenseId: r.licenseId, plan: r.plan, startsOn: r.startsOn, endsOn: r.endsOn, labName: r.labName, note: r.note, issuedAt: r.issuedAt?.toISOString() ?? null };
}

/* ------------------------------------------------------------------ evaluation (cached) */

type Gate = { at: number; evaluation: LicenseEvaluation; today: string; rows: Array<typeof labLicenses.$inferSelect> };
const cache = new Map<string, Gate>();
const TTL_MS = 60_000;

/** Keys stored for the lab, re-checked (signature and lab code) so an edited row counts for nothing. */
async function loadValidRows(labCode: string): Promise<Array<typeof labLicenses.$inferSelect>> {
  const rows = await db().select().from(labLicenses).orderBy(desc(labLicenses.activatedAt));
  return rows.filter((r) => {
    const v = verifyLicenseKey(r.key);
    return v.ok && licenseMatchesLab(v.payload, labCode) && v.payload.id === r.licenseId && v.payload.starts === r.startsOn && v.payload.ends === r.endsOn;
  });
}

async function evaluateFor(labId: string): Promise<Gate> {
  const hit = cache.get(labId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit;
  const lab = await getLab(labId);
  const today = dayInZone(new Date(), lab.timezone);
  const rows = await withLab(labId, {}, () => loadValidRows(lab.code));
  const keys: StoredLicense[] = rows.map((r) => ({ licenseId: r.licenseId, plan: r.plan, startsOn: r.startsOn, endsOn: r.endsOn }));
  const evaluation = evaluateLicense({ keys, today, trialStartedOn: dayInZone(lab.createdAt, lab.timezone), lastSeenOn: lab.licenseSeenOn });
  // Remember the latest day seen (never move it back), unless the clock is behind right now.
  if (evaluation.state !== 'clock_behind' && (!lab.licenseSeenOn || lab.licenseSeenOn < today)) {
    await appDb.update(labs).set({ licenseSeenOn: today }).where(eq(labs.id, labId));
    invalidateLab(labId);
  }
  const gate = { at: Date.now(), evaluation, today, rows };
  cache.set(labId, gate);
  return gate;
}

/** For the request gate: is this lab's workspace closed? */
export async function licenseLock(labId: string): Promise<{ locked: boolean; state: string }> {
  const { evaluation } = await evaluateFor(labId);
  return { locked: evaluation.locked, state: evaluation.state };
}

export function invalidateLicense(labId: string): void {
  cache.delete(labId);
}

/* ------------------------------------------------------------------ status, check, activate */

export async function licenseStatus(labId: string, canManage: boolean): Promise<LicenseStatus> {
  const lab = await getLab(labId);
  const { evaluation: e, today, rows } = await evaluateFor(labId);
  const byId = new Map(rows.map((r) => [r.licenseId, r]));
  const describe = (k: StoredLicense | null): LicenseKeyInfo | null => {
    if (!k) return null;
    const r = byId.get(k.licenseId);
    return r ? rowInfo(r) : { licenseId: k.licenseId, plan: k.plan, startsOn: k.startsOn, endsOn: k.endsOn, labName: null, note: null, issuedAt: null };
  };
  let history: LicenseStatus['history'] = [];
  if (canManage && rows.length) {
    const ids = [...new Set(rows.map((r) => r.activatedBy).filter((x): x is string => !!x))];
    const names = ids.length
      ? new Map((await db().select({ id: users.id, name: users.fullNameEn }).from(users).where(inArray(users.id, ids))).map((u) => [u.id, u.name]))
      : new Map<string, string>();
    history = rows.map((r) => ({ ...rowInfo(r), activatedAt: r.activatedAt.toISOString(), activatedBy: r.activatedBy ? (names.get(r.activatedBy) ?? null) : null }));
  }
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
    history,
    demo: false,
  };
}

/** What a key would do here, without saving it. */
export async function checkLicense(labId: string, raw: string): Promise<LicenseCheck> {
  const lab = await getLab(labId);
  const v = verifyLicenseKey(raw);
  const key = v.payload ? { ...info(v.payload), labCode: v.payload.lab } : null;
  if (!v.ok) return { ok: false, error: v.error, key };
  if (!licenseMatchesLab(v.payload, lab.code)) return { ok: false, error: 'other_lab', key };
  const { today, rows } = await evaluateFor(labId);
  if (rows.some((r) => r.licenseId === v.payload.id)) return { ok: false, error: 'already_active', key };
  if (v.payload.ends !== null && v.payload.ends < today) return { ok: false, error: 'ended', key };
  return { ok: true, key: key! };
}

export async function activateLicense(labId: string, userId: string, raw: string): Promise<{ licenseId: string }> {
  const check = await checkLicense(labId, raw);
  if (!check.ok) {
    if (check.error === 'already_active') return { licenseId: check.key!.licenseId };
    throw badRequest(`license_${check.error}`);
  }
  const v = verifyLicenseKey(raw);
  if (!v.ok) throw badRequest('license_signature');
  const p = v.payload;
  await db()
    .insert(labLicenses)
    .values({
      labId,
      licenseId: p.id,
      key: v.key,
      plan: p.plan,
      startsOn: p.starts,
      endsOn: p.ends,
      issuedAt: Number.isNaN(Date.parse(p.issued)) ? null : new Date(p.issued),
      labName: p.name ?? null,
      note: p.note ?? null,
      activatedBy: userId,
    })
    .onConflictDoNothing();
  await audit({
    action: 'license.activated',
    entityType: 'license',
    summary: `${p.id} · ${p.plan === 'perpetual' ? `perpetual from ${p.starts}` : `${p.starts} → ${p.ends}`}`,
    after: { licenseId: p.id, plan: p.plan, startsOn: p.starts, endsOn: p.ends },
  });
  invalidateLicense(labId);
  return { licenseId: p.id };
}

/** Error for the request gate (402: the lab must pay / renew). */
export function licenseLockedError(state: string): AppError {
  return new AppError(402, 'license_locked', state);
}
