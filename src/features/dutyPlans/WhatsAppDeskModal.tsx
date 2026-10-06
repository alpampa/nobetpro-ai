import React, { useState, useEffect, useMemo } from 'react';
import {
  MessageSquare,
  Send,
  Copy,
  Check,
  Calendar,
  Clock,
  Phone,
  CloudSun,
  X,
  ExternalLink,
  Edit2,
  Save,
  CheckCircle2,
  Sparkles,
  Sun,
  Sunset,
} from 'lucide-react';
import { DutyPlan, DutyAssignment, Teacher, DutyArea, SchoolTimetable, SchoolProfile } from '../../types';
import {
  formatTeacherHonorific,
  weatherDescription,
  isAdverseWeather,
  calculateShiftTimes,
  type DutyShiftTimes,
  getTimeBasedGreeting,
  getTimeBasedDutyClosing,
} from '../../lib/notificationText';
import { toLocalDateISO, groupDatesByWeek, getWeekNumber, getDayNameTR, formatDateTR } from '../../lib/utils';

export type WhatsAppDeskTab = 'evening' | 'morning' | 'afternoon' | 'end' | 'weekend';

interface WhatsAppDeskModalProps {
  isOpen: boolean;
  onClose: () => void;
  plan: DutyPlan | null;
  teachers: Teacher[];
  areas: DutyArea[];
  timetable?: SchoolTimetable;
  school?: SchoolProfile;
  onUpdateTeacher?: (teacher: Teacher) => void;
}

