const fs = require('fs');
let code = fs.readFileSync('src/features/dutyAssistant/DutyAssistant.tsx', 'utf8');

// 1. Update imports to include DutyPlan, DutyArea, DutyAssistantSettings, SchoolTimetable
if (!code.includes("import { DutyAssistantSettings")) {
  code = code.replace(
    "import { DutyAssignment, DutyPlan } from '../../types';",
    "import { DutyAssignment, DutyPlan, DutyAssistantSettings, SchoolTimetable, DutyArea } from '../../types';"
  );
}

// 2. Replace DutyAssistantProps
const oldProps = `interface DutyAssistantProps {
  state: AppState;
}`;
const newProps = `interface DutyAssistantProps {
  teacherId: string | null;
  settings: DutyAssistantSettings | undefined;
  timetable: SchoolTimetable | undefined;
  plan: DutyPlan | null;
  areas: DutyArea[];
}`;
if (code.includes(oldProps)) {
  code = code.replace(oldProps, newProps);
} else {
  code = code.replace(oldProps.replace(/\n/g, '\r\n'), newProps.replace(/\n/g, '\r\n'));
}

// 3. Update component signature
code = code.replace(
  `export const DutyAssistant: React.FC<DutyAssistantProps> = ({ state }) => {`,
  `export const DutyAssistant: React.FC<DutyAssistantProps> = ({ teacherId, settings, timetable, plan, areas }) => {`
);

// 4. Update the state variables and checkSchedule block
const oldStateVars = `  // Only run if teacher mode and settings allow it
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

const newStateVars = `  useEffect(() => {
    if (!teacherId || !settings || !timetable || !plan || !plan.assignments) return;

    const checkSchedule = () => {
      const now = new Date();
      const todayIso = toLocalDateISO(now);`;

if (code.includes(oldStateVars)) {
  code = code.replace(oldStateVars, newStateVars);
} else {
  code = code.replace(oldStateVars.replace(/\n/g, '\r\n'), newStateVars.replace(/\n/g, '\r\n'));
}

// 5. Replace state.areas with areas
code = code.replace(/state\.areas\.find/g, 'areas.find');

// 6. Update dependencies
code = code.replace(
  `}, [isTeacher, teacherId, settings, timetable, state.savedPlans]);`,
  `}, [teacherId, settings, timetable, plan, areas]);`
);

fs.writeFileSync('src/features/dutyAssistant/DutyAssistant.tsx', code);
