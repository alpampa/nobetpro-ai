const fs = require('fs');
let code = fs.readFileSync('src/features/exportHub/ExportHubView.tsx', 'utf8');

// Insert imports at the top
if (!code.includes("import { DutyAssistant }")) {
  code = "import { DutyAssistant } from '../dutyAssistant/DutyAssistant';\nimport { getInitialState } from '../../services/storageService';\n" + code;
}

// Find exactly the block we want to delete.
const searchStr = `{/*
        BUGÜN NÖBETÇİ Mİ? — öğretmen kendini seçtiğinde (veya kişisel linkte) bugün nöbeti
        varsa belirgin uyarı çıkar. Nöbeti YOKSA hiçbir şey gösterilmez (sessiz kalır).
        Yazdırma/PDF çıktısına ASLA yansımaz (no-print).
      */}
      {teacherView && focusTeacher && todayDuties.length > 0 && (
        <div className="no-print w-full rounded-2xl border-2 border-amber-400 bg-amber-50 px-4 py-3 font-sans flex items-start gap-3 shadow-sm">
          <span className="text-2xl leading-none">🔔</span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-black uppercase tracking-wider text-amber-800">
              Bugün nöbet göreviniz var
            </p>
            <p className="mt-0.5 text-sm font-extrabold text-slate-900">
              {todayDuties.map((d) => d.areaName).join(' • ')}
            </p>
            <p className="text-[11px] font-semibold text-slate-600">
              {getDayNameTR(todayIso)} {formatDateTR(todayIso)}
              {todayDuties[0]?.areaBlock ? \` • \${todayDuties[0].areaBlock}\` : ''}
            </p>
            <p className="mt-1 text-[11px] font-black text-emerald-700">İyi nöbetler! 🤝</p>
          </div>
          <button
            onClick={() => {
              const next = !chimeMuted;
              setChimeMuted(next);
              setChimeMutedState(next);
            }}
            title={chimeMuted ? 'Bildirim sesini aç' : 'Bildirim sesini kapat'}
            className="shrink-0 rounded-lg border border-amber-300 bg-white px-2 py-1 text-[13px] leading-none text-slate-600 hover:bg-amber-100"
          >
            {chimeMuted ? '🔔' : '🔕'}
          </button>
        </div>
      )}`;

if (code.includes(searchStr)) {
  code = code.replace(searchStr, '');
} else {
  console.log("Could not find the exact search string! Wait, maybe line endings are CRLF.");
  const normalizedCode = code.replace(/\r\n/g, '\n');
  const normalizedSearch = searchStr.replace(/\r\n/g, '\n');
  code = normalizedCode.replace(normalizedSearch, '');
}

// Now insert DutyAssistant at the end
const replacement = `
      <DutyAssistant 
        teacherId={myTeacherId || null}
        settings={getInitialState().dutyAssistantSettings}
        timetable={getInitialState().timetable}
        plan={plan}
        areas={areas}
      />
    </div>
  );
};`;

const targetStr = '    </div>\n  );\n};';
const targetStr2 = '    </div>\r\n  );\r\n};';

if (code.includes(targetStr)) {
  code = code.replace(targetStr, replacement);
} else if (code.includes(targetStr2)) {
  code = code.replace(targetStr2, replacement.replace(/\n/g, '\r\n'));
}

fs.writeFileSync('src/features/exportHub/ExportHubView.tsx', code);
