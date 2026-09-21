const fs = require('fs');
let code = fs.readFileSync('src/features/dutyAssistant/DutyAssistant.tsx', 'utf8');

const interfaceStr = `interface DutyAssistantProps {
  state: AppState;
}`;
const interfaceRepl = `import { DutyAssistantSettings, SchoolTimetable, DutyArea } from '../../types';

interface DutyAssistantProps {
  teacherId: string | null;
  settings: DutyAssistantSettings | undefined;
  timetable: SchoolTimetable | undefined;
  plan: DutyPlan | null;
  areas: DutyArea[];
}`;
code = code.replace(interfaceStr, interfaceRepl);

const componentDefStr = `export const DutyAssistant: React.FC<DutyAssistantProps> = ({ state }) => {`;
const componentDefRepl = `export const DutyAssistant: React.FC<DutyAssistantProps> = ({ teacherId, settings, timetable, plan, areas }) => {`;
code = code.replace(componentDefStr, componentDefRepl);

const stateVarsStr = `  // Only run if teacher mode and settings allow it
  const isTeacher = state.currentUserRole === 'teacher' && state.currentTeacherId;
  const teacherId = state.currentTeacherId;
  const settings = state.dutyAssistantSettings;
  const timetable = state.timetable;

  useEffect(() => {
    if (!isTeacher || !teacherId || !settings || !timetable) return;

    const checkSchedule = () => {
      const now = new Date();
      const todayIso = toLocalDateISO(now);
      
      // Find today's duty for the teacher
      const plan = state.savedPlans.find((p: DutyPlan) => p.status === 'published' && p.startDate <= todayIso && p.endDate >= todayIso);
      if (!plan || !plan.assignments) return;`;

const stateVarsRepl = `  useEffect(() => {
    if (!teacherId || !settings || !timetable || !plan || !plan.assignments) return;

    const checkSchedule = () => {
      const now = new Date();
      const todayIso = toLocalDateISO(now);`;
code = code.replace(stateVarsStr, stateVarsRepl);

const stateAreasStr = `const area = state.areas.find`;
const stateAreasRepl = `const area = areas.find`;
code = code.replace(new RegExp(stateAreasStr, 'g'), stateAreasRepl);

const stateAreasStr2 = `const tArea = state.areas.find`;
const stateAreasRepl2 = `const tArea = areas.find`;
code = code.replace(new RegExp(stateAreasStr2, 'g'), stateAreasRepl2);

const depArrayStr = `}, [isTeacher, teacherId, settings, timetable, state.savedPlans]);`;
const depArrayRepl = `}, [teacherId, settings, timetable, plan, areas]);`;
code = code.replace(depArrayStr, depArrayRepl);

fs.writeFileSync('src/features/dutyAssistant/DutyAssistant.tsx', code);
