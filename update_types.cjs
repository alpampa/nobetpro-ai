const fs = require('fs');
let code = fs.readFileSync('src/types/index.ts', 'utf8');

code = code.replace(
  `export interface SchoolTimetable {
  periods: BellTime[];
}`,
  `export interface SchoolTimetable {
  periods: BellTime[];
  preschoolPeriods?: BellTime[];
}`
);

fs.writeFileSync('src/types/index.ts', code);
