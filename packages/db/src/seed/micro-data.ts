/**
 * Microbiology starter lists: organisms, culture specimens and antibiotics with disk-diffusion
 * breakpoints (zone diameters in mm: R = resistant at or below, S = susceptible at or above).
 *
 * IMPORTANT: the limits are a starting point taken from published CLSI M100 disk-diffusion tables
 * (EUCAST for fusidic acid). Breakpoints change between editions and differ by organism, site and
 * disk content. Each lab's microbiologist must check every row against the edition the lab
 * follows before reporting patients. Rows without limits are read by the technician (S/I/R by hand).
 * Trade names are common brands; add the local ones doctors prescribe by.
 */
import { interpretZone } from '@natija/domain';
import type { CultureData, MicroGroup } from '../schema';

export type OrganismDef = { code: string; name: string; gram: 'positive' | 'negative' | 'fungus' | 'other'; group: MicroGroup };
export type AntibioticDef = {
  code: string;
  name: string;
  cls: string;
  trade?: string;
  disk?: string;
  group?: MicroGroup | 'all';
  r?: number | null;
  s?: number | null;
  urine?: boolean;
  standard?: string;
};
export type SpecimenDef = { code: string; en: string; ar: string };

export const MICRO_ORGANISMS: OrganismDef[] = [
  { code: 'ECOLI', name: 'Escherichia coli', gram: 'negative', group: 'enterobacterales' },
  { code: 'KPN', name: 'Klebsiella pneumoniae', gram: 'negative', group: 'enterobacterales' },
  { code: 'KOX', name: 'Klebsiella oxytoca', gram: 'negative', group: 'enterobacterales' },
  { code: 'KAE', name: 'Klebsiella aerogenes', gram: 'negative', group: 'enterobacterales' },
  { code: 'PMI', name: 'Proteus mirabilis', gram: 'negative', group: 'enterobacterales' },
  { code: 'PVU', name: 'Proteus vulgaris', gram: 'negative', group: 'enterobacterales' },
  { code: 'ECL', name: 'Enterobacter cloacae', gram: 'negative', group: 'enterobacterales' },
  { code: 'CFR', name: 'Citrobacter freundii', gram: 'negative', group: 'enterobacterales' },
  { code: 'SMA', name: 'Serratia marcescens', gram: 'negative', group: 'enterobacterales' },
  { code: 'MMO', name: 'Morganella morganii', gram: 'negative', group: 'enterobacterales' },
  { code: 'SAL', name: 'Salmonella spp.', gram: 'negative', group: 'enterobacterales' },
  { code: 'STY', name: 'Salmonella Typhi', gram: 'negative', group: 'enterobacterales' },
  { code: 'SHI', name: 'Shigella spp.', gram: 'negative', group: 'enterobacterales' },
  { code: 'PAE', name: 'Pseudomonas aeruginosa', gram: 'negative', group: 'pseudomonas' },
  { code: 'ABA', name: 'Acinetobacter baumannii', gram: 'negative', group: 'acinetobacter' },
  { code: 'HIN', name: 'Haemophilus influenzae', gram: 'negative', group: 'haemophilus' },
  { code: 'MCA', name: 'Moraxella catarrhalis', gram: 'negative', group: 'other' },
  { code: 'NGO', name: 'Neisseria gonorrhoeae', gram: 'negative', group: 'other' },
  { code: 'SAU', name: 'Staphylococcus aureus', gram: 'positive', group: 'staphylococcus' },
  { code: 'SEP', name: 'Staphylococcus epidermidis', gram: 'positive', group: 'staphylococcus' },
  { code: 'SSA', name: 'Staphylococcus saprophyticus', gram: 'positive', group: 'staphylococcus' },
  { code: 'CONS', name: 'Coagulase-negative staphylococci', gram: 'positive', group: 'staphylococcus' },
  { code: 'SPY', name: 'Streptococcus pyogenes (group A)', gram: 'positive', group: 'streptococcus' },
  { code: 'SAG', name: 'Streptococcus agalactiae (group B)', gram: 'positive', group: 'streptococcus' },
  { code: 'SPN', name: 'Streptococcus pneumoniae', gram: 'positive', group: 'streptococcus' },
  { code: 'VSTR', name: 'Viridans group streptococci', gram: 'positive', group: 'streptococcus' },
  { code: 'EFA', name: 'Enterococcus faecalis', gram: 'positive', group: 'enterococcus' },
  { code: 'EFM', name: 'Enterococcus faecium', gram: 'positive', group: 'enterococcus' },
  { code: 'CAL', name: 'Candida albicans', gram: 'fungus', group: 'fungi' },
  { code: 'CNA', name: 'Candida spp. (non-albicans)', gram: 'fungus', group: 'fungi' },
];

