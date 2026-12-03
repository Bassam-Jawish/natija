/**
 * Staff points: every recorded piece of work earns its author points, so the lab can see who
 * carries the load and who does it well. The lab can change the points per action in settings.
 */

export const POINT_ACTIONS = [
  'patient.create',
  'order.create',
  'payment.create',
  'sample.collect',
  'sample.receive',
  'result.enter',
  'result.verify',
  'result.validate',
  'result.critical_call',
  'report.release',
  'report.deliver',
  'qc.run',
] as const;
export type PointAction = (typeof POINT_ACTIONS)[number];

export const DEFAULT_POINTS: Record<PointAction, number> = {
  'patient.create': 2,
  'order.create': 3,
  'payment.create': 1,
  'sample.collect': 2,
  'sample.receive': 1,
  'result.enter': 1,
  'result.verify': 2,
  'result.validate': 2,
  'result.critical_call': 5,
  'report.release': 1,
  'report.deliver': 1,
  'qc.run': 3,
};

/** Names of the actions for exports and printouts (the screens use the locale files). */
export const POINT_LABELS: Record<PointAction, { ar: string; en: string }> = {
  'patient.create': { ar: 'تسجيل مريض', en: 'Register a patient' },
  'order.create': { ar: 'إنشاء طلب', en: 'Create an order' },
  'payment.create': { ar: 'استلام دفعة', en: 'Take a payment' },
  'sample.collect': { ar: 'سحب عينة', en: 'Collect a sample' },
  'sample.receive': { ar: 'استلام عينة في القسم', en: 'Receive a sample at the bench' },
  'result.enter': { ar: 'إدخال نتيجة', en: 'Enter a result' },
  'result.verify': { ar: 'تدقيق نتيجة', en: 'Verify a result' },
  'result.validate': { ar: 'المصادقة على نتيجة', en: 'Validate a result' },
  'result.critical_call': { ar: 'إبلاغ قيمة حرجة', en: 'Call a critical value' },
  'report.release': { ar: 'إصدار تقرير', en: 'Release a report' },
  'report.deliver': { ar: 'إرسال تقرير', en: 'Send a report' },
  'qc.run': { ar: 'تشغيل ضبط الجودة', en: 'Run quality control' },
};

/** The lab's points per action: its own values where set, the defaults otherwise. */
export function pointRules(overrides?: Record<string, number> | null): Record<PointAction, number> {
  const out = { ...DEFAULT_POINTS };
  for (const action of POINT_ACTIONS) {
    const v = overrides?.[action];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) out[action] = v;
  }
  return out;
}

export type PointCounts = Partial<Record<PointAction, number>>;

/** Total points for counts of actions. */
export function pointsFor(counts: PointCounts, rules: Record<PointAction, number>): number {
  let total = 0;
  for (const action of POINT_ACTIONS) total += (counts[action] ?? 0) * rules[action];
  return total;
}

/**
 * Staff in order of points, most first, with a competition rank: equal points share a rank and
 * the next rank skips (1, 2, 2, 4).
 */
export function rankByPoints<T extends { points: number }>(list: readonly T[], name: (x: T) => string): Array<T & { rank: number }> {
  const sorted = [...list].sort((a, b) => b.points - a.points || name(a).localeCompare(name(b)));
  let rank = 0;
  let last = Number.NaN;
  return sorted.map((x, i) => {
    if (x.points !== last) {
      rank = i + 1;
      last = x.points;
    }
    return { ...x, rank };
  });
}

/** The first day (YYYY-MM-DD) of the week holding `day`; weeks start on `startsOn` (0 Sunday … 6 Saturday). */
export function weekStartOf(day: string, startsOn: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() - startsOn + 7) % 7));
  return d.toISOString().slice(0, 10);
}
