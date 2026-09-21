const fs = require('fs');
let code = fs.readFileSync('src/features/exportHub/ExportHubView.tsx', 'utf8');

code = code.replace(
  /<\/select>\s*<\/div>\s*<span[^>]*title=\{`Resm[^`]+`\}[^>]*>\s*YAYINDA: \{lastUpdatedLabel\}\s*<\/span>\s*<\/div>/,
  `</select>\n          </div>`
);

// We must also revert the flex-1 change on the inner div
code = code.replace(
  /<div className="flex flex-wrap items-center justify-between gap-2">\s*<div className="flex flex-1 items-center gap-2">/,
  `<div className="flex items-center gap-2">`
);

fs.writeFileSync('src/features/exportHub/ExportHubView.tsx', code);
