import { describe, expect, it } from 'vitest';
import { duplicateScore, parseIdCard, parseLooseDate, pointRules, pointsFor, rankByPoints, repairArabicMojibake, sameFirstAndLastName, testMargin, testMatchRank, weekStartOf } from './index';

describe('duplicate check from a first and last name', () => {
  it('finds the record when only the first and family names are typed', () => {
    expect(sameFirstAndLastName('محمد الأحمد', 'محمد خالد الاحمد')).toBe(true);
    expect(sameFirstAndLastName('محمد الأحمد', 'أحمد خالد الحلبي')).toBe(false);
    const s = duplicateScore({ fullNameAr: 'محمد الأحمد', birthDate: '', sex: 'male' }, { fullNameAr: 'محمد خالد الأحمد', birthDate: '1980-02-01', sex: 'male' });
    expect(s.score).toBeGreaterThanOrEqual(60);
    expect(s.reasons).toContain('name');
  });
  it('drops a same-name relative born decades apart', () => {
    const s = duplicateScore(
      { fullNameAr: 'محمد الأحمد', birthDate: '2015-01-01', sex: 'male' },
      { fullNameAr: 'محمد خالد الأحمد', birthDate: '1960-01-01', sex: 'male' },
    );
    expect(s.score).toBeLessThan(60);
  });
});

describe('test search at reception', () => {
  const fbs = { code: 'GLU_F', shortName: 'FBS', aliases: ['سكر صيامي', 'Fasting blood sugar'], nameAr: 'غلوكوز الدم الصيامي', nameEn: 'Glucose (fasting)' };
  it('finds a test by short name, alias or words of its names', () => {
    expect(testMatchRank(fbs, 'fbs')).toBe(5);
    expect(testMatchRank(fbs, 'سكر صيامي')).toBe(4);
    expect(testMatchRank(fbs, 'glu')).toBe(3);
    expect(testMatchRank(fbs, 'سكر')).toBe(2);
    expect(testMatchRank(fbs, 'fasting glucose')).toBe(1);
    expect(testMatchRank(fbs, 'الصيامي غلوكوز')).toBe(1);
    expect(testMatchRank(fbs, 'urea')).toBe(0);
  });
});

describe('ID card barcode', () => {
  it('reads delimited Syrian card fields in card order', () => {
    const r = parseIdCard('01020304050#محمد#الأحمد#خالد#فاطمة#دمشق#1990/05/17#ذكر');
    expect(r.format).toBe('delimited');
    expect(r.fields).toMatchObject({
      nationalId: '01020304050',
      firstNameAr: 'محمد',
      lastNameAr: 'الأحمد',
      fatherNameAr: 'خالد',
      motherNameAr: 'فاطمة',
      birthPlace: 'دمشق',
      birthDate: '1990-05-17',
      sex: 'male',
    });
  });
  it('reads labelled fields and a place with the birth date', () => {
    const r = parseIdCard('الاسم: سلمى\nالنسبة: الحلبي\nاسم الأب: أحمد\nاسم الأم: هدى\nمكان وتاريخ الولادة: حلب 12-03-1985\nالرقم الوطني: 02123456789\nالجنس: أنثى');
    expect(r.format).toBe('labelled');
    expect(r.fields).toMatchObject({
      firstNameAr: 'سلمى',
      lastNameAr: 'الحلبي',
      fatherNameAr: 'أحمد',
      motherNameAr: 'هدى',
      birthPlace: 'حلب',
      birthDate: '1985-03-12',
      nationalId: '02123456789',
      sex: 'female',
    });
  });
  it('takes the earliest date as the birth date', () => {
    expect(parseIdCard('محمد|الأحمد|2019-01-10|1990-05-17').fields.birthDate).toBe('1990-05-17');
  });
  it('reads a passport machine-readable zone', () => {
    const line1 = 'P<SYRALAHMAD<<MOHAMMAD<KHALED'.padEnd(44, '<');
    const line2 = 'N012345678SYR9005175M3001019'.padEnd(42, '<') + '02';
    const r = parseIdCard(`${line1}\n${line2}`);
    expect(r.format).toBe('mrz');
    expect(r.fields).toMatchObject({ lastNameEn: 'Alahmad', firstNameEn: 'Mohammad Khaled', birthDate: '1990-05-17', sex: 'male' });
  });
  it('repairs Arabic typed by a scanner in the wrong keyboard code page', () => {
    const bytes = new Uint8Array([0xe3, 0xcd, 0xe3, 0xcf]); // "محمد" in Windows-1256
    const mojibake = String.fromCharCode(...bytes);
    expect(repairArabicMojibake(mojibake)).toBe('محمد');
  });
  it('parses loose dates', () => {
    expect(parseLooseDate('17/05/1990')).toBe('1990-05-17');
    expect(parseLooseDate('19900517')).toBe('1990-05-17');
    expect(parseLooseDate('31/02/1990')).toBeNull();
  });
  it('returns nothing for empty input', () => {
    expect(parseIdCard('   ').format).toBe('none');
  });
});

describe('staff points and margins', () => {
  it('uses the lab points where set', () => {
    const rules = pointRules({ 'order.create': 10, 'unknown.action': 99 });
    expect(rules['order.create']).toBe(10);
    expect(rules['result.enter']).toBe(1);
    expect(pointsFor({ 'order.create': 2, 'result.enter': 5 }, rules)).toBe(25);
  });
  it('ranks staff with shared ranks for equal points', () => {
    const ranked = rankByPoints([{ n: 'b', points: 5 }, { n: 'a', points: 9 }, { n: 'c', points: 5 }, { n: 'd', points: 1 }], (x) => x.n);
    expect(ranked.map((x) => `${x.n}${x.rank}`)).toEqual(['a1', 'b2', 'c2', 'd4']);
  });
  it('finds the Saturday that starts a week', () => {
    expect(weekStartOf('2026-12-03', 6)).toBe('2026-11-28');
    expect(weekStartOf('2026-11-28', 6)).toBe('2026-11-28');
    expect(weekStartOf('2026-12-04', 6)).toBe('2026-11-28');
    expect(weekStartOf('2026-12-05', 6)).toBe('2026-12-05');
  });
  it('estimates the margin from reagent and consumables cost', () => {
    expect(testMargin(1000, 150, 50)).toEqual({ cost: 200, profit: 800, marginPct: 80 });
    expect(testMargin(1000, null, null)).toEqual({ cost: null, profit: null, marginPct: null });
    expect(testMargin(0, 10, 0).marginPct).toBeNull();
  });
});
