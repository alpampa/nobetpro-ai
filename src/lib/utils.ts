import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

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
    const selected = selectWeeklyVicePrincipal(activeVPs);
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
    if (!dataUrl || !dataUrl.startsWith('data:image')) {
      resolve(dataUrl);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0);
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

/**
 * Öğretmenlerin doğrudan nöbet çizelgesini (resmi raporu) sade görünümde
 * izleyebilecekleri kısa paylaşım linkini üretir ve kopyalar.
 */
export function getShareablePlanUrl(planId?: string): string {
  const origin = window.location.origin + window.location.pathname;
  return planId ? `${origin}#cizelge=${planId}` : origin;
}

export function copyShareableLink(planId?: string): string {
  const url = getShareablePlanUrl(planId);
  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    navigator.clipboard.writeText(url);
  }
  return url;
}


