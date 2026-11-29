/**
 * License keys for labs — the vendor's tool. Run it on YOUR computer, never on a lab's server.
 *
 *   pnpm license:keygen                     create the signing key pair (once)
 *   pnpm license:issue --lab yasmin --years 1
 *   pnpm license:issue --lab yasmin --months 6 --starts 2027-01-01 --name "Yasmin Medical Laboratories"
 *   pnpm license:issue --lab yasmin --perpetual
 *   pnpm license:inspect NTJ1.xxxx.yyyy     decode a key and check its signature
 *
 * The private key stays in ~/.natija/license-signing-key.pem (or NATIJA_LICENSE_KEY_FILE). Anyone
 * holding it can make keys for any lab: back it up offline and never commit or send it. The public
 * half is written into packages/domain/src/license-key.ts and ships with every Natija server.
 * Every key issued is also appended to ~/.natija/issued-licenses.csv as your own record.
 */
import { createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, verify } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  addDays,
  addMonths,
  assembleLicenseKey,
  dayInZone,
  encodeLicensePayload,
  isIsoDay,
  licenseSigningInput,
  readLicenseKey,
  type LicensePayload,
} from '../packages/domain/src/license';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_KEY_FILE = join(root, 'packages', 'domain', 'src', 'license-key.ts');
const KEY_FILE = process.env.NATIJA_LICENSE_KEY_FILE ?? join(homedir(), '.natija', 'license-signing-key.pem');
const LEDGER = join(dirname(KEY_FILE), 'issued-licenses.csv');
const ZONE = 'Asia/Damascus';

function fail(message: string): never {
  console.error(`\n  ${message}\n`);
  process.exit(1);
}

function args(list: string[]): { positional: string[]; flags: Map<string, string | true> } {
  const flags = new Map<string, string | true>();
  const positional: string[] = [];
  for (let i = 0; i < list.length; i++) {
    const a = list[i]!;
    if (a.startsWith('--')) {
      const [k, inline] = a.slice(2).split('=', 2) as [string, string | undefined];
      if (inline !== undefined) flags.set(k, inline);
      else if (list[i + 1] !== undefined && !list[i + 1]!.startsWith('--')) flags.set(k, list[++i]!);
      else flags.set(k, true);
    } else positional.push(a);
  }
  return { positional, flags };
}

function str(flags: Map<string, string | true>, name: string): string | undefined {
  const v = flags.get(name);
  if (v === true) fail(`--${name} needs a value.`);
  return v;
}

function int(flags: Map<string, string | true>, name: string): number | undefined {
  const v = str(flags, name);
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 1200) fail(`--${name} must be a whole number from 1 to 1200.`);
  return n;
}

function publicKeyRaw(): string {
  const text = existsSync(PUBLIC_KEY_FILE) ? readFileSync(PUBLIC_KEY_FILE, 'utf8') : '';
  const m = /LICENSE_PUBLIC_KEY\s*=\s*'([A-Za-z0-9_-]+)'/.exec(text);
  if (!m) fail(`No public key in ${PUBLIC_KEY_FILE}. Run: pnpm license:keygen`);
  return m[1]!;
}

function keygen(force: boolean): void {
  if (existsSync(KEY_FILE) && !force) {
    fail(`A signing key already exists at ${KEY_FILE}.\n  Making a new one invalidates every key already issued. If you really mean it: pnpm license:keygen --force`);
  }
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  mkdirSync(dirname(KEY_FILE), { recursive: true });
  writeFileSync(KEY_FILE, privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600 });
  const raw = publicKey.export({ format: 'jwk' }).x!;
  writeFileSync(
    PUBLIC_KEY_FILE,
    `/**\n * The vendor's public key (Ed25519, raw 32 bytes, base64url). Natija servers check license keys\n * with it; only the matching private key (kept by the vendor, never in this repository) can make\n * them. Written by \`pnpm license:keygen\`.\n */\nexport const LICENSE_PUBLIC_KEY = '${raw}';\n`,
  );
  console.log(`\n  Signing key saved:   ${KEY_FILE}`);
  console.log(`  Public key written:  ${PUBLIC_KEY_FILE}`);
  console.log('\n  Back the signing key up (USB stick in a safe place). Without it you cannot issue keys;');
  console.log('  with it anyone can. Rebuild and update the lab servers so they get the new public key.\n');
}

