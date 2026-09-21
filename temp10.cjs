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

// Remove the one we put outside
code = code.replace(`    </div>\n${replacement}  );\n};`, `    </div>\n  );\n};`);
code = code.replace(`    </div>\r\n${replacement}  );\r\n};`, `    </div>\r\n  );\r\n};`);

// Put it INSIDE the div
const targetStr = '    </div>\n  );\n};';
if (code.includes(targetStr)) {
  code = code.replace(targetStr, `${replacement}    </div>\n  );\n};`);
} else {
  const targetStr2 = '    </div>\r\n  );\r\n};';
  code = code.replace(targetStr2, `${replacement}    </div>\r\n  );\r\n};`);
}

fs.writeFileSync('src/features/exportHub/ExportHubView.tsx', code);
