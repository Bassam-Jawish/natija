/**
 * The lab's reference guide (reference-guide-data.ts) as catalog data: for each tariff test that
 * reports a result of its own, the reference ranges for men, for women and in pregnancy (by
 * trimester where the guide gives them), the unit where the guide corrects the tariff, and the
 * guide's notes for the staff.
 *
 * A cell such as "19.9 – 79.3", "≤ 41", "< 0.40 (سالب)" or "العلاجي: 10 – 30" becomes limits,
 * and the guide's wording stays the printed reference whenever the limits alone would say less.
 * A cell with several values ("المصل: 4.0 – 20.0 | سوائل: < 40") becomes a row for each specimen
 * or trimester, the normal value of an interpretation scale, or one row with the widest limits
 * when the values are alternatives (posture, phase of the cycle, time of day). Text and option
 * results keep the guide's wording as their normal answers. The few cells that read differently
 * are set out in GUIDE_OVERRIDES.
 */
import { flagText, formatRange } from '@natija/domain';
import type { AnalyteDef, RangeDef } from './catalog-data';
import { PREGNANCY_CHANGES, REFERENCE_GUIDE, type GuideRow } from './reference-guide-data';
import type { TariffRow } from './tariff-data';

type Limits = { low: number | null; high: number | null; decimals: number };

/** One value of a cell: "المصل: 4.0 – 20.0" has the label "المصل" and the limits 4.0–20.0. */
type Part = { label: string; text: string; limits: Limits | null };

/**
 * How the values of a cell with several of them make up the ranges: a row for each trimester or
 * specimen, the normal value of an interpretation scale, the widest limits of alternatives, the
 * first value, or the value in the analyte's unit ("الحرة: 3.3 – 19.4 mg/L | الكلية: 170–370 mg/dL").
 */
type Reading = 'trimester' | 'specimen' | 'scale' | 'widest' | 'first' | 'unit';

/** A guide cell read for one group of patients, before it becomes a RangeDef. */
type Row = { low: number | null; high: number | null; decimals: number; text: string; sample?: string; trimester?: 1 | 2 | 3 };

/** Cells the rules above would read wrongly, by test code. */
type Override = {
  /** How to read the cells with several values. */
  reading?: Reading;
  /** All the ranges, in place of those read from the guide. */
  ranges?: RangeDef[];
  /** The pregnancy ranges, in place of those read from the guide. */
  pregnancy?: RangeDef[];
  /** Ranges to add, e.g. for a specimen the guide gives in its notes. */
  extra?: RangeDef[];
  /** The unit of the result, where the tariff's unit does not match the guide's values. */
  unit?: string;
  /** The guide describes the test rather than a normal result: its text goes in the test's notes. */
  describes?: true;
};

/** A range for pregnant patients. */
export const pregnant = (r: RangeDef): RangeDef => ({ sex: 'female', pregnant: true, ...r });

/**
 * Pregnancy rows for each trimester, and one with the widest of their limits (and the guide's
 * wording) for a pregnancy whose trimester is not known.
 */
export function trimesterRows(text: string, rows: [RangeDef, RangeDef, RangeDef], common: RangeDef = {}): RangeDef[] {
  const byTrimester = rows.map((r, i) => pregnant({ ...common, trimester: (i + 1) as 1 | 2 | 3, ...r }));
  const lows = byTrimester.map((r) => r.low ?? null);
  const highs = byTrimester.map((r) => r.high ?? null);
  const general = pregnant({
    ...common,
    low: lows.every((v) => v !== null) ? Math.min(...(lows as number[])) : null,
    high: highs.every((v) => v !== null) ? Math.max(...(highs as number[])) : null,
    text,
  });
  return [general, ...byTrimester];
}

