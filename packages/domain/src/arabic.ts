/**
 * Arabic-aware normalisation for search and duplicate detection: strips diacritics and tatweel,
 * unifies alef/hamza forms, taa marbuta, alef maqsura, and Arabic-Indic digits.
 */
export function normalizeText(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .normalize('NFKC')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s+-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildSearchText(parts: Array<string | null | undefined>): string {
  return normalizeText(parts.filter(Boolean).join(' '));
}

/** Full Arabic name in Syrian order: first, father, family. The mother's name is stored separately. */
export function joinName(...parts: Array<string | null | undefined>): string {
  return parts
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(' ');
}

function tokens(s: string): string[] {
  return normalizeText(s).split(' ').filter(Boolean);
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n]!;
}

/** 0..1 similarity between two names, tolerant of spelling variants and missing middle names. */
export function nameSimilarity(a: string, b: string): number {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.length || !tb.length) return 0;
  let matched = 0;
  const used = new Set<number>();
  for (const x of ta) {
    let bestJ = -1;
    let best = 0;
    tb.forEach((y, j) => {
      if (used.has(j)) return;
      const sim = 1 - levenshtein(x, y) / Math.max(x.length, y.length);
      if (sim > best) {
        best = sim;
        bestJ = j;
      }
    });
    if (bestJ >= 0 && best >= 0.75) {
      used.add(bestJ);
      matched += best;
    }
  }
  return matched / Math.max(ta.length, tb.length);
}

export type DuplicateCandidate = {
  fullNameAr: string;
  birthDate: string;
  sex: 'male' | 'female';
  phone?: string | null;
};

function tokenSimilarity(x: string | undefined, y: string | undefined): number {
  if (!x || !y) return 0;
  return 1 - levenshtein(x, y) / Math.max(x.length, y.length);
}

/**
 * True when both names have the same first name and the same family name (allowing a spelling
 * slip), whatever comes between: "محمد الأحمد" and "محمد خالد الأحمد" are the same person as far
 * as the desk can tell from a first and a last name.
 */
export function sameFirstAndLastName(a: string, b: string): boolean {
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.length < 2 || tb.length < 2) return false;
  return tokenSimilarity(ta[0], tb[0]) >= 0.8 && tokenSimilarity(ta[ta.length - 1], tb[tb.length - 1]) >= 0.8;
}

/** Score how likely two records are the same person, with human-readable reasons. */
export function duplicateScore(a: DuplicateCandidate, b: DuplicateCandidate): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 0;
  const sim = Math.max(nameSimilarity(a.fullNameAr, b.fullNameAr), sameFirstAndLastName(a.fullNameAr, b.fullNameAr) ? 0.92 : 0);
  if (sim >= 0.6) {
    score += sim * 60;
    reasons.push('name');
  }
  if (a.birthDate && b.birthDate && a.birthDate.slice(0, 4) === b.birthDate.slice(0, 4)) {
    score += a.birthDate === b.birthDate ? 25 : 15;
    reasons.push('birth');
  } else if (a.birthDate && b.birthDate && Math.abs(Number(a.birthDate.slice(0, 4)) - Number(b.birthDate.slice(0, 4))) > 2) {
    // A birth year far from the record's makes a same-name record a different person (a relative).
    score -= 20;
  }
  if (a.sex === b.sex) score += 5;
  else score -= 30;
  const pa = (a.phone ?? '').replace(/\D/g, '').slice(-9);
  const pb = (b.phone ?? '').replace(/\D/g, '').slice(-9);
  if (pa && pa === pb) {
    score += 30;
    reasons.push('phone');
  }
  return { score: Math.max(0, Math.min(100, Math.round(score))), reasons };
}

/**
 * How well a test matches what was typed at reception, best first: 5 exact code or short name,
 * 4 exact other name (alias), 3 code or short name starting with it, 2 an alias containing it,
 * 1 every word found in the names, codes or aliases, 0 no match. Arabic is compared without
 * hamza and taa marbuta differences.
 */
export function testMatchRank(
  test: { code: string; shortName?: string | null; aliases?: readonly string[] | null; nameAr: string; nameEn: string },
  typed: string,
): number {
  const term = normalizeText(typed);
  if (!term) return 1;
  const code = normalizeText(test.code);
  const short = normalizeText(test.shortName);
  if (code === term || short === term) return 5;
  const aliases = (test.aliases ?? []).map(normalizeText);
  if (aliases.includes(term)) return 4;
  if (code.startsWith(term) || (short && short.startsWith(term))) return 3;
  if (aliases.some((a) => a.includes(term))) return 2;
  const hay = normalizeText([test.nameAr, test.nameEn, test.code, test.shortName ?? '', ...(test.aliases ?? [])].join(' '));
  return term.split(' ').every((w) => hay.includes(w)) ? 1 : 0;
}
