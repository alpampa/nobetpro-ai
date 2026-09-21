const fs = require('fs');
let code = fs.readFileSync('src/features/dutyAssistant/DutyAssistant.tsx', 'utf8');

// 1. Add currentMins state
code = code.replace(
  'const [muted, setMutedLocal] = useState<boolean>(() => isChimeMuted());',
  `const [muted, setMutedLocal] = useState<boolean>(() => isChimeMuted());
  const [currentMins, setCurrentMins] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });`
);

// 2. Update currentMins in checkSchedule
code = code.replace(
  'const currentMinutes = now.getHours() * 60 + now.getMinutes();',
  `const currentMinutes = now.getHours() * 60 + now.getMinutes();
        setCurrentMins(currentMinutes);`
);

// 3. Replace the inline banner block
const oldRenderBlockRegex = /\{\/\* INLINE BANNER - Replaces the old yellow banner, but elegant and always visible \*\/\}[\s\S]*?(?=\{\/\* POPUP TOAST FOR EVENTS)/;

const newRenderBlock = `{/* INLINE BANNERS */}
      {(() => {
        let dutyEndMins = 9999;
        if (timetable?.periods?.length > 0) {
          const lastPeriod = timetable.periods[timetable.periods.length - 1];
          const endParts = lastPeriod.endTime.split(':').map(Number);
          dutyEndMins = (endParts[0] * 60 + endParts[1]) + 15;
        }

        const isDutyEnded = myDuties.length > 0 && currentMins >= dutyEndMins;
        const isDutyActive = myDuties.length > 0 && currentMins < dutyEndMins;
        const showTomorrow = tomorrowDuties.length > 0 && currentMins >= 900;

        return (
          <>
            {/* TODAY ACTIVE DUTY */}
            {isDutyActive && (
              <div className="no-print w-full rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-500 p-0.5 shadow-sm font-sans mb-3">
                <div className="rounded-[14px] bg-white px-4 py-3 flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-xl shadow-inner">
                    🔔
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-black uppercase tracking-wider text-indigo-600">
                      Bugün Nöbetçi Öğretmenimiz Sizsiniz
                    </p>
                    <p className="mt-0.5 text-sm font-extrabold text-slate-900">
                      {myDuties.map((d) => d.areaName).join(' • ')}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-1 flex items-center gap-1.5">
                      <span className="inline-block w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                      Nöbetçi Yaka Kartınızı takmayı unutmayınız. İyi nöbetler!
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <button
                      onClick={toggleMute}
                      title={muted ? 'Bildirim sesini aç' : 'Bildirim sesini kapat'}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[14px] leading-none text-slate-600 hover:bg-slate-100 transition-colors"
                    >
                      {muted ? '🔕' : '🔔'}
                    </button>
                    {weather && (
                      <div className="flex items-center gap-1.5 rounded-lg border border-sky-100 bg-sky-50/80 px-2 py-1 text-sky-700" title="Şu anki hava durumu">
                        <span className="text-[14px] leading-none">{getWeatherIcon(weather.code)}</span>
                        <span className="text-[11px] font-bold">{weather.temp}°C</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TODAY ENDED DUTY */}
            {isDutyEnded && (
              <div className="no-print w-full rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-500 p-0.5 shadow-sm font-sans mb-3">
                <div className="rounded-[14px] bg-white px-4 py-3 flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-xl shadow-inner">
                    ✨
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-black uppercase tracking-wider text-emerald-600">
                      Nöbet Göreviniz Tamamlandı
                    </p>
                    <p className="mt-0.5 text-sm font-extrabold text-slate-900">
                      {myDuties.map((d) => d.areaName).join(' • ')}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-1 flex items-center gap-1.5">
                      Tüm gün gösterdiğiniz özveri için teşekkür ederiz.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* TOMORROW DUTY (After 15:00) */}
            {showTomorrow && (
              <div className="no-print w-full rounded-2xl bg-gradient-to-br from-fuchsia-500 to-pink-500 p-0.5 shadow-sm font-sans mb-3">
                <div className="rounded-[14px] bg-white px-4 py-3 flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-fuchsia-100 text-xl shadow-inner">
                    📅
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-black uppercase tracking-wider text-fuchsia-600">
                      Yarın Nöbetçisiniz
                    </p>
                    <p className="mt-0.5 text-sm font-extrabold text-slate-900">
                      {tomorrowDuties.map((d) => d.areaName).join(' • ')}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-1 flex items-center gap-1.5">
                      Şimdiden iyi nöbetler dileriz.
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-2 shrink-0">
                    {weather && (
                      <div className="flex items-center gap-1.5 rounded-lg border border-fuchsia-100 bg-fuchsia-50/80 px-2 py-1 text-fuchsia-700" title="Şu anki hava durumu">
                        <span className="text-[14px] leading-none">{getWeatherIcon(weather.code)}</span>
                        <span className="text-[11px] font-bold">{weather.temp}°C</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        );
      })()}

      `;

code = code.replace(oldRenderBlockRegex, newRenderBlock);

fs.writeFileSync('src/features/dutyAssistant/DutyAssistant.tsx', code);
