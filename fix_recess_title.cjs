const fs = require('fs');
let code = fs.readFileSync('src/features/dutyAssistant/DutyAssistant.tsx', 'utf8');

code = code.replace(
  /title:\s*'✨ Birazdan Teneffüs Başlıyor',/g,
  `title: \`✨ \${namePrefix}Birazdan Teneffüs Başlıyor\`,`
);

fs.writeFileSync('src/features/dutyAssistant/DutyAssistant.tsx', code);
