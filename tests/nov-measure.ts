import { readFileSync } from 'fs';
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { DEFAULT_RULES } from '../src/lib/constants';
import { teacherBlock } from '../src/lib/utils';
import type { AppState, Teacher, DutyPlan, DutyAssignment } from '../src/types';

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

const iko = synced.filter(
  (t) => t.active && teacherBlock(t) === 'İlkokul' && t.role !== 'Müdür Yardımcısı'
);
const ikoAreas = state.areas.filter((a) => a.block === 'İlkokul').map((a) => a.id);

const weekKey = (iso: string) => {
  const dt = new Date(iso + 'T00:00:00');
  dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

const report = (label: string, plan: DutyPlan) => {
  const duties = (plan.assignments || [])
    .filter((a) => ikoAreas.includes(a.areaId) && a.teacherId)
    .sort((a, b) => (a.date < b.date ? -1 : 1));

  // A-B-A-B
  const byT = new Map<string, DutyAssignment[]>();
  duties.forEach((d) => byT.set(d.teacherId!, [...(byT.get(d.teacherId!) || []), d]));
  const rotViol: string[] = [];
  byT.forEach((list, id) => {
    for (let i = 1; i < list.length; i += 1) {
      if (list[i].areaId === list[i - 1].areaId) {
        rotViol.push(`${iko.find((t) => t.id === id)?.name} ${list[i - 1].date}->${list[i].date}`);
      }
    }
  });

  const counts = new Map<string, number>();
  duties.forEach((d) => counts.set(d.teacherId!, (counts.get(d.teacherId!) || 0) + 1));
  const nums = iko.map((t) => counts.get(t.id) || 0);

  console.log(`\n=== ${label} ===`);
  console.log('A-B-A-B ihlali:', rotViol.length);
  rotViol.forEach((v) => console.log('   ', v));
  console.log('Aylık:', iko.map((t) => `${t.name.split(' ')[0]}=${counts.get(t.id) || 0}`).join(' '));
  console.log('Yayılım (max-min):', Math.max(...nums) - Math.min(...nums));

  // Haftalık kapsama + çift nöbet
  const weeks = [...new Set(duties.map((d) => weekKey(d.date)))].sort();
  const weekly: string[] = [];
  const seen = new Set<string>();
  for (const w of weeks) {
    const wd = duties.filter((d) => weekKey(d.date) === w);
    const per = new Map<string, number>();
    wd.forEach((d) => per.set(d.teacherId!, (per.get(d.teacherId!) || 0) + 1));
    const doubles = [...per.entries()].filter(([, c]) => c >= 2).map(([i]) => i);
    const idle = iko.filter((t) => !per.has(t.id));
    weekly.push(
      `${w}: yuva=${wd.length} çift=[${doubles.map((i) => iko.find((t) => t.id === i)?.name.split(' ')[0]).join(',')}] nöbetsiz=[${idle
        .map((t) => t.name.split(' ')[0])
        .join(',')}]`
    );
    for (const d of doubles) seen.add(d);
  }
  weekly.forEach((l) => console.log('', l));
};

const plan = AssignmentOptimizer.generatePlan(
  {
    title: 'Kasım',
    startDate: start,
    endDate: '2026-11-30',
    includeWeekends: false,
    savedPlans: state.savedPlans,
  } as any,
  synced,
  state.areas,
  state.calendar,
  DEFAULT_RULES
);
report('ÜRETİLEN KASIM PLANI', plan);
