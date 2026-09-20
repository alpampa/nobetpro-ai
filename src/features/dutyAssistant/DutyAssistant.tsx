import React, { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { DutyAssignment, DutyPlan } from '../../types';
import { AppState } from '../../services/storageService';
import { playChimeOncePerDay, isChimeMuted, playDutyChime } from '../../lib/chime';
import { Clock, MapPin, BadgeCheck, X, Sparkles, CheckCircle2 } from 'lucide-react';
import { toLocalDateISO } from '../../lib/utils';

// Helper for soft recess chime
async function playRecessChime(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  try {
    const Ctor = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctor) return false;
    const ctx = new Ctor();
    if (ctx.state !== 'running') await ctx.resume();
    if (ctx.state !== 'running') return false;

    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.value = 0.05; // very soft
    master.connect(ctx.destination);

    // Single high pitch soft chime (E6)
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

interface DutyAssistantProps {
  state: AppState;
}

type NotificationType = 'morning' | 'recess' | 'end' | 'tomorrow';

interface ActiveNotification {
  id: string;
  type: NotificationType;
  title: string;
  message?: string;
  areaName: string;
  timestamp: Date;
}

export const DutyAssistant: React.FC<DutyAssistantProps> = ({ state }) => {
  const [activeNotification, setActiveNotification] = useState<ActiveNotification | null>(null);
  const notifiedEventsRef = useRef<Set<string>>(new Set());

  // Only run if teacher mode and settings allow it
  const isTeacher = state.currentUserRole === 'teacher' && state.currentTeacherId;
  const teacherId = state.currentTeacherId;
  const settings = state.dutyAssistantSettings;
  const timetable = state.timetable;

  useEffect(() => {
    if (!isTeacher || !teacherId || !settings || !timetable) return;

    const checkSchedule = () => {
      const now = new Date();
      const todayIso = toLocalDateISO(now);
      
      // Find today's duty for the teacher
      const plan = state.savedPlans.find((p: DutyPlan) => p.status === 'published' && p.startDate <= todayIso && p.endDate >= todayIso);
      if (!plan || !plan.assignments) return;

      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const tomorrowIso = toLocalDateISO(tomorrow);
      const tomorrowDuties = plan.assignments.filter((a: DutyAssignment) => a.teacherId === teacherId && a.date === tomorrowIso);

      const myDuties = plan.assignments.filter((a: DutyAssignment) => a.teacherId === teacherId && a.date === todayIso);
      if (myDuties.length === 0) return; // No duty today

      const primaryDuty = myDuties[0]; // Take the first one if multiple (e.g. double duty)
      const area = state.areas.find(a => a.id === primaryDuty.areaId);
      const areaName = area ? area.name : 'Nöbet Alanı';

      const currentTimeStr = now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
      const currentMinutes = now.getHours() * 60 + now.getMinutes();

      // 1. Check Morning Notification (15 mins before first period, or at load if already past but not notified)
      const firstPeriod = timetable.periods.length > 0 ? timetable.periods[0] : null;
      if (settings.morningNotificationEnabled && firstPeriod) {
        const morningKey = `${todayIso}-morning`;
        const startParts = firstPeriod.startTime.split(':').map(Number);
        const startMins = startParts[0] * 60 + startParts[1];
        const dutyStartMins = startMins - 15; // 15 mins before first class

        // If we haven't notified today, and time is >= duty start time (but not too late, say before noon)
        if (!notifiedEventsRef.current.has(morningKey) && currentMinutes >= dutyStartMins && currentMinutes < 12 * 60) {
          // Play morning chime
          if (settings.morningMusicEnabled && !isChimeMuted()) {
            playDutyChime();
          }

          setActiveNotification({
            id: morningKey,
            type: 'morning',
            title: '🌟 Bugün Nöbetçi Öğretmenimiz Sizsiniz',
            areaName: areaName,
            timestamp: now
          });
          notifiedEventsRef.current.add(morningKey);
          
          // Auto close
          setTimeout(() => setActiveNotification(null), (settings.notificationDurationSeconds || 8) * 1000);
          return; // Don't show multiple at once
        }
      }

      // 2. Check Recess Reminders
      if (settings.recessReminderEnabled) {
        for (const period of timetable.periods) {
          if (period.isRecess) {
            const recessKey = `${todayIso}-recess-${period.id}`;
            const pStart = period.startTime.split(':').map(Number);
            const recessStartMins = pStart[0] * 60 + pStart[1];
            
            const reminderTimeMins = recessStartMins - (settings.reminderMinutesBefore || 2);

            if (!notifiedEventsRef.current.has(recessKey) && currentMinutes === reminderTimeMins) {
              if (settings.recessSoundEnabled && !isChimeMuted()) {
                playRecessChime();
              }

              setActiveNotification({
                id: recessKey,
                type: 'recess',
                title: '🔔 Birazdan Teneffüs Başlıyor',
                areaName: areaName,
                timestamp: now
              });
              notifiedEventsRef.current.add(recessKey);

              // Auto close
              setTimeout(() => setActiveNotification(null), (settings.notificationDurationSeconds || 8) * 1000);
              return;
            }
          }
        }
      }

      // 4. Check Tomorrow Reminder (After 15:00 on the day before)
      if (tomorrowDuties.length > 0) {
        const tomorrowKey = `${todayIso}-tomorrow-alert`;
        // Trigger after 15:00 (900 minutes)
        if (!notifiedEventsRef.current.has(tomorrowKey) && currentMinutes >= 900) {
          const tArea = state.areas.find(a => a.id === tomorrowDuties[0].areaId);
          setActiveNotification({
            id: tomorrowKey,
            type: 'tomorrow',
            title: '📅 Yarın Nöbetiniz Var',
            message: 'Şimdiden iyi nöbetler dileriz.',
            areaName: tArea ? tArea.name : 'Nöbet Alanı',
            timestamp: tomorrow // Shows tomorrow's date
          });
          notifiedEventsRef.current.add(tomorrowKey);
          
          if (settings.morningMusicEnabled && !isChimeMuted()) {
            playDutyChime();
          }

          setTimeout(() => setActiveNotification(null), (settings.notificationDurationSeconds || 8) * 1000);
          return;
        }
      }

      // 3. Check End of Duty (15 mins after last period)
      const lastPeriod = timetable.periods.length > 0 ? timetable.periods[timetable.periods.length - 1] : null;
      if (lastPeriod) {
        const endKey = `${todayIso}-end`;
        const endParts = lastPeriod.endTime.split(':').map(Number);
        const endMins = endParts[0] * 60 + endParts[1];
        const dutyEndMins = endMins + 15; // 15 mins after last class

        if (!notifiedEventsRef.current.has(endKey) && currentMinutes === dutyEndMins) {
          setActiveNotification({
            id: endKey,
            type: 'end',
            title: '✅ Nöbet Göreviniz Tamamlandı',
            message: 'Tüm gün gösterdiğiniz özveri için teşekkür ederiz.',
            areaName: areaName,
            timestamp: now
          });
          notifiedEventsRef.current.add(endKey);

          setTimeout(() => setActiveNotification(null), (settings.notificationDurationSeconds || 8) * 1000);
          return;
        }
      }
    };

    // Check immediately and then every 20 seconds
    checkSchedule();
    const intervalId = setInterval(checkSchedule, 20000);
    return () => clearInterval(intervalId);
  }, [isTeacher, teacherId, settings, timetable, state.savedPlans]);

  if (!activeNotification) return null;

  return createPortal(
    <div className="fixed bottom-6 right-6 z-[9999] animate-in slide-in-from-bottom-8 fade-in duration-500">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden w-[360px] pointer-events-auto flex flex-col">
        {/* Header stripe based on type */}
        <div className={`h-1.5 w-full ${
          activeNotification.type === 'morning' ? 'bg-gradient-to-r from-sky-400 to-indigo-500' :
          activeNotification.type === 'end' ? 'bg-gradient-to-r from-emerald-400 to-teal-500' :
          activeNotification.type === 'tomorrow' ? 'bg-gradient-to-r from-purple-400 to-pink-500' :
          'bg-gradient-to-r from-amber-400 to-orange-500'
        }`} />
        
        <div className="p-5 relative">
          <button 
            onClick={() => setActiveNotification(null)}
            className="absolute top-4 right-4 p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-50 rounded-full transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          <h3 className="text-base font-bold text-slate-800 pr-8 mb-4 leading-tight">
            {activeNotification.title}
          </h3>

          <div className="space-y-4">
            {activeNotification.type === 'morning' && (
              <p className="text-sm text-slate-500 mb-2 font-medium">
                {activeNotification.timestamp.toLocaleDateString('tr-TR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
              </p>
            )}

            <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-xl border border-slate-100/50">
              <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center shrink-0">
                <MapPin className="w-4 h-4 text-indigo-600" />
              </div>
              <div>
                <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Görev Alanınız</p>
                <p className="text-sm font-bold text-slate-700">{activeNotification.areaName}</p>
              </div>
            </div>

            {(activeNotification.type === 'morning' || activeNotification.type === 'recess') && (
              <div className="flex items-center gap-3 bg-amber-50/50 p-3 rounded-xl border border-amber-100/50">
                <div className="w-8 h-8 rounded-full bg-amber-100 flex items-center justify-center shrink-0">
                  <BadgeCheck className="w-4 h-4 text-amber-600" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-amber-800">
                    Yaka kartınızı takmayı unutmayınız.
                  </p>
                </div>
              </div>
            )}

            {activeNotification.message && (
              <p className="text-sm text-slate-600 mt-2">{activeNotification.message}</p>
            )}

            {activeNotification.type === 'morning' && (
              <p className="text-[13px] text-slate-500 leading-relaxed pt-2 border-t border-slate-100">
                Öğrencilerimizin güvenli ve düzenli bir okul günü geçirmesine katkınız için teşekkür ederiz.
                <br /><br />
                <span className="font-semibold text-slate-700">İyi nöbetler dileriz. 🌸</span>
              </p>
            )}
            
            {activeNotification.type === 'recess' && (
              <p className="text-[13px] font-semibold text-slate-700 mt-2">
                İyi nöbetler öğretmenim. 🌸
              </p>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
