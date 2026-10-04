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

export interface NotificationTextResult {
  title: string;
  body: string;
  greeting: string;
  fullParagraph: string;
  priority: NotificationPriority;
}

/**
 * Saate göre selamlaşma (Günaydın / İyi günler / İyi akşamlar)
 */
export function getTimeBasedGreeting(): string {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'Günaydın';
  if (hour >= 12 && hour < 18) return 'İyi günler';
  return 'İyi akşamlar';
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
  mode: NotificationMode
): NotificationTextResult {
  const greeting = getTimeBasedGreeting();
  const honorific = formatTeacherHonorific(teacherName);
  const dayName = getDayNameTR(duty.date);
  const dateStr = formatDateTR(duty.date);
  const areaList = duty.areaNames.join(' ve ');
  const isDouble = duty.areaNames.length > 1;

  let title = '';
  let body = '';
  let fullParagraph = '';
  let priority: NotificationPriority = 'normal';

  switch (mode) {
    case 'today': {
      priority = 'today';
      title = `${greeting}, ${honorific}`;
      
      const dutySentence = isDouble
        ? `Bugün ${areaList} alanlarında 2 ayrı nöbet göreviniz bulunmaktadır.`
        : `Bugün ${areaList} alanında nöbet göreviniz bulunmaktadır.`;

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

      const closingSentence = ' İyi nöbetler dileriz. Nöbetçi yaka kartınızı takmayı unutmayınız.';

      fullParagraph = `${greeting} ${honorific}. ${dutySentence}${weatherSentence}${closingSentence}`;
      body = `${dutySentence}${weatherSentence}\n\n${closingSentence.trim()}`;
      break;
    }

    case 'tomorrow': {
      title = `${greeting}, ${honorific}`;
      
      const dutySentence = isDouble
        ? `Yarın (${dayName}) ${areaList} alanlarında 2 ayrı nöbet göreviniz bulunmaktadır.`
        : `Yarın (${dayName}) ${areaList} alanında nöbet göreviniz bulunmaktadır.`;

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
      body = `Bugünkü ${areaList} nöbet göreviniz başarıyla tamamlandı. Öğrencilerimiz ve okulumuz için gün boyu gösterdiğiniz özveri ve emekleriniz için teşekkür ederiz. Lütfen nöbet defterini imzalamayı unutmayınız. İyi dinlenmeler dileriz.`;
      fullParagraph = `İyi akşamlar ${honorific}. Bugünkü ${areaList} nöbet göreviniz başarıyla tamamlandı. Öğrencilerimiz ve okulumuz için gün boyu gösterdiğiniz özveri ve emekleriniz için teşekkür ederiz. Lütfen nöbet defterini imzalamayı unutmayınız. İyi dinlenmeler dileriz.`;
      break;
    }
  }

  return { title, body, greeting, fullParagraph, priority };
}
