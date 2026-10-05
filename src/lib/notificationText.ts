/**
 * AKILLI BİLDİRİM VE ASİSTAN METNİ ÜRETİCİSİ
 * --------------------------------------------
 * Nöbet verisi, hava durumu ve günün saatine göre nazik ve kurumsal
 * Türkçe bildirim ve karşılama metinleri üretir.
 */

import { getDayNameTR, formatDateTR } from './utils';

export type NotificationMode = 'today' | 'tomorrow' | 'recess' | 'end';
export type NotificationPriority = 'normal' | 'today' | 'weather_warning' | 'emergency';

export interface WeatherInfo {
  temp: number;
  code: number;
  icon: string;
  /** Yarınki tahmin (varsa) */
  forecastTemp?: { min: number; max: number };
  forecastCode?: number;
}

export interface DutyInfo {
  date: string;
  areaNames: string[];
}

export interface DutyShiftTimes {
  lessonStartTime: string;
  dutyReadyTime: string;
  reminderSendTime: string;
  lastLessonEndTime: string;
  dutyEndTime: string;
  isAfternoonShift?: boolean;
}

export function subtractMinutesFromTime(timeStr: string, mins: number): string {
  const [h, m] = (timeStr || '09:00').split(':').map(Number);
  const total = (h * 60 + m) - mins;
  const clamped = Math.max(0, total);
  const newH = Math.floor(clamped / 60).toString().padStart(2, '0');
  const newM = (clamped % 60).toString().padStart(2, '0');
  return `${newH}:${newM}`;
}

export function addMinutesToTime(timeStr: string, mins: number): string {
  const [h, m] = (timeStr || '14:40').split(':').map(Number);
  const total = (h * 60 + m) + mins;
  const newH = Math.floor(total / 60).toString().padStart(2, '0');
  const newM = (total % 60).toString().padStart(2, '0');
  return `${newH}:${newM}`;
}

export interface TimetableShiftLookup {
  periods?: Array<{ startTime: string; endTime: string; isRecess?: boolean }>;
  primaryAfternoonPeriods?: Array<{ startTime: string; endTime: string; isRecess?: boolean }>;
  preschoolPeriods?: Array<{ startTime: string; endTime: string; isRecess?: boolean }>;
  preschoolAfternoonPeriods?: Array<{ startTime: string; endTime: string; isRecess?: boolean }>;
  activeGroups?: {
    primaryMorning?: boolean;
    primaryAfternoon?: boolean;
    preschoolMorning?: boolean;
    preschoolAfternoon?: boolean;
  };
}

export function calculateShiftTimes(
  timetable?: TimetableShiftLookup,
  isAfternoonShift = false,
  isPreschool = false
): DutyShiftTimes {
  // 1. İlgili kademe ve devreye ait zaman çizelgesini seç
  let candidatePeriods: Array<{ startTime: string; endTime: string; isRecess?: boolean }> | undefined;
  const activeGroups = timetable?.activeGroups;

  if (isPreschool) {
    const isAfternoonActive = activeGroups ? activeGroups.preschoolAfternoon !== false : true;
    if (isAfternoonShift && isAfternoonActive) {
      candidatePeriods =
        timetable?.preschoolAfternoonPeriods && timetable.preschoolAfternoonPeriods.length > 0
          ? timetable.preschoolAfternoonPeriods
          : timetable?.primaryAfternoonPeriods && timetable.primaryAfternoonPeriods.length > 0
            ? timetable.primaryAfternoonPeriods
            : timetable?.preschoolPeriods;
    } else {
      candidatePeriods =
        timetable?.preschoolPeriods && timetable.preschoolPeriods.length > 0
          ? timetable.preschoolPeriods
          : timetable?.periods;
    }
  } else {
    // İlkokul / Temel kademe: Öğle grubu yalnızca aktif olarak seçiliyse devreye girer
    const isPrimaryAfternoonActive = activeGroups ? activeGroups.primaryAfternoon === true : false;
    if (isAfternoonShift && isPrimaryAfternoonActive) {
      candidatePeriods =
        timetable?.primaryAfternoonPeriods && timetable.primaryAfternoonPeriods.length > 0
          ? timetable.primaryAfternoonPeriods
          : timetable?.periods;
    } else {
      candidatePeriods = timetable?.periods;
    }
  }

  // Teneffüs olmayan ders/etkinlik saatleri
  const nonRecess = (candidatePeriods || []).filter((p) => !p.isRecess);

  if (nonRecess.length > 0) {
    const lessonStart = nonRecess[0].startTime;
    const lessonEnd = nonRecess[nonRecess.length - 1].endTime;
    return {
      lessonStartTime: lessonStart,
      dutyReadyTime: subtractMinutesFromTime(lessonStart, 15),
      reminderSendTime: subtractMinutesFromTime(lessonStart, 30),
      lastLessonEndTime: lessonEnd,
      dutyEndTime: addMinutesToTime(lessonEnd, 15),
      isAfternoonShift,
    };
  }

  // Liste henüz tanımlanmamışsa MEB standart saatleri
  if (isPreschool) {
    if (isAfternoonShift) {
      return {
        lessonStartTime: '13:10',
        dutyReadyTime: '12:55',
        reminderSendTime: '12:40',
        lastLessonEndTime: '18:10',
        dutyEndTime: '18:25',
        isAfternoonShift: true,
      };
    }
    return {
      lessonStartTime: '08:00',
      dutyReadyTime: '07:45',
      reminderSendTime: '07:30',
      lastLessonEndTime: '13:00',
      dutyEndTime: '13:15',
      isAfternoonShift: false,
    };
  }

  if (isAfternoonShift) {
    return {
      lessonStartTime: '13:10',
      dutyReadyTime: '12:55',
      reminderSendTime: '12:40',
      lastLessonEndTime: '18:25',
      dutyEndTime: '18:40',
      isAfternoonShift: true,
    };
  }

  return {
    lessonStartTime: '09:00',
    dutyReadyTime: '08:45',
    reminderSendTime: '08:30',
    lastLessonEndTime: '14:40',
    dutyEndTime: '14:55',
    isAfternoonShift: false,
  };
}

