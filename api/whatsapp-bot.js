/**
 * WHATSAPP NÖBET BOTU & OTOMATİK MESAJ SERVİSİ
 * --------------------------------------------
 * 1. 17:00 (Önceki gün): Yarınki nöbet hatırlatması + hava durumu (+ yağışlıysa bahçe uyarısı).
 * 2. 08:00 (Sabah): Bugünkü nöbet görevi + nöbetçi öğretmen yaka kartı hatırlatması + hava durumu.
 * 3. Ders Bitimi + 15 dk: Nöbet sonu teşekkür mesajı + "Lütfen nöbet defterini imzalamayı unutmayınız."
 * 4. Hafta Sonu: Haftalık nöbet özeti (çift nöbet vurgusu ile) + iyi tatiller mesajı.
 *
 * Uç nokta: GET / POST /api/whatsapp-bot?action=evening_1700|morning_0800|end_of_day|weekend
 */

import { readRepoJson } from './_store.js';

function formatHonorific(fullName) {
  if (!fullName) return 'Öğretmenim';
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Öğretmenim';
  if (parts.length === 1) return `${parts[0]} Öğretmenim`;
  const firstNames = parts.slice(0, -1).join(' ');
  return `${firstNames} Öğretmenim`;
}

function getWeatherDescription(code) {
  if (code === 0) return 'açık ve güneşli';
  if (code === 1 || code === 2) return 'az bulutlu ve parçalı güneşli';
  if (code === 3) return 'bulutlu ve kapalı';
  if (code >= 45 && code <= 48) return 'sisli ve puslu';
  if (code >= 51 && code <= 55) return 'hafif çisenti ve yağmurlu';
  if (code >= 61 && code <= 65) return 'yağmurlu';
  if (code >= 71 && code <= 77) return 'kar yağışlı';
  if (code >= 80 && code <= 82) return 'sağanak yağışlı';
  if (code >= 95 && code <= 99) return 'gök gürültülü sağanak yağışlı';
  return 'mevsim normallerinde';
}

function isAdverse(code) {
  return (
    (code >= 51 && code <= 67) ||
    (code >= 80 && code <= 82) ||
    (code >= 71 && code <= 86) ||
    (code >= 95 && code <= 99)
  );
}

function cleanPhone(phone) {
  if (!phone) return '';
  const digits = String(phone).replace(/\D/g, '');
  if (digits.startsWith('90')) return digits;
  if (digits.startsWith('0')) return '9' + digits;
  if (digits.length === 10) return '90' + digits;
  return digits;
}

