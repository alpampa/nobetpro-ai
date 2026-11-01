import { readFileSync } from 'fs';
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { DEFAULT_RULES } from '../src/lib/constants';
import { teacherBlock } from '../src/lib/utils';
import type { AppState, Teacher } from '../src/types';

const state: AppState = JSON.parse(readFileSync('C:/Users/ZKİO/AppData/Local/Temp/opencode/nov-state.json','utf8'));
const start='2026-11-02';
const synced: Teacher[] = state.teachers.map((t)=>{const d=new Set<string>();(state.savedPlans||[]).filter(p=>p.status==='published').forEach(p=>(p.assignments||[]).forEach(a=>{if(a.teacherId===t.id&&a.date&&a.date<start)d.add(a.date);}));return {...t,totalPastDuties:d.size};});
const ikoAreas = state.areas.filter(a=>a.block==='İlkokul').map(a=>a.id);
const plan = AssignmentOptimizer.generatePlan({title:'x',startDate:start,endDate:'2026-11-30',includeWeekends:false,savedPlans:state.savedPlans} as any, synced, state.areas, state.calendar, DEFAULT_RULES);
const list=(plan.assignments||[]).filter(a=>ikoAreas.includes(a.areaId)&&a.teacherId).sort((a,b)=>a.date<b.date?-1:1);
const name=(id:string)=>state.teachers.find(t=>t.id===id)?.name||id;
const short=(id:string)=>name(id).split(' ')[0];
for (const d of [...new Set(list.map(a=>a.date))]) {
  console.log(d, list.filter(a=>a.date===d).map(a=>`${a.areaId===ikoAreas[0]?'A1':'A2'}:${short(a.teacherId!)}`).join('  '));
}
console.log('--- zincir ---');
const byT=new Map<string,any[]>();
list.forEach(a=>byT.set(a.teacherId!,[...(byT.get(a.teacherId!)||[]),a]));
byT.forEach((arr,id)=>console.log(short(id), arr.map(a=>`${a.date.slice(5)}:${a.areaId===ikoAreas[0]?'A1':'A2'}`).join(' ')));
