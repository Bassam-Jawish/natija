import { generateKeyPairSync, sign, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  assembleLicenseKey,
  base64urlDecode,
  base64urlEncode,
  daysBetween,
  encodeLicensePayload,
  evaluateLicense,
  licenseMatchesLab,
  licenseSigningInput,
  normalizeLicenseKey,
  readLicenseKey,
  type LicensePayload,
  type StoredLicense,
} from './license';
import { antibioticsForGroup, cultureFlag, cultureSummary, interpretZone } from './micro';

const payload: LicensePayload = { v: 1, id: 'NTJ-TEST-1', lab: 'yasmin', name: 'Yasmin', plan: 'subscription', issued: '2026-11-28T10:00:00.000Z', starts: '2026-12-01', ends: '2027-11-30' };

function signedKey(p: LicensePayload) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const encoded = encodeLicensePayload(p);
  const signature = sign(null, licenseSigningInput(encoded), privateKey);
  return { key: assembleLicenseKey(encoded, new Uint8Array(signature)), publicKey };
}

describe('license keys', () => {
  it('base64url matches Node for every length', () => {
    for (let n = 0; n < 40; n++) {
      const bytes = new Uint8Array(Array.from({ length: n }, (_, i) => (i * 37 + n) % 256));
      const ours = base64urlEncode(bytes);
      expect(ours).toBe(Buffer.from(bytes).toString('base64url'));
      expect([...base64urlDecode(ours)!]).toEqual([...bytes]);
    }
  });

  it('reads a signed key and the signature checks out', () => {
    const { key, publicKey } = signedKey(payload);
    const read = readLicenseKey(key);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(read.parts.payload).toEqual(payload);
    expect(verify(null, read.parts.signed, publicKey, read.parts.signature)).toBe(true);
  });

  it('survives what WhatsApp does to a pasted key', () => {
    const { key } = signedKey(payload);
    const mangled = `"${key.slice(0, 50)}\n ${key.slice(50, 120)}‏${key.slice(120)}"`;
    expect(normalizeLicenseKey(mangled)).toBe(key);
    expect(readLicenseKey(mangled).ok).toBe(true);
  });

  it('a changed payload no longer matches the signature', () => {
    const { key, publicKey } = signedKey(payload);
    const [prefix, , sig] = key.split('.');
    const forged = `${prefix}.${encodeLicensePayload({ ...payload, ends: '2099-12-31' })}.${sig}`;
    const read = readLicenseKey(forged);
    expect(read.ok).toBe(true);
    if (!read.ok) return;
    expect(verify(null, read.parts.signed, publicKey, read.parts.signature)).toBe(false);
  });

  it('refuses keys that are not Natija keys', () => {
    expect(readLicenseKey('hello').ok).toBe(false);
    expect(readLicenseKey('NTJ9.abc.def')).toEqual({ ok: false, error: 'version' });
    expect(readLicenseKey(`NTJ1.${encodeLicensePayload({ ...payload, plan: 'perpetual' })}.${'A'.repeat(86)}`)).toEqual({ ok: false, error: 'payload' });
  });

  it('binds a key to the lab code, ignoring case and spaces', () => {
    expect(licenseMatchesLab(payload, ' Yasmin ')).toBe(true);
    expect(licenseMatchesLab(payload, 'citadel')).toBe(false);
  });

  it('counts calendar days', () => {
    expect(daysBetween('2026-12-01', '2027-11-30')).toBe(364);
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addDays(addMonths('2026-12-01', 12), -1)).toBe('2027-11-30');
  });
});

