import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { DutyPlan } from '../types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Resmî evrak başlığı için ilçe satırını üretir.
 * İlçe alanı zaten "Kaymakamlığı" içeriyorsa TEKRAR EKLENMEZ
 * (ör. "Üsküdar Kaymakamlığı" → "ÜSKÜDAR KAYMAKAMLIĞI", "Üsküdar Kaymakamlığı KAYMAKAMLIĞI" değil).
 */
export function formatDistrictLine(ilce?: string): string {
  const clean = (ilce || '').trim();
  if (!clean) return '';
  const withoutSuffix = clean.replace(/\s*kaymakaml[ıi]ğ[ıi]\s*$/i, '').trim();
  return `${withoutSuffix.toLocaleUpperCase('tr-TR')} KAYMAKAMLIĞI`;
}

/** Derleme zamanı damgası (vite define ile enjekte edilir). */
export const BUILD_STAMP: string =
  typeof __BUILD_STAMP__ !== 'undefined' ? __BUILD_STAMP__ : '';

/** Sürüm damgasını okunabilir Türkçe biçime çevirir. */
export function formatBuildStamp(): string {
  if (!BUILD_STAMP) return 'geliştirme sürümü';
  const d = new Date(BUILD_STAMP);
  if (Number.isNaN(d.getTime())) return BUILD_STAMP;
  return d.toLocaleString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateTR(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

export function formatDateLongTR(dateStr: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr + 'T00:00:00');
  return date.toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatDateTimeTR(isoString?: string): string {
  if (!isoString) return '-';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return isoString;
  const datePart = d.toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    weekday: 'long',
  });
  const timePart = d.toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart}, ${timePart}`;
}

export function getDayNameTR(dateStr: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr + 'T00:00:00');
  return date.toLocaleDateString('tr-TR', { weekday: 'long' });
}

export function getWeekNumber(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
}

/** ISO 8601 hafta anahtarı (`YYYY-HH`, örn. `2026-53`, `2027-01`). Yıl geçişi ve sözlüksel sıralama daima doğrudur. */
export function getIsoWeekKey(dateStr: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr + 'T00:00:00');
  if (Number.isNaN(date.getTime())) return '';
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-${String(weekNo).padStart(2, '0')}`;
}

export function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 7);
}

export function truncate(str: string, length = 30): string {
  if (!str) return '';
  return str.length > length ? str.substring(0, length) + '...' : str;
}

export function generateTeacherEmail(name: string): string {
  if (!name) return '';
  const trMap: Record<string, string> = {
    ç: 'c', Ç: 'c',
    ğ: 'g', Ğ: 'g',
    ı: 'i', İ: 'i',
    ö: 'o', Ö: 'o',
    ş: 's', Ş: 's',
    ü: 'u', Ü: 'u',
  };
  const cleaned = name
    .trim()
    .replace(/[çÇğĞıİöÖşŞüÜ]/g, (char) => trMap[char] || char)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .join('.');
  return `${cleaned}@meb.k12.tr`;
}

/**
 * Yerel (bilgisayar saat dilimi) Date'i YYYY-MM-DD string'ine çevirir.
 * toISOString() UTC kullandığı için Türkiye (UTC+3) gibi dilimlerde tarihi
 * bir gün geriye kaydırır; bu fonksiyon o hatayı önler.
 */
export function toLocalDateISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function selectWeeklyVicePrincipal<T extends {
  id: string;
  name: string;
  role: string;
  active: boolean;
  branch?: string;
  totalPastDuties?: number;
  lastDutyWeekStart?: string;
  vpRotationOrder?: number;
}>(vps: T[]): T | undefined {
  if (vps.length === 0) return undefined;
  if (vps.length === 1) return vps[0];

  const sorted = [...vps].sort((a, b) => {
    // 1. totalPastDuties (en az nöbet tutan öncelikli)
    const dA = a.totalPastDuties || 0;
    const dB = b.totalPastDuties || 0;
    if (dA !== dB) return dA - dB;

    // 2. lastDutyWeekStart (en eski haftada nöbet tutan öncelikli)
    const wA = a.lastDutyWeekStart || '';
    const wB = b.lastDutyWeekStart || '';
    if (wA !== wB) {
      if (!wA) return -1;
      if (!wB) return 1;
      return wA.localeCompare(wB);
    }

    // 3. vpRotationOrder (rotasyon sırası küçük olan öncelikli)
    const rA = a.vpRotationOrder !== undefined ? a.vpRotationOrder : 999;
    const rB = b.vpRotationOrder !== undefined ? b.vpRotationOrder : 999;
    if (rA !== rB) return rA - rB;

    return a.name.localeCompare(b.name);
  });

  return sorted[0];
}