const GUIDE_OVERRIDES: Record<string, Override> = {
  // The notes give the limit in another specimen.
  ACE: { extra: [{ sample: 'CSF', high: 2.5, text: 'في CSF: < 2.5 U/L' }] },
  ALUMINIUM: { extra: [{ sample: 'URINE', high: 15, text: 'في البول: < 15 µg/L' }] },
  // The guide's values are in another unit than the tariff's.
  ALDO: { unit: 'ng/dL' },
  BROMIDE: { unit: 'mg/dL' },
  HAV_IGG: { unit: 'mIU/mL' },
  HAV_TOTAL: { unit: 'mIU/mL' },
  HAV_IGM: { unit: 'Index' },
  HBC_IGG: { unit: 'Index' },
  HBC_IGM: { unit: 'Index' },
  HBC_TOTAL: { unit: 'Index' },
  HBE_AB: { unit: 'Index' },
  HBE_AG: { unit: 'Index' },
  HDV_IGM: { unit: 'Index' },
  HDV_TOTAL: { unit: 'Index' },
  HTLV: { unit: 'Index' },
  SYPHILIS: { unit: 'Index' },
  PERT_IGM: { unit: 'Index' },
  HIT: { unit: 'OD' },
  HCY_U: { unit: 'µmol/24h' },
  IF_AB: { unit: 'AU/mL' },
  PFT_ADP: { unit: '%' },
  PFT_ASPI: { unit: '%' },
  PFT_COL: { unit: '%' },
  PFT_RISTO_C: { unit: '%' },
  PFT_RISTO: { unit: '%' },
  PFT_TRAP: { unit: '%' },
  VITB6: { unit: 'ng/mL' },
  CTX: { unit: 'ng/mL' },
  B2M_U: { unit: 'µg/L' },
  // Two measures in one cell: the one in the analyte's unit.
  C1INH: { reading: 'unit' },
  KAPPA: { reading: 'unit' },
  LAMBDA: { reading: 'unit' },
  // Whole blood and serum: the tariff's specimen is serum.
  MANGANESE: { ranges: [{ low: 0.5, high: 1.3, text: 'المصل: 0.5 – 1.3' }, { sample: 'WB', low: 4, high: 15, text: 'الدم: 4.0 – 15.0 (يرتفع قليلاً في الحمل)' }] },
  // Pregnancy values given by trimester inside a remark.
  CORTISOL: { pregnancy: [pregnant({ trimester: 2, low: 10, high: 42 }), pregnant({ trimester: 3, low: 12, high: 50 })] },
  E2: { pregnancy: [pregnant({ low: 150, high: 30000, text: 'يرتفع بشدة (T1: 150–3000 | T3: حتى 30,000)' }), pregnant({ trimester: 1, low: 150, high: 3000 })] },
  // Screening values in MoM, not in the result's unit.
  PAPPA: { ranges: [pregnant({ text: '0.5 – 2.5 MoM (الأسبوع 11–13+6)' })] },
  FBHCG: { pregnancy: [pregnant({ text: '0.5 – 2.0 MoM (الأسبوع 11–13+6)' })] },
  // The pregnancy value is the target for mothers with PKU, not a normal range.
  PHE: { ranges: [{ low: 0.6, high: 1.8, text: '0.6 – 1.8 mg/dL (35 – 110 µmol/L)', note: 'المستهدف لمرضى PKU الحوامل: 2–6 mg/dL' }] },
  // A ratio in per cent, while the result is in ng/mL.
  FPSA: { ranges: [{ sex: 'male', text: 'نسبة الحر/الكلي > 25% (تقلل احتمال الخباثة)' }] },
  // The cost of the dose, not a result.
  XYLOSE_DOSE: { ranges: [] },
  // What the test reports, not a normal result.
  HLA_CW: { describes: true },
  HLA_DQ: { describes: true },
  PRP: { describes: true },
  // The answer first, so a result can be compared with it.
  MPS_U: { ranges: [{ text: 'البالغون: < 5.0 mg/mmol Cr (حسب العمر)' }] },
  // Amniotic fluid: the normal result for the foetus.
  KARYO_AF: { ranges: [{ text: '46,XY / 46,XX (للجنين: طبيعي)' }] },
  BTHAL_AF: { ranges: [{ text: 'سليم / حامل غير مصاب (للجنين)' }] },
};

export const guideByNo = new Map<number, GuideRow>(REFERENCE_GUIDE.map((g) => [g.no, g]));

/* ------------------------------------------------------------------ reading a cell */