export const MICRO_SPECIMENS: SpecimenDef[] = [
  { code: 'URINE_MS', en: 'Urine (mid-stream)', ar: 'بول (منتصف التبول)' },
  { code: 'URINE_CATH', en: 'Urine (catheter)', ar: 'بول (قثطرة)' },
  { code: 'STOOL', en: 'Stool', ar: 'براز' },
  { code: 'THROAT', en: 'Throat swab', ar: 'مسحة بلعوم' },
  { code: 'NASAL', en: 'Nasal swab', ar: 'مسحة أنف' },
  { code: 'EAR', en: 'Ear swab', ar: 'مسحة أذن' },
  { code: 'EYE', en: 'Eye swab', ar: 'مسحة عين' },
  { code: 'WOUND', en: 'Wound swab', ar: 'مسحة جرح' },
  { code: 'PUS', en: 'Pus', ar: 'قيح' },
  { code: 'SPUTUM', en: 'Sputum', ar: 'قشع' },
  { code: 'HVS', en: 'High vaginal swab', ar: 'مسحة مهبلية' },
  { code: 'URETHRAL', en: 'Urethral discharge', ar: 'مفرزات إحليلية' },
  { code: 'SEMEN', en: 'Semen', ar: 'سائل منوي' },
  { code: 'BLOOD', en: 'Blood', ar: 'دم' },
  { code: 'CSF', en: 'Cerebrospinal fluid', ar: 'سائل دماغي شوكي' },
  { code: 'FLUID', en: 'Body fluid', ar: 'سائل جسمي' },
  { code: 'CATH_TIP', en: 'Catheter tip', ar: 'رأس قثطرة' },
];

const CLSI = 'CLSI M100';

