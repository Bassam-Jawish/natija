/**
 * First-time setup of a lab server: creates the one lab it serves, with the starter catalog
 * (tests, normal ranges, microbiology lists), the standard roles and the owner's account.
 * No demo patients, doctors or analyzers. Run by scripts/lab-server.mjs on the first start:
 *
 *   tsx src/setup-lab.ts <settings.json>
 *
 * settings.json: { code, nameAr, nameEn, city?, phone?, ownerUsername, ownerNameAr, ownerNameEn?, ownerPassword }
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { createDb, createPool, OWNER_URL } from './index';
import type { LabDef } from './seed/labs-data';
import { seedLab } from './seed/seed-lab';
import { TARIFF_DECISION } from './seed/tariff-data';

export type LabSetup = {
  code: string;
  nameAr: string;
  nameEn: string;
  city?: string;
  phone?: string;
  ownerUsername: string;
  ownerNameAr: string;
  ownerNameEn?: string;
  ownerPassword: string;
};

export async function setupLab(input: LabSetup, url = OWNER_URL): Promise<void> {
  if (!/^[a-z0-9][a-z0-9-]{1,39}$/.test(input.code)) throw new Error('The lab code may use small letters, digits and "-" (2 to 40 characters).');
  if (input.ownerPassword.length < 8) throw new Error('The owner password needs at least 8 characters.');
  const pool = createPool(url, 2);
  const db = createDb(pool);
  try {
    const existing = await db.execute(sql`select code from labs`);
    if (existing.rows.length) throw new Error(`This server already has a lab (${existing.rows.map((r) => r.code).join(', ')}).`);
    const def: LabDef = {
      code: input.code,
      nameAr: input.nameAr,
      nameEn: input.nameEn,
      taglineAr: '',
      taglineEn: '',
      city: input.city ?? '',
      addressAr: '',
      addressEn: '',
      phone: input.phone ?? '',
      email: '',
      directorNameAr: input.ownerNameAr,
      directorNameEn: input.ownerNameEn ?? input.ownerNameAr,
      directorTitleAr: '',
      directorTitleEn: '',
      brandColor: '#2347B0',
      logoSvg: '',
      branches: [{ code: 'MAIN', ar: 'الفرع الرئيسي', en: 'Main branch', main: true }],
      users: [{ username: input.ownerUsername, nameAr: input.ownerNameAr, nameEn: input.ownerNameEn ?? input.ownerNameAr, roles: ['owner'] }],
      payers: [{ code: 'PUBLIC', en: 'General public', ar: 'عموم', kind: 'public', unitPrice: TARIFF_DECISION.unitPrice }],
      instruments: [],
      patients: 0,
    };
    await seedLab(db, def, input.ownerPassword, { demo: false });
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const file = process.argv[2];
  if (!file) {
    console.error('Usage: tsx src/setup-lab.ts <settings.json>');
    process.exit(1);
  }
  setupLab(JSON.parse(readFileSync(file, 'utf8')) as LabSetup)
    .then(() => console.log('Lab created.'))
    .catch((err) => {
      console.error(err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