/**
 * Belirli bir TARİH için nöbetçi müdür yardımcısını seçer.
 *
 * Birden fazla müdür yardımcısı varsa **haftalık dönerli** çalışır: her hafta
 * sıradaki müdür yardımcısı nöbetçi olur. Sıra `vpRotationOrder` (yoksa isim) ile
 * belirlenir ve plan yayınlandıkça başlangıç noktası kayar; böylece yıl boyunca
 * adalet korunur.
 */
export function selectVicePrincipalForDate<
  T extends {
    id: string;
    name: string;
    role: string;
    active: boolean;
    branch?: string;
    vpRotationOrder?: number;
  }
>(dateStr: string, vps: T[]): T | undefined {
  if (vps.length === 0) return undefined;
  if (vps.length === 1) return vps[0];

  const ordered = [...vps].sort((a, b) => {
    const rA = a.vpRotationOrder !== undefined ? a.vpRotationOrder : 999;
    const rB = b.vpRotationOrder !== undefined ? b.vpRotationOrder : 999;
    if (rA !== rB) return rA - rB;
    return a.name.localeCompare(b.name, 'tr');
  });

  const dt = new Date((dateStr || '') + 'T00:00:00');
  const valid = !isNaN(dt.getTime());
  const week = valid ? getWeekNumber(dt) : 1;
  const year = valid ? dt.getFullYear() : 2026;

  return ordered[(year * 53 + week) % ordered.length];
}

export function getDutyVicePrincipalName(
  dateStr: string,
  teachers: {
    id: string;
    name: string;
    role: string;
    active: boolean;
    branch?: string;
    totalPastDuties?: number;
    lastDutyWeekStart?: string;
    vpRotationOrder?: number;
  }[],
  planAssignments?: { date: string; teacherRole: string; teacherName: string }[],
  fallbackVpName?: string
): string {
  if (planAssignments) {
    const assignedVp = planAssignments.find(
      (a) => a.date === dateStr && a.teacherRole === 'Müdür Yardımcısı' && a.teacherName
    );
    if (assignedVp) return assignedVp.teacherName;
  }

  const activeVPs = teachers.filter(
    (t) => t.active && (t.role === 'Müdür Yardımcısı' || (t.branch || '').toLowerCase().includes('müdür yardımcısı'))
  );

  if (activeVPs.length === 1) {
    return activeVPs[0].name;
  } else if (activeVPs.length > 1) {
    // Birden fazla müdür yardımcısı: haftalık dönerli nöbetçi
    const selected = selectVicePrincipalForDate(dateStr, activeVPs);
    return selected ? selected.name : activeVPs[0].name;
  }

  return fallbackVpName || 'Müdür Yardımcısı';
}

export function getCurrentAcademicYear(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  if (month >= 9) {
    return `${year}-${year + 1}`;
  } else {
    return `${year - 1}-${year}`;
  }
}

export function getCurrentSemester(date: Date = new Date()): '1. Dönem' | '2. Dönem' {
  const month = date.getMonth() + 1;
  if (month >= 9 || month === 1) {
    return '1. Dönem';
  } else {
    return '2. Dönem';
  }
}

export function getCurrentMonthNameTR(date: Date = new Date()): string {
  return date.toLocaleDateString('tr-TR', { month: 'long' });
}

