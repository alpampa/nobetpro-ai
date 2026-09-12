/**
 * Kapsama teşhisi (SALT OKUNUR): hangi haftada hangi uygun öğretmen nöbet almıyor?
 */
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { getWeekNumber, toLocalDateISO } from '../src/lib/utils';
import { hasFullWeekExemption } from '../src/lib/exemption';
import type { Teacher } from '../src/types';

const mondayOf = (iso: string): string => {
  const d = new Date(iso + 'T00:00:00');
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  return toLocalDateISO(d);
};

const ELIGIBLE: Teacher[] = DEMO_TEACHERS.filter((t) => t.active && !hasFullWeekExemption(t).exempt);

const cases: [string, string, boolean][] = [
  ['S1', '2026-10-05', '2026-10-30', false],
  ['S2', '2026-11-02', '2026-11-27', false],
];

cases.forEach(([label, start, end, wk]) => {
  const plan = AssignmentOptimizer.generatePlan(
    { title: `${label}`, startDate: start, endDate: end, includeWeekends: wk },
    DEMO_TEACHERS,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );
  const weeks = Array.from(new Set(plan.assignments.map((a) => mondayOf(a.date)))).sort();
  console.log(`\n===== ${label} ${start}..${end} | kart=${plan.assignments.length} dolu=${plan.assignments.filter((a) => a.teacherId).length} =====`);
  weeks.forEach((w) => {
    const ids = new Set(
      plan.assignments.filter((a) => mondayOf(a.date) === w && a.teacherId).map((a) => a.teacherId as string)
    );
    const missing = ELIGIBLE.filter((t) => !ids.has(t.id));
    console.log(
      `  ${w} (h${getWeekNumber(new Date(w + 'T00:00:00'))}) dolu=${ids.size}/${ELIGIBLE.length} eksik=${missing.length} -> ${missing
        .map((t) => `${t.name}[${t.role}/${t.fixedBlock || t.branch}]`)
        .join(', ')}`
    );
  });
  const countsPerWeek: Record<string, Record<string, number>> = {};
  plan.assignments.forEach((a) => {
    if (!a.teacherId) return;
    const w = mondayOf(a.date);
    countsPerWeek[w] = countsPerWeek[w] || {};
    countsPerWeek[w][a.teacherId] = (countsPerWeek[w][a.teacherId] || 0) + 1;
  });
  console.log('  --- hafta içi dağılım (nöbet sayısı -> öğretmen) ---');
  weeks.forEach((w) => {
    const buckets: Record<number, string[]> = {};
    ELIGIBLE.forEach((t) => {
      const c = countsPerWeek[w]?.[t.id] || 0;
      (buckets[c] ||= []).push(t.name.split(' ')[0]);
    });
    console.log(
      `  ${w}: ` +
        Object.keys(buckets)
          .map(Number)
          .sort()
          .map((c) => `${c}x[${buckets[c].join(',')}]`)
          .join(' ')
    );
  });
});
