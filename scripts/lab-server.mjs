// pnpm lab-server — run Natija as the lab's own server on this PC (no internet needed).
//
// First start: asks for the lab's details and creates it (starter catalog, owner account).
// Every start: PostgreSQL + the API + the web app, listening on the lab network, so every PC,
// laptop and tablet opens http://<this PC's address>. Keeps a nightly backup in .data/backups.
//
//   pnpm lab-server              start (and set up on the first run)
//   pnpm lab-server --build      rebuild the web app first (after an update)
//   pnpm lab-server --backup     make a backup now and exit
//
// Settings live in .data/lab-server.json (port, backup hour, a second backup folder, public URL).
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { networkInterfaces, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { backup, lastBackupAt } from './backup.mjs';
import { PG_PORT, startServer } from './pg.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const CONFIG_FILE = join(root, '.data', 'lab-server.json');
const args = new Set(process.argv.slice(2));

function pnpm(list, env = process.env, quiet = false) {
  return new Promise((resolve, reject) => {
    const child = spawn(isWin ? 'pnpm.cmd' : 'pnpm', list, { cwd: root, env, stdio: quiet ? 'ignore' : 'inherit', shell: isWin });
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${list.join(' ')} failed (${code})`))));
  });
}

/* ------------------------------------------------------------------ settings */

function loadConfig() {
  const defaults = { port: 80, fallbackPort: 4310, backupHour: 23, backupCopyDir: null, publicUrl: null, appSecret: null };
  const saved = existsSync(CONFIG_FILE) ? JSON.parse(readFileSync(CONFIG_FILE, 'utf8')) : {};
  const config = { ...defaults, ...saved };
  if (!config.appSecret) {
    config.appSecret = randomBytes(48).toString('base64url');
    mkdirSync(dirname(CONFIG_FILE), { recursive: true });
    writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2));
  }
  return config;
}

/** Private IPv4 addresses of this PC, wired adapters first. */
function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      if (!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)) continue;
      out.push({ name, address: a.address, wifi: /wi-?fi|wlan|wireless/i.test(name) });
    }
  }
  return out.sort((a, b) => Number(a.wifi) - Number(b.wifi));
}

function portFree(port) {
  return new Promise((resolve) => {
    const srv = createServer();
    srv.once('error', () => resolve(false));
    srv.listen(port, '0.0.0.0', () => srv.close(() => resolve(true)));
  });
}

/* ------------------------------------------------------------------ first-time setup */

async function labCount() {
  const client = new pg.Client({ connectionString: `postgres://postgres:postgres@localhost:${PG_PORT}/natija` });
  await client.connect();
  try {
    return Number((await client.query('select count(*)::int as n from labs')).rows[0].n);
  } finally {
    await client.end();
  }
}

async function firstTimeSetup() {
  console.log('\n  Welcome to Natija. This PC will be the lab server. A few questions (Arabic is fine):\n');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = async (q, check = (v) => v.length > 0, hint = 'Please answer.') => {
    for (;;) {
      const v = (await rl.question(`  ${q}: `)).trim();
      if (check(v)) return v;
      console.log(`    ${hint}`);
    }
  };
  const answers = {
    code: (await ask('Lab code staff type when signing in (e.g. alshifa)', (v) => /^[a-z0-9][a-z0-9-]{1,39}$/.test(v), 'Small letters, digits and "-" only.')).toLowerCase(),
    nameAr: await ask('Lab name in Arabic'),
    nameEn: await ask('Lab name in English'),
    city: await ask('City', () => true),
    phone: await ask('Phone', () => true),
    ownerNameAr: await ask("Owner's full name (Arabic)"),
    ownerNameEn: await ask("Owner's full name (English)", () => true),
    ownerUsername: await ask('Owner user name (e.g. owner)', (v) => /^[a-z0-9._-]{3,60}$/i.test(v), '3 to 60 letters or digits.'),
    ownerPassword: await ask('Owner password (8 characters or more)', (v) => v.length >= 8, 'At least 8 characters.'),
  };
  rl.close();
  const file = join(tmpdir(), `natija-setup-${Date.now()}.json`);
  writeFileSync(file, JSON.stringify({ ...answers, ownerNameEn: answers.ownerNameEn || answers.ownerNameAr }), { mode: 0o600 });
  try {
    await pnpm(['--filter', '@natija/db', 'exec', 'tsx', 'src/setup-lab.ts', file]);
  } finally {
    unlinkSync(file);
  }
  console.log(`\n  Lab "${answers.code}" created. Sign in with lab code "${answers.code}" and user "${answers.ownerUsername}".`);
  console.log('  It runs a 14-day trial; enter the license key we send you in Settings > License.\n');
}

/* ------------------------------------------------------------------ backups */

async function backupNow(config, why) {
  try {
    const r = await backup({ copyTo: config.backupCopyDir || undefined });
    console.log(`[backup] ${why}: ${r.file} (${Math.round(r.bytes / 1024)} KB)${config.backupCopyDir ? `, copied to ${config.backupCopyDir}` : ''}`);
  } catch (err) {
    console.error(`[backup] FAILED (${why}):`, err instanceof Error ? err.message : err);
  }
}

function scheduleBackups(config) {
  setInterval(() => {
    const last = lastBackupAt();
    const now = new Date();
    const due = now.getHours() === config.backupHour && (!last || now.getTime() - last.getTime() > 12 * 3600_000);
    if (due) void backupNow(config, 'nightly');
  }, 60_000).unref();
}

/* ------------------------------------------------------------------ run */

const config = loadConfig();

// Its own build (real API, not the demo) in apps/web/dist-lab, so a demo build never ends up served.
const WEB_DIST = join(root, 'apps', 'web', 'dist-lab');
if (args.has('--build') || !existsSync(join(WEB_DIST, 'index.html'))) {
  console.log('Building the web app for the lab server…');
  await pnpm(['--filter', '@natija/web', 'exec', 'vite', 'build', '--outDir', 'dist-lab', '--emptyOutDir'], { ...process.env, VITE_MOCK: 'false' });
}

const pgServer = await startServer({ databases: ['natija'] });
console.log(`PostgreSQL ready on port ${PG_PORT}.`);
await pnpm(['--filter', '@natija/db', 'run', 'migrate']);

if (args.has('--backup')) {
  await backupNow(config, 'on request');
  if (pgServer) await pgServer.stop();
  process.exit(0);
}

if ((await labCount()) === 0) await firstTimeSetup();

let port = config.port;
if (!(await portFree(port))) {
  console.log(`Port ${port} is busy (another program such as IIS uses it). Using port ${config.fallbackPort} instead.`);
  port = config.fallbackPort;
}
const addresses = lanAddresses();
const portText = port === 80 ? '' : `:${port}`;
const publicUrl = config.publicUrl || (addresses[0] ? `http://${addresses[0].address}${portText}` : `http://localhost${portText}`);

const env = {
  ...process.env,
  NODE_ENV: 'production',
  LAB_SERVER: 'true',
  HOST: '0.0.0.0',
  PORT: String(port),
  APP_SECRET: config.appSecret,
  DEMO_MODE: 'false',
  PUBLIC_URL: publicUrl,
  HTTPS: publicUrl.startsWith('https://') ? 'true' : 'false',
  LOG_LEVEL: process.env.LOG_LEVEL ?? 'warn',
  WEB_DIST,
};

let api = null;
let stopping = false;
let restarts = 0;
function startApi() {
  api = spawn(isWin ? 'pnpm.cmd' : 'pnpm', ['--filter', '@natija/api', 'run', 'start'], { cwd: root, env, stdio: 'inherit', shell: isWin });
  api.on('exit', (code) => {
    if (stopping) return;
    restarts++;
    const wait = Math.min(30, 2 * restarts);
    console.error(`[lab-server] Natija stopped (code ${code}); starting it again in ${wait} s.`);
    setTimeout(startApi, wait * 1000);
  });
}
startApi();

const line = '─'.repeat(64);
console.log(`\n${line}\n  Natija lab server is running.\n`);
console.log('  On this PC:          http://localhost' + portText);
for (const a of addresses) console.log(`  ${a.wifi ? 'Wi-Fi ' : 'Cable '} (${a.name}):`.padEnd(22) + ` http://${a.address}${portText}`);
if (!addresses.length) console.log('  No network address found: connect this PC to the lab network (cable recommended).');
console.log(`\n  Keep this window open (or install the auto-start: infra/lab-server/install-windows.ps1).\n${line}\n`);

const last = lastBackupAt();
if (!last || Date.now() - last.getTime() > 24 * 3600_000) setTimeout(() => void backupNow(config, 'on start'), 20_000).unref();
scheduleBackups(config);

const shutdown = async () => {
  if (stopping) return;
  stopping = true;
  console.log('\nStopping Natija…');
  api?.kill();
  if (pgServer) await pgServer.stop().catch(() => {});
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