const NUM = String.raw`\d+(?:\.\d+)?`;
const LESS = String.raw`(?:[<≤]|أقل من|حتى|لغاية|يصل)`;
const MORE = String.raw`(?:[>≥]|أكثر من|أعلى من)`;
const DASH = String.raw`\s*–\s*`;

/** Limit patterns; at the same position the earlier pattern wins ("< 2.0 – 3.0" is one limit). */
const PATTERNS: [RegExp, (m: RegExpExecArray) => [string | null, string | null]][] = [
  // A screening cut-off: below it is negative ("Cut-off: 500–1000" keeps the stricter one).
  [new RegExp(`(?:الحد الفاصل\\s*)?(?:Cut-?off|الحد الفاصل)\\s*:?\\s*(${NUM})`, 'i'), (m) => [null, m[1]!]],
  [new RegExp(`${LESS}\\s*(${NUM})${DASH}(${NUM})`), (m) => [null, m[2]!]],
  [new RegExp(`${MORE}\\s*(${NUM})${DASH}(${NUM})`), (m) => [m[1]!, null]],
  [new RegExp(`(${NUM})${DASH}(${NUM})`), (m) => [m[1]!, m[2]!]],
  [new RegExp(`${LESS}\\s*(${NUM})`), (m) => [null, m[1]!]],
  [new RegExp(`${MORE}\\s*(${NUM})`), (m) => [m[1]!, null]],
];

/** One space, one kind of dash between numbers, no thousands separators. */
export function cleanText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(/(\d),(\d{3})(?!\d)/g, '$1$2')
    .replace(/(\d)\s*[–—−‐-]\s*(?=\d)/g, '$1 – ')
    .trim();
}

const fraction = (n: string) => (n.split('.')[1] ?? '').length;

/** The first limits written in a text, or null when it has none. */
export function parseLimits(text: string): Limits | null {
  // Titres ("1:20") and changes ("يرتفع بنسبة 30–50%") are not limits.
  const value = cleanText(text)
    .replace(/\d+:\d+/g, ' ')
    .replace(new RegExp(`بنسبة\\s*${NUM}(?:${DASH}${NUM})?\\s*%?`, 'g'), ' ');
  let best: { index: number; m: RegExpExecArray; read: (m: RegExpExecArray) => [string | null, string | null] } | null = null;
  for (const [re, read] of PATTERNS) {
    const m = re.exec(value);
    if (m && (!best || m.index < best.index)) best = { index: m.index, m, read };
  }
  if (!best) return null;
  const [low, high] = best.read(best.m);
  const lowN = low === null ? null : Number(low);
  const highN = high === null ? null : Number(high);
  if (lowN !== null && highN !== null && lowN > highN) return null;
  const digits = Math.max(low === null ? 0 : fraction(low), high === null ? 0 : fraction(high));
  // A one-sided limit under 100 gets at least one decimal so results near it read clearly.
  const cutoff = lowN === null ? highN : highN === null ? lowN : null;
  const decimals = cutoff !== null && cutoff < 100 ? Math.max(digits, 1) : digits;
  return { low: lowN, high: highN, decimals: Math.min(decimals, 3) };
}

const stripBrackets = (text: string) => {
  let out = text;
  for (let i = 0; i < 3; i++) out = out.replace(/\([^()]*\)/g, ' ');
  return out.replace(/\s+/g, ' ').replace(/ :/g, ':').trim();
};

/** Split "label: value" at the last colon outside brackets that is not a titre ("1:20"). */
function splitLabel(text: string): { label: string; value: string } {
  let depth = 0;
  let at = -1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ':' && depth === 0 && !(/\d/.test(text[i - 1] ?? '') && /\d/.test(text[i + 1] ?? ''))) at = i;
  }
  return at < 0 ? { label: '', value: text } : { label: text.slice(0, at).trim(), value: text.slice(at + 1).trim() };
}

/** Limits written as alternatives ("< 100 (مثالي) / < 130"): the widest of them. */
function widest(list: Limits[]): Limits {
  const lows = list.map((l) => l.low);
  const highs = list.map((l) => l.high);
  return {
    low: lows.every((v) => v !== null) ? Math.min(...(lows as number[])) : null,
    high: highs.every((v) => v !== null) ? Math.max(...(highs as number[])) : null,
    decimals: Math.max(...list.map((l) => l.decimals)),
  };
}

