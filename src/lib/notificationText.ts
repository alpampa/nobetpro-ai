/**
 * AKILLI BİLDİRİM METNİ ÜRETİCİSİ
 * ---------------------------------
 * Nöbet verisi, hava durumu ve zaman moduna göre anlamlı Türkçe bildirim
 * başlığı ve gövdesi üretir.
 *
 * Kurallar:
 * - Hava durumu metni NÖTR ve bilgilendiricidir (yönetici kararı değil).
 * - Tek nöbet / çift nöbet ayrımı yapılır.
 * - "Bugün" ve "Yarın" modu farklı ton kullanır.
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
  priority: NotificationPriority;
}

/**
 * Hava durumu WMO kodundan kısa Türkçe açıklama üretir.
 */
function weatherDescription(code: number): string {
  if (code === 0) return 'açık';
  if (code === 1 || code === 2) return 'parçalı bulutlu';
  if (code === 3) return 'bulutlu';
  if (code >= 45 && code <= 48) return 'sisli';
  if (code >= 51 && code <= 67) return 'yağmurlu';
  if (code >= 71 && code <= 77) return 'karlı';
  if (code >= 80 && code <= 82) return 'sağanak yağışlı';
  if (code >= 85 && code <= 86) return 'kar yağışlı';
  if (code >= 95 && code <= 99) return 'fırtınalı';
  return '';
}

/**
 * Hava durumu kötü mü? (yağmur, kar, fırtına)
 */
function isAdverseWeather(code: number): boolean {
  return (code >= 51 && code <= 67) ||
    (code >= 71 && code <= 86) ||
    (code >= 95 && code <= 99);
}

/**
 * Ana bildirim metni üreticisi.
 */
export function generateDutyNotification(
  teacherName: string | undefined,
  duty: DutyInfo,
  weather: WeatherInfo | null,
  mode: NotificationMode
): NotificationTextResult {
  const name = teacherName ? `Sayın ${teacherName}` : '';
  const dayName = getDayNameTR(duty.date);
  const dateStr = formatDateTR(duty.date);
  const areaList = duty.areaNames.join(' + ');
  const isDouble = duty.areaNames.length > 1;

  let title = '';
  let body = '';
  let priority: NotificationPriority = 'normal';

  switch (mode) {
    case 'today': {
      priority = 'today';
      if (isDouble) {
        title = `🔴 ${name ? name + ', b' : 'B'}ugün iki nöbetiniz var`;
        body = `📍 ${areaList}\n📅 ${dateStr} ${dayName}`;
      } else {
        title = `🔴 ${name ? name + ', b' : 'B'}ugün ${duty.areaNames[0]} nöbetindesiniz`;
        body = `📅 ${dateStr} ${dayName}`;
      }
      if (weather) {
        body += `\n${weather.icon} ${weather.temp}°C — ${weatherDescription(weather.code)}`;
        if (isAdverseWeather(weather.code)) {
          priority = 'weather_warning';
          body += '\n⚠️ Dış alan nöbetlerinde hava koşullarına dikkat ediniz.';
        }
      }
      body += '\n\nNöbetçi yaka kartınızı takmayı unutmayınız. İyi nöbetler!';
      break;
    }

    case 'tomorrow': {
      if (isDouble) {
        title = `📅 ${name ? name + ', y' : 'Y'}arın iki nöbetiniz var`;
        body = `📍 ${areaList}\n📅 ${dateStr} ${dayName}`;
      } else {
        title = `📅 ${name ? name + ', y' : 'Y'}arın ${duty.areaNames[0]} nöbetiniz var`;
        body = `📅 ${dateStr} ${dayName}`;
      }
      // Yarınki tahmin varsa göster
      if (weather?.forecastTemp) {
        const desc = weather.forecastCode !== undefined
          ? weatherDescription(weather.forecastCode)
          : '';
        body += `\n🌡️ Yarın ${weather.forecastTemp.min}°–${weather.forecastTemp.max}°C${desc ? ' — ' + desc : ''}`;
        if (weather.forecastCode !== undefined && isAdverseWeather(weather.forecastCode)) {
          priority = 'weather_warning';
          body += '\n⚠️ Yarın olumsuz hava koşulları bekleniyor.';
        }
      } else if (weather) {
        body += `\n${weather.icon} Şu an ${weather.temp}°C`;
      }
      body += '\n\nŞimdiden iyi nöbetler dileriz.';
      break;
    }

    case 'recess': {
      title = `✨ ${name ? name + ', b' : 'B'}irazdan teneffüs başlıyor`;
      body = `📍 ${areaList}\nNöbet alanınıza doğru hareket ediniz.`;
      break;
    }

    case 'end': {
      title = `🏁 ${name ? name + ', n' : 'N'}öbet göreviniz tamamlandı`;
      body = `📍 ${areaList}\nTüm gün gösterdiğiniz özveri için teşekkür ederiz.`;
      break;
    }
  }

  return { title, body, priority };
}
