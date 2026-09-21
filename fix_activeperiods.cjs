const fs = require('fs');
let code = fs.readFileSync('src/features/dutyAssistant/DutyAssistant.tsx', 'utf8');

code = code.replace(
  `// Play morning chime at 15 mins before if enabled (we don't popup, just chime)
      const firstPeriod = timetable.periods.length > 0 ? timetable.periods[0] : null;`,
  `// Play morning chime at 15 mins before if enabled (we don't popup, just chime)
      const isPreschool = dutyAreaName.toLowerCase().includes('anasınıfı') || dutyAreaName.toLowerCase().includes('okul öncesi');
      const activePeriods = isPreschool && timetable.preschoolPeriods && timetable.preschoolPeriods.length > 0 
        ? timetable.preschoolPeriods 
        : timetable.periods;
      
      const firstPeriod = activePeriods.length > 0 ? activePeriods[0] : null;`
);

fs.writeFileSync('src/features/dutyAssistant/DutyAssistant.tsx', code);