/** The limits of one value: from its text, else from the first bracket that has some. */
function readPart(text: string): Part {
  const { label, value } = splitLabel(text);
  const choices = stripBrackets(value)
    .split(' / ')
    .map(parseLimits)
    .filter((l): l is Limits => l !== null);
  let limits = choices.length ? widest(choices) : null;
  if (!limits) {
    for (const m of value.matchAll(/\(([^()]*)\)/g)) {
      // "(20–30 سنة: 115–340)": the value after the label, unless the label is a cut-off.
      const inner = splitLabel(m[1]!);
      limits = parseLimits(/cut-?off|الحد الفاصل/i.test(inner.label) ? m[1]! : inner.value);
      if (limits) break;
    }
  }
  return { label, text, limits };
}

/** Split at "|" outside brackets. */
function splitTop(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === '|' && depth === 0) {
      out.push(text.slice(start, i));
      start = i + 1;
    }
  }
  out.push(text.slice(start));
  return out.map((p) => p.trim()).filter(Boolean);
}

export function readCell(cell: string): Part[] {
  return splitTop(cleanText(cell)).map(readPart);
}

/* ------------------------------------------------------------------ several values in a cell */

const TRIMESTER_LABEL: [RegExp, 1 | 2 | 3][] = [
  [/^(T1|الثلث الأول)\b/, 1],
  [/^(T2|الثلث الثاني)\b/, 2],
  [/^(T3|الثلث الثالث)\b/, 3],
];
const trimesterOf = (label: string) => TRIMESTER_LABEL.find(([re]) => re.test(label))?.[1];

/** Specimen named in a label; "blood" means the test's own blood specimen. */
const SPECIMEN_LABEL: [RegExp, string][] = [
  [/(CSF|الدماغي|الشوكي)/i, 'CSF'],
  [/(سوائل|السائل الجنبي|سائل الجنب|الحبن|Fluid)/i, 'BF'],
  [/(البول|بول|Urine)/i, 'URINE'],
  [/(البراز|Stool)/i, 'STOOL'],
  [/(المنوي|Semen)/i, 'SEMEN'],
  [/(الأمنيوسي|السلى|Amniotic)/i, 'AMN'],
  [/(المفصلي|Synovial)/i, 'SYN'],
  [/(العرق|Sweat)/i, 'SWEAT'],
  [/(المصل|مصل|البلازما|بلازما|الدم|Serum|Plasma|Blood)/i, 'BLOOD'],
];
const specimenOf = (label: string) => SPECIMEN_LABEL.find(([re]) => re.test(label))?.[1];

/** Labels of a scale whose value is the normal one. */
const NORMAL_LABEL = /(طبيعي|سالب|مثالي|مرغوب|كاف|Negative|Normal|Optimal|Desirable)/i;
const SCALE_LABEL = /(طبيعي|سالب|إيجابي|ايجابي|موجب|مشكوك|حدي|مرتفع|منخفض|نقص|كاف|كفاية|سمي|خطر|مثالي|مرغوب|مقبول|مناعي|Negative|Positive|Equivocal|Borderline|Normal|High|Low|Optimal|Desirable|Toxic)/i;

function readingOf(parts: Part[]): Reading {
  if (parts.every((p) => trimesterOf(p.label))) return 'trimester';
  if (parts.every((p) => specimenOf(p.label))) return 'specimen';
  if (parts.some((p) => SCALE_LABEL.test(p.text))) return 'scale';
  return 'widest';
}

const bloodSample = (t: TariffRow) => t.samples.find((s) => s === 'SER' || s === 'WB' || s === 'PLC' || s === 'ABG') ?? 'SER';

/** The value as it would print from its limits, for comparing with the guide's wording. */
const same = (a: string, b: string) => a.replace(/[\s–—−-]/g, '') === b.replace(/[\s–—−-]/g, '');

