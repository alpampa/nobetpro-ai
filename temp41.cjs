const fs = require('fs');
let code = fs.readFileSync('src/features/exportHub/ExportHubView.tsx', 'utf8');

code = code.replace(
  `            </select>
            </div>
            <span className="shrink-0 text-[9px] font-bold text-slate-400 uppercase tracking-wider" title={\`Resmî evrak: \${documentTitle}\`}>
              YAYINDA: {lastUpdatedLabel}
            </span>
          </div>`,
  `            </select>
          </div>`
);

// We must also revert the flex-1 change on the inner div
code = code.replace(
  `<div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-1 items-center gap-2">`,
  `<div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">`
);

fs.writeFileSync('src/features/exportHub/ExportHubView.tsx', code);