/** Rows for "all" groups use the Enterobacterales limits; other groups override them where they differ. */
const ANTIBIOTIC_ROWS: AntibioticDef[] = [
  // Penicillins
  { code: 'AMP', name: 'Ampicillin', cls: 'Penicillins', trade: 'Penbritin, Ampicillin', disk: '10 µg', r: 13, s: 17 },
  { code: 'AMX', name: 'Amoxicillin', cls: 'Penicillins', trade: 'Maxicillin, Dimaxil, Amox, Penamox', disk: '10 µg', r: 13, s: 17 },
  { code: 'AMC', name: 'Amoxicillin-clavulanate', cls: 'Penicillin + β-lactamase inhibitor', trade: 'Augmentin, Ogmentine, Amoclan', disk: '20/10 µg', r: 13, s: 18 },
  { code: 'SAM', name: 'Ampicillin-sulbactam', cls: 'Penicillin + β-lactamase inhibitor', trade: 'Unasyn, Sultamicillin', disk: '10/10 µg', r: 11, s: 15 },
  { code: 'TZP', name: 'Piperacillin-tazobactam', cls: 'Penicillin + β-lactamase inhibitor', trade: 'Tazocin', disk: '100/10 µg', r: 20, s: 25 },
  { code: 'AX', name: 'Ampicillin-cloxacillin', cls: 'Penicillins', trade: 'Ampiclox, Ampilux', disk: '', r: null, s: null },
  // Cephalosporins
  { code: 'CN', name: 'Cephalexin', cls: 'Cephalosporins (1st gen.)', trade: 'Keflex, Ceporex', disk: '30 µg (cefazolin as surrogate)', r: 14, s: 15, urine: true },
  { code: 'CFR', name: 'Cefadroxil', cls: 'Cephalosporins (1st gen.)', trade: 'Duricef, Cefadroxil', disk: '30 µg (cefazolin as surrogate)', r: 14, s: 15, urine: true },
  { code: 'CXM', name: 'Cefuroxime', cls: 'Cephalosporins (2nd gen.)', trade: 'Zinnat, Zinacef', disk: '30 µg', r: 14, s: 18 },
  { code: 'CEC', name: 'Cefaclor', cls: 'Cephalosporins (2nd gen.)', trade: 'Ceclor, Cefaclor', disk: '30 µg', r: 14, s: 18 },
  { code: 'FOX', name: 'Cefoxitin', cls: 'Cephamycins', trade: 'Mefoxin', disk: '30 µg', r: 14, s: 18 },
  { code: 'CFM', name: 'Cefixime', cls: 'Cephalosporins (3rd gen.)', trade: 'Suprax, Ceftix', disk: '5 µg', r: 15, s: 19 },
  { code: 'CTX', name: 'Cefotaxime', cls: 'Cephalosporins (3rd gen.)', trade: 'Claforan', disk: '30 µg', r: 22, s: 26 },
  { code: 'CRO', name: 'Ceftriaxone', cls: 'Cephalosporins (3rd gen.)', trade: 'Rocephin, Triaxone', disk: '30 µg', r: 19, s: 23 },
  { code: 'CAZ', name: 'Ceftazidime', cls: 'Cephalosporins (3rd gen.)', trade: 'Fortum', disk: '30 µg', r: 17, s: 21 },
  { code: 'FEP', name: 'Cefepime', cls: 'Cephalosporins (4th gen.)', trade: 'Maxipime', disk: '30 µg', r: 18, s: 25 },
  // Monobactam, carbapenems
  { code: 'ATM', name: 'Aztreonam', cls: 'Monobactams', trade: 'Azactam', disk: '30 µg', r: 17, s: 21 },
  { code: 'IPM', name: 'Imipenem', cls: 'Carbapenems', trade: 'Tienam', disk: '10 µg', r: 19, s: 23 },
  { code: 'MEM', name: 'Meropenem', cls: 'Carbapenems', trade: 'Meronem', disk: '10 µg', r: 19, s: 23 },
  { code: 'ETP', name: 'Ertapenem', cls: 'Carbapenems', trade: 'Invanz', disk: '10 µg', r: 18, s: 22 },
  // Aminoglycosides
  { code: 'GEN', name: 'Gentamicin', cls: 'Aminoglycosides', trade: 'Garamycin', disk: '10 µg', r: 14, s: 18 },
  { code: 'TOB', name: 'Tobramycin', cls: 'Aminoglycosides', trade: 'Nebcin, Tobrex', disk: '10 µg', r: 12, s: 17 },
  { code: 'AK', name: 'Amikacin', cls: 'Aminoglycosides', trade: 'Amikin', disk: '30 µg', r: 16, s: 20 },
  // Quinolones
  { code: 'CIP', name: 'Ciprofloxacin', cls: 'Fluoroquinolones', trade: 'Ciprobay, Cipro, Ciprocin', disk: '5 µg', r: 21, s: 26 },
  { code: 'LEV', name: 'Levofloxacin', cls: 'Fluoroquinolones', trade: 'Tavanic, Levoxin', disk: '5 µg', r: 16, s: 21 },
  { code: 'OFX', name: 'Ofloxacin', cls: 'Fluoroquinolones', trade: 'Tarivid', disk: '5 µg', r: 12, s: 16 },
  { code: 'NOR', name: 'Norfloxacin', cls: 'Fluoroquinolones', trade: 'Noroxin', disk: '10 µg', r: 12, s: 17, urine: true },
  { code: 'NA', name: 'Nalidixic acid', cls: 'Quinolones', trade: 'NegGram', disk: '30 µg', r: 13, s: 19, urine: true },
  // Urinary agents and others
  { code: 'F', name: 'Nitrofurantoin', cls: 'Nitrofurans', trade: 'Macrodantin, Furadantin', disk: '300 µg', r: 14, s: 17, urine: true },
  { code: 'FOS', name: 'Fosfomycin', cls: 'Phosphonic acids', trade: 'Monurol', disk: '200 µg', r: 12, s: 16, urine: true },
  { code: 'SXT', name: 'Trimethoprim-sulfamethoxazole', cls: 'Folate pathway inhibitors', trade: 'Septrin, Bactrim', disk: '1.25/23.75 µg', r: 10, s: 16 },
  { code: 'TE', name: 'Tetracycline', cls: 'Tetracyclines', trade: 'Tetracycline', disk: '30 µg', r: 11, s: 15 },
  { code: 'DO', name: 'Doxycycline', cls: 'Tetracyclines', trade: 'Vibramycin, Doxy', disk: '30 µg', r: 10, s: 14 },
  { code: 'C', name: 'Chloramphenicol', cls: 'Phenicols', trade: 'Chloromycetin', disk: '30 µg', r: 12, s: 18 },

  // Staphylococci
  { code: 'P', name: 'Penicillin', cls: 'Penicillins', trade: 'Alphapen, Seclopen, Penicillin G', disk: '10 units', group: 'staphylococcus', r: 28, s: 29 },
  { code: 'FOX', name: 'Cefoxitin (oxacillin screen, MRSA)', cls: 'Cephamycins', trade: 'Mefoxin', disk: '30 µg', group: 'staphylococcus', r: 21, s: 22 },
  { code: 'E', name: 'Erythromycin', cls: 'Macrolides', trade: 'Erythrocin', disk: '15 µg', group: 'staphylococcus', r: 13, s: 23 },
  { code: 'AZM', name: 'Azithromycin', cls: 'Macrolides', trade: 'Zithromax, Azomycin', disk: '15 µg', group: 'staphylococcus', r: 13, s: 18 },
  { code: 'CLR', name: 'Clarithromycin', cls: 'Macrolides', trade: 'Klacid', disk: '15 µg', group: 'staphylococcus', r: 13, s: 18 },
  { code: 'DA', name: 'Clindamycin', cls: 'Lincosamides', trade: 'Dalacin', disk: '2 µg', group: 'staphylococcus', r: 14, s: 21 },
  { code: 'GEN', name: 'Gentamicin', cls: 'Aminoglycosides', trade: 'Garamycin', disk: '10 µg', group: 'staphylococcus', r: 12, s: 15 },
  { code: 'CIP', name: 'Ciprofloxacin', cls: 'Fluoroquinolones', trade: 'Ciprobay, Cipro', disk: '5 µg', group: 'staphylococcus', r: 15, s: 21 },
  { code: 'LEV', name: 'Levofloxacin', cls: 'Fluoroquinolones', trade: 'Tavanic', disk: '5 µg', group: 'staphylococcus', r: 15, s: 19 },
  { code: 'TE', name: 'Tetracycline', cls: 'Tetracyclines', trade: 'Tetracycline', disk: '30 µg', group: 'staphylococcus', r: 14, s: 19 },
  { code: 'DO', name: 'Doxycycline', cls: 'Tetracyclines', trade: 'Vibramycin, Doxy', disk: '30 µg', group: 'staphylococcus', r: 12, s: 16 },
  { code: 'LZD', name: 'Linezolid', cls: 'Oxazolidinones', trade: 'Zyvox', disk: '30 µg', group: 'staphylococcus', r: 20, s: 21 },
  { code: 'RD', name: 'Rifampicin', cls: 'Rifamycins', trade: 'Rifadin', disk: '5 µg', group: 'staphylococcus', r: 16, s: 20 },
  { code: 'FD', name: 'Fusidic acid', cls: 'Fusidanes', trade: 'Fucidin', disk: '10 µg', group: 'staphylococcus', r: 23, s: 24, standard: 'EUCAST' },
  { code: 'VA', name: 'Vancomycin', cls: 'Glycopeptides', trade: 'Vancocin', disk: 'MIC only for S. aureus', group: 'staphylococcus', r: null, s: null },

  // Streptococci (β-haemolytic): no "R" category for some drugs
  { code: 'P', name: 'Penicillin', cls: 'Penicillins', trade: 'Penicillin G, Extencilline', disk: '10 units', group: 'streptococcus', r: null, s: 24 },
  { code: 'AMP', name: 'Ampicillin', cls: 'Penicillins', trade: 'Penbritin', disk: '10 µg', group: 'streptococcus', r: null, s: 24 },
  { code: 'CRO', name: 'Ceftriaxone', cls: 'Cephalosporins (3rd gen.)', trade: 'Rocephin', disk: '30 µg', group: 'streptococcus', r: null, s: 24 },
  { code: 'E', name: 'Erythromycin', cls: 'Macrolides', trade: 'Erythrocin', disk: '15 µg', group: 'streptococcus', r: 15, s: 21 },
  { code: 'AZM', name: 'Azithromycin', cls: 'Macrolides', trade: 'Zithromax', disk: '15 µg', group: 'streptococcus', r: 13, s: 18 },
  { code: 'DA', name: 'Clindamycin', cls: 'Lincosamides', trade: 'Dalacin', disk: '2 µg', group: 'streptococcus', r: 15, s: 19 },
  { code: 'LEV', name: 'Levofloxacin', cls: 'Fluoroquinolones', trade: 'Tavanic', disk: '5 µg', group: 'streptococcus', r: 13, s: 17 },
  { code: 'VA', name: 'Vancomycin', cls: 'Glycopeptides', trade: 'Vancocin', disk: '30 µg', group: 'streptococcus', r: null, s: 17 },

  // Enterococci
  { code: 'AMP', name: 'Ampicillin', cls: 'Penicillins', trade: 'Penbritin', disk: '10 µg', group: 'enterococcus', r: 16, s: 17 },
  { code: 'VA', name: 'Vancomycin', cls: 'Glycopeptides', trade: 'Vancocin', disk: '30 µg', group: 'enterococcus', r: 14, s: 17 },
  { code: 'LZD', name: 'Linezolid', cls: 'Oxazolidinones', trade: 'Zyvox', disk: '30 µg', group: 'enterococcus', r: 20, s: 23 },
  { code: 'F', name: 'Nitrofurantoin', cls: 'Nitrofurans', trade: 'Macrodantin', disk: '300 µg', group: 'enterococcus', r: 14, s: 17, urine: true },

  // Pseudomonas aeruginosa
  { code: 'TZP', name: 'Piperacillin-tazobactam', cls: 'Penicillin + β-lactamase inhibitor', trade: 'Tazocin', disk: '100/10 µg', group: 'pseudomonas', r: 17, s: 22 },
  { code: 'CAZ', name: 'Ceftazidime', cls: 'Cephalosporins (3rd gen.)', trade: 'Fortum', disk: '30 µg', group: 'pseudomonas', r: 14, s: 18 },
  { code: 'FEP', name: 'Cefepime', cls: 'Cephalosporins (4th gen.)', trade: 'Maxipime', disk: '30 µg', group: 'pseudomonas', r: 14, s: 18 },
  { code: 'ATM', name: 'Aztreonam', cls: 'Monobactams', trade: 'Azactam', disk: '30 µg', group: 'pseudomonas', r: 15, s: 22 },
  { code: 'IPM', name: 'Imipenem', cls: 'Carbapenems', trade: 'Tienam', disk: '10 µg', group: 'pseudomonas', r: 18, s: 22 },
  { code: 'MEM', name: 'Meropenem', cls: 'Carbapenems', trade: 'Meronem', disk: '10 µg', group: 'pseudomonas', r: 15, s: 19 },
  { code: 'AK', name: 'Amikacin', cls: 'Aminoglycosides', trade: 'Amikin', disk: '30 µg', group: 'pseudomonas', r: 14, s: 17 },
  { code: 'TOB', name: 'Tobramycin', cls: 'Aminoglycosides', trade: 'Nebcin', disk: '10 µg', group: 'pseudomonas', r: 12, s: 15 },
  { code: 'CIP', name: 'Ciprofloxacin', cls: 'Fluoroquinolones', trade: 'Ciprobay', disk: '5 µg', group: 'pseudomonas', r: 18, s: 25 },
  { code: 'LEV', name: 'Levofloxacin', cls: 'Fluoroquinolones', trade: 'Tavanic', disk: '5 µg', group: 'pseudomonas', r: 14, s: 22 },

  // Acinetobacter
  { code: 'SAM', name: 'Ampicillin-sulbactam', cls: 'Penicillin + β-lactamase inhibitor', trade: 'Unasyn', disk: '10/10 µg', group: 'acinetobacter', r: 11, s: 15 },
  { code: 'CAZ', name: 'Ceftazidime', cls: 'Cephalosporins (3rd gen.)', trade: 'Fortum', disk: '30 µg', group: 'acinetobacter', r: 14, s: 18 },
  { code: 'FEP', name: 'Cefepime', cls: 'Cephalosporins (4th gen.)', trade: 'Maxipime', disk: '30 µg', group: 'acinetobacter', r: 14, s: 18 },
  { code: 'IPM', name: 'Imipenem', cls: 'Carbapenems', trade: 'Tienam', disk: '10 µg', group: 'acinetobacter', r: 18, s: 22 },
  { code: 'MEM', name: 'Meropenem', cls: 'Carbapenems', trade: 'Meronem', disk: '10 µg', group: 'acinetobacter', r: 14, s: 18 },
  { code: 'AK', name: 'Amikacin', cls: 'Aminoglycosides', trade: 'Amikin', disk: '30 µg', group: 'acinetobacter', r: 14, s: 17 },
  { code: 'GEN', name: 'Gentamicin', cls: 'Aminoglycosides', trade: 'Garamycin', disk: '10 µg', group: 'acinetobacter', r: 12, s: 15 },
  { code: 'CIP', name: 'Ciprofloxacin', cls: 'Fluoroquinolones', trade: 'Ciprobay', disk: '5 µg', group: 'acinetobacter', r: 15, s: 21 },
  { code: 'LEV', name: 'Levofloxacin', cls: 'Fluoroquinolones', trade: 'Tavanic', disk: '5 µg', group: 'acinetobacter', r: 13, s: 17 },
];