function rowOf(limits: Limits | null, text: string, extra: Partial<Row> = {}): Row {
  return { low: limits?.low ?? null, high: limits?.high ?? null, decimals: limits?.decimals ?? 0, text, ...extra };
}

/** The rows of one cell: one row, or one for each specimen or trimester. */
function cellRows(cell: string, t: TariffRow, reading?: Reading): Row[] {
  const text = cleanText(cell);
  const parts = readCell(cell);
  if (parts.length <= 1) return [rowOf(parts[0]?.limits ?? null, text)];
  const how = reading ?? readingOf(parts);
  if (how === 'trimester') return parts.map((p) => rowOf(p.limits, splitLabel(p.text).value, { trimester: trimesterOf(p.label) }));
  if (how === 'specimen') {
    const own = t.samples[0] ?? 'SER';
    const rows = parts.map((p) => {
      const s = specimenOf(p.label)!;
      return rowOf(p.limits, p.text, { sample: s === 'BLOOD' ? bloodSample(t) : s });
    });
    const main = rows.find((r) => r.sample === own) ?? rows[0]!;
    return [{ ...main, sample: undefined, text: splitLabel(main.text).value }, ...rows.filter((r) => r !== main && r.sample !== own)];
  }
  if (how === 'scale' || how === 'first' || how === 'unit') {
    const chosen =
      (how === 'scale' ? parts.find((p) => NORMAL_LABEL.test(p.text) && p.limits) : undefined) ??
      (how === 'unit' && t.unit ? parts.find((p) => p.text.includes(t.unit!) && p.limits) : undefined) ??
      parts.find((p) => p.limits);
    return [rowOf(chosen?.limits ?? null, text)];
  }
  const withLimits = parts.flatMap((p) => (p.limits ? [p.limits] : []));
  return [rowOf(withLimits.length ? widest(withLimits) : null, text)];
}

/* ------------------------------------------------------------------ men, women, pregnancy */

const NOT_APPLICABLE = /^غير منطبق/;
const SAME_WORDING = /^(نفس (المجال|التوصيف|الفصائل|المعيار|القيم)|يبقى ضمن المجال)/;

/** The first word of a cell's answer ("سالب" in "سالب (Negative)"). */
const leadWord = (cell: string) => stripBrackets(splitLabel(cleanText(cell)).value).split(/[\s،:]/)[0] ?? '';

/** True when `cell` adds nothing to `base`: the same text, "the same range", or a shorter form of it. */
function sameAs(cell: string, base: string): boolean {
  const c = cleanText(cell);
  const b = cleanText(base);
  if (c === b || SAME_WORDING.test(c)) return true;
  if (b.startsWith(c) || stripBrackets(b).startsWith(stripBrackets(c))) return true;
  // "سالب" after "< 0.40 (سالب)": the same answer without the limits.
  return !/\d/.test(c) && parseLimits(stripBrackets(b)) !== null && b.includes(c);
}

/** "يرتفع … (حتى 40 – 80)": the guide gives how high it may go, not a new lower limit. */
const RISES_TO = /(حتى|يصل|لغاية)/;

/* ------------------------------------------------------------------ results */

export type GuideAnalyte = Pick<AnalyteDef, 'unit' | 'decimals' | 'ranges'>;

/** The row of the pregnancy sheet on each analyte it covers (a word of the row's test name). */
const PREGNANCY_SHEET: Record<string, string> = {
  HGB: '(Hb)',
  WBC: '(WBC)',
  ALP: '(ALP)',
  ALB: 'Albumin',
  CREA: 'Creatinine',
  UREA: 'Urea',
  TSH: 'TSH',
  T3: 'Total T3',
  T4: 'Total T3',
  DDIMER: 'D-Dimer',
  FIB: 'Fibrinogen',
  PROT_S: 'Protein S',
  PROT_S_ACT: 'Protein S',
  PROT_S_FREE: 'Protein S',
  ESR: 'ESR',
  CHOL: 'Cholesterol',
  TG: 'Cholesterol',
  BILE_ACIDS: 'Bile Acids',
};

