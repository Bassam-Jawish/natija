/**
 * Culture & sensitivity rules shared by the server, the demo and the screens.
 *
 * Disk diffusion: the inhibition zone (mm) is read against two limits of the antibiotic row in
 * use: zone >= susceptibleMin → S, zone <= resistantMax → R, anything between → I. When only one
 * limit is set (drugs without an "intermediate" category), the other side of it is the opposite.
 */

export type SirResult = 'S' | 'I' | 'R';
export type BreakpointGroup =
  | 'enterobacterales'
  | 'staphylococcus'
  | 'streptococcus'
  | 'enterococcus'
  | 'pseudomonas'
  | 'acinetobacter'
  | 'haemophilus'
  | 'fungi'
  | 'other';

export const BREAKPOINT_GROUPS: readonly BreakpointGroup[] = [
  'enterobacterales',
  'staphylococcus',
  'streptococcus',
  'enterococcus',
  'pseudomonas',
  'acinetobacter',
  'haemophilus',
  'fungi',
  'other',
];

export const CULTURE_OUTCOMES = ['pending', 'no_growth', 'growth', 'normal_flora', 'contaminated'] as const;
export type CultureOutcomeKey = (typeof CULTURE_OUTCOMES)[number];

/** Common colony counts for urine cultures, as printed. */
export const COLONY_COUNTS = ['< 10^3 CFU/mL', '10^3 CFU/mL', '10^4 CFU/mL', '5 x 10^4 CFU/mL', '10^5 CFU/mL', '> 10^5 CFU/mL'] as const;

/** S, I or R for a zone diameter; null when there is no zone or no limit to read it against. */
export function interpretZone(zone: number | null | undefined, resistantMax: number | null | undefined, susceptibleMin: number | null | undefined): SirResult | null {
  if (zone === null || zone === undefined || !Number.isFinite(zone)) return null;
  const s = susceptibleMin ?? null;
  const r = resistantMax ?? null;
  if (s === null && r === null) return null;
  if (s !== null && zone >= s) return 'S';
  if (r !== null && zone <= r) return 'R';
  if (s !== null && r !== null) return 'I';
  return s !== null ? 'R' : 'S';
}

/** Limits as text for screens and reports: "R ≤ 13 · S ≥ 18". */
export function breakpointLabel(resistantMax: number | null | undefined, susceptibleMin: number | null | undefined): string {
  const parts: string[] = [];
  if (resistantMax !== null && resistantMax !== undefined) parts.push(`R ≤ ${resistantMax}`);
  if (susceptibleMin !== null && susceptibleMin !== undefined) parts.push(`S ≥ ${susceptibleMin}`);
  return parts.join(' · ');
}

type AntibioticRow = { id: string; code: string; breakpointGroup: string; isActive: boolean; sortOrder: number; name: string };

/**
 * The antibiotic rows that apply to an organism group: its own rows, plus the "all" rows of drugs
 * that have no row for that group. Ordered by sort order, then name.
 */
export function antibioticsForGroup<T extends AntibioticRow>(rows: T[], group: string | null | undefined): T[] {
  const active = rows.filter((r) => r.isActive);
  const own = group ? active.filter((r) => r.breakpointGroup === group) : [];
  const ownCodes = new Set(own.map((r) => r.code.toUpperCase()));
  const general = active.filter((r) => r.breakpointGroup === 'all' && !ownCodes.has(r.code.toUpperCase()));
  return [...own, ...general].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

type CultureLike = {
  outcome: CultureOutcomeKey;
  specimen?: string | null;
  incubation?: string | null;
  organisms: Array<{ name: string; colonyCount?: string | null }>;
};

const OUTCOME_TEXT: Record<CultureOutcomeKey, string> = {
  pending: 'Culture in progress',
  no_growth: 'No growth',
  growth: 'Growth',
  normal_flora: 'Normal flora',
  contaminated: 'Contaminated sample, please repeat',
};

/** One line for worklists and the result value, e.g. "Growth of Escherichia coli (> 10^5 CFU/mL)". */
export function cultureSummary(c: CultureLike): string {
  if (c.outcome === 'growth' && c.organisms.length) {
    const names = c.organisms.map((o) => (o.colonyCount ? `${o.name} (${o.colonyCount})` : o.name));
    return `Growth of ${names.join(' + ')}`;
  }
  if (c.outcome === 'no_growth' && c.incubation) return `No growth after ${c.incubation}`;
  return OUTCOME_TEXT[c.outcome];
}

/** Abnormal flag for a culture: "A" when an organism grew, normal for no growth or normal flora. */
export function cultureFlag(c: Pick<CultureLike, 'outcome' | 'organisms'>): 'A' | 'N' | null {
  if (c.outcome === 'growth' && c.organisms.length) return 'A';
  if (c.outcome === 'no_growth' || c.outcome === 'normal_flora') return 'N';
  return null;
}