export interface NotificationTextResult {
  title: string;
  body: string;
  greeting: string;
  fullParagraph: string;
  priority: NotificationPriority;
}

/**
 * Saate göre selamlaşma (Günaydın / İyi günler / İyi akşamlar / İyi geceler)
 * - 06:00 - 11:59 -> Günaydın (Sabah)
 * - 12:00 - 16:59 -> İyi günler (Öğle & Öğleden sonra, ör. saat 15:00)
 * - 17:00 - 21:59 -> İyi akşamlar (Akşam)
 * - 22:00 - 05:59 -> İyi geceler (Gece)
 */
export function getTimeBasedGreeting(date?: Date): string {
  const hour = (date || new Date()).getHours();
  if (hour >= 6 && hour < 12) return 'Günaydın';
  if (hour >= 12 && hour < 17) return 'İyi günler';
  if (hour >= 17 && hour < 22) return 'İyi akşamlar';
  return 'İyi geceler';
}

/**
 * Saate göre nöbet tamamlama ve teşekkür kapanış dileği
 * - 06:00 - 16:59: "İyi dinlenmeler dileriz." (Gündüz & öğleden sonra)
 * - 17:00 - 21:59: "İyi akşamlar ve iyi dinlenmeler dileriz." (Akşam)
 * - 22:00 - 05:59: "Hayırlı geceler ve iyi dinlenmeler dileriz." (Gece)
 */
export function getTimeBasedDutyClosing(date?: Date): string {
  const hour = (date || new Date()).getHours();
  if (hour >= 17 && hour < 22) return 'İyi akşamlar ve iyi dinlenmeler dileriz.';
  if (hour >= 22 || hour < 6) return 'Hayırlı geceler ve iyi dinlenmeler dileriz.';
  return 'İyi dinlenmeler dileriz.';
}

/**
 * Öğretmenin yalnızca adını (çift isimliyse iki adını birden) alıp
 * soyadını çıkarır.
 * Örnek: "Filiz YOKUŞ" -> "Filiz"
 *        "Pınar Ece ALPASLAN" -> "Pınar Ece"
 *        "Özlem ÖZOĞLU BOYRAZ" -> "Özlem"
 */
export function extractTeacherFirstName(fullName?: string): string {
  if (!fullName || !fullName.trim()) return '';
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return parts[0];
  if (parts.length === 2) return parts[0];

  const isAllUpper = (w: string) => w.length > 1 && w === w.toLocaleUpperCase('tr-TR');
  if (!isAllUpper(parts[0]) && isAllUpper(parts[1]) && isAllUpper(parts[2])) {
    return parts[0];
  }
  const lower1 = parts[1].toLocaleLowerCase('tr-TR');
  if (lower1.endsWith('oğlu') || lower1.endsWith('zade')) {
    return parts[0];
  }

  return `${parts[0]} ${parts[1]}`;
}

