import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { getWeekNumber, teacherBlock } from '../src/lib/utils';
import type { DutyPlan, Teacher } from '../src/types';

const weekKey = (d: string) => {
  const dt = new Date(d + 'T00:00:00');
  return `${dt.getFullYear()}-${String(getWeekNumber(dt)).padStart(2, '0')}`;
};
const blockOf = (areaId: string) => {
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

const name = (id: string) => DEMO_TEACHERS.find((t) => t.id === id)?.name || id;

const measure = (block: string) => {
  const oct = gen('2026-10-05', '2026-10-31', DEMO_TEACHERS);
  oct.status = 'published';
  const nov = gen('2026-11-02', '2026-11-30', DEMO_TEACHERS, [oct]);

  const doublesByWeek = (p: DutyPlan) => {
    const out = new Map<string, Set<string>>();
    const weeks = Array.from(new Set(p.assignments.map((a) => weekKey(a.date)))).sort();
    weeks.forEach((wk) => {
      const counts = new Map<string, number>();
      p.assignments
        .filter((a) => a.teacherId && weekKey(a.date) === wk && blockOf(a.areaId) === block)
        .forEach((a) => counts.set(a.teacherId as string, (counts.get(a.teacherId as string) || 0) + 1));
      out.set(
        wk,
        new Set(Array.from(counts.entries()).filter(([, c]) => c >= 2).map(([id]) => id))
      );
    });
    return out;
  };

  const staff = DEMO_TEACHERS.filter(
    (t) => t.active && t.role !== 'Müdür Yardımcısı' && teacherBlock(t) === block
  ).map((t) => t.id);

  const prev = doublesByWeek(oct);
  const hadDouble = new Set<string>();
  Array.from(prev.keys())
    .sort()
    .forEach((wk) => (prev.get(wk) as Set<string>).forEach((id) => hadDouble.add(id)));

  const novWeeks = doublesByWeek(nov);
  const early: string[] = [];
  const seq: string[] = [];
  Array.from(novWeeks.keys())
    .sort()
    .forEach((wk) => {
      const set = novWeeks.get(wk) as Set<string>;
      set.forEach((id) => {
        seq.push(`${wk}:${name(id)}`);
        const completed = staff.every((s) => hadDouble.has(s));
        if (!completed && hadDouble.has(id)) early.push(`${wk} ${name(id)}`);
      });
      set.forEach((id) => hadDouble.add(id));
    });

  console.log(`\n=== ${block} === kadro=${staff.length}`);
  console.log(' sıra:', seq.join(' > '));
  console.log(' erken ikinci tur:', early.length, early.join(' | '));
};

['İlkokul'].forEach(measure);
