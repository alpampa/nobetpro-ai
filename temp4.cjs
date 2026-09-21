const fs = require('fs');
let code = fs.readFileSync('src/features/exportHub/ExportHubView.tsx', 'utf8');

code = code.replace(
  "import { playChimeOncePerDay } from '../../lib/chime';",
  "import { playChimeOncePerDay } from '../../lib/chime';\nimport { DutyAssistant } from '../dutyAssistant/DutyAssistant';\nimport { getInitialState } from '../../services/storageService';"
);

// We removed BUGÜN NÖBETÇİ Mİ earlier, let's find a good place to insert DutyAssistant.
// It can just be before `<div className="w-full flex justify-center">`
const beforeRender = `        <div className="w-full flex justify-center">
          <TeacherSelector`;

const insert = `      <DutyAssistant 
        teacherId={focusTeacher || null}
        settings={getInitialState().dutyAssistantSettings}
        timetable={getInitialState().timetable}
        plan={plan}
        areas={areas}
      />
`;

code = code.replace(beforeRender, insert + beforeRender);

fs.writeFileSync('src/features/exportHub/ExportHubView.tsx', code);