/**
 * Samimi ve nazik hitap: "Filiz Öğretmenim", "Pınar Ece Öğretmenim"
 */
export function formatTeacherHonorific(fullName?: string): string {
  const first = extractTeacherFirstName(fullName);
  return first ? `${first} Öğretmenim` : 'Değerli Öğretmenimiz';
}

/**
 * Hava durumu WMO kodundan kısa Türkçe açıklama üretir.
 */
export function weatherDescription(code: number): string {
  if (code === 0) return 'açık ve güneşli';
  if (code === 1 || code === 2) return 'parçalı bulutlu';
  if (code === 3) return 'bulutlu ve kapalı';
  if (code >= 45 && code <= 48) return 'sisli';
  if (code >= 51 && code <= 67) return 'yağmurlu';
  if (code >= 71 && code <= 77) return 'karlı';
  if (code >= 80 && code <= 82) return 'sağanak yağışlı';
  if (code >= 85 && code <= 86) return 'kar yağışlı';
  if (code >= 95 && code <= 99) return 'gök gürültülü fırtınalı';
  return 'ılık';
}

/**
 * Hava durumu kötü mü? (yağmur, kar, fırtına)
 */
export function isAdverseWeather(code: number): boolean {
  return (
    (code >= 51 && code <= 67) ||
    (code >= 71 && code <= 86) ||
    (code >= 95 && code <= 99)
  );
}

/**
 * Ana metin üreticisi.
 */