export const MICRO_ANTIBIOTICS: AntibioticDef[] = ANTIBIOTIC_ROWS.map((a) => ({ group: 'all', standard: CLSI, ...a }));

/** Typical resistance patterns for the demo history (codes not listed: susceptible). */
export const DEMO_RESISTANCE: Record<string, { R: string[]; I?: string[] }> = {
  ECOLI: { R: ['AMP', 'AMX', 'SXT', 'TE'], I: ['AMC'] },
  KPN: { R: ['AMP', 'AMX', 'NA'], I: ['CXM'] },
  PMI: { R: ['F', 'TE', 'DO'], I: [] },
  EFA: { R: ['CRO', 'CXM', 'SXT'], I: [] },
  SAU: { R: ['P'], I: ['E'] },
  PAE: { R: ['CIP'], I: ['LEV'] },
};

/** Culture tests for the demo catalog: each has the single "CULTURE" analyte. */
export const CULTURE_ANALYTE = { code: 'CULTURE', en: 'Culture & sensitivity', ar: 'الزرع والتحسس' };

/* ------------------------------------------------------------------ demo cultures */

type Rng = { int(min: number, max: number): number; chance(p: number): boolean };
type OrganismRow = { id: string; code: string; name: string; breakpointGroup: MicroGroup };
type AntibioticRow = {
  id: string;
  code: string;
  name: string;
  tradeNames: string | null;
  breakpointGroup: string;
  resistantMax: number | null;
  susceptibleMin: number | null;
  isActive: boolean;
  sortOrder: number;
};

