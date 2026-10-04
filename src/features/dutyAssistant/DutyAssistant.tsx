import React, { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { DutyAssignment, DutyPlan, DutyAssistantSettings, SchoolTimetable, DutyArea } from '../../types';
import { toLocalDateISO } from '../../lib/utils';
import { playDutyChime, isChimeMuted, setChimeMuted } from '../../lib/chime';
import { showBrowserNotification, requestNotificationPermission, isBrowserNotificationSupported } from '../../lib/browserNotification';
import { generateDutyNotification, formatTeacherHonorific, type WeatherInfo } from '../../lib/notificationText';

interface DutyAssistantProps {
  teacherId: string | null;
  teacherName?: string;
  settings: DutyAssistantSettings | undefined;
  timetable: SchoolTimetable | undefined;
  plan: DutyPlan | null;
  areas: DutyArea[];
}

type NotificationType = 'recess' | 'end' | 'tomorrow';

interface ActiveNotification {
  id: string;
  type: NotificationType;
  title: string;
  message?: string;
  areaName: string;
  timestamp: Date;
}


async function playRecessChime(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.AudioContext && !(window as any).webkitAudioContext) return false;
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioContextClass();
    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1318.51; // E6
    
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(1, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
    
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + 0.7);
    return true;
  } catch {
    return false;
  }
}