export default async function handler(req, res) {
  // CORS Headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  try {
    const url = new URL(req.url, `https://${req.headers.host || 'nobetpro-ai.vercel.app'}`);
    let action = url.searchParams.get('action') || (req.body && req.body.action);
    const dateParam = url.searchParams.get('date') || (req.body && req.body.date);

    // Istanbul Date/Time (UTC+3)
    const now = new Date();
    const turkeyTime = new Date(now.getTime() + (3 * 60 + now.getTimezoneOffset()) * 60000);
    const todayIso = turkeyTime.toISOString().slice(0, 10);
    
    const turkeyHour = turkeyTime.getHours();
    const turkeyMin = turkeyTime.getMinutes();
    const currentMins = turkeyHour * 60 + turkeyMin;

    const tomorrow = new Date(turkeyTime);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowIso = tomorrow.toISOString().slice(0, 10);

    // Auto-detect action if not provided
    if (!action) {
      const dayOfWeek = turkeyTime.getDay(); // 0 = Pazar, 6 = Cumartesi
      if (dayOfWeek === 0 || dayOfWeek === 6) {
        action = 'weekend';
      } else if (currentMins >= 420 && currentMins <= 570) {
        // 07:00 - 09:30
        action = 'morning_0800';
      } else if (currentMins >= 840 && currentMins <= 990) {
        // 14:00 - 16:30
        action = 'end_of_day';
      } else {
        // 16:31 - 23:59 & gece
        action = 'evening_1700';
      }
    }

    // 1. Fetch Cloud State
    const cloudFile = await readRepoJson('sync/state.json');
    let cloudState = null;
    if (cloudFile && cloudFile.content) {
      try {
        const decoded = Buffer.from(cloudFile.content, 'base64').toString('utf8');
        cloudState = JSON.parse(decoded);
      } catch {}
    }

    const plan = cloudState?.currentPlan || cloudState?.savedPlans?.find((p) => p.status === 'published') || null;
    const teachers = cloudState?.teachers || [];
    const areas = cloudState?.areas || [];

    // 2. Fetch Live Weather for Üsküdar / Zeynep Kamil
    let weather = { temp: 18, code: 2, forecastTemp: { min: 14, max: 20 }, forecastCode: 2 };
    try {
      const weatherRes = await fetch(
        'https://api.open-meteo.com/v1/forecast?latitude=41.0214&longitude=29.0227&current_weather=true&daily=temperature_2m_max,temperature_2m_min,weathercode&timezone=Europe%2FIstanbul&forecast_days=2'
      );
      if (weatherRes.ok) {
        const wData = await weatherRes.json();
        weather.temp = Math.round(wData.current_weather?.temperature ?? 18);
        weather.code = wData.current_weather?.weathercode ?? 2;
        if (wData.daily?.temperature_2m_max?.length > 1) {
          weather.forecastTemp = {
            min: Math.round(wData.daily.temperature_2m_min[1]),
            max: Math.round(wData.daily.temperature_2m_max[1]),
          };
          weather.forecastCode = wData.daily.weathercode?.[1];
        }
      }
    } catch {}

    // 3. Determine assignments
    let targetDate = dateParam || todayIso;
    if (action === 'evening_1700' && !dateParam) {
      targetDate = tomorrowIso;
    }

    const assignments = (plan?.assignments || []).filter((a) => a.date === targetDate);

    // Group by teacher
    const teacherMap = new Map();
    assignments.forEach((a) => {
      const list = teacherMap.get(a.teacherId) || [];
      list.push(a);
      teacherMap.set(a.teacherId, list);
    });

    const teacherList = [];

    teacherMap.forEach((userAssignments, tId) => {
      const teacher = teachers.find((t) => t.id === tId) || {
        id: tId,
        name: userAssignments[0]?.teacherName || 'Öğretmen',
      };

      const areaNames = userAssignments.map((a) => {
        const area = areas.find((ar) => ar.id === a.areaId);
        return area ? area.name : 'Nöbet Alanı';
      });
      const areaList = areaNames.join(' ve ');
      const hasBahce = areaNames.some((n) => n.toLowerCase().includes('bahçe'));
      const isDouble = areaNames.length > 1;
      const honorific = formatHonorific(teacher.name);

      let message = '';

      if (action === 'evening_1700') {
        let weatherSentence = ` Yarın hava durumu ${weather.forecastTemp.min}°–${weather.forecastTemp.max}°C ${getWeatherDescription(weather.forecastCode)} görünüyor.`;
        if (isAdverse(weather.forecastCode) && hasBahce) {
          weatherSentence += ' Hava yağışlı; durumu takip ediniz, gerekirse öğrencileri bahçeye çıkarmayabilirsiniz, bina içinde bulunabilirsiniz.';
        } else {
          weatherSentence += ' Lütfen hazırlığınızı buna göre yapınız.';
        }

        const dutyText = isDouble
          ? `Yarın ${areaList} alanlarında 2 ayrı nöbet göreviniz bulunmaktadır.`
          : `Yarın ${areaList} alanında nöbet göreviniz bulunmaktadır.`;

        message = `İyi akşamlar ${honorific}.\n\n${dutyText}${weatherSentence}\n\nŞimdiden iyi nöbetler dileriz.`;
      } else if (action === 'morning_0800') {
        let weatherSentence = ` Hava durumu ${weather.temp}°C ${getWeatherDescription(weather.code)} görünüyor.`;
        if (isAdverse(weather.code) && hasBahce) {
          weatherSentence += ' Hava yağışlı; durumu takip ediniz, gerekirse öğrencileri bahçeye çıkarmayabilirsiniz, bina içinde bulunabilirsiniz.';
        } else {
          weatherSentence += ' Lütfen planınızı ve hazırlığınızı buna göre yapınız.';
        }

        const dutyText = isDouble
          ? `Bugün ${areaList} alanlarında 2 ayrı nöbet göreviniz bulunmaktadır.`
          : `Bugün ${areaList} alanında nöbet göreviniz bulunmaktadır.`;

        message = `Günaydın ${honorific}.\n\n${dutyText}${weatherSentence}\n\nNöbetçi öğretmen yaka kartınızı takmayı unutmayınız. İyi ve verimli bir nöbet dileriz.`;
      } else if (action === 'end_of_day') {
        message = `İyi akşamlar ${honorific}.\n\nBugünkü ${areaList} nöbet göreviniz başarıyla tamamlandı. Öğrencilerimiz ve okulumuz için gün boyu gösterdiğiniz özveri ve emekleriniz için teşekkür ederiz.\n\nLütfen nöbet defterini imzalamayı unutmayınız. İyi dinlenmeler dileriz.`;
      } else {
        message = `☕ İYİ HAFTA SONLARI\n\n${honorific}, bu hafta özveriyle tamamladığınız nöbet görevleriniz için teşekkür eder, iyi dinlenmeler dileriz.`;
      }

      const phone = cleanPhone(teacher.phone);
      const encodedMsg = encodeURIComponent(message);
      const whatsappUrl = phone
        ? `https://wa.me/${phone}?text=${encodedMsg}`
        : `https://wa.me/?text=${encodedMsg}`;

      teacherList.push({
        teacherId: teacher.id,
        name: teacher.name,
        honorific,
        phone: teacher.phone || null,
        cleanPhone: phone || null,
        areas: areaNames,
        isDouble,
        message,
        whatsappUrl,
      });
    });

    return res.status(200).json({
      success: true,
      action,
      targetDate,
      serverTime: turkeyTime.toISOString(),
      weather,
      dutyCount: teacherList.length,
      teachers: teacherList,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      error: error.message || 'WhatsApp Bot servisi çalışırken bir hata oluştu.',
    });
  }
}
