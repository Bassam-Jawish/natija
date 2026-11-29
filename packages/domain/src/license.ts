/**
 * Offline license keys.
 *
 * A key is `NTJ1.<payload>.<signature>`: the payload is JSON (base64url) saying which lab it is
 * for and which days it covers, and the signature is Ed25519 over the text `NTJ1.<payload>`, made
 * with the vendor's private key (kept off the lab's computers; see scripts/license.ts). Every
 * Natija server holds only the public key, so a lab can check a key with no internet, but can't
 * make or change one. Keys are bound to the lab code.
 *
 * Plans: "subscription" covers the days from `starts` to `ends` (both included); "perpetual" has
 * no end (bought once). Without a key a new lab runs a trial of LICENSE_TRIAL_DAYS days.
 *
 * Pure functions only: signing and checking signatures happen in Node (API, CLI) or WebCrypto
 * (the in-browser demo), on the bytes these helpers produce.
 */

export const LICENSE_PREFIX = 'NTJ1';
/** Warn the lab this many days before the subscription ends. */
export const LICENSE_WARN_DAYS = 14;
/** Days a new lab may work before it needs a key. */
export const LICENSE_TRIAL_DAYS = 14;
/** The computer's date may be this many days behind the latest date Natija saw (time zones, small mistakes). */
export const LICENSE_CLOCK_TOLERANCE_DAYS = 1;

export type LicensePlan = 'subscription' | 'perpetual';

export type LicensePayload = {
  /** Format version. */
  v: 1;
  /** License number, e.g. "NTJ-2026-0007" (shown to the lab, unique per key). */
  id: string;
  /** Lab code the key is for (the code staff type when signing in). */
  lab: string;
  /** Lab name as sold, for display. */
  name?: string;
  plan: LicensePlan;
  /** When the key was made (ISO date-time). */
  issued: string;
  /** First day covered (YYYY-MM-DD). */
  starts: string;
  /** Last day covered (YYYY-MM-DD); null for a perpetual license. */
  ends: string | null;
  note?: string;
};

export type LicenseKeyParts = {
  payload: LicensePayload;
  /** The exact bytes the signature covers. */
  signed: Uint8Array;
  signature: Uint8Array;
};

export type LicenseReadError = 'format' | 'version' | 'payload';

/* ------------------------------------------------------------------ base64url (no Buffer, no btoa) */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_INDEX = new Map([...B64].map((ch, i) => [ch, i]));

export function base64urlEncode(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]! + B64[n & 63]!;
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i]! << 16;
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]!;
  } else if (rest === 2) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]!;
  }
  return out;
}

/** Decodes base64url (and plain base64); null when a character is not part of the alphabet. */
export function base64urlDecode(text: string): Uint8Array | null {
  const clean = text.replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  if (clean.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0;
  let value = 0;
  let o = 0;
  for (const ch of clean) {
    const v = B64_INDEX.get(ch);
    if (v === undefined) return null;
    value = (value << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (value >> bits) & 0xff;
    }
  }
  return out.slice(0, o);
}

const utf8 = new TextEncoder();
const fromUtf8 = new TextDecoder();

/* ------------------------------------------------------------------ dates (YYYY-MM-DD, calendar days) */

const DAY_MS = 86_400_000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function dayNumber(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Math.floor(Date.UTC(y!, m! - 1, d!) / DAY_MS);
}

export function isIsoDay(value: unknown): value is string {
  if (typeof value !== 'string' || !ISO_DAY.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m! - 1 && dt.getUTCDate() === d;
}

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

export function addDays(day: string, n: number): string {
  return new Date((dayNumber(day) + n) * DAY_MS).toISOString().slice(0, 10);
}

/** Same day `months` later, clamped to the month's end (Jan 31 + 1 month = Feb 28). */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const first = new Date(Date.UTC(y!, m! - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d!, last));
  return first.toISOString().slice(0, 10);
}

/** Today's date (YYYY-MM-DD) in a time zone, e.g. the lab's "Asia/Damascus". */
export function dayInZone(at: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
  } catch {
    return at.toISOString().slice(0, 10);
  }
}

