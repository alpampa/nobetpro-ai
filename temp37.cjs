const fs = require('fs');
let code = fs.readFileSync('src/features/exportHub/ExportHubView.tsx', 'utf8');

// Replace the GÜNCELLİK ŞERİDİ block
code = code.replace(
  /\{\/\* GÜNCELLİK ŞERİDİ[^\}]+\}\s*\{teacherView && \(\s*<div className="no-print[^>]+>\s*<span[^>]+>\s*<CheckCircle2[^>]+>\s*Bu çizelge \{lastUpdatedLabel\} tarihinde yayımlandı\s*<\/span>\s*<span[^>]+>\s*Resmî evrak: <b[^>]+>\{documentTitle\}<\/b>\s*<\/span>\s*<\/div>\s*\)\}/g,
  ""
);

// We need to match the "Ben kimim?" row and inject the lastUpdatedLabel
const target = `<div className="flex items-center gap-2">
            <label className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              👤 Ben kimim?
            </label>`;

const replacement = `<div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-1 items-center gap-2">
              <label className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                👤 Ben kimim?
              </label>`;

if (code.includes(target)) {
  code = code.replace(target, replacement);
  
  // Find where the select ends
  const selectEnd = `</select>
          </div>`;
  const selectEndReplacement = `</select>
            </div>
            <span className="shrink-0 text-[9px] font-bold text-slate-400 uppercase tracking-wider" title={\`Resmî evrak: \${documentTitle}\`}>
              YAYINDA: {lastUpdatedLabel}
            </span>
          </div>`;
          
  code = code.replace(selectEnd, selectEndReplacement);
}

fs.writeFileSync('src/features/exportHub/ExportHubView.tsx', code);
