const fs = require('fs');
let code = fs.readFileSync('src/services/storageService.ts', 'utf8');

const targetReturn = `  return {
    school,
    teachers: teachers.map((t: Teacher) => ({`;

const replacement = `  return {
    school,
    timetable: src.timetable || DEFAULT_TIMETABLE,
    dutyAssistantSettings: src.dutyAssistantSettings || DEFAULT_ASSISTANT_SETTINGS,
    teachers: teachers.map((t: Teacher) => ({`;

code = code.replace(targetReturn, replacement);
fs.writeFileSync('src/services/storageService.ts', code);