describe('license status', () => {
  const sub = (startsOn: string, endsOn: string | null, licenseId = 'k'): StoredLicense => ({ licenseId, plan: endsOn ? 'subscription' : 'perpetual', startsOn, endsOn });
  const at = (today: string, keys: StoredLicense[], lastSeenOn?: string) => evaluateLicense({ keys, today, trialStartedOn: '2026-11-01', lastSeenOn });

  it('runs a 14-day trial for a new lab, then locks', () => {
    expect(at('2026-11-01', [])).toMatchObject({ state: 'trial', locked: false, daysLeft: 13 });
    expect(at('2026-11-14', [])).toMatchObject({ state: 'trial', locked: false, daysLeft: 0 });
    expect(at('2026-11-15', [])).toMatchObject({ state: 'missing', locked: true });
  });

  it('is active inside the period and warns in the last two weeks', () => {
    const keys = [sub('2026-12-01', '2027-11-30')];
    expect(at('2027-06-01', keys)).toMatchObject({ state: 'active', locked: false, daysLeft: 182 });
    expect(at('2027-11-20', keys)).toMatchObject({ state: 'expiring', locked: false, daysLeft: 10 });
    expect(at('2027-11-30', keys)).toMatchObject({ state: 'expiring', locked: false, daysLeft: 0 });
    expect(at('2027-12-01', keys)).toMatchObject({ state: 'expired', locked: true, daysLeft: -1 });
  });

  it('never ends for a perpetual license', () => {
    expect(at('2040-01-01', [sub('2026-12-01', null)])).toMatchObject({ state: 'active', locked: false, daysLeft: null, endsOn: null });
  });

  it('a renewal entered early continues the period without a warning gap', () => {
    const keys = [sub('2026-12-01', '2027-11-30', 'a'), sub('2027-12-01', '2028-11-30', 'b')];
    const e = at('2027-11-25', keys);
    expect(e).toMatchObject({ state: 'active', endsOn: '2028-11-30', daysLeft: 371 });
    expect(e.next?.licenseId).toBe('b');
    expect(at('2027-12-02', keys)).toMatchObject({ state: 'active', locked: false });
  });

  it('a key that starts later does not cut the trial short', () => {
    expect(at('2026-11-05', [sub('2026-12-01', '2027-11-30')])).toMatchObject({ state: 'trial', locked: false });
  });

  it('locks when the clock is set back before a date already seen', () => {
    const keys = [sub('2026-12-01', '2027-11-30')];
    expect(at('2027-06-01', keys, '2027-12-10')).toMatchObject({ state: 'clock_behind', locked: true });
    expect(at('2027-06-01', keys, '2027-06-02')).toMatchObject({ state: 'active' });
  });
});

describe('culture & sensitivity', () => {
  it('reads S, I and R from the zone and the two limits', () => {
    expect(interpretZone(21, 13, 18)).toBe('S');
    expect(interpretZone(18, 13, 18)).toBe('S');
    expect(interpretZone(15, 13, 18)).toBe('I');
    expect(interpretZone(13, 13, 18)).toBe('R');
    expect(interpretZone(6, 13, 18)).toBe('R');
    expect(interpretZone(null, 13, 18)).toBeNull();
    expect(interpretZone(20, null, null)).toBeNull();
  });

  it('handles drugs with only one limit (no intermediate category)', () => {
    expect(interpretZone(25, null, 24)).toBe('S');
    expect(interpretZone(20, null, 24)).toBe('R');
    expect(interpretZone(15, 14, null)).toBe('S');
  });

  it("uses a group's own row instead of the general one", () => {
    const rows = [
      { id: '1', code: 'CIP', name: 'Ciprofloxacin', breakpointGroup: 'all', isActive: true, sortOrder: 1 },
      { id: '2', code: 'CIP', name: 'Ciprofloxacin', breakpointGroup: 'pseudomonas', isActive: true, sortOrder: 1 },
      { id: '3', code: 'AMP', name: 'Ampicillin', breakpointGroup: 'all', isActive: true, sortOrder: 0 },
      { id: '4', code: 'P', name: 'Penicillin', breakpointGroup: 'staphylococcus', isActive: true, sortOrder: 2 },
    ];
    expect(antibioticsForGroup(rows, 'pseudomonas').map((r) => r.id)).toEqual(['3', '2']);
    expect(antibioticsForGroup(rows, 'enterobacterales').map((r) => r.id)).toEqual(['3', '1']);
  });

  it('summarises and flags a culture', () => {
    const growth = { outcome: 'growth' as const, organisms: [{ name: 'Escherichia coli', colonyCount: '> 10^5 CFU/mL' }] };
    expect(cultureSummary(growth)).toBe('Growth of Escherichia coli (> 10^5 CFU/mL)');
    expect(cultureFlag(growth)).toBe('A');
    expect(cultureSummary({ outcome: 'no_growth', incubation: '48 hours', organisms: [] })).toBe('No growth after 48 hours');
    expect(cultureFlag({ outcome: 'no_growth', organisms: [] })).toBe('N');
    expect(cultureFlag({ outcome: 'pending', organisms: [] })).toBeNull();
  });
});
