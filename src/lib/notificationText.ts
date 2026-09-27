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
  const displayName = teacherName ? `${teacherName} öğretmenim` : 'Değerli öğretmenimiz';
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
      title = `${greeting} ${displayName}`;
      
      const dutySentence = isDouble
        ? `Bugün ${areaList} alanlarında 2 ayrı nöbet göreviniz bulunmaktadır.`
        : `Bugün ${areaList} alanında nöbet göreviniz bulunmaktadır.`;

      let weatherSentence = '';
      if (weather) {
        weatherSentence = ` Hava durumu ${weather.temp}°C ${weatherDescription(weather.code)} görünüyor. Lütfen planınızı ve hazırlığınızı buna göre yapınız.`;
        if (isAdverseWeather(weather.code)) {
          priority = 'weather_warning';
        }
      }

      const closingSentence = ' İyi nöbetler dileriz. Nöbetçi yaka kartınızı takmayı unutmayınız.';

      fullParagraph = `${greeting} ${displayName}. ${dutySentence}${weatherSentence}${closingSentence}`;
      body = `${dutySentence}${weatherSentence}\n\n${closingSentence.trim()}`;
      break;
    }

    case 'tomorrow': {
      title = `${greeting} ${displayName}`;
      
      const dutySentence = isDouble
        ? `Yarın (${dayName}) ${areaList} alanlarında 2 ayrı nöbet göreviniz bulunmaktadır.`
        : `Yarın (${dayName}) ${areaList} alanında nöbet göreviniz bulunmaktadır.`;

      let weatherSentence = '';
      if (weather?.forecastTemp) {
        const desc = weather.forecastCode !== undefined
          ? weatherDescription(weather.forecastCode)
          : weatherDescription(weather.code);
        weatherSentence = ` Yarın hava durumu ${weather.forecastTemp.min}°–${weather.forecastTemp.max}°C ${desc} görünüyor. Lütfen hazırlığınızı buna göre yapınız.`;
        if (weather.forecastCode !== undefined && isAdverseWeather(weather.forecastCode)) {
          priority = 'weather_warning';
        }
      } else if (weather) {
        weatherSentence = ` Hava durumu ${weather.temp}°C ${weatherDescription(weather.code)} görünüyor.`;
      }

      const closingSentence = ' Şimdiden iyi nöbetler dileriz.';

      fullParagraph = `${greeting} ${displayName}. ${dutySentence}${weatherSentence}${closingSentence}`;
      body = `${dutySentence}${weatherSentence}\n\n${closingSentence.trim()}`;
      break;
    }

    case 'recess': {
      title = `✨ ${greeting} ${displayName}`;
      body = `Birazdan teneffüs başlıyor. ${areaList} nöbet alanınıza doğru hareket ediniz.`;
      fullParagraph = `${title}. ${body}`;
      break;
    }

    case 'end': {
      title = `🏁 Tebrikler ${displayName}`;
      body = `Bugünkü ${areaList} nöbet göreviniz başarıyla tamamlandı. Tüm gün gösterdiğiniz özveri için teşekkür ederiz.`;
      fullParagraph = `${title}. ${body}`;
      break;
    }
  }

  return { title, body, greeting, fullParagraph, priority };
}
