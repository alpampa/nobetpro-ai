const fs = require('fs');
let code = fs.readFileSync('src/features/dutyAssistant/DutyAssistant.tsx', 'utf8');

const anchor = `      // 3. Check End of Duty (15 mins after last period)`;

const tomorrowLogic = `      // 4. Check Tomorrow Reminder (After 15:00 on the day before)
      if (tomorrowDuties.length > 0) {
        const tomorrowKey = \`\${todayIso}-tomorrow-alert\`;
        // Trigger after 15:00 (900 minutes)
        if (!notifiedEventsRef.current.has(tomorrowKey) && currentMinutes >= 900) {
          const tArea = state.areas.find(a => a.id === tomorrowDuties[0].areaId);
          setActiveNotification({
            id: tomorrowKey,
            type: 'tomorrow',
            title: '📅 Yarın Nöbetiniz Var',
            message: 'Şimdiden iyi nöbetler dileriz.',
            areaName: tArea ? tArea.name : 'Nöbet Alanı',
            timestamp: tomorrow // Shows tomorrow's date
          });
          notifiedEventsRef.current.add(tomorrowKey);
          
          if (settings.morningMusicEnabled && !isChimeMuted()) {
            playDutyChime();
          }

          setTimeout(() => setActiveNotification(null), (settings.notificationDurationSeconds || 8) * 1000);
          return;
        }
      }

`;

code = code.replace(anchor, tomorrowLogic + anchor);

const uiDateStr = `{activeNotification.type === 'morning' && (
              <p className="text-sm text-slate-500 mb-2 font-medium">`;
const uiDateRepl = `{(activeNotification.type === 'morning' || activeNotification.type === 'tomorrow') && (
              <p className="text-sm text-slate-500 mb-2 font-medium">`;
code = code.replace(uiDateStr, uiDateRepl);

fs.writeFileSync('src/features/dutyAssistant/DutyAssistant.tsx', code);
