import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_URL, OWNER_URL } from '@natija/db';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const isProd = process.env.NODE_ENV === 'production';
const DEV_SECRET = 'dev-only-secret-change-me-0123456789abcdef0123456789';

export const config = {
  repoRoot,
  isProd,
  port: Number(process.env.PORT ?? 4310),
  host: process.env.HOST ?? '127.0.0.1',
  appDatabaseUrl: APP_URL,
  ownerDatabaseUrl: OWNER_URL,
  secret: process.env.APP_SECRET ?? DEV_SECRET,
  /** Absolute session lifetime and idle timeout. */
  sessionHours: Number(process.env.SESSION_HOURS ?? 12),
  idleMinutes: Number(process.env.SESSION_IDLE_MINUTES ?? 120),
  storageDir: process.env.STORAGE_DIR ?? join(repoRoot, 'storage'),
  /** The built web app the API serves (the lab server builds its own copy into dist-lab). */
  webDist: process.env.WEB_DIST ?? join(repoRoot, 'apps', 'web', 'dist'),
  /** Demo mode shows the demo accounts on the sign-in page and labels simulated messages. */
  demoMode: process.env.DEMO_MODE !== 'false',
  /** Address patients use to open their report links. */
  publicUrl: (process.env.PUBLIC_URL ?? 'http://localhost:5173').replace(/\/$/, ''),
  trustProxy: process.env.TRUST_PROXY === 'true',
  /**
   * HTTPS in front of the app (a hosted server behind Caddy). A lab server on the local network
   * runs on plain http://192.168.x.x, where browsers drop "Secure" cookies, so the cookie flag,
   * HSTS and the CSP upgrade follow this, not NODE_ENV.
   */
  https: process.env.HTTPS ? process.env.HTTPS === 'true' : (process.env.PUBLIC_URL ?? '').startsWith('https://'),
  /** Lab server mode: one lab on its own PC, reached over the local network (no internet needed). */
  labServer: process.env.LAB_SERVER === 'true',
  logLevel: process.env.LOG_LEVEL ?? 'info',
  /** Sign-in attempts allowed per IP per minute (relaxed in tests). */
  loginRateLimit: Number(process.env.LOGIN_RATE_LIMIT ?? 10),
};

if (isProd && config.secret === DEV_SECRET) {
  throw new Error('APP_SECRET must be set in production.');
}
