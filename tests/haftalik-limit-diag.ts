// Haftalık nöbet limiti (weeklyLimit) teşhisi:
// Limiti 1 veya 2 yapmak plan atamalarını ve ihlal raporunu değiştiriyor mu?
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { ViolationEngine } from '../src/engine/scheduling/ViolationEngine';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { getWeekNumber } from '../src/lib/utils';
import { Teacher } from '../src/types';

const RANGE = { startDate: '2026-09-14', endDate: '2026-10-30' };

function buildWithLimit(limit: number) {
  const teachers: Teacher[] = DEMO_TEACHERS.map((t) => ({ ...t, weeklyLimit: limit }));
  const plan = AssignmentOptimizer.generatePlan(
    { title: `limit-${limit}`, ...RANGE, includeWeekends: false },
    teachers,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );
  const report = ViolationEngine.analyze(plan, teachers, DEMO_AREAS, DEFAULT_RULES.hard, MEB_2026_HOLIDAYS);
  return { plan, report };
}

const weekKey = (d: string) => {
  const dt = new Date(d + 'T00:00:00');
  return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
};

const a = buildWithLimit(1);
const b = buildWithLimit(2);

console.log('=== HAFTALIK LİMİT TEŞHİSİ ===');
console.log(`Aralık: ${RANGE.startDate} .. ${RANGE.endDate}`);
for (const [label, r] of [['limit=1', a], ['limit=2', b]] as const) {
  console.log(`\n--- ${label} ---`);
  console.log(
    `  Kart: ${r.plan.assignments.length} | Boş: ${r.plan.assignments.filter((x) => !x.teacherId).length}` +
      ` | Adalet: ${r.plan.fairnessScore?.overallScore}/100`
  );
  console.log(
    `  İhlal: kritik=${r.report.criticalCount} uyarı=${r.report.warningCount} bilgi=${r.report.infoCount}` +
      ` | Uyum: %${r.report.complianceScore}`
  );
  console.log(
    `  Haftalık limit bulgusu (staffing): ${r.report.violations.filter((v) => v.category === 'staffing').length}`
  );
}

// Atama farkı
const sig = (p: typeof a.plan) =>
  p.assignments
    .map((x) => `${x.date}|${x.areaId}|${x.teacherId || '-'}`)
    .sort()
    .join('\n');
const same = sig(a.plan) === sig(b.plan);
console.log(`\n>>> Plan atamaları (gün+alan+öğretmen) birebir aynı mı: ${same ? 'EVET' : 'HAYIR'}`);

if (!same) {
  const mapA = new Map(a.plan.assignments.map((x) => [`${x.date}|${x.areaId}`, x.teacherId || '-']));
  let diff = 0;
  b.plan.assignments.forEach((x) => {
    const before = mapA.get(`${x.date}|${x.areaId}`);
    if (before !== (x.teacherId || '-')) diff++;
  });
  console.log(`    Farklı hücre sayısı: ${diff}`);
}

// Öğretmen başına haftalık nöbet dağılımı (nadiren 1'e düşen bloklar için)
console.log('\n--- ÖĞRETMEN BAŞINA HAFTALIK NÖBET (limit=1 planı) ---');
const per: Record<string, Record<string, number>> = {};
a.plan.assignments.forEach((x) => {
  if (!x.teacherId) return;
  const wk = weekKey(x.date);
  per[x.teacherId] = per[x.teacherId] || {};
  per[x.teacherId][wk] = (per[x.teacherId][wk] || 0) + 1;
});
Object.entries(per).forEach(([id, weeks]) => {
  const t = DEMO_TEACHERS.find((x) => x.id === id);
  const counts = Object.values(weeks).sort((x, y) => y - x);
  const max = counts[0] || 0;
  console.log(`  ${(t?.name || id).padEnd(24)} hafta sayısı ${counts.length} | maks ${max} | ${counts.join(',')}`);
});
