/**
 * İKİLİ DÖNERLİ MOD ÖLÇÜMÜ
 * -----------------------
 * 2 öğretmenli birimlerde (Anasınıfı, Özel Eğitim) ardışık gün olup olmadığını
 * ve desenin haftalar boyunca dönerli devam edip etmediğini ölçer.
 */
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { getWeekNumber } from '../src/lib/utils';
import type { DutyArea, Teacher } from '../src/types';

const DAY = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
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
  return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
};

// 12 haftalık uzun dönem: \"sonsuza kadar dönerli\" iddiasını test eder
const start = '2026-10-05';
const end = '2026-12-25';

const plan = AssignmentOptimizer.generatePlan(
  { title: 'Uzun Dönem', startDate: start, endDate: end, includeWeekends: false },
  DEMO_TEACHERS,
  DEMO_AREAS,
  MEB_2026_HOLIDAYS,
  DEFAULT_RULES
);

const weeks = Array.from(new Set(plan.assignments.map((a) => weekKey(a.date)))).sort();

console.log('================================================================================');
console.log(` İKİLİ DÖNERLİ MOD ÖLÇÜMÜ  (${start} → ${end}, ${weeks.length} hafta)`);
console.log('================================================================================');

let adjacentTotal = 0;
let monFriTotal = 0;

['Okul Öncesi', 'Özel Eğitim'].forEach((block) => {
  const teachers = DEMO_TEACHERS.filter((t) => blockOfTeacher(t) === block);
  console.log(`\n### ${block}  (${teachers.length} öğretmen)`);
  teachers.forEach((t) => {
    const perWeek: string[] = [];
    let adj = 0;
    let monFri = 0;
    weeks.forEach((wk) => {
      const days = plan.assignments
        .filter((a) => a.teacherId === t.id && weekKey(a.date) === wk)
        .map((a) => a.dayOfWeek)
        .sort((x, y) => x - y);
      if (days.length === 0) {
        perWeek.push(`${wk.split('-')[1]}:—`);
        return;
      }
      for (let i = 1; i < days.length; i++) {
        if (days[i] - days[i - 1] <= 1) adj++;
      }
      if (days[0] === 1 && days[days.length - 1] === 5) monFri++;
      perWeek.push(`${wk.split('-')[1]}:${days.map((d) => DAY[d].slice(0, 3)).join('+')}`);
    });
    adjacentTotal += adj;
    monFriTotal += monFri;
    const mark = adj === 0 ? '✅' : '❌';
    console.log(`  ${mark} ${t.name.padEnd(22)} ${perWeek.join('  ')}`);
    console.log(`     → ardışık gün: ${adj} | Pzt+Cuma: ${monFri}`);
  });
});

console.log('\n--- TOPLAM ---');
console.log(`  Ardışık gün çifti (Anasınıfı + Özel Eğitim): ${adjacentTotal} (0 olmalı)`);
console.log(`  Pazartesi+Cuma: ${monFriTotal} (ikili dönerli modda bu desen beklenir)`);
console.log(`  Boş yuva: ${plan.assignments.filter((a) => !a.teacherId).length} (0 olmalı)`);
console.log(`  Toplam kart: ${plan.assignments.length}`);

// İlkokul da kontrol edilsin
let ilkokulAdj = 0;
DEMO_TEACHERS.filter((t) => blockOfTeacher(t) === 'İlkokul').forEach((t) => {
  weeks.forEach((wk) => {
    const days = plan.assignments
      .filter((a) => a.teacherId === t.id && weekKey(a.date) === wk)
      .map((a) => a.dayOfWeek)
      .sort((x, y) => x - y);
    for (let i = 1; i < days.length; i++) if (days[i] - days[i - 1] <= 1) ilkokulAdj++;
  });
});
console.log(`  İlkokul ardışık gün çifti: ${ilkokulAdj} (0 olmalı)`);
console.log('================================================================================');

process.exit(adjacentTotal === 0 && ilkokulAdj === 0 ? 0 : 1);
