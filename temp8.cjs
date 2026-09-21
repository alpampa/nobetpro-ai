const fs = require('fs');
let code = fs.readFileSync('src/features/exportHub/ExportHubView.tsx', 'utf8');

const anchor = `      )}
    </div>
  );
};`;

const replacement = `      )}
      <DutyAssistant 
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
  code = code.replace(anchor, replacement);
}

const regex = /\{\/\*[\s\S]*?BUGÜN NÖBETÇİ Mİ\?[\s\S]*?\{\s*teacherView && focusTeacher && todayDuties\.length > 0 && \([\s\S]*?<\/div>\s*\n\s*\)\}/g;
code = code.replace(regex, '');

fs.writeFileSync('src/features/exportHub/ExportHubView.tsx', code);