export function getAcademicYearsList(currentDate: Date = new Date()): string[] {
  const activeYearStr = getCurrentAcademicYear(currentDate);
  const baseYear = parseInt(activeYearStr.split('-')[0], 10);
  const list: string[] = [];
  for (let y = baseYear - 2; y <= baseYear + 3; y++) {
    list.push(`${y}-${y + 1}`);
  }
  return list;
}

export interface WeekGroup {
  weekIndex: number;
  dates: string[];
  startDate: string;
  endDate: string;
}

export function groupDatesByWeek(dates: string[]): WeekGroup[] {
  if (!dates || dates.length === 0) return [];

  const sorted = [...dates].sort();
  const groups: WeekGroup[] = [];
  let currentGroup: string[] = [];

  sorted.forEach((dStr) => {
    const dayOfWeek = new Date(dStr + 'T00:00:00').getDay();
    if (dayOfWeek === 1 && currentGroup.length > 0) {
      groups.push({
        weekIndex: groups.length + 1,
        dates: currentGroup,
        startDate: currentGroup[0],
        endDate: currentGroup[currentGroup.length - 1],
      });
      currentGroup = [];
    }
    currentGroup.push(dStr);
  });

  if (currentGroup.length > 0) {
    groups.push({
      weekIndex: groups.length + 1,
      dates: currentGroup,
      startDate: currentGroup[0],
      endDate: currentGroup[currentGroup.length - 1],
    });
  }

  return groups;
}

export function getWeeklyTeacherDutyCounts(
  assignments: { date: string; teacherId?: string | null }[],
  weekDates: string[]
): Record<string, number> {
  const counts: Record<string, number> = {};
  const weekSet = new Set(weekDates);

  assignments.forEach((a) => {
    if (a.teacherId && weekSet.has(a.date)) {
      counts[a.teacherId] = (counts[a.teacherId] || 0) + 1;
    }
  });

  return counts;
}

/**
 * Yüklenen imza/mühür fotoğraflarındaki gri/kağıt arka planı temizleyip 
 * şeffaf (transparent PNG) haline getirir. Böylece evrak üzerinde ıslak imza/mühür gibi görünür.
 */