/** The pregnancy sheet's explanation of how the analyte changes in pregnancy. */
export function pregnancyNote(code: string): string | undefined {
  const word = PREGNANCY_SHEET[code];
  return word ? PREGNANCY_CHANGES.find((c) => c.test.includes(word))?.explanation : undefined;
}

/** The guide's notes on a tariff line, for the staff (with what the test reports, where the guide describes it). */
export function guideNotes(no: number | undefined, code?: string): string | undefined {
  const g = no === undefined ? undefined : guideByNo.get(no);
  if (!g) return undefined;
  const describes = code && GUIDE_OVERRIDES[code]?.describes ? cleanText(g.male) : '';
  return [describes, g.notes.trim()].filter(Boolean).join(' — ') || undefined;
}

type Draft = Row & { sex: 'any' | 'male' | 'female'; pregnant?: boolean; note?: string };

function numericRanges(t: TariffRow, g: GuideRow, o: Override): { rows: Draft[]; decimals: number } {
  const drafts: Draft[] = [];
  const maleNa = NOT_APPLICABLE.test(g.male);
  const femaleNa = NOT_APPLICABLE.test(g.female);
  const femaleSame = !maleNa && !femaleNa && sameAs(g.female, g.male);
  const maleRows = maleNa ? [] : cellRows(g.male, t, o.reading);
  let femaleRows = femaleNa ? [] : femaleSame ? maleRows : cellRows(g.female, t, o.reading);
  const maleMain = maleRows.find((r) => !r.sample);
  // "سالب (إيجابي يعني مناعة سابقة)" after "سالب (< 0.5 U/mL)": the men's limits, with the women's wording.
  if (!femaleSame && maleMain && femaleRows.every((r) => r.low === null && r.high === null) && leadWord(g.female) === leadWord(g.male)) {
    femaleRows = [{ ...maleMain, text: cleanText(g.female) }];
  }
  if (femaleSame) drafts.push(...maleRows.map((r) => ({ ...r, sex: 'any' as const })));
  else {
    drafts.push(...maleRows.map((r) => ({ ...r, sex: 'male' as const })));
    drafts.push(...femaleRows.map((r) => ({ ...r, sex: 'female' as const })));
  }
  const female = femaleRows.find((r) => !r.sample) ?? femaleRows[0];
  const pregnantNa = NOT_APPLICABLE.test(g.pregnant) || femaleNa;
  const femaleText = femaleSame ? g.male : g.female;
  if (o.pregnancy) {
    for (const r of o.pregnancy) drafts.push({ ...rowOf(null, r.text ?? ''), low: r.low ?? null, high: r.high ?? null, decimals: 0, sex: 'female', pregnant: true, trimester: r.trimester });
  } else if (!pregnantNa && !sameAs(g.pregnant, femaleText) && !sameAs(g.pregnant, g.male)) {
    const rows = cellRows(g.pregnant, t, o.reading).filter((r) => !r.sample);
    const byTrimester = rows.filter((r) => r.trimester);
    if (byTrimester.length) {
      // All three trimesters: also the widest limits, for a pregnancy of unknown trimester.
      if (byTrimester.length === 3) drafts.push({ ...rowOf(widest(byTrimester.map((r) => ({ low: r.low, high: r.high, decimals: r.decimals }))), cleanText(g.pregnant)), sex: 'female', pregnant: true });
      drafts.push(...byTrimester.map((r) => ({ ...r, sex: 'female' as const, pregnant: true })));
    } else {
      const p = rows[0]!;
      const text = cleanText(g.pregnant);
      if (p.low === null && p.high === null) {
        // Only described ("يرتفع قليلاً في الثلث الثالث"): the women's limits with the guide's remark.
        if (female) drafts.push({ ...female, sample: undefined, sex: 'female', pregnant: true, text: `${female.text} · ${text}` });
      } else {
        const low = p.low === null && RISES_TO.test(text) ? (female?.low ?? null) : p.low;
        drafts.push({ ...p, low, sex: 'female', pregnant: true, text });
      }
    }
  }
  const decimals = Math.max(0, ...drafts.filter((r) => r.low !== null || r.high !== null).map((r) => r.decimals));
  return { rows: drafts, decimals };
}