function issue(flags: Map<string, string | true>): void {
  if (!existsSync(KEY_FILE)) fail(`No signing key at ${KEY_FILE}. Run: pnpm license:keygen`);
  const lab = str(flags, 'lab')?.trim();
  if (!lab) fail('Which lab? Add --lab <lab code> (the code staff type when signing in).');
  const today = dayInZone(new Date(), ZONE);
  const starts = str(flags, 'starts') ?? today;
  if (!isIsoDay(starts)) fail('--starts must be a date like 2027-01-01.');

  const perpetual = flags.has('perpetual');
  const days = int(flags, 'days');
  const months = int(flags, 'months');
  const years = int(flags, 'years');
  const until = str(flags, 'until');
  const chosen = [perpetual, days, months, years, until].filter((x) => x !== undefined && x !== false).length;
  if (chosen !== 1) fail('Give exactly one of: --perpetual, --days N, --months N, --years N, --until YYYY-MM-DD.');

  let ends: string | null = null;
  if (days) ends = addDays(starts, days - 1);
  else if (months) ends = addDays(addMonths(starts, months), -1);
  else if (years) ends = addDays(addMonths(starts, years * 12), -1);
  else if (until) {
    if (!isIsoDay(until)) fail('--until must be a date like 2027-12-31.');
    ends = until;
  }
  if (ends !== null && ends < starts) fail('The end date is before the start date.');

  const payload: LicensePayload = {
    v: 1,
    id: str(flags, 'id') ?? `NTJ-${today.replace(/-/g, '')}-${randomBytes(2).toString('hex').toUpperCase()}`,
    lab,
    ...(str(flags, 'name') ? { name: str(flags, 'name')! } : {}),
    plan: perpetual ? 'perpetual' : 'subscription',
    issued: new Date().toISOString(),
    starts,
    ends,
    ...(str(flags, 'note') ? { note: str(flags, 'note')! } : {}),
  };
  const encoded = encodeLicensePayload(payload);
  const privateKey = createPrivateKey(readFileSync(KEY_FILE));
  const signature = sign(null, licenseSigningInput(encoded), privateKey);
  const key = assembleLicenseKey(encoded, new Uint8Array(signature));

  // Never hand out a key the servers would refuse (e.g. the repo has another public key).
  const pub = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: publicKeyRaw() }, format: 'jwk' });
  if (!verify(null, licenseSigningInput(encoded), pub, signature)) {
    fail(`This signing key does not match the public key in ${PUBLIC_KEY_FILE}. Servers would refuse the key.`);
  }

  if (!existsSync(LEDGER)) appendFileSync(LEDGER, 'issued_at,license_id,lab,plan,starts,ends,name,note\n');
  const csv = (v: string | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  appendFileSync(LEDGER, [payload.issued, payload.id, lab, payload.plan, starts, ends ?? '', payload.name, payload.note].map(csv).join(',') + '\n');

  console.log(`\n  License ${payload.id} for lab "${lab}"${payload.name ? ` (${payload.name})` : ''}`);
  console.log(`  ${perpetual ? `Perpetual, from ${starts} (no end date)` : `Subscription ${starts} → ${ends} (both days included)`}`);
  console.log('\n  Send this key to the lab (Settings → License → paste → Activate):\n');
  console.log(key);
  console.log(`\n  Recorded in ${LEDGER}\n`);
}

function inspect(key: string | undefined): void {
  if (!key) fail('Paste the key after the command: pnpm license:inspect NTJ1.xxxx.yyyy');
  const read = readLicenseKey(key);
  if (!read.ok) fail(`Not a valid key (${read.error}).`);
  const { payload, signed, signature } = read.parts;
  const pub = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: publicKeyRaw() }, format: 'jwk' });
  const ok = verify(null, signed, pub, signature);
  console.log(JSON.stringify(payload, null, 2));
  console.log(ok ? '\n  Signature: valid for this repository\'s public key.\n' : '\n  Signature: NOT valid for this repository\'s public key.\n');
  if (!ok) process.exitCode = 1;
}

const [command, ...rest] = process.argv.slice(2);
const { positional, flags } = args(rest);
switch (command) {
  case 'keygen':
    keygen(flags.has('force'));
    break;
  case 'issue':
    issue(flags);
    break;
  case 'inspect':
    inspect(positional.join(''));
    break;
  default:
    console.log('Usage: pnpm license:keygen | license:issue --lab CODE (--years N | --months N | --days N | --until DATE | --perpetual) | license:inspect KEY');
    if (command) process.exitCode = 1;
}

