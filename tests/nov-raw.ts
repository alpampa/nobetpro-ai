import { readFileSync } from 'fs';
import { ConstraintSolver } from '../src/engine/scheduling/ConstraintSolver';
import { DEFAULT_RULES } from '../src/lib/constants';
import { teacherBlock } from '../src/lib/utils';
import type { AppState, Teacher, DutyPlan } from '../src/types';

const state: AppState = JSON.parse(
  readFileSync('C:/Users/ZKİO/AppData/Local/Temp/opencode/nov-state.json', 'utf8')
);
const start = '2026-11-02';
const synced: Teacher[] = state.teachers.map((t) => {
  const d = new Set<string>();
  (state.savedPlans || [])
    .filter((p) => p.status === 'published')
    .forEach((p) =>
      (p.assignments || []).forEach((a) => {
        if (a.teacherId === t.id && a.date && a.date < start) d.add(a.date);
      })
    );
  return { ...t, totalPastDuties: d.size };
});

const ikoAreas = state.areas.filter((a) => a.block === 'İlkokul').map((a) => a.id);
const abab = (plan: DutyPlan) => {
  const duties = (plan.assignments || [])
    .filter((a) => ikoAreas.includes(a.areaId) && a.teacherId)
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  const byT = new Map<string, typeof duties>();
  duties.forEach((d) => byT.set(d.teacherId!, [...(byT.get(d.teacherId!) || []), d]));
  let v = 0;
  byT.forEach((list) => {
    for (let i = 1; i < list.length; i += 1) if (list[i].areaId === list[i - 1].areaId) v += 1;
  });
  return v;
};

const raw = ConstraintSolver.solve(
  { title: 'x', startDate: start, endDate: '2026-11-30', includeWeekends: false, savedPlans: state.savedPlans },
  synced,
  state.areas,
  state.calendar,
  DEFAULT_RULES
);
console.log('HAM çözücü A-B-A-B ihlali:', abab(raw));
const counts = new Map<string, number>();
(raw.assignments || [])
  .filter((a) => ikoAreas.includes(a.areaId) && a.teacherId)
  .forEach((a) => counts.set(a.teacherId!, (counts.get(a.teacherId!) || 0) + 1));
console.log(
  'HAM aylık:',
  synced
    .filter((t) => t.active && teacherBlock(t) === 'İlkokul' && t.role !== 'Müdür Yardımcısı')
    .map((t) => `${t.name.split(' ')[0]}=${counts.get(t.id) || 0}`)
    .join(' ')
);
