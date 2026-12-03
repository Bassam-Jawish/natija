/**
 * Reading an identity document from a barcode scanner at reception.
 *
 * USB and Bluetooth scanners work as keyboards: they type what the barcode holds, followed by
 * Enter. ID card barcodes hold the holder's fields one after another, separated by a character
 * such as "#", "|" or a line break, sometimes with labels ("الاسم: محمد"). Passports and newer
 * cards also carry a machine-readable zone (MRZ) that 2D scanners read too. This parser accepts
 * all of these and returns only what it recognised; the receptionist checks the form before saving.
 *
 * It runs in the browser and needs no camera or secure context, so it works on a lab LAN over http.
 */
import { normalizeText } from './arabic';

export type IdCardFields = {
  nationalId?: string;
  firstNameAr?: string;
  fatherNameAr?: string;
  motherNameAr?: string;
  lastNameAr?: string;
  firstNameEn?: string;
  lastNameEn?: string;
  /** YYYY-MM-DD */
  birthDate?: string;
  sex?: 'male' | 'female';
  birthPlace?: string;
  address?: string;
};

export type IdCardRead = {
  fields: IdCardFields;
  /** Which layout was recognised. */
  format: 'mrz' | 'labelled' | 'delimited' | 'none';
  /** The text after decoding, for showing what the scanner sent. */
  text: string;
};

/** Order of unlabelled name fields on Syrian ID cards: name, family name, father, mother, birth place. */
export const ID_CARD_NAME_ORDER = ['firstNameAr', 'lastNameAr', 'fatherNameAr', 'motherNameAr', 'birthPlace'] as const;
export type IdCardNameField = (typeof ID_CARD_NAME_ORDER)[number];

const ARABIC = /[؀-ۿ]/;

/**
 * Scanners set to a Windows keyboard sometimes send Arabic bytes as Latin-1 letters ("ÇáÇÓã").
 * When the text has no Arabic but many such letters, read the bytes again as Windows-1256.
 */