export function generateDutyNotification(
  teacherName: string | undefined,
  duty: DutyInfo,
  weather: WeatherInfo | null,
  mode: NotificationMode,
  timingInfo?: Partial<DutyShiftTimes>
): NotificationTextResult {
  const greeting = getTimeBasedGreeting();
  const honorific = formatTeacherHonorific(teacherName);
  const dayName = getDayNameTR(duty.date);
  const dateStr = formatDateTR(duty.date);
  const areaList = duty.areaNames.join(' ve ');
  const isDouble = duty.areaNames.length > 1;

  const lessonStart = timingInfo?.lessonStartTime || '09:00';
  const dutyReady = timingInfo?.dutyReadyTime || '08:45';
  const isAfternoon = !!timingInfo?.isAfternoonShift;

  let title = '';
  let body = '';
  let fullParagraph = '';
  let priority: NotificationPriority = 'normal';

  switch (mode) {
    case 'today': {
      priority = 'today';
      title = `${greeting}, ${honorific}`;
      
      const dutySentence = isAfternoon
        ? (isDouble
            ? `Bugün ${areaList} alanlarında 2 ayrı öğle grubu nöbet göreviniz bulunmaktadır. Ders başlangıç saati ${lessonStart}'dır. MEB Nöbet Yönetmeliği gereği ders başlamadan 15 dakika önce (saat ${dutyReady}'de) nöbet alanınızda hazır bulunmanız gerekmektedir.`
            : `Bugün ${areaList} alanında öğle grubu nöbet göreviniz bulunmaktadır. Ders başlangıç saati ${lessonStart}'dır. MEB Nöbet Yönetmeliği gereği ders başlamadan 15 dakika önce (saat ${dutyReady}'de) nöbet alanınızda hazır bulunmanız gerekmektedir.`)
        : (isDouble
            ? `Bugün ${areaList} alanlarında 2 ayrı nöbet göreviniz bulunmaktadır. Ders başlangıç saati ${lessonStart}'dır. MEB Nöbet Yönetmeliği gereği ders başlamadan 15 dakika önce (saat ${dutyReady}'de) nöbet alanınızda hazır bulunmanız gerekmektedir.`
            : `Bugün ${areaList} alanında nöbet göreviniz bulunmaktadır. Ders başlangıç saati ${lessonStart}'dır. MEB Nöbet Yönetmeliği gereği ders başlamadan 15 dakika önce (saat ${dutyReady}'de) nöbet alanınızda hazır bulunmanız gerekmektedir.`);

      let weatherSentence = '';
      const hasOutdoorArea = duty.areaNames.some((a) => a.toLowerCase().includes('bahçe'));
      if (weather) {
        weatherSentence = ` Hava durumu ${weather.temp}°C ${weatherDescription(weather.code)} görünüyor.`;
        if (isAdverseWeather(weather.code)) {
          priority = 'weather_warning';
          if (hasOutdoorArea) {
            weatherSentence += ' Hava yağışlı; durumu takip ediniz, gerekirse öğrencileri bahçeye çıkarmayabilirsiniz, bina içinde bulunabilirsiniz.';
          } else {
            weatherSentence += ' Lütfen planınızı ve hazırlığınızı buna göre yapınız.';
          }
        } else {
          weatherSentence += ' Lütfen planınızı ve hazırlığınızı buna göre yapınız.';
        }
      }

      const closingSentence = ' Nöbetçi öğretmen yaka kartınızı takmayı unutmayınız. İyi ve verimli bir nöbet günü dileriz.';

      fullParagraph = `${greeting} ${honorific}. ${dutySentence}${weatherSentence}${closingSentence}`;
      body = `${dutySentence}${weatherSentence}\n\n${closingSentence.trim()}`;
      break;
    }

    case 'tomorrow': {
      title = `${greeting}, ${honorific}`;
      
      const dutySentence = isDouble
        ? `Yarın (${dayName}) ${areaList} alanlarında 2 ayrı nöbet göreviniz bulunmaktadır. Ders başlangıç saati ${lessonStart}'dır; ders başlamadan 15 dakika önce (saat ${dutyReady}'de) nöbet alanınızda hazır bulunmanız rica olunur.`
        : `Yarın (${dayName}) ${areaList} alanında nöbet göreviniz bulunmaktadır. Ders başlangıç saati ${lessonStart}'dır; ders başlamadan 15 dakika önce (saat ${dutyReady}'de) nöbet alanınızda hazır bulunmanız rica olunur.`;

      let weatherSentence = '';
      const hasOutdoorArea = duty.areaNames.some((a) => a.toLowerCase().includes('bahçe'));
      if (weather?.forecastTemp) {
        const desc = weather.forecastCode !== undefined
          ? weatherDescription(weather.forecastCode)
          : weatherDescription(weather.code);
        weatherSentence = ` Yarın hava durumu ${weather.forecastTemp.min}°–${weather.forecastTemp.max}°C ${desc} görünüyor.`;
        const codeToCheck = weather.forecastCode !== undefined ? weather.forecastCode : weather.code;
        if (isAdverseWeather(codeToCheck)) {
          priority = 'weather_warning';
          if (hasOutdoorArea) {
            weatherSentence += ' Hava yağışlı; durumu takip ediniz, gerekirse öğrencileri bahçeye çıkarmayabilirsiniz, bina içinde bulunabilirsiniz.';
          } else {
            weatherSentence += ' Lütfen hazırlığınızı buna göre yapınız.';
          }
        } else {
          weatherSentence += ' Lütfen hazırlığınızı buna göre yapınız.';
        }
      } else if (weather) {
        weatherSentence = ` Hava durumu ${weather.temp}°C ${weatherDescription(weather.code)} görünüyor.`;
        if (isAdverseWeather(weather.code) && hasOutdoorArea) {
          weatherSentence += ' Hava yağışlı; durumu takip ediniz, gerekirse öğrencileri bahçeye çıkarmayabilirsiniz, bina içinde bulunabilirsiniz.';
        }
      }

      const closingSentence = ' Şimdiden iyi nöbetler dileriz.';

      fullParagraph = `${greeting} ${honorific}. ${dutySentence}${weatherSentence}${closingSentence}`;
      body = `${dutySentence}${weatherSentence}\n\n${closingSentence.trim()}`;
      break;
    }

    case 'recess': {
      title = `✨ ${greeting} ${honorific}`;
      body = `Birazdan teneffüs başlıyor. ${areaList} nöbet alanınıza doğru hareket ediniz.`;
      fullParagraph = `${greeting} ${honorific}. ${body}`;
      break;
    }

    case 'end': {
      title = `🏁 Tebrikler ${honorific}`;
      const closing = getTimeBasedDutyClosing();
      body = `Bugünkü ${areaList} nöbet göreviniz başarıyla tamamlandı. Öğrencilerimiz ve okulumuz için gün boyu gösterdiğiniz özveri ve emekleriniz için teşekkür ederiz. Lütfen nöbet defterini imzalamayı unutmayınız. ${closing}`;
      fullParagraph = `${greeting} ${honorific}. Bugünkü ${areaList} nöbet göreviniz başarıyla tamamlandı. Öğrencilerimiz ve okulumuz için gün boyu gösterdiğiniz özveri ve emekleriniz için teşekkür ederiz. Lütfen nöbet defterini imzalamayı unutmayınız. ${closing}`;
      break;
    }
  }

  return { title, body, greeting, fullParagraph, priority };
}
