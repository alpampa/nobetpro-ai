const fs = require('fs');
let code = fs.readFileSync('src/features/exportHub/ExportHubView.tsx', 'utf8');

const replacement = `
      <DutyAssistant 
        teacherId={myTeacherId || null}
        settings={getInitialState().dutyAssistantSettings}
        timetable={getInitialState().timetable}
        plan={plan}
        areas={areas}
      />
`;

if (!code.includes("<DutyAssistant")) {
  const targetStr = '    </div>\n  );\n};';
  if (code.includes(targetStr)) {
    code = code.replace(targetStr, `    </div>\n${replacement}  );\n};`);
  } else {
    // try CRLF
    const targetStr2 = '    </div>\r\n  );\r\n};';
    code = code.replace(targetStr2, `    </div>\r\n${replacement}  );\r\n};`);
  }
}

// And ensure old notification is removed properly by using a more robust search
const regex = /\{\/\*[\s\S]*?BUGÜN NÖBETÇİ Mİ[\s\S]*?\{\s*teacherView && focusTeacher && todayDuties\.length > 0 && \([\s\S]*?<\/div>\s*\n\s*\)\}/g;
code = code.replace(regex, '');

fs.writeFileSync('src/features/exportHub/ExportHubView.tsx', code);