export const WhatsAppDeskModal: React.FC<WhatsAppDeskModalProps> = ({
  isOpen,
  onClose,
  plan,
  teachers,
  areas,
  timetable,
  school,
  onUpdateTeacher,
}) => {
  const [activeTab, setActiveTab] = useState<WhatsAppDeskTab>('morning');
  const [selectedDate, setSelectedDate] = useState<string>(() => toLocalDateISO(new Date()));
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingPhoneId, setEditingPhoneId] = useState<string | null>(null);
  const [phoneInputVal, setPhoneInputVal] = useState<string>('');
  
  // Live weather state
  const [weather, setWeather] = useState<{
    temp: number;
    code: number;
    forecastTemp?: { min: number; max: number };
    forecastCode?: number;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const fetchWeather = async () => {
      try {
        let lat = 41.0214;
        let lon = 29.0227;
        try {
          const geoRes = await fetch('https://get.geojs.io/v1/ip/geo.json');
          if (geoRes.ok) {
            const geo = await geoRes.json();
            if (geo.latitude && geo.longitude) {
              lat = geo.latitude;
              lon = geo.longitude;
            }
          }
        } catch {}

        const res = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&daily=temperature_2m_max,temperature_2m_min,weathercode&timezone=auto&forecast_days=2`
        );
        if (!res.ok) return;
        const data = await res.json();
        const result: typeof weather = {
          temp: Math.round(data.current_weather?.temperature ?? 20),
          code: data.current_weather?.weathercode ?? 0,
        };
        if (data.daily?.temperature_2m_max?.length > 1) {
          result.forecastTemp = {
            min: Math.round(data.daily.temperature_2m_min[1]),
            max: Math.round(data.daily.temperature_2m_max[1]),
          };
          result.forecastCode = data.daily.weathercode?.[1];
        }
        setWeather(result);
      } catch (e) {
        console.error('Hava durumu alınamadı', e);
      }
    };
    fetchWeather();
  }, [isOpen]);

  // Timetable shift calculations
  const morningTimes: DutyShiftTimes = useMemo(() => calculateShiftTimes(timetable, false), [timetable]);
  const afternoonTimes: DutyShiftTimes = useMemo(() => calculateShiftTimes(timetable, true), [timetable]);

  // Target dates
  const todayIso = useMemo(() => toLocalDateISO(new Date()), []);
  const tomorrowIso = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return toLocalDateISO(d);
  }, []);

  // Determine query date
  const effectiveDate = useMemo(() => {
    if (activeTab === 'evening') return selectedDate || tomorrowIso;
    if (activeTab === 'weekend') return selectedDate || todayIso;
    return selectedDate || todayIso;
  }, [activeTab, selectedDate, tomorrowIso, todayIso]);

  // Find duties on effective date
  const targetDuties = useMemo(() => {
    if (!plan?.assignments) return [];
    if (activeTab === 'weekend') {
      // Find week assignments for effectiveDate
      const d = new Date(effectiveDate + 'T00:00:00');
      const dDay = d.getDay();
      const diffToMon = dDay === 0 ? -6 : 1 - dDay;
      const monday = new Date(d);
      monday.setDate(d.getDate() + diffToMon);
      const friday = new Date(monday);
      friday.setDate(monday.getDate() + 4);
      const monIso = toLocalDateISO(monday);
      const friIso = toLocalDateISO(friday);

      return plan.assignments.filter((a) => a.date >= monIso && a.date <= friIso);
    }
    return plan.assignments.filter((a) => a.date === effectiveDate);
  }, [plan, effectiveDate, activeTab]);

  // Group by teacher
  interface TeacherDutyGroup {
    teacher: Teacher;
    assignments: DutyAssignment[];
    areaNames: string[];
    isDouble: boolean;
    isPreschoolOrAfternoon: boolean;
  }

  const groupedTeachers = useMemo(() => {
    const map = new Map<string, DutyAssignment[]>();
    targetDuties.forEach((a) => {
      if (!a.teacherId) return;
      const list = map.get(a.teacherId) || [];
      list.push(a);
      map.set(a.teacherId, list);
    });

    const result: TeacherDutyGroup[] = [];
    map.forEach((assignments, teacherId) => {
      const teacher = teachers.find((t) => t.id === teacherId) || ({
        id: teacherId,
        name: assignments[0]?.teacherName || 'Öğretmen',
        branch: 'Sınıf Öğretmeni',
        isFixed: false,
        isActive: true,
        active: true,
        weeklyLimit: 1,
        availability: [true, true, true, true, true],
        leaves: [],
        daysOff: [],
        unavailableDays: [],
        role: 'teacher' as const,
        block: 'İlkokul' as const,
      } as unknown as Teacher);

      const areaNames = assignments.map((a) => {
        const area = areas.find((ar) => ar.id === a.areaId);
        return area ? area.name : 'Nöbet Alanı';
      });

      const isPreschoolOrAfternoon =
        teacher.branch.toLowerCase().includes('anasınıfı') ||
        teacher.branch.toLowerCase().includes('okul öncesi') ||
        teacher.branch.toLowerCase().includes('öğle') ||
        teacher.fixedBlock === 'Okul Öncesi' ||
        areaNames.some(
          (n) =>
            n.toLowerCase().includes('anasınıfı') ||
            n.toLowerCase().includes('okul öncesi') ||
            n.toLowerCase().includes('öğle')
        );

      result.push({
        teacher,
        assignments,
        areaNames,
        isDouble: assignments.length > 1,
        isPreschoolOrAfternoon,
      });
    });

    // If activeTab === 'afternoon', we prioritize or show afternoon teachers
    return result.sort((a, b) => a.teacher.name.localeCompare(b.teacher.name, 'tr'));
  }, [targetDuties, teachers, areas]);

  // Generate WhatsApp message per teacher
  const generateMessage = (item: TeacherDutyGroup): string => {
    const honorific = formatTeacherHonorific(item.teacher.name);
    const areaList = item.areaNames.join(' ve ');
    const hasOutdoorArea = item.areaNames.some((a) => a.toLowerCase().includes('bahçe'));
    const isPreschool =
      item.teacher.fixedBlock === 'Okul Öncesi' ||
      item.teacher.branch.toLowerCase().includes('okul öncesi') ||
      item.teacher.branch.toLowerCase().includes('anasınıfı') ||
      item.areaNames.some(
        (n) => n.toLowerCase().includes('anasınıfı') || n.toLowerCase().includes('okul öncesi')
      );

    const isAfternoon =
      activeTab === 'afternoon' ||
      (activeTab === 'morning' && item.isPreschoolOrAfternoon) ||
      item.teacher.branch.toLowerCase().includes('öğle') ||
      item.areaNames.some((n) => n.toLowerCase().includes('öğle'));

    const times = calculateShiftTimes(timetable, isAfternoon, isPreschool);

    if (activeTab === 'evening') {
      const dayName = getDayNameTR(effectiveDate);
      let weatherPart = '';
      if (weather?.forecastTemp) {
        const desc = weather.forecastCode !== undefined ? weatherDescription(weather.forecastCode) : weatherDescription(weather.code);
        weatherPart = ` Yarın hava durumu ${weather.forecastTemp.min}°–${weather.forecastTemp.max}°C ${desc} görünüyor.`;
        const codeToCheck = weather.forecastCode !== undefined ? weather.forecastCode : weather.code;
        if (isAdverseWeather(codeToCheck) && hasOutdoorArea) {
          weatherPart += ' Hava yağışlı; durumu takip ediniz, gerekirse öğrencileri bahçeye çıkarmayabilirsiniz, bina içinde bulunabilirsiniz.';
        } else {
          weatherPart += ' Lütfen hazırlığınızı buna göre yapınız.';
        }
      } else if (weather) {
        weatherPart = ` Yarın hava durumu ${weather.temp}°C ${weatherDescription(weather.code)} görünüyor.`;
      }

      const dutyText = item.isDouble
        ? `Yarın (${dayName}) ${areaList} alanlarında 2 ayrı nöbet göreviniz bulunmaktadır. Ders başlangıç saati ${times.lessonStartTime}'dır; MEB Nöbet Yönetmeliği gereği ders başlamadan 15 dakika önce (saat ${times.dutyReadyTime}'de) nöbet alanınızda hazır bulunmanız rica olunur.`
        : `Yarın (${dayName}) ${areaList} alanında nöbet göreviniz bulunmaktadır. Ders başlangıç saati ${times.lessonStartTime}'dır; MEB Nöbet Yönetmeliği gereği ders başlamadan 15 dakika önce (saat ${times.dutyReadyTime}'de) nöbet alanınızda hazır bulunmanız rica olunur.`;

      const eveningGreeting = getTimeBasedGreeting();
      return `${eveningGreeting} ${honorific}.\n\n${dutyText}${weatherPart}\n\nŞimdiden iyi nöbetler dileriz.`;
    }

    if (activeTab === 'morning' || activeTab === 'afternoon') {
      const greetingWord = isAfternoon ? 'İyi günler' : 'Günaydın';
      let weatherPart = '';
      if (weather) {
        weatherPart = ` Hava durumu ${weather.temp}°C ${weatherDescription(weather.code)} görünüyor.`;
        if (isAdverseWeather(weather.code) && hasOutdoorArea) {
          weatherPart += ' Hava yağışlı; durumu takip ediniz, gerekirse öğrencileri bahçeye çıkarmayabilirsiniz, bina içinde bulunabilirsiniz.';
        } else {
          weatherPart += ' Lütfen planınızı ve hazırlığınızı buna göre yapınız.';
        }
      }

      const shiftPrefix = isAfternoon ? 'öğle grubu ' : '';
      const dutyText = item.isDouble
        ? `Bugün ${areaList} alanlarında 2 ayrı ${shiftPrefix}nöbet göreviniz bulunmaktadır. Ders başlangıç saati ${times.lessonStartTime}'dır. MEB Nöbet Yönetmeliği gereği ders başlamadan 15 dakika önce (saat ${times.dutyReadyTime}'de) nöbet alanınızda hazır bulunmanız gerekmektedir.`
        : `Bugün ${areaList} alanında ${shiftPrefix}nöbet göreviniz bulunmaktadır. Ders başlangıç saati ${times.lessonStartTime}'dır. MEB Nöbet Yönetmeliği gereği ders başlamadan 15 dakika önce (saat ${times.dutyReadyTime}'de) nöbet alanınızda hazır bulunmanız gerekmektedir.`;

      return `${greetingWord} ${honorific}.\n\n${dutyText}${weatherPart}\n\nNöbetçi öğretmen yaka kartınızı takmayı unutmayınız. İyi ve verimli bir nöbet günü dileriz.`;
    }

    if (activeTab === 'end') {
      const endGreeting = getTimeBasedGreeting();
      const endClosing = getTimeBasedDutyClosing();
      return `${endGreeting} ${honorific}.\n\nBugünkü ${areaList} nöbet göreviniz başarıyla tamamlandı. Öğrencilerimiz ve okulumuz için gün boyu gösterdiğiniz özveri ve emekleriniz için teşekkür ederiz.\n\nLütfen nöbet defterini imzalamayı unutmayınız. ${endClosing}`;
    }

    if (activeTab === 'weekend') {
      const dutyLines = item.assignments
        .map((a) => {
          const area = areas.find((ar) => ar.id === a.areaId);
          return `• ${formatDateTR(a.date)} (${getDayNameTR(a.date)}): ${area?.name || 'Nöbet Alanı'}`;
        })
        .join('\n');

      const doubleNote = item.assignments.length >= 2
        ? `\n\n⚡ Bu hafta 2 ayrı nöbet görevinizi başarıyla ve özveriyle yerine getirdiniz.`
        : '';

      return `☕ İYİ HAFTA SONLARI\n\n${honorific}, bu hafta tamamlanan nöbet görevleriniz:\n${dutyLines}${doubleNote}\n\nÖğrencilerimize ve okulumuza sunduğunuz kıymetli katkılar için teşekkür eder, aileniz ve sevdiklerinizle huzurlu bir hafta sonu dileriz.`;
    }

    return '';
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2500);
  };

  const cleanPhoneNumber = (phone?: string): string => {
    if (!phone) return '';
    const digits = phone.replace(/\D/g, '');
    if (digits.startsWith('90')) return digits;
    if (digits.startsWith('0')) return '9' + digits;
    if (digits.length === 10) return '90' + digits;
    return digits;
  };

  const handleOpenWhatsApp = (teacher: Teacher, message: string) => {
    const cleaned = cleanPhoneNumber(teacher.phone);
    const encoded = encodeURIComponent(message);
    const url = cleaned
      ? `https://wa.me/${cleaned}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;
    window.open(url, '_blank');
  };

  const handleSavePhone = (teacher: Teacher) => {
    if (!onUpdateTeacher) return;
    const digits = phoneInputVal.replace(/\D/g, '');
    onUpdateTeacher({
      ...teacher,
      phone: digits || undefined,
    });
    setEditingPhoneId(null);
    setPhoneInputVal('');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        
        {/* Header */}
        <div className="px-6 py-5 bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center backdrop-blur-md shadow-inner">
              <MessageSquare className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-black tracking-tight flex items-center gap-2">
                WhatsApp Nöbet Masası
                <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-400/30 text-emerald-100 border border-emerald-300/30">
                  Otomatik İletişim
                </span>
              </h2>
              <p className="text-xs text-emerald-100/90 font-medium">
                {school?.okulAdi || 'Zeynep Kamil İlkokulu'} • Nöbet Hatırlatma ve Teşekkür Sistemi
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 hover:text-white transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation & Status Strip */}
        <div className="px-4 sm:px-6 pt-4 pb-3 bg-slate-50 border-b border-slate-200">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 sm:gap-2 mb-3">
            <button
              onClick={() => {
                setActiveTab('evening');
                setSelectedDate(tomorrowIso);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl font-bold text-[11px] sm:text-xs transition-all min-h-[40px] ${
                activeTab === 'evening'
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <span>🌙</span>
              <span>17:00 Akşam</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('morning');
                setSelectedDate(todayIso);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl font-bold text-[11px] sm:text-xs transition-all min-h-[40px] ${
                activeTab === 'morning'
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <span>☀️</span>
              <span>Sabahçı ({morningTimes.reminderSendTime})</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('afternoon');
                setSelectedDate(todayIso);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl font-bold text-[11px] sm:text-xs transition-all min-h-[40px] ${
                activeTab === 'afternoon'
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <span>🌤️</span>
              <span>Öğleci ({afternoonTimes.reminderSendTime})</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('end');
                setSelectedDate(todayIso);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl font-bold text-[11px] sm:text-xs transition-all min-h-[40px] ${
                activeTab === 'end'
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <span>🏁</span>
              <span>Çıkış ({morningTimes.dutyEndTime})</span>
            </button>

            <button
              onClick={() => {
                setActiveTab('weekend');
                setSelectedDate(todayIso);
              }}
              className={`col-span-2 sm:col-span-1 flex items-center justify-center gap-1.5 py-2 px-2 rounded-xl font-bold text-[11px] sm:text-xs transition-all min-h-[40px] ${
                activeTab === 'weekend'
                  ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/20'
                  : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
              }`}
            >
              <span>☕</span>
              <span>Hafta Sonu</span>
            </button>
          </div>

          {/* Context Banner */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-slate-600 bg-white p-2.5 sm:p-3 rounded-2xl border border-slate-200">
            <div className="flex items-center justify-between sm:justify-start gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="font-semibold text-slate-800 text-[11px] sm:text-xs">
                  {formatDateTR(effectiveDate)} ({getDayNameTR(effectiveDate)})
                </span>
              </div>
              <input
                type="date"
                value={effectiveDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="px-2 py-1 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700"
              />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {activeTab === 'morning' && (
                <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-sky-50 text-sky-900 border border-sky-200 font-bold text-[11px]">
                  <Clock className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  <span>Ders: {morningTimes.lessonStartTime} • Hazır: {morningTimes.dutyReadyTime}</span>
                </div>
              )}

              {activeTab === 'afternoon' && (
                <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 font-bold text-[11px]">
                  <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>Öğle • Ders: {afternoonTimes.lessonStartTime} • Hazır: {afternoonTimes.dutyReadyTime}</span>
                </div>
              )}

              {activeTab === 'end' && (
                <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200 font-bold text-[11px]">
                  <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Son Ders: {morningTimes.lastLessonEndTime} • Çıkış: {morningTimes.dutyEndTime}</span>
                </div>
              )}

              {weather && (
                <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-100 text-slate-800 border border-slate-200 font-semibold text-[11px]">
                  <CloudSun className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                  <span>
                    {activeTab === 'evening' && weather.forecastTemp
                      ? `Yarın: ${weather.forecastTemp.min}–${weather.forecastTemp.max}°C ${weatherDescription(weather.forecastCode ?? weather.code)}`
                      : `${weather.temp}°C ${weatherDescription(weather.code)}`}
                  </span>
                </div>
              )}

              <span className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold text-[11px]">
                {groupedTeachers.length} Nöbetçi
              </span>
            </div>
          </div>
        </div>

        {/* Content Body: Teacher Cards List */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-3 sm:space-y-4 bg-slate-50/60">
          {groupedTeachers.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-slate-300 p-8">
              <Calendar className="w-12 h-12 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-bold text-slate-700">Seçilen tarihte nöbet görevi bulunamadı</p>
              <p className="text-xs text-slate-500 mt-1">
                Lütfen yukarıdaki tarih seçiciden plan kapsamındaki bir iş gününü seçiniz.
              </p>
            </div>
          ) : (
            groupedTeachers.map((item) => {
              const message = generateMessage(item);
              const hasPhone = !!item.teacher.phone;
              const isEditingPhone = editingPhoneId === item.teacher.id;

              return (
                <div
                  key={item.teacher.id}
                  className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4 shadow-sm hover:border-emerald-300 transition-all flex flex-col md:flex-row gap-3 sm:gap-4 justify-between items-start"
                >
                  {/* Left: Teacher Info & Areas */}
                  <div className="w-full md:flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2 mb-1 flex-wrap">
                      <h3 className="text-sm font-bold text-slate-900">
                        {item.teacher.name}
                      </h3>
                      {item.teacher.sinifSube && (
                        <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 font-bold text-[11px] border border-indigo-200">
                          {item.teacher.sinifSube}
                        </span>
                      )}
                      <span className="text-[11px] text-slate-500 font-medium">
                        {item.teacher.branch}
                      </span>
                      {item.isPreschoolOrAfternoon && (
                        <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 font-bold text-[10px] border border-amber-200">
                          🌤️ Öğle Grubu
                        </span>
                      )}
                      {item.isDouble && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-black text-[10px] border border-amber-300">
                          ⚡ Çift Nöbet
                        </span>
                      )}
                    </div>

                    <div className="text-xs font-semibold text-emerald-800 mb-2 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block shrink-0" />
                      <span>{item.areaNames.join(' ve ')}</span>
                    </div>

                    {/* Phone Number Display / Edit */}
                    <div className="flex items-center gap-2 mb-3 flex-wrap">
                      {isEditingPhone ? (
                        <div className="flex items-center gap-2 bg-slate-50 p-1.5 rounded-lg border border-slate-300 w-full sm:w-auto flex-wrap">
                          <Phone className="w-3.5 h-3.5 text-slate-500" />
                          <input
                            type="tel"
                            placeholder="05xxxxxxxxx"
                            value={phoneInputVal}
                            onChange={(e) => setPhoneInputVal(e.target.value)}
                            className="text-xs font-semibold px-2 py-1 rounded border border-slate-300 bg-white w-32 sm:w-36"
                          />
                          <button
                            onClick={() => handleSavePhone(item.teacher)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-xs font-bold flex items-center gap-1"
                          >
                            <Save className="w-3 h-3" /> Kaydet
                          </button>
                          <button
                            onClick={() => {
                              setEditingPhoneId(null);
                              setPhoneInputVal('');
                            }}
                            className="px-2.5 py-1 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded text-xs font-bold"
                          >
                            İptal
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-xs px-2 py-0.5 rounded-md font-semibold flex items-center gap-1 ${
                              hasPhone
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            <Phone className="w-3 h-3" />
                            {hasPhone ? item.teacher.phone : 'Tel No Yok'}
                          </span>
                          {onUpdateTeacher && (
                            <button
                              onClick={() => {
                                setEditingPhoneId(item.teacher.id);
                                setPhoneInputVal(item.teacher.phone || '');
                              }}
                              className="text-[11px] text-slate-500 hover:text-emerald-700 font-bold hover:underline flex items-center gap-0.5"
                            >
                              <Edit2 className="w-3 h-3" /> {hasPhone ? 'Değiştir' : 'Tel Ekle'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Message Preview Box */}
                    <div className="bg-slate-50 rounded-xl p-2.5 sm:p-3 border border-slate-200 text-xs font-medium text-slate-800 whitespace-pre-line leading-relaxed max-w-2xl font-sans">
                      {message}
                    </div>
                  </div>

                  {/* Right: Actions */}
                  <div className="flex flex-row md:flex-col gap-2 w-full md:w-auto shrink-0 justify-end">
                    <button
                      onClick={() => handleOpenWhatsApp(item.teacher, message)}
                      className="flex-1 md:flex-none flex items-center justify-center gap-2 py-2.5 sm:py-2 px-3 sm:px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition-all shadow-sm hover:shadow-md min-h-[40px]"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>WhatsApp Aç</span>
                    </button>

                    <button
                      onClick={() => handleCopy(item.teacher.id, message)}
                      className={`flex-1 md:flex-none flex items-center justify-center gap-2 py-2.5 sm:py-2 px-3 rounded-xl border text-xs font-bold transition-all min-h-[40px] ${
                        copiedId === item.teacher.id
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                          : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      {copiedId === item.teacher.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Kopyalandı!</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Metni Kopyala</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-white border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-[11px] sm:text-xs text-slate-500 font-medium">
            💡 <span className="font-bold text-slate-700">Hatırlatma Kuralları:</span> Sabahçı nöbetçilere dersten 30 dk önce ({morningTimes.reminderSendTime}), öğlecilere dersten 30 dk önce ({afternoonTimes.reminderSendTime}) gönderilir.
          </div>

          <div className="flex items-center gap-2 sm:gap-3 w-full sm:w-auto">
            <button
              onClick={() => {
                groupedTeachers.forEach((item, idx) => {
                  setTimeout(() => {
                    const msg = generateMessage(item);
                    handleOpenWhatsApp(item.teacher, msg);
                  }, idx * 400);
                });
              }}
              disabled={groupedTeachers.length === 0}
              className="flex-1 sm:flex-none flex items-center justify-center gap-2 py-2.5 px-3 sm:px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-xs transition-all min-h-[40px]"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Tümüne Gönder</span>
            </button>

            <button
              onClick={onClose}
              className="py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs transition-all min-h-[40px]"
            >
              Kapat
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
