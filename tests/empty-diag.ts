// Boş yuva teşhis scripti: hangi alan/bloklarda atama yapılamıyor?
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { hasFullWeekExemption } from '../src/lib/exemption';

const plan = AssignmentOptimizer.generatePlan(
  { title: 'diag', startDate: '2026-10-05', endDate: '2026-10-30', includeWeekends: false },
  DEMO_TEACHERS,
  DEMO_AREAS,
  MEB_2026_HOLIDAYS,
  DEFAULT_RULES
);

const empties = plan.assignments.filter((a) => !a.teacherId);
console.log('Toplam yuva:', plan.assignments.length, '| Boş:', empties.length);

const groups: Record<string, number> = {};
empties.forEach((e) => {
  const k = `${e.areaBlock} / ${e.areaName}`;
  groups[k] = (groups[k] || 0) + 1;
});
console.log('\n--- BOŞ YUVALARIN ALAN DAĞILIMI ---');
Object.entries(groups)
  .sort((a, b) => b[1] - a[1])
  .forEach(([k, v]) => console.log(`  ${v}x  ${k}`));

console.log('\n--- BOŞ YUVALARIN TARİH/GÜN DAĞILIMI ---');
const byDate: Record<string, number> = {};
empties.forEach((e) => {
  const k = `${e.date} (${e.dayName})`;
  byDate[k] = (byDate[k] || 0) + 1;
});
Object.entries(byDate)
  .sort()
  .forEach(([k, v]) => console.log(`  ${v}x  ${k}`));

const active = DEMO_TEACHERS.filter((t) => t.active && !hasFullWeekExemption(t).exempt);
const byBlock: Record<string, number> = {};
active.forEach((t) => {
  const b = t.fixedBlock || 'İlkokul';
  byBlock[b] = (byBlock[b] || 0) + 1;
});
console.log('\n--- AKTİF KADRO (BLOK BAZLI) ---');
Object.entries(byBlock).forEach(([k, v]) => console.log(`  ${k}: ${v} öğretmen`));

console.log('\n--- ALANLAR ---');
DEMO_AREAS.forEach((a) =>
  console.log(
    `  ${a.block} / ${a.name} | paylaşımlı=${a.isShared ? 'EVET' : 'hayır'} | günler=[${a.activeDays}] | ihtiyaç=${a.requiredTeachers}`
  )
);
