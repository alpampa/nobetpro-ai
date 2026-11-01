/**
 * Son çizelge sabit kalsın (kim hangi gün) — yalnızca aynı hafta içinde öğretmen takası +
 * aynı gün alan takası ile A-B-A-B 0'a iner mi?
 */
import { readFileSync } from 'fs';
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { DEFAULT_RULES } from '../src/lib/constants';
import { teacherBlock, toLocalDateISO } from '../src/lib/utils';
import type { AppState, Teacher, DutyAssignment } from '../src/types';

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
const iko = synced.filter((t) => t.active && teacherBlock(t) === 'İlkokul' && t.role !== 'Müdür Yardımcısı');
const ikoAreas = state.areas.filter((a) => a.block === 'İlkokul');
const weekKey = (iso: string) => {
  const dt = new Date(iso + 'T00:00:00');
  dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
  return toLocalDateISO(dt);
};

const plan = AssignmentOptimizer.generatePlan(
  { title: 'x', startDate: start, endDate: '2026-11-30', includeWeekends: false, savedPlans: state.savedPlans } as any,
  synced,
  state.areas,
  state.calendar,
  DEFAULT_RULES
);

const list: DutyAssignment[] = (plan.assignments || [])
  .filter((a) => ikoAreas.some((x) => x.id === a.areaId) && !!a.teacherId)
  .sort((a, b) => (a.date < b.date ? -1 : 1));

const cost = () => {
  const byT = new Map<string, DutyAssignment[]>();
  list.forEach((d) => byT.set(d.teacherId!, [...(byT.get(d.teacherId!) || []), d]));
  let abab = 0;
  byT.forEach((arr) => {
    for (let i = 1; i < arr.length; i += 1) if (arr[i].areaId === arr[i - 1].areaId) abab += 1;
  });
  // aynı hafta aynı alan tekrarı
  let rep = 0;
  const wmap = new Map<string, Map<string, string[]>>();
  list.forEach((d) => {
    const wk = weekKey(d.date);
    if (!wmap.has(wk)) wmap.set(wk, new Map());
    const m = wmap.get(wk)!;
    m.set(d.teacherId!, [...(m.get(d.teacherId!) || []), d.areaId]);
  });
  wmap.forEach((m) =>
    m.forEach((areas) => {
      const c = new Map<string, number>();
      areas.forEach((x) => c.set(x, (c.get(x) || 0) + 1));
      c.forEach((v) => {
        if (v > 1) rep += v - 1;
      });
    })
  );
  return { abab, rep, total: abab * 100 + rep * 3 };
};

const dayBusy = (tid: string, date: string, except: DutyAssignment[]) =>
  list.some((x) => x.teacherId === tid && x.date === date && !except.includes(x));

const canMove = (tid: string, d: DutyAssignment, except: DutyAssignment[]): boolean => {
  const t = synced.find((x) => x.id === tid)!;
  if (!t || !t.active) return false;
  if (t.availability?.[d.dayOfWeek] === 'unavailable') return false;
  if (t.leaves?.some((l) => d.date >= l.startDate && d.date <= l.endDate)) return false;
  if (dayBusy(tid, d.date, except)) return false;
  for (const m of list) {
    if (m.teacherId !== tid || except.includes(m)) continue;
    const diff = Math.round(Math.abs(new Date(d.date).getTime() - new Date(m.date).getTime()) / 86400000);
    if (diff <= 1) return false;
    if (weekKey(m.date) === weekKey(d.date)) {
      const dd = new Date(m.date + 'T00:00:00').getDay();
      const de = new Date(d.date + 'T00:00:00').getDay();
      if (Math.min(dd, de) === 1 && Math.max(dd, de) === 5) return false;
    }
  }
  return true;
};

console.log('başlangıç:', cost());

let improved = true;
let guard = 0;
while (improved && guard < 5000) {
  improved = false;
  guard += 1;
  const before = cost().total;

  // (A) aynı hafta içinde iki nöbetin öğretmenini takas et (haftalık sayılar korunur)
  for (let i = 0; i < list.length && !improved; i += 1) {
    for (let j = i + 1; j < list.length && !improved; j += 1) {
      const a = list[i];
      const b = list[j];
      if (a.teacherId === b.teacherId) continue;
      if (weekKey(a.date) !== weekKey(b.date)) continue;
      const ta = a.teacherId!;
      const tb = b.teacherId!;
      if (!canMove(tb, a, [a, b])) continue;
      if (!canMove(ta, b, [a, b])) continue;
      a.teacherId = tb;
      b.teacherId = ta;
      if (cost().total < before) improved = true;
      else {
        a.teacherId = ta;
        b.teacherId = tb;
      }
    }
  }
  if (improved) continue;

  // (B) aynı gün iki yuvanın alanını takas et (alan dengesi bozulmaz)
  for (let i = 0; i < list.length && !improved; i += 1) {
    for (let j = i + 1; j < list.length && !improved; j += 1) {
      const a = list[i];
      const b = list[j];
      if (a.date !== b.date || a.areaId === b.areaId) continue;
      const sa = a.areaId;
      const sb = b.areaId;
      a.areaId = sb;
      b.areaId = sa;
      if (cost().total < before) improved = true;
      else {
        a.areaId = sa;
        b.areaId = sb;
      }
    }
  }
}

console.log('sonuç:', cost());
const byT = new Map<string, DutyAssignment[]>();
list.forEach((d) => byT.set(d.teacherId!, [...(byT.get(d.teacherId!) || []), d]));
byT.forEach((arr, id) => {
  for (let i = 1; i < arr.length; i += 1) {
    if (arr[i].areaId === arr[i - 1].areaId)
      console.log('  kaldı:', iko.find((t) => t.id === id)?.name, arr[i - 1].date, '->', arr[i].date);
  }
});