/** The disks a lab would put on a urine isolate, by organism group. */
const URINE_PANEL: Record<string, string[]> = {
  enterobacterales: ['AMP', 'AMC', 'CXM', 'CRO', 'CFM', 'GEN', 'AK', 'CIP', 'NA', 'SXT', 'F', 'FOS', 'IPM'],
  enterococcus: ['AMP', 'VA', 'LZD', 'F'],
  staphylococcus: ['P', 'FOX', 'E', 'DA', 'GEN', 'CIP', 'SXT', 'F', 'VA'],
  pseudomonas: ['TZP', 'CAZ', 'FEP', 'IPM', 'MEM', 'AK', 'CIP', 'LEV'],
};

const GRAM_BY_GROUP: Partial<Record<MicroGroup, string>> = {
  enterobacterales: 'Gram-negative bacilli',
  pseudomonas: 'Gram-negative bacilli',
  acinetobacter: 'Gram-negative coccobacilli',
  haemophilus: 'Gram-negative coccobacilli',
  staphylococcus: 'Gram-positive cocci in clusters',
  streptococcus: 'Gram-positive cocci in chains',
  enterococcus: 'Gram-positive cocci in pairs and short chains',
  fungi: 'Yeast cells seen',
};

/** A urine direct exam to go with the culture: pus cells and bacteria when something grew. Varies by value, without the shared random stream. */
function demoDirectExam(group: MicroGroup | null, value: string) {
  const h = [...value].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const low = ['0-1', '1-3', '2-4'];
  const high = ['10-15', '15-20', '20-30', 'Many'];
  return {
    wbc: group ? high[h % high.length]! : low[h % low.length]!,
    rbc: low[(h >>> 3) % low.length]!,
    epithelial: group ? 'Few' : 'Rare',
    gram: group ? (GRAM_BY_GROUP[group] ?? null) : null,
    other: null,
  };
}

