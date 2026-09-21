const fs = require('fs');
let code = fs.readFileSync('src/features/dutyAssistant/DutyAssistant.tsx', 'utf8');

// Fix 1: Play sound on End of Duty popup
code = code.replace(
  /notifiedEventsRef\.current\.add\(endKey\);\s*setTimeout\(\(\) => setActivePopup\(null\),/g,
  `notifiedEventsRef.current.add(endKey);
          if (settings.morningMusicEnabled && !isChimeMuted()) playDutyChime();
          setTimeout(() => setActivePopup(null),`
);

// Fix 2: Add teacherName to useEffect dependencies
code = code.replace(
  /}, \[teacherId, settings, timetable, plan, areas, myDuties\.length, tomorrowDuties\.length, dutyAreaName\]\);/g,
  `}, [teacherId, teacherName, settings, timetable, plan, areas, myDuties.length, tomorrowDuties.length, dutyAreaName]);`
);

fs.writeFileSync('src/features/dutyAssistant/DutyAssistant.tsx', code);
