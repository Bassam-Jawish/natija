/**
 * The lab server itself: its network addresses (for connecting the lab's devices) and the
 * license (subscription) that lets the lab work.
 */
import { z } from 'zod';

/* ================================================================== network */

export type SystemNetwork = {
  hostname: string;
  port: number;
  https: boolean;
  /** Started as a lab server (one lab, on the local network). */
  labServer: boolean;
  /** Listening on every network adapter (0.0.0.0), so other devices can reach it. */
  listensOnNetwork: boolean;
  publicUrl: string;
  /** Addresses other PCs, laptops and phones type in their browser, wired adapters first. */
  addresses: Array<{ adapter: string; address: string; url: string; kind: 'wired' | 'wifi' }>;
};

/* ================================================================== license */

export const LICENSE_STATES = ['trial', 'active', 'expiring', 'expired', 'missing', 'clock_behind'] as const;
export type LicenseStateKey = (typeof LICENSE_STATES)[number];
export type LicensePlanKey = 'subscription' | 'perpetual';

export type LicenseKeyInfo = {
  licenseId: string;
  plan: LicensePlanKey;
  startsOn: string;
  /** Null for perpetual. */
  endsOn: string | null;
  labName: string | null;
  note: string | null;
  issuedAt: string | null;
};

export type LicenseStatus = {
  state: LicenseStateKey;
  /** The workspace is closed until a valid key is entered (or the clock is fixed). */
  locked: boolean;
  labCode: string;
  today: string;
  /** The key in force, or the one that ended last. */
  current: LicenseKeyInfo | null;
  /** A renewal entered early that starts later. */
  next: LicenseKeyInfo | null;
  /** Last day the lab may work (renewals that follow on included); null = no end. */
  endsOn: string | null;
  /** 0 = ends today; negative = ended that many days ago; null = no end (perpetual). */
  daysLeft: number | null;
  totalDays: number | null;
  trialEndsOn: string | null;
  warnDays: number;
  /** The signed-in user may enter keys (settings.manage). */
  canManage: boolean;
  /** Keys entered so far, newest first (only for users who can manage). */
  history: Array<LicenseKeyInfo & { activatedAt: string; activatedBy: string | null }>;
  /** Demo build: keys signed with the demo key are accepted too. */
  demo: boolean;
};

export const licenseKeyInput = z.object({ key: z.string().trim().min(20).max(4000) });

export type LicenseCheckError = 'format' | 'version' | 'payload' | 'signature' | 'other_lab' | 'ended' | 'already_active';

/** What a pasted key would do, before activating it. */
export type LicenseCheck = { ok: true; key: LicenseKeyInfo & { labCode: string } } | { ok: false; error: LicenseCheckError; key: (LicenseKeyInfo & { labCode: string }) | null };
