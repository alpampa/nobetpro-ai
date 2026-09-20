const fs = require('fs');
let code = fs.readFileSync('src/services/storageService.ts', 'utf8');

const defaultTimetableStr = `
const DEFAULT_TIMETABLE: SchoolTimetable = {
  periods: [
    { id: 'p1', name: '1. Ders', startTime: '09:00', endTime: '09:40', isRecess: false },
    { id: 'r1', name: '1. Teneffüs', startTime: '09:40', endTime: '09:55', isRecess: true },
    { id: 'p2', name: '2. Ders', startTime: '09:55', endTime: '10:35', isRecess: false },
    { id: 'r2', name: '2. Teneffüs', startTime: '10:35', endTime: '10:50', isRecess: true },
    { id: 'p3', name: '3. Ders', startTime: '10:50', endTime: '11:30', isRecess: false },
    { id: 'r3', name: '3. Teneffüs', startTime: '11:30', endTime: '11:45', isRecess: true },
    { id: 'p4', name: '4. Ders', startTime: '11:45', endTime: '12:25', isRecess: false },
    { id: 'r4', name: 'Öğle Arası', startTime: '12:25', endTime: '13:05', isRecess: true },
    { id: 'p5', name: '5. Ders', startTime: '13:05', endTime: '13:45', isRecess: false },
    { id: 'r5', name: '5. Teneffüs', startTime: '13:45', endTime: '14:00', isRecess: true },
    { id: 'p6', name: '6. Ders', startTime: '14:00', endTime: '14:40', isRecess: false },
  ]
};

const DEFAULT_ASSISTANT_SETTINGS: DutyAssistantSettings = {
  morningNotificationEnabled: true,
  morningMusicEnabled: true,
  recessReminderEnabled: true,
  recessSoundEnabled: false,
  reminderMinutesBefore: 2,
  notificationDurationSeconds: 8,
};
`;

code = code.replace(
  'function normalizeState(parsed: unknown): AppState {', 
  defaultTimetableStr + '\nfunction normalizeState(parsed: unknown): AppState {'
);

code = code.replace(
  'return {\n    school: school,',
  'return {\n    school: school,\n    timetable: src.timetable || DEFAULT_TIMETABLE,\n    dutyAssistantSettings: src.dutyAssistantSettings || DEFAULT_ASSISTANT_SETTINGS,'
);

code = code.replace(
  'return {\n    school: baseSchool,',
  'return {\n    school: baseSchool,\n    timetable: DEFAULT_TIMETABLE,\n    dutyAssistantSettings: DEFAULT_ASSISTANT_SETTINGS,'
);

fs.writeFileSync('src/services/storageService.ts', code);
console.log('Done');
