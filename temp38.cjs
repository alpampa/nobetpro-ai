const fs = require('fs');
let code = fs.readFileSync('src/services/shareService.ts', 'utf8');

if (!code.includes('generatePermanentShareId')) {
  code = code.replace(
    "import { shareHeadingForPlan } from '../lib/utils';",
    "import { shareHeadingForPlan, generatePermanentShareId } from '../lib/utils';"
  );
  fs.writeFileSync('src/services/shareService.ts', code);
}
