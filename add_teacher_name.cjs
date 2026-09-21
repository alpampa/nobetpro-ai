const fs = require('fs');

// 1. Update DutyAssistant.tsx
let dutyCode = fs.readFileSync('src/features/dutyAssistant/DutyAssistant.tsx', 'utf8');

dutyCode = dutyCode.replace(
  /interface DutyAssistantProps \{\n  teacherId: string \| null;/g,
  `interface DutyAssistantProps {\n  teacherId: string | null;\n  teacherName?: string;`
);

dutyCode = dutyCode.replace(
  /export const DutyAssistant: React\.FC<DutyAssistantProps> = \(\{ teacherId, settings, timetable, plan, areas \}\) => \{/g,
  `export const DutyAssistant: React.FC<DutyAssistantProps> = ({ teacherId, teacherName, settings, timetable, plan, areas }) => {`
);

// We need to inject the teacher's name into the titles.
// Let's create a helper to format the title prefix.
dutyCode = dutyCode.replace(
  /const todayStr = toLocalDateISO\(now\);/g,
  `const todayStr = toLocalDateISO(now);\n      const namePrefix = teacherName ? \`Sayın \${teacherName}, \` : '';`
);

// Morning chime title doesn't exist, it only plays sound.

// Recess reminder
dutyCode = dutyCode.replace(
  /title: '✨ Birazdan Teneffüs Başlıyor',/g,
  `title: \`✨ \${namePrefix}Birazdan Teneffüs Başlıyor\` ,`
);

// End of duty reminder
dutyCode = dutyCode.replace(
  /title: '🏁 Nöbet Göreviniz Tamamlandı',/g,
  `title: \`🏁 \${namePrefix}Nöbet Göreviniz Tamamlandı\` ,`
);

// Tomorrow reminder
dutyCode = dutyCode.replace(
  /title: '📅 Yarın Nöbetiniz Var',/g,
  `title: \`📅 \${namePrefix}Yarın Nöbetiniz Var\` ,`
);

// Inline Active Duty
dutyCode = dutyCode.replace(
  /<p className="text-\[11px\] font-black uppercase tracking-wider text-indigo-600">\n\s*Bugün Nöbetçi Öğretmenimiz Sizsiniz\n\s*<\/p>/g,
  `<p className="text-[11px] font-black uppercase tracking-wider text-indigo-600">
                      Bugün Nöbetçi Öğretmenimiz Sizsiniz{teacherName ? \` (\${teacherName})\` : ''}
                    </p>`
);

// Inline Tomorrow Duty
dutyCode = dutyCode.replace(
  /<p className="text-\[11px\] font-black uppercase tracking-wider text-fuchsia-600">\n\s*Yarın Nöbetiniz Var\n\s*<\/p>/g,
  `<p className="text-[11px] font-black uppercase tracking-wider text-fuchsia-600">
                      Yarın Nöbetiniz Var{teacherName ? \` (\${teacherName})\` : ''}
                    </p>`
);

// Inline Ended Duty
dutyCode = dutyCode.replace(
  /<p className="text-\[11px\] font-black uppercase tracking-wider text-emerald-600">\n\s*Nöbet Göreviniz Tamamlandı\n\s*<\/p>/g,
  `<p className="text-[11px] font-black uppercase tracking-wider text-emerald-600">
                      Nöbet Göreviniz Tamamlandı{teacherName ? \` (\${teacherName})\` : ''}
                    </p>`
);

fs.writeFileSync('src/features/dutyAssistant/DutyAssistant.tsx', dutyCode);


// 2. Update App.tsx
let appCode = fs.readFileSync('src/App.tsx', 'utf8');

appCode = appCode.replace(
  /teacherId=\{state\.currentUserRole === 'teacher' \? \(state\.currentTeacherId \|\| null\) : null\}/g,
  `teacherId={state.currentUserRole === 'teacher' ? (state.currentTeacherId || null) : null}
          teacherName={state.currentUserRole === 'teacher' && state.currentTeacherId ? state.teachers.find(t => t.id === state.currentTeacherId)?.name : undefined}`
);

fs.writeFileSync('src/App.tsx', appCode);

