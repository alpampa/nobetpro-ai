/**
 * ÇİFT NÖBET ROTASYONU TEŞHİSİ
 * ---------------------------
 * KESİN KURAL: Çift nöbetler sırayla (dönerli) dağıtılır.
 *  - Aynı öğretmene **üst üste iki hafta** çift nöbet yazılamaz.
 *  - Bir döngüde herkes çift nöbetini tamamlamadan kimse ikinci kez çift nöbet almaz.
 */
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { getWeekNumber } from '../src/lib/utils';
import type { DutyArea, Teacher } from '../src/types';

const blockOfArea = (a: DutyArea): string => {
  const b = a.block || 'İlkokul';
  return b === 'Anaokulu' ? 'Okul Öncesi' : b;
};
const blockOfTeacher = (t: Teacher): string => {
  if (t.role === 'Müdür Yardımcısı') return 'İdare';
  if (
    t.fixedBlock === 'Okul Öncesi' ||
    t.fixedBlock === 'Anaokulu' ||
    t.branch.toLowerCase().includes('anasınıfı') ||
    t.branch.toLowerCase().includes('okul öncesi')
  )
    return 'Okul Öncesi';
  if (t.fixedBlock === 'Özel Eğitim' || t.branch.toLowerCase().includes('özel eğitim'))
    return 'Özel Eğitim';
  return 'İlkokul';
};
const weekKey = (d: string) => {
  const dt = new Date(d + 'T00:00:00');
  return `${dt.getFullYear()}-${String(getWeekNumber(dt)).padStart(2, '0')}`;
};
const short = (name: string) => {
  const parts = name.split(' ');
  return `${parts[0]} ${parts[parts.length - 1].slice(0, 3)}.`;
};

/**
 * Öğretmen ÇİFT NÖBET alabilir mi? Haftada 2 nöbet, aralarında en az 1 gün boşluk olacak
 * şekilde iki uygun gün gerektirir (Pazartesi+Cuma birlikte yasak).
 * Örn. yalnızca Çrş+Prş müsait olan öğretmen matematiksel olarak çift nöbet ALAMAZ.
 */
const canTakeDouble = (t: Teacher): boolean => {
  const days = [1, 2, 3, 4, 5].filter((d) => t.availability?.[d] !== 'unavailable');
  for (let i = 0; i < days.length; i += 1) {
    for (let j = i + 1; j < days.length; j += 1) {
      if (Math.abs(days[i] - days[j]) < 2) continue;
      if (Math.min(days[i], days[j]) === 1 && Math.max(days[i], days[j]) === 5) continue;
      return true;
    }
  }
  return false;
};

const start = process.argv[2] || '2026-09-14';
const end = process.argv[3] || '2026-12-31';
const NOGUL = process.argv.includes('nogul');
/** İlkokul 8 kişilik senaryo: branş öğretmeni (7. sıra) kimliğe göre çıkarılır. */
const BRANS_TEACHER_ID = '1769939609376.898';
const roster = NOGUL
  ? DEMO_TEACHERS.filter((t) => t.id !== BRANS_TEACHER_ID)
  : DEMO_TEACHERS;

const plan = AssignmentOptimizer.generatePlan(
  { title: 'Çift Nöbet Testi', startDate: start, endDate: end, includeWeekends: false },
  roster,
  DEMO_AREAS,
  MEB_2026_HOLIDAYS,
  DEFAULT_RULES
);

console.log('================================================================');
console.log(` ÇİFT NÖBET ROTASYONU  (${start} → ${end})${NOGUL ? '  [Gül AY hariç]' : ''}`);
console.log('================================================================');

const weeks = Array.from(new Set(plan.assignments.map((a) => weekKey(a.date)))).sort();
let consecutiveRepeats = 0;
let cycleSkips = 0;

['İlkokul', 'Okul Öncesi', 'Özel Eğitim'].forEach((block) => {
  const blockTeachers = roster.filter((t) => t.active && blockOfTeacher(t) === block);
  const blockAreas = DEMO_AREAS.filter((a) => blockOfArea(a) === block);
  if (blockTeachers.length === 0) return;
  // Tek alanlı ve/veya 2 kişilik birimlerde çift nöbet MATEMATİKSEL ZORUNLULUKTUR
  // (5 yuva / 2 öğretmen): üst üste çift nöbet kaçınılmazdır, bu birimler ölçüme girmez.
  const forcedDoubles = blockAreas.length < 2 || blockTeachers.length <= 2;

  console.log(`\n████ ${block.toUpperCase()} — ${blockTeachers.length} öğretmen, ${blockAreas.length} alan${forcedDoubles ? '  (çift nöbet zorunlu — ölçüm dışı)' : ''}`);

  const doubledByWeek: Record<string, string[]> = {};
  weeks.forEach((wk) => {
    const counts = new Map<string, number>();
    plan.assignments
      .filter((a) => a.teacherId && blockAreas.some((ar) => ar.id === a.areaId) && weekKey(a.date) === wk)
      .forEach((a) => counts.set(a.teacherId!, (counts.get(a.teacherId!) || 0) + 1));
    doubledByWeek[wk] = Array.from(counts.entries())
      .filter(([, c]) => c >= 2)
      .map(([id]) => id);
  });

  const seen: Record<string, number> = {};
  blockTeachers.forEach((t) => (seen[t.id] = 0));

  weeks.forEach((wk, i) => {
    const doubled = doubledByWeek[wk];
    const names = doubled
      .map((id) => short(roster.find((t) => t.id === id)?.name || id))
      .join(', ');
    const prev = i > 0 ? doubledByWeek[weeks[i - 1]] : [];
    const overlap = doubled.filter((id) => prev.includes(id));
    if (!forcedDoubles) overlap.forEach(() => (consecutiveRepeats += 1));

    // Döngü atlaması: çift nöbet alabilecek biri varken başkası ikinci kez mi aldı?
    let cycleNote = '';
    if (doubled.length > 0 && !forcedDoubles) {
      const eligible = blockTeachers.filter(canTakeDouble);
      const missing = eligible.filter((t) => !doubled.includes(t.id) && seen[t.id] === 0);
      const repeat = doubled.filter((id) => seen[id] > 0);
      if (missing.length > 0 && repeat.length > 0) {
        cycleNote = `  ⚠️ SIRA ATLAMASI: ${missing.map((t) => short(t.name)).join(', ')} çift nöbet almadan ${repeat
          .map((id) => short(roster.find((t) => t.id === id)?.name || id))
          .join(', ')} tekrar aldı`;
        cycleSkips += 1;
      }
    }

    doubled.forEach((id) => (seen[id] += 1));
    console.log(
      `  ${wk}  çift: ${names || '—'}${overlap.length > 0 ? '  ❌ ÜST ÜSTE' : ''}${cycleNote}`
    );
  });

  console.log('  Toplam çift nöbet sayıları:');
  console.log(
    '   ' +
      blockTeachers
        .map((t) => `${short(t.name)}:${seen[t.id]}${canTakeDouble(t) ? '' : ' (çift alamaz)'}`)
        .join('  ')
  );
});

console.log('\n================================================================');
console.log(` ÜST ÜSTE İKİ HAFTA ÇİFT NÖBET : ${consecutiveRepeats}  (0 olmalı)`);
console.log(` DÖNGÜ SIRA ATLAMASI           : ${cycleSkips}  (0 olmalı)`);
console.log('================================================================');