/* ------------------------------------------------------------------ keys */

/** Removes what copying a key through WhatsApp or e-mail adds: spaces, line breaks, quotes, invisible marks. */
export function normalizeLicenseKey(raw: string): string {
  return raw.replace(/[\s​-‏‪-‮⁠﻿"'`«»]/g, '');
}

export function encodeLicensePayload(payload: LicensePayload): string {
  return base64urlEncode(utf8.encode(JSON.stringify(payload)));
}

/** The text a signature covers: `NTJ1.<payload>`. */
export function licenseSigningInput(encodedPayload: string): Uint8Array {
  return utf8.encode(`${LICENSE_PREFIX}.${encodedPayload}`);
}

export function assembleLicenseKey(encodedPayload: string, signature: Uint8Array): string {
  return `${LICENSE_PREFIX}.${encodedPayload}.${base64urlEncode(signature)}`;
}

function validPayload(p: unknown): p is LicensePayload {
  if (!p || typeof p !== 'object') return false;
  const x = p as Record<string, unknown>;
  if (x.v !== 1) return false;
  if (typeof x.id !== 'string' || !x.id || x.id.length > 60) return false;
  if (typeof x.lab !== 'string' || !x.lab || x.lab.length > 40) return false;
  if (x.name !== undefined && typeof x.name !== 'string') return false;
  if (x.note !== undefined && typeof x.note !== 'string') return false;
  if (x.plan !== 'subscription' && x.plan !== 'perpetual') return false;
  if (typeof x.issued !== 'string') return false;
  if (!isIsoDay(x.starts)) return false;
  if (x.plan === 'perpetual') return x.ends === null;
  return isIsoDay(x.ends) && daysBetween(x.starts as string, x.ends as string) >= 0;
}

/** Splits and decodes a key. It says nothing about the signature: check that before trusting it. */
export function readLicenseKey(raw: string): { ok: true; parts: LicenseKeyParts } | { ok: false; error: LicenseReadError } {
  const key = normalizeLicenseKey(raw);
  const pieces = key.split('.');
  if (pieces.length !== 3) return { ok: false, error: 'format' };
  const [prefix, encoded, sig] = pieces as [string, string, string];
  if (prefix !== LICENSE_PREFIX) return { ok: false, error: /^NTJ\d+$/.test(prefix) ? 'version' : 'format' };
  const payloadBytes = base64urlDecode(encoded);
  const signature = base64urlDecode(sig);
  if (!payloadBytes || !signature || signature.length !== 64) return { ok: false, error: 'format' };
  let payload: unknown;
  try {
    payload = JSON.parse(fromUtf8.decode(payloadBytes));
  } catch {
    return { ok: false, error: 'payload' };
  }
  if (!validPayload(payload)) return { ok: false, error: 'payload' };
  return { ok: true, parts: { payload, signed: licenseSigningInput(encoded), signature } };
}

/** Lab codes compare without case or surrounding spaces. */
export function licenseMatchesLab(payload: Pick<LicensePayload, 'lab'>, labCode: string): boolean {
  return payload.lab.trim().toLowerCase() === labCode.trim().toLowerCase();
}

/* ------------------------------------------------------------------ status */

export type LicenseState =
  /** No key yet; inside the trial days. */
  | 'trial'
  /** A key covers today. */
  | 'active'
  /** A key covers today but ends within LICENSE_WARN_DAYS. */
  | 'expiring'
  /** The last key has ended. Locked. */
  | 'expired'
  /** No key and the trial is over. Locked. */
  | 'missing'
  /** The computer's date is earlier than a date Natija already saw. Locked until the clock is fixed. */
  | 'clock_behind';

export const LOCKED_LICENSE_STATES: ReadonlySet<LicenseState> = new Set(['expired', 'missing', 'clock_behind']);

/** A key the lab has entered and the server has checked (signature and lab code). */
export type StoredLicense = { licenseId: string; plan: LicensePlan; startsOn: string; endsOn: string | null };

export type LicenseEvaluation = {
  state: LicenseState;
  locked: boolean;
  /** The key in force today, or the one that ended last. */
  current: StoredLicense | null;
  /** The earliest key that starts after today (a renewal entered early). */
  next: StoredLicense | null;
  /** Last day the lab may work, counting renewals that follow on without a gap; null = no end. */
  endsOn: string | null;
  /** Days from today to `endsOn`: 0 means "ends today", negative means it has ended. Null = no end. */
  daysLeft: number | null;
  /** Length of the current key's (or the trial's) period in days, for progress bars. */
  totalDays: number | null;
  /** Set while the lab has no key in force and none has ended (trial rules apply). */
  trialEndsOn: string | null;
};

/**
 * What a lab may do today, from the keys it has entered.
 * `trialStartedOn`: the day the lab was created on this server. `lastSeenOn`: the latest day this
 * server has seen (stored), to catch a clock moved back to stretch a subscription.
 */
export function evaluateLicense(input: { keys: StoredLicense[]; today: string; trialStartedOn: string; lastSeenOn?: string | null }): LicenseEvaluation {
  const { keys, today } = input;
  const byStart = [...keys].sort((a, b) => daysBetween(b.startsOn, a.startsOn));
  const next = byStart.find((k) => daysBetween(today, k.startsOn) > 0) ?? null;
  const none = { current: null, next, endsOn: null, daysLeft: null, totalDays: null, trialEndsOn: null };

  if (input.lastSeenOn && daysBetween(today, input.lastSeenOn) > LICENSE_CLOCK_TOLERANCE_DAYS) {
    return { ...none, state: 'clock_behind', locked: true };
  }

  const covers = (k: StoredLicense) => daysBetween(k.startsOn, today) >= 0 && (k.endsOn === null || daysBetween(today, k.endsOn) >= 0);
  const covering = keys.filter(covers);
  if (covering.length) {
    const perpetual = covering.find((k) => k.endsOn === null);
    if (perpetual) return { ...none, state: 'active', locked: false, current: perpetual };
    const current = [...covering].sort((a, b) => daysBetween(b.endsOn!, a.endsOn!))[0]!;
    // Renewals entered early continue the period when they start by the day after it ends.
    let endsOn: string | null = current.endsOn!;
    for (const k of byStart) {
      if (endsOn === null || daysBetween(today, k.startsOn) <= 0) continue;
      if (daysBetween(endsOn, k.startsOn) > 1) break;
      endsOn = k.endsOn === null ? null : daysBetween(endsOn, k.endsOn) > 0 ? k.endsOn : endsOn;
    }
    const daysLeft = endsOn === null ? null : daysBetween(today, endsOn);
    return {
      ...none,
      state: daysLeft !== null && daysLeft < LICENSE_WARN_DAYS ? 'expiring' : 'active',
      locked: false,
      current,
      endsOn,
      daysLeft,
      totalDays: daysBetween(current.startsOn, current.endsOn!) + 1,
    };
  }

  const ended = keys
    .filter((k) => k.endsOn !== null && daysBetween(k.endsOn, today) > 0)
    .sort((a, b) => daysBetween(b.endsOn!, a.endsOn!))[0];
  if (ended) {
    return {
      ...none,
      state: 'expired',
      locked: true,
      current: ended,
      endsOn: ended.endsOn,
      daysLeft: daysBetween(today, ended.endsOn!),
      totalDays: daysBetween(ended.startsOn, ended.endsOn!) + 1,
    };
  }

  // No key in force and none ended: the trial (a key that starts later doesn't end it early).
  const trialEndsOn = addDays(input.trialStartedOn, LICENSE_TRIAL_DAYS - 1);
  const trialLeft = daysBetween(today, trialEndsOn);
  return {
    ...none,
    state: trialLeft >= 0 ? 'trial' : 'missing',
    locked: trialLeft < 0,
    endsOn: trialEndsOn,
    daysLeft: trialLeft,
    totalDays: LICENSE_TRIAL_DAYS,
    trialEndsOn,
  };
}
