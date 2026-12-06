export type Sex = 'male' | 'female';
export type ResultFlag = 'N' | 'L' | 'H' | 'LL' | 'HH' | 'A';

export type RangeRow = {
  sex: 'any' | Sex;
  ageMinDays: number;
  ageMaxDays: number | null;
  low: number | null;
  high: number | null;
  criticalLow: number | null;
  criticalHigh: number | null;
  textRange: string | null;
  sampleTypeId?: string | null;
  instrumentId?: string | null;
  /** Only for pregnant patients (orders marked pregnant). */
  pregnant?: boolean;
  /** With `pregnant`: only in this trimester (1–3). */
  trimester?: number | null;
};

const DAY_MS = 86_400_000;

function toDate(value: string | Date): Date {
  if (value instanceof Date) return value;
  // Date-only strings are calendar dates; parse them at UTC midnight.
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : new Date(value);
}

/** Whole days between the birth date and `at`. */
export function ageInDays(birthDate: string | Date, at: Date = new Date()): number {
  const b = toDate(birthDate);
  const days = Math.floor((at.getTime() - b.getTime()) / DAY_MS);
  return Math.max(0, days);
}

export function ageParts(birthDate: string | Date, at: Date = new Date()): { years: number; months: number; days: number } {
  const b = toDate(birthDate);
  let years = at.getUTCFullYear() - b.getUTCFullYear();
  let months = at.getUTCMonth() - b.getUTCMonth();
  let days = at.getUTCDate() - b.getUTCDate();
  if (days < 0) {
    months -= 1;
    const prevMonthDays = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 0)).getUTCDate();
    days += prevMonthDays;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years: Math.max(0, years), months: Math.max(0, months), days: Math.max(0, days) };
}

/** Short age label: years for adults, months for infants, days for newborns. */
export function formatAge(birthDate: string | Date, lang: 'ar' | 'en' = 'en', at: Date = new Date()): string {
  const { years, months, days } = ageParts(birthDate, at);
  if (years >= 2) return lang === 'ar' ? `${years} سنة` : `${years} y`;
  const totalMonths = years * 12 + months;
  if (totalMonths >= 1) return lang === 'ar' ? `${totalMonths} شهر` : `${totalMonths} mo`;
  return lang === 'ar' ? `${days} يوم` : `${days} d`;
}

/** Estimate a birth date from an age entered at the desk. Returns an ISO date (YYYY-MM-DD). */
export function birthDateFromAge(value: number, unit: 'years' | 'months' | 'days', at: Date = new Date()): string {
  const d = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
  if (unit === 'years') {
    d.setUTCFullYear(d.getUTCFullYear() - value);
    // Middle of the year keeps the estimate stable for the whole year.
    d.setUTCMonth(0, 1);
  } else if (unit === 'months') {
    d.setUTCMonth(d.getUTCMonth() - value);
  } else {
    d.setUTCDate(d.getUTCDate() - value);
  }
  return d.toISOString().slice(0, 10);
}

export type RangeContext = {
  sex: Sex;
  ageDays: number;
  sampleTypeId?: string | null;
  instrumentId?: string | null;
  /** The order is marked pregnant. */
  pregnant?: boolean;
  /** Trimester of the pregnancy (1–3) when known. */
  trimester?: number | null;
};

/**
 * Pick the most specific range that applies: specimen match beats instrument match, which
 * beats a pregnancy row (a trimester row first), which beats a sex-specific row, which beats
 * the narrowest age band. Pregnancy rows apply only to orders marked pregnant, and trimester
 * rows only when the order's trimester matches; otherwise the usual rows apply.
 */
