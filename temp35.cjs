const fs = require('fs');
let code = fs.readFileSync('src/services/shareService.ts', 'utf8');

code = code.replace(
  "import { generateId, generateTeacherEmail, selectWeeklyVicePrincipal, toLocalDateISO, formatDateTR } from '../lib/utils';",
  "import { generateId, generateTeacherEmail, selectWeeklyVicePrincipal, toLocalDateISO, formatDateTR, generatePermanentShareId } from '../lib/utils';"
);

code = code.replace(
  "id: source.school.id || plan.id,",
  "id: generatePermanentShareId(source.school.okulAdi),"
);

fs.writeFileSync('src/services/shareService.ts', code);