export function cleanSignatureBackground(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    if (!isImageDataUrl(dataUrl)) {
      resolve(dataUrl);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        // ÖLÇEKLEME: Telefon fotoğrafı (4000×3000 gibi) tam çözünürlükte PNG'ye
        // çevrilirse base64 boyutu megabaytları bulur ve tarayıcı deposu (≈5 MB) dolar.
        // Depo dolunca kayıt sessizce başarısız olur ve imza güncellemede kaybolur.
        // Bu yüzden imza, baskıda 4x büyütmeye yetecek makul bir boyuta küçültülür.
        const MAX_W = 720;
        const MAX_H = 420;
        const scale = Math.min(1, MAX_W / img.width, MAX_H / img.height);
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);

        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imgData.data;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          // Brightness calculation
          const brightness = 0.299 * r + 0.587 * g + 0.114 * b;

          if (brightness > 200) {
            data[i + 3] = 0; // Completely transparent background
          } else if (brightness > 150) {
            const alphaFactor = (200 - brightness) / 50;
            data[i + 3] = Math.floor(data[i + 3] * alphaFactor);
          } else {
            // Enhance contrast for sharp ink and vivid seal
            data[i] = Math.max(0, Math.floor(r * 0.9));
            data[i + 1] = Math.max(0, Math.floor(g * 0.9));
            data[i + 2] = Math.max(0, Math.floor(b * 0.9));
          }
        }

        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch (e) {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/** Base64 görsel verisi mi? (imza işleme için) */
function isImageDataUrl(dataUrl: string): boolean {
  return !!dataUrl && dataUrl.startsWith('data:image');
}

/**
 * Resmî nöbet çizelgesi başlığı — **ilgili ayın adına göre** üretilir.
 * Örnek: startDate = 2026-09-14 → "EYLÜL ÖĞRETMEN NÖBET ÇİZELGESİ"
 *
 * Ay, planın BAŞLANGIÇ tarihinden alınır (iki aya taşan planlarda çizelge başladığı ayın adını taşır).
 */
export function planTitleForMonth(startDate: string): string {
  if (!startDate) return 'Öğretmen Nöbet Çizelgesi';
  const dt = new Date(startDate + 'T00:00:00');
  if (isNaN(dt.getTime())) return 'Öğretmen Nöbet Çizelgesi';
  // Ayın son 3 gününden (ör. 30 Kasım Pazartesi) başlayan planlar bir sonraki aya aittir.
  const effective = dt.getDate() >= 28 ? new Date(dt.getFullYear(), dt.getMonth() + 1, 1) : dt;
  const year = effective.getFullYear();
  const month = effective.toLocaleString('tr-TR', { month: 'long' });
  return `${year} ${month} Ayı Öğretmen Nöbet Çizelgesi`;
}

/**
 * PAYLAŞIM / BAĞLANTI BAŞLIĞI — KESİN KURAL
 * -----------------------------------------
 * Biçim:  "{Okul Adı} - {YIL} {Ay} Ayı Öğretmen Nöbet Çizelgesi"
 * Örnek:  "Örnek İlkokulu - 2026 Ekim Ayı Öğretmen Nöbet Çizelgesi"
 *
 * Yıl ve ay adı, çizelgenin BAŞLANGIÇ tarihinden alınır; her ay kendiliğinden değişir.
 */
export function shareTitleForPlan(okulAdi: string, startDate: string): string {
  const okul = (okulAdi || '').trim();
  const baslik = shareHeadingForPlan(startDate);
  return okul ? `${okul} - ${baslik}` : baslik;
}

/**
 * Paylaşım başlığının okul adı DIŞINDAKİ kısmı: "{YIL} {Ay} Ayı Öğretmen Nöbet Çizelgesi".
 * Bağlantının `baslik` parametresinde bu kullanılır; sunucu önizleme kartı okul adını
 * bu başlığın önüne ekler.
 */
export function shareHeadingForPlan(startDate: string): string {
  const dt = startDate ? new Date(startDate + 'T00:00:00') : new Date(NaN);
  if (isNaN(dt.getTime())) return 'Öğretmen Nöbet Çizelgesi';
  const effective = dt.getDate() >= 28 ? new Date(dt.getFullYear(), dt.getMonth() + 1, 1) : dt;
  const year = effective.getFullYear();
  const month = effective.toLocaleString('tr-TR', { month: 'long' });
  return `${year} ${month} Ayı Öğretmen Nöbet Çizelgesi`;
}

/**
 * Öğretmenin hangi birime (kademe) ait olduğunu belirler.
 * Sabit blok esas alınır; yoksa branşa bakılır.
 */
export function teacherBlock(t: {
  role?: string;
  branch?: string;
  fixedBlock?: string;
}): 'İlkokul' | 'Okul Öncesi' | 'Özel Eğitim' | 'İdare' {
  if (t.role === 'Müdür Yardımcısı') return 'İdare';
  const b = t.fixedBlock || '';
  if (b === 'İdare') return 'İdare';
  if (b === 'Özel Eğitim') return 'Özel Eğitim';
  if (b === 'Okul Öncesi' || b === 'Anaokulu') return 'Okul Öncesi';
  const br = (t.branch || '').toLowerCase();
  if (br.includes('özel eğitim')) return 'Özel Eğitim';
  if (br.includes('anasınıfı') || br.includes('okul öncesi')) return 'Okul Öncesi';
  return 'İlkokul';
}

/**
 * Rapor ve özet tabloları için öğretmen sıralaması.
 *
 * Sıra:
 *  1) İlkokul  → sınıf/şube sırasına göre (1/A, 2/B, …); B RANŞ öğretmenleri en altta
 *  2) Okul Öncesi
 *  3) Özel Eğitim
 *  4) İdare / Müdür Yardımcıları (en sonda)
 *
 * Aynı grup içinde önce sınıf/şube, sonra isim alfabetik (Türkçe) sıralanır.
 */
export function sortTeachersForReport<
  T extends {
    name: string;
    role: string;
    branch?: string;
    fixedBlock?: string;
    sinifSube?: string;
  }
>(teachers: T[]): T[] {
  const blockRank = (t: { role: string; branch?: string; fixedBlock?: string }): number => {
    if (t.role === 'Müdür Yardımcısı') return 3;
    const b = t.fixedBlock || '';
    const br = (t.branch || '').toLowerCase();
    if (b === 'İdare') return 3;
    if (b === 'Özel Eğitim' || br.includes('özel eğitim')) return 2;
    if (b === 'Okul Öncesi' || b === 'Anaokulu' || br.includes('anasınıfı') || br.includes('okul öncesi'))
      return 1;
    return 0; // İlkokul (varsayılan)
  };

  // Branş öğretmeni: sınıf öğretmeni olmayan ilkokul öğretmeni (İngilizce, Beden Eğitimi, Müzik…)
  const isBransTeacher = (t: { branch?: string }): boolean => {
    const br = (t.branch || '').toLowerCase();
    if (!br) return false;
    return !br.includes('sınıf') && !br.includes('okul öncesi') && !br.includes('anasınıfı') && !br.includes('özel eğitim');
  };

  return [...teachers].sort((a, b) => {
    const ra = blockRank(a);
    const rb = blockRank(b);
    if (ra !== rb) return ra - rb;

    // İlkokul: sınıf öğretmenleri önce, branş öğretmenleri en altta
    if (ra === 0) {
      const aBrans = isBransTeacher(a) ? 1 : 0;
      const bBrans = isBransTeacher(b) ? 1 : 0;
      if (aBrans !== bBrans) return aBrans - bBrans;
    }

    const aSube = a.sinifSube || '';
    const bSube = b.sinifSube || '';
    if (aSube && !bSube) return -1;
    if (!aSube && bSube) return 1;
    if (aSube && bSube && aSube !== bSube) {
      return aSube.localeCompare(bSube, 'tr', { numeric: true, sensitivity: 'base' });
    }
    return a.name.localeCompare(b.name, 'tr');
  });
}

/**
 * Paylaşım linkinin ÖNİZLEME BAŞLIĞINI (okul adı + çizelge başlığı) tarayıcıda ayarlar.
 * WhatsApp gibi uygulamalar önizlemeyi sunucudan okur; ancak tarayıcı sekmesi, PWA ve
 * JavaScript çalıştıran önizlemeler bu değerleri anında görür.
 */
export function setSharePreview(okulAdi: string, fullTitle: string): void {
  if (typeof document === 'undefined') return;
  const title = fullTitle || okulAdi || 'Öğretmen Nöbet Çizelgesi';
  document.title = title;
  const setMeta = (selector: string, attr: string, value: string) => {
    const el = document.querySelector(selector);
    if (el) el.setAttribute(attr, value);
  };
  setMeta('meta[property="og:title"]', 'content', title);
  setMeta('meta[property="og:description"]', 'content', title);
  setMeta('meta[property="og:site_name"]', 'content', okulAdi || 'Öğretmen Nöbet Çizelgesi');
  setMeta('meta[name="twitter:title"]', 'content', title);
  setMeta('meta[name="twitter:description"]', 'content', title);
  setMeta('meta[name="description"]', 'content', title);
}

/**
 * KISA PAYLAŞIM BAĞLANTISI
 * ------------------------
 * Bağlantı `/p/{planId}/{kisaKod}` biçimindedir:
 *  - `kisaKod` = base64url("{Okul Adı}|{YIL}|{Ay No}") → yalnızca A-Z, a-z, 0-9, - , _
 *    karakterleri içerir. Böylece `%C4%B1`, `+`, boşluk gibi kaçış dizileri OLUŞMAZ ve
 *    mesajlaşma uygulamaları bağlantıyı bozmaz/kısaltmaz.
 *  - Sunucu fonksiyonu bu kodu çözüp önizleme başlığını üretir.
 * Örnek: https://nobetpro-ai.vercel.app/p/mtzrlzfc9pdf9/WmV5bmVwIEthbWlsIMSwbGtva3VsdXwyMDI2fDk
 */
function encodeShareCode(okulAdi: string, startDate: string): string {
  const dt = startDate ? new Date(startDate + 'T00:00:00') : new Date(NaN);
  const year = isNaN(dt.getTime()) ? '' : String(dt.getFullYear());
  const monthNo = isNaN(dt.getTime()) ? '' : String(dt.getMonth() + 1);
  const raw = `${(okulAdi || '').trim()}|${year}|${monthNo}`;
  try {
    const bytes = new TextEncoder().encode(raw);
    let bin = '';
    bytes.forEach((b) => {
      bin += String.fromCharCode(b);
    });
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  } catch {
    return '';
  }
}

/**
 * KISA PAYLAŞIM YOLU (kök-göreli): `/p/{planId}` (+ kişisel bağlantıda `?t={teacherId}`).
 *
 * Öğretmen bağlantısı bu kadar kısa olmalıdır; okul adı ve çizelge başlığı URL'de
 * TAŞINMAZ. Önizleme başlığını sunucu fonksiyonu (`api/share.js`) çizelgenin paylaşım
 * deposundaki kaydından üretir.
 */
/**
 * PAYLAŞIM KÖK ADRESİ
 * -------------------
 * Paylaşım bağlantıları HER CİHAZDA açılmalıdır. Bu yüzden bağlantı, uygulamanın
 * o an açık olduğu adresten DEĞİL, herkese açık CANLI adresten üretilir.
 *
 * Neden: uygulama yerel geliştirme adresinde (localhost / 192.168.x.x) veya geçici
 * bir Vercel önizleme adresinde açıkken kopyalanan bağlantı, öğretmenin telefonunda
 * "ulaşılamıyor" hatası veriyordu.
 */
export const CANONICAL_SHARE_ORIGIN = 'https://nobetpro-ai.vercel.app';

/** Paylaşım bağlantılarında kullanılacak herkese açık kök adres. */
export function shareOrigin(): string {
  if (typeof window === 'undefined') return CANONICAL_SHARE_ORIGIN;
  const { protocol, hostname, origin } = window.location;
  const h = (hostname || '').toLowerCase();
  const isLocal =
    !h || h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '[::1]' || h === '::1';
  const isIp = /^(\d{1,3}\.){3}\d{1,3}$/.test(h);
  const isPreviewAlias = h.endsWith('.vercel.app') && h !== 'nobetpro-ai.vercel.app';
  // Yerel, ağ içi IP ve geçici önizleme adreslerinde canlı adres kullanılır.
  if (isLocal || isIp || isPreviewAlias || protocol !== 'https:') return CANONICAL_SHARE_ORIGIN;
  return origin;
}

export function buildSharePath(planId: string, teacherId?: string): string {
  const base = `/p/${encodeURIComponent(planId)}`;
  return teacherId ? `${base}?t=${encodeURIComponent(teacherId)}` : base;
}

/** Tam kısa paylaşım bağlantısı. */
export function getShareUrl(planId: string, teacherId?: string): string {
  return `${shareOrigin()}${buildSharePath(planId, teacherId)}`;
}

/** Kısa (ve URL-güvenli) öğretmen paylaşım bağlantısını üretir. */
export function getShortShareUrl(
  planId: string,
  okulAdi: string,
  startDate: string,
  teacherId?: string
): string {
  const origin = `${shareOrigin()}/`;
  const code = encodeShareCode(okulAdi, startDate);
  const base = code ? `${origin}p/${planId}/${code}` : `${origin}p/${planId}`;
  return teacherId ? `${base}?t=${encodeURIComponent(teacherId)}` : base;
}

/**
 * ÖĞRETMEN PAYLAŞIM METNİ
 * ----------------------
 * WhatsApp'ta linkin ÜSTÜNDE başlık görünsün diye hazır mesaj üretir:
 *
 *   📋 Örnek İlkokulu - 2026 Eylül Öğretmen Nöbet Çizelgesi
 *   https://nobetpro-ai.vercel.app/paylas?...
 *
 * Başlık KESİN KURAL ile üretilir: "{Okul} - {YIL} {Ay} Öğretmen Nöbet Çizelgesi".
 */
export function buildShareMessage(fullTitle: string, url: string): string {
  const lines: string[] = [];
  if (fullTitle) lines.push(`📋 ${fullTitle}`);
  lines.push(url);
  return lines.join('\n');
}

/** Paylaşım mesajını (başlık + link) panoya kopyalar. */
export function copyShareMessage(fullTitle: string, url: string): string {
  const message = buildShareMessage(fullTitle, url);
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    navigator.clipboard.writeText(message);
  }
  return message;
}

