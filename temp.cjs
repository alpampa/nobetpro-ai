const fs = require('fs');
let code = fs.readFileSync('src/features/dutyAssistant/DutyAssistant.tsx', 'utf8');

code = code.replace(
  "type NotificationType = 'morning' | 'recess' | 'end';",
  "type NotificationType = 'morning' | 'recess' | 'end' | 'tomorrow';"
);

const beforeStr = `      const myDuties = plan.assignments.filter((a: DutyAssignment) => a.teacherId === teacherId && a.date === todayIso);`;

const afterStr = `      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const tomorrowIso = toLocalDateISO(tomorrow);
      const tomorrowDuties = plan.assignments.filter((a: DutyAssignment) => a.teacherId === teacherId && a.date === tomorrowIso);

      const myDuties = plan.assignments.filter((a: DutyAssignment) => a.teacherId === teacherId && a.date === todayIso);`;

code = code.replace(beforeStr, afterStr);

const checkEndStr = `        if (!notifiedEventsRef.current.has(endKey) && currentMinutes === dutyEndMins) {
          setActiveNotification({
            id: endKey,
            type: 'end',
            title: '✅ Nöbet Göreviniz Tamamlandı',
            message: 'Tüm gün gösterdiğiniz özveri için teşekkür ederiz.',
            areaName: areaName,
            timestamp: now
          });
          notifiedEventsRef.current.add(endKey);

          setTimeout(() => setActiveNotification(null), (settings.notificationDurationSeconds || 8) * 1000);
          return;
        }
      }`;

const tomorrowLogicStr = checkEndStr + `

      // 4. Check Tomorrow Reminder (After 15:00 on the day before)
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

code = code.replace(checkEndStr, tomorrowLogicStr);

// UI updates
const uiHeaderStr = `activeNotification.type === 'end' ? 'bg-gradient-to-r from-emerald-400 to-teal-500' :`;
const uiHeaderRepl = `activeNotification.type === 'end' ? 'bg-gradient-to-r from-emerald-400 to-teal-500' :
          activeNotification.type === 'tomorrow' ? 'bg-gradient-to-r from-purple-400 to-pink-500' :`;
code = code.replace(uiHeaderStr, uiHeaderRepl);

const uiDateStr = `{activeNotification.type === 'morning' && (
              <p className="text-sm text-slate-500 mb-2 font-medium">`;
const uiDateRepl = `{(activeNotification.type === 'morning' || activeNotification.type === 'tomorrow') && (
              <p className="text-sm text-slate-500 mb-2 font-medium">`;
code = code.replace(uiDateStr, uiDateRepl);

const uiBadgeStr = `{activeNotification.type !== 'end' && (`;
const uiBadgeRepl = `{(activeNotification.type === 'morning' || activeNotification.type === 'recess') && (`;
code = code.replace(uiBadgeStr, uiBadgeRepl);

fs.writeFileSync('src/features/dutyAssistant/DutyAssistant.tsx', code);
