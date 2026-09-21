const fs = require('fs');
let code = fs.readFileSync('src/features/dutyAssistant/DutyAssistant.tsx', 'utf8');

// Inside useEffect
const currentPeriodLogic = `
      // Check Morning Reminders
      const firstPeriod = timetable.periods.length > 0 ? timetable.periods[0] : null;`;
const replacementPeriodLogic = `
      const isPreschool = dutyAreaName.toLowerCase().includes('anasınıfı') || dutyAreaName.toLowerCase().includes('okul öncesi');
      const activePeriods = isPreschool && timetable.preschoolPeriods && timetable.preschoolPeriods.length > 0 
        ? timetable.preschoolPeriods 
        : timetable.periods;
        
      // Check Morning Reminders
      const firstPeriod = activePeriods.length > 0 ? activePeriods[0] : null;`;

code = code.replace(currentPeriodLogic, replacementPeriodLogic);

// Replace timetable.periods usage in recess loop
code = code.replace(
  `for (const period of timetable.periods) {`,
  `for (const period of activePeriods) {`
);

// Replace end of duty
code = code.replace(
  `const lastPeriod = timetable.periods.length > 0 ? timetable.periods[timetable.periods.length - 1] : null;`,
  `const lastPeriod = activePeriods.length > 0 ? activePeriods[activePeriods.length - 1] : null;`
);

// In the Inline Render Block
const currentRenderLogic = `        let dutyEndMins = 9999;
        if (timetable && timetable.periods && timetable.periods.length > 0) {
          const lastPeriod = timetable.periods[timetable.periods.length - 1];`;
          
const replacementRenderLogic = `        let dutyEndMins = 9999;
        if (timetable) {
          const dutyNames = myDuties.map(d => d.areaName.toLowerCase()).join(' ');
          const isPreschool = dutyNames.includes('anasınıfı') || dutyNames.includes('okul öncesi');
          const activePeriods = isPreschool && timetable.preschoolPeriods && timetable.preschoolPeriods.length > 0 
            ? timetable.preschoolPeriods 
            : (timetable.periods || []);
            
          if (activePeriods.length > 0) {
            const lastPeriod = activePeriods[activePeriods.length - 1];`;

code = code.replace(currentRenderLogic, replacementRenderLogic);

// And we must add an extra closing brace because the if block changed.
code = code.replace(
  `dutyEndMins = (endParts[0] * 60 + endParts[1]) + 15;
        }`,
  `dutyEndMins = (endParts[0] * 60 + endParts[1]) + 15;
          }
        }`
);

fs.writeFileSync('src/features/dutyAssistant/DutyAssistant.tsx', code);
