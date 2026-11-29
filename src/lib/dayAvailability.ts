import type { DayAvailability, Teacher } from '../types';

/**
 * GÜN MÜSAAİTLİK KAPISI (KESİN KURAL)
 * -----------------------------------
 * Teacher.availability: 0=Pazar ... 6=Cumartesi
 *   'available'   → nöbet yazılabilir
 *   'restricted'  → SADECE o haftaki İKİNCİ nöbet için kullanılabilir
 *                   (tek nöbeti olan öğretmen asla kısıtlı güne yazılmaz)
 *   'unavailable' → asla kullanılamaz
 *
 * Bilgi notu: key hiç tanımlı değilse 'available' kabul edilir (eski kayıtlarda
 * availability alanı eksik olabiliyor).
 */
export function dayAvailabilityOf(t: Teacher | undefined, dow: number): DayAvailability {
  if (!t) return 'available';
  const v = t.availability?.[dow];
  return v === 'unavailable' || v === 'restricted' ? v : 'available';
}

/**
 * Bu gün, öğretmenin bu haftaki `isFirstDutyOfWeek` nöbeti olarak kullanılabilir mi?
 * Kısıtlı gün yalnızca ikinci nöbete açıktır.
 */
export function canUseDayForDuty(t: Teacher, dow: number, isFirstDutyOfWeek: boolean): boolean {
  const state = dayAvailabilityOf(t, dow);
  if (state === 'unavailable') return false;
  if (state === 'restricted' && isFirstDutyOfWeek) return false;
  return true;
}

/**
 * Öğretmenin müsaitliğine göre aynı hafta İKİ nöbet tutması mümkün mü?
 * Kurallar: en az 1 gün boşluk, Pzt+Cuma yasağı (monFriOk ise serbest) ve
 * nöbetlerden EN AZ BİRİ tam müsaid günde olmalı (iki kısıtlı gün yasak).
 */
export function canTakeDoubleByAvailability(t: Teacher, monFriOk: boolean): boolean {
  const days = [1, 2, 3, 4, 5].filter((d) => dayAvailabilityOf(t, d) !== 'unavailable');
  for (let i = 0; i < days.length; i += 1) {
    for (let j = i + 1; j < days.length; j += 1) {
      const a = days[i];
      const b = days[j];
      if (b - a < 2) continue;
      if (a === 1 && b === 5 && !monFriOk) continue;
      if (dayAvailabilityOf(t, a) === 'restricted' && dayAvailabilityOf(t, b) === 'restricted') continue;
      return true;
    }
  }
  return false;
}