export const DutyAssistant: React.FC<DutyAssistantProps> = ({ teacherId, teacherName, settings, timetable, plan, areas }) => {
  const [activePopup, setActivePopup] = useState<ActiveNotification | null>(null);
  const notifiedEventsRef = useRef<Set<string>>(new Set());
  
  // Local state for the inline sound toggle
  const [muted, setMutedLocal] = useState<boolean>(() => isChimeMuted());
  const [currentMins, setCurrentMins] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });
    const [weather, setWeather] = useState<{ temp: number; code: number; forecastTemp?: { min: number; max: number }; forecastCode?: number } | null>(null);

    useEffect(() => {
      const fetchWeather = async () => {
        try {
          const geoRes = await fetch('https://get.geojs.io/v1/ip/geo.json');
          if (!geoRes.ok) return;
          const geoData = await geoRes.json();
          const weatherRes = await fetch(
            `https://api.open-meteo.com/v1/forecast?latitude=${geoData.latitude}&longitude=${geoData.longitude}&current_weather=true&daily=temperature_2m_max,temperature_2m_min,weathercode&timezone=auto&forecast_days=2`
          );
          if (!weatherRes.ok) return;
          const weatherData = await weatherRes.json();
          const result: { temp: number; code: number; forecastTemp?: { min: number; max: number }; forecastCode?: number } = {
            temp: Math.round(weatherData.current_weather.temperature),
            code: weatherData.current_weather.weathercode,
          };
          // Yarınki tahmin verisi (daily dizisinin [1] elemanı)
          if (weatherData.daily?.temperature_2m_max?.length > 1) {
            result.forecastTemp = {
              min: Math.round(weatherData.daily.temperature_2m_min[1]),
              max: Math.round(weatherData.daily.temperature_2m_max[1]),
            };
            result.forecastCode = weatherData.daily.weathercode?.[1];
          }
          setWeather(result);
        } catch (err) {
          console.error("Hava durumu alınamadı", err);
        }
      };
      fetchWeather();
    }, []);

    const getWeatherIcon = (code: number) => {
      if (code === 0) return '☀️';
      if (code === 1 || code === 2) return '⛅';
      if (code === 3) return '☁️';
      if (code >= 45 && code <= 48) return '🌫️';
      if (code >= 51 && code <= 67) return '🌧️';
      if (code >= 71 && code <= 77) return '❄️';
      if (code >= 80 && code <= 82) return '🌧️';
      if (code >= 85 && code <= 86) return '❄️';
      if (code >= 95 && code <= 99) return '⛈️';
      return '🌡️';
    };

  // Check if we have duty today or tomorrow
  const now = new Date();
  const todayIso = toLocalDateISO(now);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowIso = toLocalDateISO(tomorrow);

  const myDuties = plan?.assignments?.filter((a: DutyAssignment) => a.teacherId === teacherId && a.date === todayIso) || [];
  const tomorrowDuties = plan?.assignments?.filter((a: DutyAssignment) => a.teacherId === teacherId && a.date === tomorrowIso) || [];

  const primaryDuty = myDuties.length > 0 ? myDuties[0] : null;
  const dutyArea = primaryDuty ? areas.find(a => a.id === primaryDuty.areaId) : null;
  const dutyAreaName = dutyArea ? dutyArea.name : 'Nöbet Alanı';

  // Sesin her açılışta çalmasını (autoplay engellense bile ilk dokunuşta çalmasını) sağlayan efekt
  useEffect(() => {
    if (myDuties.length > 0 && settings?.morningMusicEnabled && !muted) {
      const playOnInteraction = () => {
        playDutyChime();
        if (typeof document !== 'undefined') {
          document.removeEventListener('pointerdown', playOnInteraction);
          document.removeEventListener('keydown', playOnInteraction);
        }
      };
      
      playDutyChime().then(success => {
        if (!success && typeof document !== 'undefined') {
          // Tarayıcı otomatik çalmayı engellediyse, öğretmenin ekrana ilk dokunuşunu bekle
          document.addEventListener('pointerdown', playOnInteraction);
          document.addEventListener('keydown', playOnInteraction);
        }
      });

      return () => {
        if (typeof document !== 'undefined') {
          document.removeEventListener('pointerdown', playOnInteraction);
          document.removeEventListener('keydown', playOnInteraction);
        }
      };
    }
  }, [myDuties.length, settings?.morningMusicEnabled, muted]);

  // İlk açılışta bildirim izni iste (bir kez)
  useEffect(() => {
    if (isBrowserNotificationSupported() && (myDuties.length > 0 || tomorrowDuties.length > 0)) {
      requestNotificationPermission();
    }
  }, [myDuties.length, tomorrowDuties.length]);

  // Hava durumu bilgisini bildirim metni üreticisi için hazırla
  const weatherInfo: WeatherInfo | null = weather ? {
    temp: weather.temp,
    code: weather.code,
    icon: getWeatherIcon(weather.code),
    forecastTemp: weather.forecastTemp,
    forecastCode: weather.forecastCode,
  } : null;

  /** OS bildirimini göster (in-app toast'a paralel) */
  const sendOsNotification = (mode: 'today' | 'tomorrow' | 'recess' | 'end', areaNames: string[], date: string) => {
    const notif = generateDutyNotification(teacherName, { date, areaNames }, weatherInfo, mode);
    showBrowserNotification(notif.title, {
      body: notif.body,
      tag: `nobetpro-${mode}-${date}`,
      silent: true, // Uygulama kendi sesini çalıyor
    });
  };

  useEffect(() => {
    if (!teacherId || !settings || !timetable || !plan || !plan.assignments) return;

    const isDismissed = (key: string) => {
      try {
        return sessionStorage.getItem(`nobetpro_dismissed_${key}`) === '1';
      } catch {
        return false;
      }
    };

    const markDismissed = (key: string) => {
      try {
        sessionStorage.setItem(`nobetpro_dismissed_${key}`, '1');
      } catch {}
    };

    const checkSchedule = () => {
      const now = new Date();
      const currentMinutes = now.getHours() * 60 + now.getMinutes();
        setCurrentMins(currentMinutes);
      const todayStr = toLocalDateISO(now);
      const honorific = formatTeacherHonorific(teacherName);
      const namePrefix = honorific ? `${honorific}, ` : '';

      // Play morning chime at 15 mins before if enabled (we don't popup, just chime)
      const isPreschool = dutyAreaName.toLowerCase().includes('anasınıfı') || dutyAreaName.toLowerCase().includes('okul öncesi');
      const activePeriods = isPreschool && timetable.preschoolPeriods && timetable.preschoolPeriods.length > 0 
        ? timetable.preschoolPeriods 
        : timetable.periods;
      
      const firstPeriod = activePeriods.length > 0 ? activePeriods[0] : null;
      if (myDuties.length > 0 && settings.morningNotificationEnabled && firstPeriod) {
        const morningKey = `${todayStr}-morning-chime`;
        const startParts = firstPeriod.startTime.split(':').map(Number);
        const dutyStartMins = (startParts[0] * 60 + startParts[1]) - 15;

        if (!notifiedEventsRef.current.has(morningKey) && currentMinutes === dutyStartMins) {
          if (settings.morningMusicEnabled && !isChimeMuted()) playDutyChime();
          sendOsNotification('today', myDuties.map(d => d.areaName), todayStr);
          notifiedEventsRef.current.add(morningKey);
        }
      }

      // Check Recess Reminders
      if (myDuties.length > 0 && settings.recessReminderEnabled) {
        for (const period of activePeriods) {
          if (period.isRecess) {
            const recessKey = `${todayStr}-recess-${period.id}`;
            const pStart = period.startTime.split(':').map(Number);
            const recessStartMins = pStart[0] * 60 + pStart[1];
            const reminderTimeMins = recessStartMins - (settings.reminderMinutesBefore || 2);

            if (!notifiedEventsRef.current.has(recessKey) && !isDismissed(recessKey) && currentMinutes === reminderTimeMins) {
              if (settings.recessSoundEnabled && !isChimeMuted()) playRecessChime();
              
              setActivePopup({
                id: recessKey,
                type: 'recess',
                title: `✨ ${namePrefix}Birazdan Teneffüs Başlıyor`,
                areaName: dutyAreaName,
                timestamp: now
              });
              notifiedEventsRef.current.add(recessKey);
              sendOsNotification('recess', myDuties.map(d => d.areaName), todayStr);
              setTimeout(() => {
                markDismissed(recessKey);
                setActivePopup(null);
              }, (settings.notificationDurationSeconds || 8) * 1000);
              return;
            }
          }
        }
      }

      // Check End of Duty
      const lastPeriod = activePeriods.length > 0 ? activePeriods[activePeriods.length - 1] : null;
      if (myDuties.length > 0 && lastPeriod) {
        const endKey = `${todayStr}-end`;
        const endParts = lastPeriod.endTime.split(':').map(Number);
        const dutyEndMins = (endParts[0] * 60 + endParts[1]) + 15;

        if (!notifiedEventsRef.current.has(endKey) && !isDismissed(endKey) && currentMinutes === dutyEndMins) {
          setActivePopup({
            id: endKey,
            type: 'end',
            title: `🏁 ${namePrefix}Nöbet Göreviniz Tamamlandı`,
            message: 'Tüm gün gösterdiğiniz özveri için teşekkür ederiz. Lütfen nöbet defterini imzalamayı unutmayınız.',
            areaName: dutyAreaName,
            timestamp: now
          });
          notifiedEventsRef.current.add(endKey);
          sendOsNotification('end', myDuties.map(d => d.areaName), todayStr);
          if (settings.morningMusicEnabled && !isChimeMuted()) playDutyChime();
          setTimeout(() => {
            markDismissed(endKey);
            setActivePopup(null);
          }, (settings.notificationDurationSeconds || 8) * 1000);
          return;
        }
      }

      // Check Tomorrow Reminder
      if (tomorrowDuties.length > 0) {
        const tomorrowKey = `${todayStr}-tomorrow-alert`;
        if (!notifiedEventsRef.current.has(tomorrowKey) && !isDismissed(tomorrowKey) && currentMinutes >= 900) {
          const tArea = areas.find(a => a.id === tomorrowDuties[0].areaId);
          setActivePopup({
            id: tomorrowKey,
            type: 'tomorrow',
            title: `📅 ${namePrefix}Yarın Nöbetiniz Var` ,
            message: 'Şimdiden iyi nöbetler dileriz.',
            areaName: tArea ? tArea.name : 'Nöbet Alanı',
            timestamp: tomorrow
          });
          notifiedEventsRef.current.add(tomorrowKey);
          sendOsNotification('tomorrow', tomorrowDuties.map(d => d.areaName), tomorrowIso);
          if (settings.morningMusicEnabled && !isChimeMuted()) playDutyChime();
          setTimeout(() => {
            markDismissed(tomorrowKey);
            setActivePopup(null);
          }, (settings.notificationDurationSeconds || 8) * 1000);
          return;
        }
      }
    };

    checkSchedule();
    const intervalId = setInterval(checkSchedule, 20000);
    return () => clearInterval(intervalId);
  }, [teacherId, teacherName, settings, timetable, plan, areas, myDuties.length, tomorrowDuties.length, dutyAreaName]);

  const toggleMute = () => {
    const next = !muted;
    setMutedLocal(next);
    setChimeMuted(next);
    // Sesi açtıklarında hemen küçük bir test sesi çal
    // (Bu işlem mobil tarayıcıların 'sessizlik kilidini' kırar ve gün boyu seslerin çalışmasını garanti eder)
    if (!next) {
      playDutyChime();
    }
  };

  // If no duties today or tomorrow, render nothing inline.
  if (myDuties.length === 0 && tomorrowDuties.length === 0) return null;

  return (
    <>
      {/* INLINE BANNERS */}
      {(() => {
        let dutyEndMins = 9999;
        if (timetable) {
          const dutyNames = myDuties.map(d => d.areaName.toLowerCase()).join(' ');
          const isPreschool = dutyNames.includes('anasınıfı') || dutyNames.includes('okul öncesi');
          const activePeriods = isPreschool && timetable.preschoolPeriods && timetable.preschoolPeriods.length > 0 
            ? timetable.preschoolPeriods 
            : (timetable.periods || []);
            
          if (activePeriods.length > 0) {
            const lastPeriod = activePeriods[activePeriods.length - 1];
          const endParts = lastPeriod.endTime.split(':').map(Number);
          dutyEndMins = (endParts[0] * 60 + endParts[1]) + 15;
          }
        }

        const isDutyEnded = myDuties.length > 0 && currentMins >= dutyEndMins;
        const isDutyActive = myDuties.length > 0 && currentMins < dutyEndMins;
        const showTomorrow = tomorrowDuties.length > 0 && currentMins >= 900;

        const todayNotif = isDutyActive || isDutyEnded
          ? generateDutyNotification(teacherName, { date: todayIso, areaNames: myDuties.map((d) => d.areaName) }, weatherInfo, isDutyEnded ? 'end' : 'today')
          : null;

        const tomorrowNotif = showTomorrow
          ? generateDutyNotification(teacherName, { date: tomorrowIso, areaNames: tomorrowDuties.map((d) => d.areaName) }, weatherInfo, 'tomorrow')
          : null;

        return (
          <>
            {/* TODAY ACTIVE DUTY */}
            {isDutyActive && todayNotif && (
              <div className="no-print w-full rounded-2xl bg-gradient-to-br from-indigo-500 via-sky-500 to-indigo-600 p-0.5 shadow-md font-sans mb-3">
                <div className="rounded-[14px] bg-white px-3.5 sm:px-4 py-3 sm:py-3.5 flex items-start gap-3 sm:gap-3.5">
                  <div className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-xl sm:text-2xl shadow-inner border border-indigo-100">
                    🔔
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-indigo-700">
                      🔔 BUGÜNKÜ NÖBET GÖREVİNİZ
                    </p>
                    <p className="mt-1 text-xs sm:text-[13px] font-medium text-slate-800 leading-snug">
                      {todayNotif.fullParagraph}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 sm:gap-2 shrink-0">
                    <button
                      onClick={toggleMute}
                      title={muted ? 'Bildirim sesini aç' : 'Bildirim sesini kapat'}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[14px] leading-none text-slate-600 hover:bg-slate-100 transition-colors"
                    >
                      {muted ? '🔕' : '🔔'}
                    </button>
                    {weather && (
                      <div className="flex items-center gap-1.5 rounded-lg border border-sky-100 bg-sky-50/90 px-2 sm:px-2.5 py-1 text-sky-700 shadow-xs" title="Şu anki hava durumu">
                        <span className="text-[13px] sm:text-[14px] leading-none">{getWeatherIcon(weather.code)}</span>
                        <span className="text-[10px] sm:text-[11px] font-bold">{weather.temp}°C</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TODAY ENDED DUTY */}
            {isDutyEnded && todayNotif && (
              <div className="no-print w-full rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-500 p-0.5 shadow-sm font-sans mb-3">
                <div className="rounded-[14px] bg-white px-3.5 sm:px-4 py-3 sm:py-3.5 flex items-start gap-3 sm:gap-3.5">
                  <div className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-xl sm:text-2xl shadow-inner border border-emerald-100">
                    ✨
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-emerald-700">
                      ✨ GÜNLÜK NÖBETİNİZ TAMAMLANDI
                    </p>
                    <p className="mt-1 text-xs sm:text-[13px] font-medium text-slate-800 leading-snug">
                      {todayNotif.fullParagraph}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* TOMORROW DUTY (After 15:00) */}
            {showTomorrow && tomorrowNotif && (
              <div className="no-print w-full rounded-2xl bg-gradient-to-br from-fuchsia-500 to-pink-500 p-0.5 shadow-sm font-sans mb-3">
                <div className="rounded-[14px] bg-white px-3.5 sm:px-4 py-3 sm:py-3.5 flex items-start gap-3 sm:gap-3.5">
                  <div className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl bg-fuchsia-50 text-xl sm:text-2xl shadow-inner border border-fuchsia-100">
                    📅
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-fuchsia-700">
                      📅 YARINKİ NÖBET GÖREVİNİZ
                    </p>
                    <p className="mt-1 text-xs sm:text-[13px] font-medium text-slate-800 leading-snug">
                      {tomorrowNotif.fullParagraph}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1.5 sm:gap-2 shrink-0">
                    {weather && (
                      <div className="flex items-center gap-1.5 rounded-lg border border-fuchsia-100 bg-fuchsia-50/80 px-2 sm:px-2.5 py-1 text-fuchsia-700 shadow-xs" title="Hava durumu">
                        <span className="text-[13px] sm:text-[14px] leading-none">{getWeatherIcon(weather.code)}</span>
                        <span className="text-[10px] sm:text-[11px] font-bold">{weather.temp}°C</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        );
      })()}

      {/* POPUP TOAST FOR EVENTS (Recess, End, Tomorrow) */}
      {activePopup && typeof document !== 'undefined' && createPortal(
        <div className="fixed bottom-4 left-3 right-3 sm:left-auto sm:right-6 sm:bottom-6 sm:w-[360px] z-[9999] pointer-events-none animate-in slide-in-from-bottom-5 fade-in duration-300">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200/90 overflow-hidden w-full max-w-[calc(100vw-24px)] pointer-events-auto flex flex-col relative">
            <button
              onClick={() => {
                try {
                  sessionStorage.setItem(`nobetpro_dismissed_${activePopup.id}`, '1');
                } catch {}
                setActivePopup(null);
              }}
              className="absolute top-2.5 right-2.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-slate-100 text-slate-400 hover:bg-slate-200 hover:text-slate-700 transition-colors"
              title="Kapat"
              aria-label="Kapat"
            >
              ✕
            </button>
            <div className={`h-1.5 w-full ${
              activePopup.type === 'end' ? 'bg-gradient-to-r from-emerald-400 to-teal-500' :
              activePopup.type === 'tomorrow' ? 'bg-gradient-to-r from-purple-400 to-pink-500' :
              'bg-gradient-to-r from-amber-400 to-orange-500'
            }`} />
            <div className="p-4 sm:p-5 relative pr-10">
              <p className="text-[10px] sm:text-[11px] font-black uppercase tracking-widest text-slate-400 mb-1">NÖBET ASİSTANI</p>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 leading-tight mb-2">
                {activePopup.title}
              </h3>
              <p className="text-xs sm:text-sm font-bold text-indigo-700 bg-indigo-50 inline-block px-2.5 py-1 rounded-md mb-2">
                📍 {activePopup.areaName}
              </p>
              {activePopup.message && (
                <p className="text-xs font-medium text-slate-600 leading-relaxed">
                  {activePopup.message}
                </p>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};
