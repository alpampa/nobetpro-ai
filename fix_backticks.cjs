const fs = require('fs');
let code = fs.readFileSync('src/features/settings/TimetableEditorCard.tsx', 'utf8');

code = code.replace(/className=\{\\`(.*?)\\`\}/g, "className={`$1`}");

fs.writeFileSync('src/features/settings/TimetableEditorCard.tsx', code);