export function selectRange<T extends RangeRow>(ranges: T[], ctx: RangeContext): T | null {
  let best: T | null = null;
  let bestScore = -Infinity;
  for (const r of ranges) {
    if (r.sex !== 'any' && r.sex !== ctx.sex) continue;
    if (ctx.ageDays < r.ageMinDays) continue;
    if (r.ageMaxDays !== null && ctx.ageDays > r.ageMaxDays) continue;
    if (r.sampleTypeId && r.sampleTypeId !== ctx.sampleTypeId) continue;
    if (r.instrumentId && r.instrumentId !== ctx.instrumentId) continue;
    if (r.pregnant && !ctx.pregnant) continue;
    if (r.trimester && r.trimester !== ctx.trimester) continue;
    const span = (r.ageMaxDays ?? 50_000) - r.ageMinDays;
    const score =
      (r.sampleTypeId ? 1000 : 0) +
      (r.instrumentId ? 100 : 0) +
      (r.pregnant ? 50 : 0) +
      (r.trimester ? 20 : 0) +
      (r.sex !== 'any' ? 10 : 0) -
      span / 100_000;
    if (score > bestScore) {
      best = r;
      bestScore = score;
    }
  }
  return best;
}

/** Flag a numeric value against a range. Normal is inclusive: low ≤ value ≤ high. */
export function flagNumeric(value: number | null | undefined, range: RangeRow | null): { flag: ResultFlag | null; isCritical: boolean } {
  if (value === null || value === undefined || Number.isNaN(value) || !range) return { flag: null, isCritical: false };
  if (range.criticalLow !== null && value < range.criticalLow) return { flag: 'LL', isCritical: true };
  if (range.criticalHigh !== null && value > range.criticalHigh) return { flag: 'HH', isCritical: true };
  if (range.low !== null && value < range.low) return { flag: 'L', isCritical: false };
  if (range.high !== null && value > range.high) return { flag: 'H', isCritical: false };
  if (range.low === null && range.high === null) return { flag: null, isCritical: false };
  return { flag: 'N', isCritical: false };
}

/** The same answer as labs write it in Arabic or English, keyed by `answerKey`. */
const ANSWER_SYNONYMS: Record<string, string> = {
  'سالب': 'negative',
  'سلبي': 'negative',
  'غير متفاعل': 'negative',
  'non-reactive': 'negative',
  'nonreactive': 'negative',
  'ايجابي': 'positive',
  'موجب': 'positive',
  'متفاعل': 'positive',
  'reactive': 'positive',
  'طبيعي': 'normal',
  // A test that detects something reads "Not detected" where others read "Negative".
  'not detected': 'negative',
  'غير مكشوف': 'negative',
  'لم يكشف': 'negative',
  'undetected': 'negative',
  'not detectable': 'negative',
  'detected': 'positive',
  'مكشوف': 'positive',
  'متوافق': 'compatible',
  'غير متوافق': 'incompatible',
  'لا يوجد': 'none',
  // A genotype without the variant.
  'wild-type': 'normal',
  'wild type': 'normal',
  'النمط البري': 'normal',
};
/** The answers above, as one word each. */
const KNOWN_ANSWERS = new Set(Object.values(ANSWER_SYNONYMS));
/** Answer words that may start a longer description, e.g. "Negative for HLA-B27"; longest first. */
const ANSWER_HEADS = [...new Set([...Object.keys(ANSWER_SYNONYMS), ...Object.values(ANSWER_SYNONYMS)])].sort((a, b) => b.length - a.length);

/** Lower case, one space, unified Arabic letters, no edge punctuation. */
function answerKey(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/^[\s.:،,-]+|[\s.:،,-]+$/g, '');
}

/** "سالب" and "Negative" are the same answer; so are "Negative for HLA-B27" and "Negative". */
function canonicalAnswer(key: string): string {
  const same = ANSWER_SYNONYMS[key];
  if (same) return same;
  const head = ANSWER_HEADS.find((h) => key.startsWith(`${h} `));
  return head ? (ANSWER_SYNONYMS[head] ?? head) : key;
}

/** A limit, a range of numbers or a labelled value: "< 0.35", "70 – 750", "HbA2: 1.5 – 3.5%". */
const DESCRIBES = /[<>≤≥:]|\d\s*[–-]\s*\d/;

/**
 * The normal answers in a range's text: alternatives separated by "/", "|" or ";", without
 * remarks in brackets ("1/80" and "CD16/56" are one value). A text that also describes the
 * normal finding ("normochromic normocytic red cells…", "< 0.35", "HbA: 95 – 98%") is guidance
 * for the reader: only the well-known answers in it (negative, normal…) are compared.
 */
