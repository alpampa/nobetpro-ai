const fs = require('fs');
let code = fs.readFileSync('src/services/storageService.ts', 'utf8');

code = code.replace(
  /return \{\s*school,\s*teachers: teachers.map\(\(t: Teacher\) => \(\{/g,
  `return {
    school,
    timetable: src.timetable || DEFAULT_TIMETABLE,
    dutyAssistantSettings: src.dutyAssistantSettings || DEFAULT_ASSISTANT_SETTINGS,
    teachers: teachers.map((t: Teacher) => ({`
);

fs.writeFileSync('src/services/storageService.ts', code);
