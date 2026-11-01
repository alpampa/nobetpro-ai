import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { getWeekNumber, teacherBlock } from '../src/lib/utils';
import type { DutyPlan, Teacher } from '../src/types';

const weekKey = (d: string) => {
  const dt = new Date(d + 'T00:00:00');
  return `${dt.getFullYear()}-${String(getWeekNumber(dt)).padStart(2, '0')}`;
};
const blockOf = (p: DutyPlan, areaId: string) => {
  const a = DEMO_AREAS.find((x) => x.id === areaId);
  const b = a?.block || 'İlkokul';
  return b === 'Anaokulu' ? 'Okul Öncesi' : b;
};

const gen = (start: string, end: string, teachers: Teacher[], saved: DutyPlan[] = []) =>
  AssignmentOptimizer.generatePlan(
    { title: 'p', startDate: start, endDate: end, includeWeekends: false, savedPlans: saved } as any,
    teachers,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );

const oct = gen('2026-10-05', '2026-10-31', DEMO_TEACHERS);
oct.status = 'published';

const doublesOf = (p: DutyPlan, block: string) => {
  const byWeek = new Map<string, Set<string>>();
  p.assignments.forEach((a) => {
    if (!a.teacherId || a.teacherId === 'unassigned') return;
    if (blockOf(p, a.areaId) !== block) return;
    const wk = weekKey(a.date);
    const counts = byWeek.get(wk) || new Set<string>();
    counts.add(a.teacherId);
    byWeek.set(wk, counts);
  });
  const out = new Map<string, Set<string>>();
  byWeek.forEach((ids, wk) => {
    const counts = new Map<string, number>();
    p.assignments
      .filter((a) => a.teacherId && weekKey(a.date) === wk && blockOf(p, a.areaId) === block)
      .forEach((a) => counts.set(a.teacherId as string, (counts.get(a.teacherId as string) || 0) + 1));
    out.set(wk, new Set(Array.from(counts.entries()).filter(([, c]) => c >= 2).map(([id]) => id)));
  });
  return out;
};

const name = (id: string) => DEMO_TEACHERS.find((t) => t.id === id)?.name || id;
const blocks = ['İlkokul', 'Okul Öncesi', 'Özel Eğitim'];

const nov = gen('2026-11-02', '2026-11-30', DEMO_TEACHERS, [oct]);

for (const b of blocks) {
  const octW = doublesOf(oct, b);
  const novW = doublesOf(nov, b);
  const octWeeks = Array.from(octW.keys()).sort();
  const novWeeks = Array.from(novW.keys()).sort();
  const lastOct = octW.get(octWeeks[octWeeks.length - 1]) || new Set<string>();
  const firstNov = novW.get(novWeeks[0]) || new Set<string>();
  const overlap = Array.from(firstNov).filter((id) => lastOct.has(id));
  console.log(
    b,
    '| Ekim son hafta çift:',
    Array.from(lastOct).map(name).join(','),
    '| Kasım 1. hafta çift:',
    Array.from(firstNov).map(name).join(','),
    '| ÇAKIŞMA:',
    overlap.map(name).join(',') || 'yok'
  );
  // FIFO: ikinci tur, herkes bir tur tamamlamadan başlamamalı
  const staff = DEMO_TEACHERS.filter(
    (t) => t.active && t.role !== 'Müdür Yardımcısı' && teacherBlock(t) === b
  ).map((t) => t.id);
  const hadDouble = new Set<string>();
  octW.forEach((s) => s.forEach((id) => hadDouble.add(id)));
  const order: string[] = [];
  novWeeks.forEach((wk) => (novW.get(wk) || new Set<string>()).forEach((id) => order.push(id)));
  let bad = 0;
  for (const id of order) {
    if (hadDouble.has(id)) bad += 1;
    hadDouble.add(id);
    if (hadDouble.size >= staff.length) break;
  }
  console.log('   ikinci tur erken:', bad, '| kadro:', staff.length, '| çift olay:', order.length);
}