/**
 * Öğretmenlerin doğrudan nöbet çizelgesini (resmi raporu) sade görünümde
 * izleyebilecekleri kısa paylaşım linkini üretir ve kopyalar.
 *
 * NOT: Bağlantı **sorgu parametresi** (`?cizelge=...`) ile üretilir; böylece mesajlaşma
 * uygulamalarının sunucu tarafı önizleme botu bu bilgiyi görebilir (hash `#` sunucuya
 * gönderilmez). Öğretmen bağlantısı web uygulamasında yine sorunsuz açılır.
 */
export function getShareablePlanUrl(planId?: string, teacherId?: string): string {
  const origin = `${shareOrigin()}/`;
  if (!planId) return origin;
  const params = new URLSearchParams({ cizelge: planId });
  if (teacherId) params.set('t', teacherId);
  // `/paylas` yolu sunucu tarafı önizleme fonksiyonuna gider (WhatsApp kartı okul + başlık
  // gösterir); fonksiyon tarayıcıyı uygulamaya yönlendirir.
  return `${origin}paylas?${params.toString()}`;
}

/** Okul adı ve çizelge başlığını da ekleyerek paylaşım linkini üretir. */
export function getShareablePlanUrlWithTitle(
  planId: string,
  okulAdi: string,
  startDate: string,
  teacherId?: string
): string {
  const base = getShareablePlanUrl(planId, teacherId);
  const params = new URLSearchParams();
  if (okulAdi) params.set('okul', okulAdi);
  const baslik = shareHeadingForPlan(startDate);
  if (baslik) params.set('baslik', baslik);
  const extra = params.toString();
  return extra ? `${base}&${extra}` : base;
}

