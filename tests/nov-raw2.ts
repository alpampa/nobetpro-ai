import { readFileSync } from 'fs';
import { ConstraintSolver } from '../src/engine/scheduling/ConstraintSolver';
import { DEFAULT_RULES } from '../src/lib/constants';
import { teacherBlock } from '../src/lib/utils';
import type { AppState, Teacher } from '../src/types';

const state: AppState = JSON.parse(readFileSync('C:/Users/ZKİO/AppData/Local/Temp/opencode/nov-state.json','utf8'));
const start='2026-11-02';
const synced: Teacher[] = state.teachers.map((t)=>{const d=new Set<string>();(state.savedPlans||[]).filter(p=>p.status==='published').forEach(p=>(p.assignments||[]).forEach(a=>{if(a.teacherId===t.id&&a.date&&a.date<start)d.add(a.date);}));return {...t,totalPastDuties:d.size};});
const raw = ConstraintSolver.solve({title:'x',startDate:start,endDate:'2026-11-30',includeWeekends:false,savedPlans:state.savedPlans} as any, synced, state.areas, state.calendar, DEFAULT_RULES);
const iko = state.areas.filter(a=>a.block==='İlkokul').map(a=>a.id);
const name=(id:string)=>(state.teachers.find(t=>t.id===id)?.name||id).split(' ')[0];
const wk=(iso:string)=>{const d=new Date(iso+'T00:00:00');d.setDate(d.getDate()-((d.getDay()+6)%7));return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const list=(raw.assignments||[]).filter(a=>iko.includes(a.areaId)&&a.teacherId);
const wks=[...new Set(list.map(a=>wk(a.date)))].sort();
for(const w of wks){
  const per=new Map<string,number>();
  list.filter(a=>wk(a.date)===w).forEach(a=>per.set(a.teacherId!,(per.get(a.teacherId!)||0)+1));
  console.log(w,'çift:',[...per.entries()].filter(([,c])=>c>=2).map(([i])=>name(i)).join(','));
}