/**
 * A demo culture form from the value the demo history drew ("growth:ECOLI" or "no_growth"),
 * with zones that fall on the right side of each breakpoint for the organism's usual pattern.
 */
export function demoCulture(
  value: string,
  lists: { organisms: readonly OrganismRow[]; antibiotics: readonly AntibioticRow[]; specimen: { id: string; name: string } | null },
  rng: Rng,
  pick: (rows: AntibioticRow[], group: string) => AntibioticRow[],
): CultureData {
  const [kind, code] = value.split(':');
  const organism = kind === 'growth' ? lists.organisms.find((o) => o.code === code) : undefined;
  const base = {
    specimenId: lists.specimen?.id ?? null,
    specimen: lists.specimen?.name ?? null,
    remarks: null,
    printRemarks: true,
    printTradeNames: true,
    directExam: demoDirectExam(organism?.breakpointGroup ?? null, value),
    printDirectExam: true,
  };
  if (!organism) return { ...base, outcome: 'no_growth', incubation: '48 hours', organisms: [] };
  const pattern = DEMO_RESISTANCE[organism.code] ?? { R: [] };
  const panel = new Set(URINE_PANEL[organism.breakpointGroup] ?? URINE_PANEL.enterobacterales);
  const rows = pick([...lists.antibiotics], organism.breakpointGroup).filter((a) => panel.has(a.code));
  const sensitivities = rows.map((a) => {
    const want = pattern.R.includes(a.code) ? 'R' : pattern.I?.includes(a.code) ? 'I' : 'S';
    const r = a.resistantMax;
    const s = a.susceptibleMin;
    let zone: number | null;
    if (r === null && s === null) zone = null;
    else if (want === 'S') zone = (s ?? r! + 3) + rng.int(1, 6);
    else if (want === 'R') zone = Math.max(6, (r ?? s! - 3) - rng.int(0, 5));
    else zone = r !== null && s !== null && s - r > 1 ? rng.int(r + 1, s - 1) : (s ?? r! + 1);
    const result = zone === null ? want : interpretZone(zone, r, s);
    return {
      antibioticId: a.id,
      code: a.code,
      name: a.name,
      tradeNames: a.tradeNames,
      zone,
      mic: null,
      resistantMax: r,
      susceptibleMin: s,
      result,
      manual: zone === null,
    };
  });
  return {
    ...base,
    outcome: 'growth',
    incubation: '24 hours',
    organisms: [
      {
        key: 'o1',
        organismId: organism.id,
        name: organism.name,
        group: organism.breakpointGroup,
        colonyCount: rng.chance(0.85) ? '> 10^5 CFU/mL' : '10^5 CFU/mL',
        note: null,
        sensitivities,
      },
    ],
  };
}
