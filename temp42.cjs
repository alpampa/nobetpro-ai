const fs = require('fs');
let code = fs.readFileSync('src/App.tsx', 'utf8');

code = code.replace(
  "import { generateId, cleanSignatureBackground, shareTitleForPlan, shareHeadingForPlan, setSharePreview, getShareUrl, toLocalDateISO } from './lib/utils';",
  "import { generateId, cleanSignatureBackground, shareTitleForPlan, shareHeadingForPlan, setSharePreview, getShareUrl, toLocalDateISO, formatDateTimeTR } from './lib/utils';"
);

code = code.replace(
  `<h2 className="text-sm font-extrabold text-slate-900">{shareTitle}</h2>
            <span className="text-[10px] font-semibold text-slate-400">
              {focusTeacher
                ? \`👤 Kişisel görünüm: \${focusTeacher.name}\`
                : 'Öğretmen Görünümü'}
            </span>`,
  `<h2 className="text-sm font-extrabold text-slate-900">{shareTitle}</h2>
            {view.plan && (
              <span className="text-[10.5px] font-bold text-emerald-600 block mt-0.5">
                YAYINDA: {formatDateTimeTR(view.plan.updatedAt || view.plan.createdAt)}
              </span>
            )}
            <span className="text-[10px] font-semibold text-slate-400 block mt-1">
              {focusTeacher
                ? \`👤 Kişisel görünüm: \${focusTeacher.name}\`
                : 'Öğretmen Görünümü'}
            </span>`
);

fs.writeFileSync('src/App.tsx', code);