function expectedAnswers(textRange: string): string[] {
  const known = new Set<string>();
  const plain = new Set<string>();
  let describes = false;
  for (const part of textRange.replace(/\([^()]*\)/g, ' ').split(/[|;]|(?<!\d)\/|\/(?!\d)/)) {
    const key = answerKey(part);
    if (!key) continue;
    const answer = canonicalAnswer(key);
    if (KNOWN_ANSWERS.has(answer)) known.add(answer);
    else if (DESCRIBES.test(key) || key.split(' ').length > 3) describes = true;
    else plain.add(answer);
  }
  return [...known, ...(describes ? [] : plain)];
}

/** A titre ("1/160", "1:160", "< 1/80") as its dilution. */
function titre(key: string): { below: boolean; dilution: number } | null {
  const m = /^([<≤]\s*)?1\s*[/:]\s*(\d+)$/.exec(key);
  return m ? { below: !!m[1], dilution: Number(m[2]) } : null;
}

/**
 * Flag a text or option result. The range's textRange holds the expected (normal) answers,
 * separated by "/", e.g. "Negative" or "Yellow/Pale yellow". Anything else is abnormal ("A").
 * Arabic and English answers match ("سالب" is "Negative", "Not detected" too); remarks in
 * brackets are ignored, a titre limit ("< 1/80") compares dilutions, and a range text that only
 * describes the normal finding does not flag.
 */
export function flagText(value: string | null | undefined, range: RangeRow | null): ResultFlag | null {
  if (!value || !range?.textRange) return null;
  const actual = answerKey(value);
  if (!actual) return null;
  if (actual === answerKey(range.textRange)) return 'N';
  // "< 1/80": a titre below the limit is normal, 1/80 and above are not.
  const limit = titre(answerKey(range.textRange.replace(/\([^()]*\)/g, ' ')));
  const found = titre(actual);
  if (limit?.below && found) return found.dilution < limit.dilution || (found.below && found.dilution <= limit.dilution) ? 'N' : 'A';
  const expected = expectedAnswers(range.textRange);
  if (!expected.length) return null;
  return expected.includes(canonicalAnswer(actual)) ? 'N' : 'A';
}

/** Parse what a technician or an analyzer typed: "5.4", "< 0.5", ">1000", "5,4". */
export function parseNumericValue(input: string | number | null | undefined): { value: number | null; qualifier: '<' | '>' | null } {
  if (input === null || input === undefined) return { value: null, qualifier: null };
  if (typeof input === 'number') return { value: Number.isFinite(input) ? input : null, qualifier: null };
  const s = input
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/٫/g, '.')
    .replace(/,/g, '.');
  const m = /^([<>]=?)?\s*(-?\d+(?:\.\d+)?)/.exec(s);
  if (!m) return { value: null, qualifier: null };
  const qualifier = m[1] ? (m[1].startsWith('<') ? '<' : '>') : null;
  return { value: Number(m[2]), qualifier };
}

/** Printable reference text: "13.0 – 17.0", "< 200", "> 60", or the configured text. */
export function formatRange(range: Pick<RangeRow, 'low' | 'high' | 'textRange'> | null, decimals = 1): string {
  if (!range) return '';
  const f = (n: number) => n.toFixed(decimals);
  if (range.low !== null && range.high !== null) return `${f(range.low)} – ${f(range.high)}`;
  if (range.high !== null) return `< ${f(range.high)}`;
  if (range.low !== null) return `> ${f(range.low)}`;
  return range.textRange ?? '';
}

/** True when the change from the previous value is larger than the configured percentage. */
export function deltaExceeded(current: number | null, previous: number | null, pct: number | null | undefined): boolean {
  if (current === null || previous === null || pct === null || pct === undefined || previous === 0) return false;
  return (Math.abs(current - previous) / Math.abs(previous)) * 100 > pct;
}

/** Round a value for display using the analyte's decimals, without changing what is stored. */
export function formatValue(value: number | null | undefined, decimals: number): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '';
  return value.toFixed(Math.max(0, Math.min(6, decimals)));
}
