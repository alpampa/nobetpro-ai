const fs = require('fs');
let code = fs.readFileSync('src/types/index.ts', 'utf8');

code = code.replace(
  /export interface SchoolTimetable \{\s*periods: BellTime\[\];\s*\}/,
  `export interface SchoolTimetable {\n  periods: BellTime[];\n  preschoolPeriods?: BellTime[];\n}`
);

fs.writeFileSync('src/types/index.ts', code);
