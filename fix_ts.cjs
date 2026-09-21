const fs = require('fs');
let code = fs.readFileSync('src/features/dutyAssistant/DutyAssistant.tsx', 'utf8');

code = code.replace(
  `if (timetable?.periods?.length > 0) {
          const lastPeriod = timetable.periods[timetable.periods.length - 1];`,
  `if (timetable && timetable.periods && timetable.periods.length > 0) {
          const lastPeriod = timetable.periods[timetable.periods.length - 1];`
);

fs.writeFileSync('src/features/dutyAssistant/DutyAssistant.tsx', code);
