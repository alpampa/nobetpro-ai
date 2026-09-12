import { Teacher } from '../types';

/**
 * Muafiyet kapsamı yardımcıları.
 *
 * MEB uygulamasında bazı muafiyetler TAM hafta (örn. sağlık raporu) bazıları ise
 * KISMİ (örn. süt izni yalnızca belirli günler) olabilir. `TeacherExemption.appliesToDays`
 * tanımlıysa muafiyet yalnızca o günlerde geçerlidir; tanımsız/boş ise tam hafta muafiyettir.
 */

export interface ExemptionCheck {
  exempt: boolean;
  reason?: string;
}

const DAY_NAMES_TR = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

/** Tam hafta (gün kısıtı olmayan) aktif muafiyet var mı? */
export function hasFullWeekExemption(teacher: Teacher): ExemptionCheck {
  const active = teacher.exemptions?.filter((e) => e.active) ?? [];
  const full = active.find((e) => !e.appliesToDays || e.appliesToDays.length === 0);
  if (full) {
    return { exempt: true, reason: `${full.type}${full.notes ? ` — ${full.notes}` : ''}` };
  }
  return { exempt: false };
}

/** Belirtilen gün için muafiyet (tam hafta veya o güne özel kısmi muafiyet). */
export function isExemptOnDay(teacher: Teacher, dayOfWeek: number): ExemptionCheck {
  const full = hasFullWeekExemption(teacher);
  if (full.exempt) return full;

  const active = teacher.exemptions?.filter((e) => e.active) ?? [];
  const dayHit = active.find((e) => e.appliesToDays?.includes(dayOfWeek));
  if (dayHit) {
    return {
      exempt: true,
      reason: `${dayHit.type} (yalnızca ${DAY_NAMES_TR[dayOfWeek] ?? 'belirli günler'})${dayHit.notes ? ` — ${dayHit.notes}` : ''}`,
    };
  }
  return { exempt: false };
}

/** YYYY-MM-DD tarih string'inden yerel gün numarası (UTC kayması olmadan). */
export function dayOfWeekOf(dateStr: string): number {
  return new Date(dateStr + 'T00:00:00').getDay();
}
