const fs = require('fs');
let code = fs.readFileSync('src/features/exportHub/ExportHubView.tsx', 'utf8');

code = "import { DutyAssistant } from '../dutyAssistant/DutyAssistant';\nimport { getInitialState } from '../../services/storageService';\n" + code;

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