export function copyShareableLink(planId?: string, teacherId?: string): string {
  const url = getShareablePlanUrl(planId, teacherId);
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    navigator.clipboard.writeText(url);
  }
  return url;
}



/** 
 * Okul adından kalıcı, temiz ve Türkçe karakterlerden arındırılmış bir paylaşım ID'si üretir.
 * Örn: "Örnek İlkokulu" -> "zeynep-kamil-ilkokulu-nobet"
 * Google Client ID gibi karışık karakterlerin URL'ye sızmasını engeller.
 */
export function generatePermanentShareId(okulAdi: string): string {
  const clean = (okulAdi || 'okul').toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's')
    .replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .replace(/[^a-z0-9]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return `${clean || 'okul'}-nobet`;
}

/**
 * Sistemdeki tüm çizelgeler arasından EN GÜNCEL HESAPLANAN aktif planı bulur.
 * Kullanıcı geçmiş bir planı incelemiş olsa dahi, ana ekran ve raporlar her zaman
 * en son hesaplanan aktif döneme odaklanmalıdır.
 */
export function getActiveCalculatedPlan(
  currentPlan: DutyPlan | null,
  savedPlans: DutyPlan[] = []
): DutyPlan | null {
  const all: DutyPlan[] = [];
  if (currentPlan) all.push(currentPlan);
  savedPlans.forEach((p) => {
    if (p && p.id && !all.some((x) => x.id === p.id)) all.push(p);
  });
  if (all.length === 0) return null;
  return [...all].sort((a, b) => {
    const dDiff = (b.startDate || '').localeCompare(a.startDate || '');
    if (dDiff !== 0) return dDiff;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  })[0];
}