export function repairArabicMojibake(text: string): string {
  if (ARABIC.test(text)) return text;
  const high = [...text].filter((c) => c.charCodeAt(0) >= 0xc0 && c.charCodeAt(0) <= 0xff).length;
  if (high < 3 || [...text].some((c) => c.charCodeAt(0) > 0xff)) return text;
  try {
    const bytes = Uint8Array.from([...text].map((c) => c.charCodeAt(0)));
    const decoded = new TextDecoder('windows-1256').decode(bytes);
    return ARABIC.test(decoded) ? decoded : text;
  } catch {
    return text;
  }
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function validDate(y: number, m: number, d: number): string | null {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** A date written as 1990-05-17, 1990/05/17, 17-05-1990, 17/05/1990, 17.05.1990 or 19900517. */
export function parseLooseDate(input: string): string | null {
  const t = input.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(t);
  if (m) return validDate(+m[1]!, +m[2]!, +m[3]!);
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t);
  if (m) return validDate(+m[3]!, +m[2]!, +m[1]!);
  m = /^((?:19|20)\d{2})(\d{2})(\d{2})$/.exec(t);
  if (m) return validDate(+m[1]!, +m[2]!, +m[3]!);
  return null;
}

function parseSex(token: string): 'male' | 'female' | null {
  const t = normalizeText(token);
  if (['ذكر', 'm', 'male', 'masculin'].includes(t)) return 'male';
  if (['انثي', 'f', 'female', 'feminin'].includes(t)) return 'female';
  return null;
}

/* ------------------------------------------------------------------ MRZ (passports, ID cards) */

const MRZ_LINE = /^[A-Z0-9<]{28,44}$/;

function mrzDate(yymmdd: string, past: boolean): string | null {
  if (!/^\d{6}$/.test(yymmdd)) return null;
  const yy = +yymmdd.slice(0, 2);
  const now = new Date().getUTCFullYear() % 100;
  const century = past && yy > now ? 1900 : 2000;
  return validDate(century + yy, +yymmdd.slice(2, 4), +yymmdd.slice(4, 6));
}

function mrzNames(field: string): { last?: string; first?: string } {
  const [last, given] = field.split('<<');
  const clean = (s: string | undefined) => (s ?? '').replace(/<+/g, ' ').trim();
  const out: { last?: string; first?: string } = {};
  const l = clean(last);
  const g = clean(given);
  if (l) out.last = l.charAt(0) + l.slice(1).toLowerCase();
  if (g) out.first = g.split(' ').map((w) => w.charAt(0) + w.slice(1).toLowerCase()).join(' ');
  return out;
}

function readMrz(lines: string[]): IdCardFields | null {
  const mrz = lines.map((l) => l.replace(/\s+/g, '').toUpperCase()).filter((l) => MRZ_LINE.test(l));
  if (mrz.length < 2) return null;
  const fields: IdCardFields = {};
  if (mrz.length >= 3 && mrz[0]!.length === 30) {
    // TD1 (ID cards): document line, birth/sex line, names.
    const [l1, l2, l3] = mrz as [string, string, string];
    const optional = l1.slice(15, 30).replace(/</g, '');
    if (/^\d{8,14}$/.test(optional)) fields.nationalId = optional;
    const birth = mrzDate(l2.slice(0, 6), true);
    if (birth) fields.birthDate = birth;
    const sex = l2.charAt(7);
    if (sex === 'M') fields.sex = 'male';
    if (sex === 'F') fields.sex = 'female';
    const names = mrzNames(l3);
    if (names.first) fields.firstNameEn = names.first;
    if (names.last) fields.lastNameEn = names.last;
    return fields;
  }
  // TD3 (passports): names on the first line, birth/sex/personal number on the second.
  const [l1, l2] = mrz as [string, string];
  if (!l1.startsWith('P')) return null;
  const names = mrzNames(l1.slice(5));
  if (names.first) fields.firstNameEn = names.first;
  if (names.last) fields.lastNameEn = names.last;
  const birth = mrzDate(l2.slice(13, 19), true);
  if (birth) fields.birthDate = birth;
  const sex = l2.charAt(20);
  if (sex === 'M') fields.sex = 'male';
  if (sex === 'F') fields.sex = 'female';
  const personal = l2.slice(28, 42).replace(/</g, '');
  if (/^\d{8,14}$/.test(personal)) fields.nationalId = personal;
  return fields;
}

/* ------------------------------------------------------------------ labelled and delimited text */

const LABELS: Array<{ field: keyof IdCardFields | 'birth'; words: string[] }> = [
  { field: 'nationalId', words: ['الرقم الوطني', 'رقم وطني', 'الرقم الشخصي', 'national id', 'national no', 'national number', 'id no'] },
  { field: 'fatherNameAr', words: ['اسم الاب', 'الاب', 'father'] },
  { field: 'motherNameAr', words: ['اسم الام', 'الام', 'mother'] },
  { field: 'lastNameAr', words: ['النسبه', 'الكنيه', 'اللقب', 'العائله', 'الشهره', 'surname', 'family name', 'last name'] },
  { field: 'birth', words: ['مكان وتاريخ الولاده', 'محل وتاريخ الولاده', 'تاريخ الولاده', 'date of birth', 'birth date', 'dob'] },
  { field: 'birthPlace', words: ['مكان الولاده', 'محل الولاده', 'place of birth'] },
  { field: 'sex', words: ['الجنس', 'sex', 'gender'] },
  { field: 'address', words: ['العنوان', 'محل القيد', 'القيد', 'address'] },
  { field: 'firstNameAr', words: ['الاسم', 'اسم', 'first name', 'given name', 'name'] },
];

function labelOf(raw: string): (typeof LABELS)[number]['field'] | null {
  const key = normalizeText(raw);
  // Longest labels first, so "اسم الاب" wins over "اسم".
  let best: { field: (typeof LABELS)[number]['field']; len: number } | null = null;
  for (const l of LABELS) {
    for (const w of l.words) {
      if (key === w && (!best || w.length > best.len)) best = { field: l.field, len: w.length };
    }
  }
  return best?.field ?? null;
}

function isNameToken(t: string): boolean {
  return /^[\p{L}\s'.-]+$/u.test(t) && /\p{L}{2,}/u.test(t);
}

function setName(fields: IdCardFields, field: keyof IdCardFields, value: string): void {
  const v = value.trim();
  if (!v) return;
  if (field === 'firstNameAr' || field === 'lastNameAr' || field === 'fatherNameAr' || field === 'motherNameAr') {
    if (ARABIC.test(v)) (fields as Record<string, string>)[field] = v;
    else if (field === 'firstNameAr') fields.firstNameEn = v;
    else if (field === 'lastNameAr') fields.lastNameEn = v;
    else (fields as Record<string, string>)[field] = v;
    return;
  }
  (fields as Record<string, string>)[field] = v;
}

/** Place and date in one field, e.g. "دمشق 1990/05/17". */
function splitPlaceAndDate(value: string): { place?: string; date?: string } {
  const m = /(\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|\d{8})/.exec(value);
  if (!m) return { place: value.trim() || undefined };
  const date = parseLooseDate(m[1]!) ?? undefined;
  const place = value.replace(m[1]!, '').replace(/[,،-]+/g, ' ').trim() || undefined;
  return { place, date };
}

/**
 * Read the fields of an identity document from what a barcode scanner typed. `nameOrder` is the
 * order of unlabelled name fields (Syrian ID cards by default).
 */
export function parseIdCard(raw: string, nameOrder: readonly IdCardNameField[] = ID_CARD_NAME_ORDER): IdCardRead {
  const text = repairArabicMojibake(raw ?? '').replace(/\u0000/g, '').trim();
  if (!text) return { fields: {}, format: 'none', text };

  const lines = text.split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean);
  const mrz = readMrz(lines);
  if (mrz && Object.keys(mrz).length) return { fields: mrz, format: 'mrz', text };

  const parts = text
    .split(/[#|;^~\t\r\n]+|\s{3,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const fields: IdCardFields = {};
  const dates: string[] = [];
  const names: string[] = [];
  let labelled = false;

  for (const part of parts) {
    const colon = /^([^:=]{2,40})[:=]\s*(.*)$/.exec(part);
    const field = colon ? labelOf(colon[1]!) : null;
    if (colon && field) {
      labelled = true;
      const value = colon[2]!.trim();
      if (!value) continue;
      if (field === 'nationalId') {
        const digits = value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g, '');
        if (digits) fields.nationalId = digits;
      } else if (field === 'sex') {
        const sex = parseSex(value);
        if (sex) fields.sex = sex;
      } else if (field === 'birth') {
        const { place, date } = splitPlaceAndDate(value);
        if (date) fields.birthDate = date;
        if (place && !fields.birthPlace) fields.birthPlace = place;
      } else {
        setName(fields, field, value);
      }
      continue;
    }

    const digits = part.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
    if (/^\d{11}$/.test(digits) || (/^\d{9,14}$/.test(digits) && !parseLooseDate(digits))) {
      if (!fields.nationalId || digits.length === 11) fields.nationalId = digits;
      continue;
    }
    const date = parseLooseDate(digits);
    if (date) {
      dates.push(date);
      continue;
    }
    const sex = parseSex(part);
    if (sex) {
      fields.sex = sex;
      continue;
    }
    const placeDate = splitPlaceAndDate(part);
    if (placeDate.date && placeDate.place && isNameToken(placeDate.place)) {
      dates.push(placeDate.date);
      if (!fields.birthPlace) fields.birthPlace = placeDate.place;
      continue;
    }
    if (isNameToken(part)) names.push(part);
  }

  // The birth date is the earliest date on the card (the others are issue and expiry dates).
  if (!fields.birthDate && dates.length) fields.birthDate = [...dates].sort()[0];

  const free = nameOrder.filter((f) => !fields[f]);
  names.forEach((n, i) => {
    const field = free[i];
    if (field) setName(fields, field, n);
  });

  const found = Object.keys(fields).length > 0;
  return { fields, format: !found ? 'none' : labelled ? 'labelled' : 'delimited', text };
}
