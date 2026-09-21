const fs = require('fs');
let code = fs.readFileSync('src/features/exportHub/ExportHubView.tsx', 'utf8');

code = code.replace(
  /teacherId=\{myTeacherId \|\| null\}/,
  "teacherId={myTeacherId || null}\n          teacherName={focusTeacher?.name}"
);

fs.writeFileSync('src/features/exportHub/ExportHubView.tsx', code);