/** Option answers that are the normal result. */
const NORMAL_OPTION = new Set(['Negative', 'Not detected', 'Compatible']);

function textRanges(g: GuideRow, a: AnalyteDef): Draft[] {
  const drafts: Draft[] = [];
  const maleNa = NOT_APPLICABLE.test(g.male);
  const femaleNa = NOT_APPLICABLE.test(g.female);
  const femaleSame = !maleNa && !femaleNa && (sameAs(g.female, g.male) || leadWord(g.female) === leadWord(g.male));
  const answer = (cell: string, pregnancy = false): { text: string } => {
    const text = cleanText(cell);
    const options = a.type === 'option' ? (a.options ?? []) : [];
    if (!options.length) return { text };
    // An option result flags against its answers. Keep the guide's wording when it names one of
    // them, or when it flags none (a blood group, a remark on pregnancy); else lead it with the
    // normal answer: "Compatible · سالب (عدم وجود أضداد نوعية للمعطي DSA)".
    const flags = options.map((o) => flagText(o, { textRange: text } as never));
    if (flags.includes('N')) return { text };
    if (flags.every((f) => f === null) && (pregnancy || !NORMAL_OPTION.has(options[0]!))) return { text };
    return { text: `${options[0]} · ${text}` };
  };
  if (femaleSame) drafts.push({ ...rowOf(null, ''), ...answer(g.male), sex: 'any' });
  else {
    if (!maleNa) drafts.push({ ...rowOf(null, ''), ...answer(g.male), sex: 'male' });
    if (!femaleNa) drafts.push({ ...rowOf(null, ''), ...answer(g.female), sex: 'female' });
  }
  const femaleText = femaleSame ? g.male : g.female;
  if (!NOT_APPLICABLE.test(g.pregnant) && !femaleNa && !sameAs(g.pregnant, femaleText) && leadWord(g.pregnant) !== leadWord(femaleText)) {
    drafts.push({ ...rowOf(null, ''), ...answer(g.pregnant, true), sex: 'female', pregnant: true });
  }
  return drafts;
}

function toRangeDef(r: Draft, decimals: number): RangeDef {
  const limits = r.low !== null || r.high !== null;
  const printed = limits ? formatRange({ low: r.low, high: r.high, textRange: null }, decimals) : '';
  const text = limits && same(printed, r.text) ? null : r.text || null;
  return {
    ...(r.sex !== 'any' ? { sex: r.sex } : {}),
    ...(r.low !== null ? { low: r.low } : {}),
    ...(r.high !== null ? { high: r.high } : {}),
    ...(text ? { text } : {}),
    ...(r.sample ? { sample: r.sample } : {}),
    ...(r.pregnant ? { pregnant: true } : {}),
    ...(r.trimester ? { trimester: r.trimester } : {}),
    ...(r.note ? { note: r.note } : {}),
  };
}

/**
 * The unit, decimals and reference ranges the guide gives a tariff analyte; the analyte as it is
 * when the guide has nothing for it.
 */
export function guideAnalyte(t: TariffRow, a: AnalyteDef): AnalyteDef {
  const g = guideByNo.get(t.no);
  if (!g) return a;
  const o = GUIDE_OVERRIDES[a.code] ?? {};
  const unit = o.unit ?? a.unit;
  if (o.describes) return { ...a, unit, ranges: undefined };
  if (o.ranges) {
    const limits = o.ranges.flatMap((r) => [r.low, r.high]).filter((n): n is number => typeof n === 'number');
    const decimals = limits.length ? Math.max(...limits.map((n) => fraction(String(n))), 1) : a.decimals;
    return { ...a, unit, decimals, ranges: [...o.ranges, ...(o.extra ?? [])] };
  }
  if (a.type === 'numeric') {
    const { rows, decimals } = numericRanges(t, g, o);
    const ranges = rows.map((r) => toRangeDef(r, decimals));
    return { ...a, unit, decimals, ranges: [...ranges, ...(o.extra ?? [])] };
  }
  const ranges = textRanges(g, a).map((r) => toRangeDef(r, 0));
  return { ...a, unit, ranges: [...ranges, ...(o.extra ?? [])] };
}
