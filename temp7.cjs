const fs = require('fs');
let code = fs.readFileSync('src/features/exportHub/ExportHubView.tsx', 'utf8');

// Ensure import is at the top
if (!code.includes("import { DutyAssistant } from '../dutyAssistant/DutyAssistant';")) {
  code = "import { DutyAssistant } from '../dutyAssistant/DutyAssistant';\nimport { getInitialState } from '../../services/storageService';\n" + code;
}

// Locate the block
const regex = /\{\/\*[\s\S]*?BUGÜN NÖBETÇİ Mİ\?[\s\S]*?\{\s*teacherView && focusTeacher && todayDuties\.length > 0 && \([\s\S]*?<\/div>\s*\n\s*\)\}/g;

code = code.replace(regex, '');

// Insert DutyAssistant right before the closing </div> of the main return block
const endOfReturn = `    </div>
  );
};`;
const replacement = `      <DutyAssistant 
        teacherId={myTeacherId || null}
        settings={getInitialState().dutyAssistantSettings}
        timetable={getInitialState().timetable}
        plan={plan}
        areas={areas}
      />
    </div>
  );
};`;

if (!code.includes("<DutyAssistant")) {
  code = code.replace(endOfReturn, replacement);
}

fs.writeFileSync('src/features/exportHub/ExportHubView.tsx', code);
