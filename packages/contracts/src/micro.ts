/**
 * Microbiology: organisms (bacteria), antibiotics with their breakpoints, culture specimens, and
 * the culture & sensitivity result entered on a "culture" analyte.
 */
import { z } from 'zod';

const uuid = z.string().uuid();
const optText = (max = 500) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));
const optNumber = (min: number, max: number) =>
  z
    .number()
    .min(min)
    .max(max)
    .nullish()
    .transform((v) => (v === undefined ? null : v));
const code = (max = 20) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._+/-]*$/, 'invalid_code');
const sortOrder = z.number().int().min(0).max(99_999).default(0);

export const MICRO_GROUPS = ['enterobacterales', 'staphylococcus', 'streptococcus', 'enterococcus', 'pseudomonas', 'acinetobacter', 'haemophilus', 'fungi', 'other'] as const;
export type MicroGroupKey = (typeof MICRO_GROUPS)[number];
export const MICRO_GRAMS = ['negative', 'positive', 'fungus', 'other'] as const;
export const CULTURE_OUTCOME_KEYS = ['pending', 'no_growth', 'growth', 'normal_flora', 'contaminated'] as const;

/* ================================================================== lists */

export type MicroOrganismRow = {
  id: string;
  code: string;
  name: string;
  nameAr: string | null;
  gram: (typeof MICRO_GRAMS)[number];
  breakpointGroup: MicroGroupKey;
  isActive: boolean;
  sortOrder: number;
  /** Cultures that reported it. */
  useCount: number;
};

export type MicroAntibioticRow = {
  id: string;
  code: string;
  name: string;
  nameAr: string | null;
  drugClass: string | null;
  tradeNames: string | null;
  diskContent: string | null;
  breakpointGroup: MicroGroupKey | 'all';
  resistantMax: number | null;
  susceptibleMin: number | null;
  urineOnly: boolean;
  standard: string | null;
  isActive: boolean;
  sortOrder: number;
};

export type MicroSpecimenRow = { id: string; code: string; nameAr: string; nameEn: string; isActive: boolean; sortOrder: number };

export type MicroLists = { organisms: MicroOrganismRow[]; antibiotics: MicroAntibioticRow[]; specimens: MicroSpecimenRow[] };

export const microOrganismInput = z.object({
  code: code(30),
  name: z.string().trim().min(1).max(200),
  nameAr: optText(200),
  gram: z.enum(MICRO_GRAMS).default('negative'),
  breakpointGroup: z.enum(MICRO_GROUPS).default('other'),
  isActive: z.boolean().default(true),
  sortOrder,
});

export const microAntibioticInput = z
  .object({
    code: code(20),
    name: z.string().trim().min(1).max(200),
    nameAr: optText(200),
    drugClass: optText(120),
    tradeNames: optText(500),
    diskContent: optText(40),
    breakpointGroup: z.enum(['all', ...MICRO_GROUPS]).default('all'),
    resistantMax: optNumber(0, 100),
    susceptibleMin: optNumber(0, 100),
    urineOnly: z.boolean().default(false),
    standard: optText(80),
    isActive: z.boolean().default(true),
    sortOrder,
  })
  .superRefine((v, ctx) => {
    if (v.resistantMax !== null && v.susceptibleMin !== null && v.resistantMax >= v.susceptibleMin) {
      ctx.addIssue({ code: 'custom', path: ['susceptibleMin'], message: 'breakpoints_order' });
    }
  });

export const microSpecimenInput = z.object({
  code: code(20),
  nameAr: z.string().trim().min(1).max(200),
  nameEn: z.string().trim().min(1).max(200),
  isActive: z.boolean().default(true),
  sortOrder,
});

/* ================================================================== culture result */

const sir = z.enum(['S', 'I', 'R']);

export const cultureSensitivitySchema = z.object({
  antibioticId: uuid.nullable(),
  code: z.string().trim().min(1).max(20),
  name: z.string().trim().min(1).max(200),
  tradeNames: z.string().trim().max(500).nullable().default(null),
  zone: z.number().min(0).max(100).nullable().default(null),
  mic: z.string().trim().max(20).nullable().default(null),
  resistantMax: z.number().min(0).max(100).nullable().default(null),
  susceptibleMin: z.number().min(0).max(100).nullable().default(null),
  result: sir.nullable().default(null),
  manual: z.boolean().default(false),
});

export const cultureOrganismSchema = z.object({
  key: z.string().trim().min(1).max(40),
  organismId: uuid.nullable(),
  name: z.string().trim().min(1).max(200),
  group: z.enum(MICRO_GROUPS).default('other'),
  colonyCount: z.string().trim().max(60).nullable().default(null),
  note: z.string().trim().max(500).nullable().default(null),
  sensitivities: z.array(cultureSensitivitySchema).max(80).default([]),
});

const examText = (max: number) => z.string().trim().max(max).nullable().default(null);
export const cultureDirectExamSchema = z.object({
  wbc: examText(60),
  rbc: examText(60),
  epithelial: examText(60),
  gram: examText(200),
  other: examText(500),
});

export const cultureDataSchema = z
  .object({
    specimenId: uuid.nullable().default(null),
    specimen: z.string().trim().max(200).nullable().default(null),
    outcome: z.enum(CULTURE_OUTCOME_KEYS),
    incubation: z.string().trim().max(60).nullable().default(null),
    organisms: z.array(cultureOrganismSchema).max(4).default([]),
    remarks: z.string().trim().max(2000).nullable().default(null),
    printRemarks: z.boolean().default(true),
    printTradeNames: z.boolean().default(true),
    /** Direct (microscopic) examination; older cultures have none. */
    directExam: cultureDirectExamSchema.nullish(),
    /** Print the direct examination on the report (default yes). */
    printDirectExam: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.outcome === 'growth' && v.organisms.length === 0) ctx.addIssue({ code: 'custom', path: ['organisms'], message: 'organism_required' });
  });

export type CultureSensitivity = z.output<typeof cultureSensitivitySchema>;
export type CultureOrganism = z.output<typeof cultureOrganismSchema>;
export type CultureResult = z.output<typeof cultureDataSchema>;
export type CultureDirectExam = z.output<typeof cultureDirectExamSchema>;
