/**
 * ÖĞRETMEN GÖRÜNÜMÜ YARDIMCILARI (Günlük / Haftalık / Aylık / Benim)
 * ------------------------------------------------------------------
 * Öğretmen ekranındaki görünüm modları AYNI atama kümesini farklı düzenlerde gösterir.
 * Buradaki saf (DOM'suz) fonksiyonlar hem görünümleri besler hem de "görünüm seçici veriyi
 * değiştirmez" kuralının testle doğrulanmasını sağlar (bkz. G13).
 */

import type { DutyAssignment, Teacher } from '../types';
import { sortTeachersForReport, getWeekNumber } from './utils';

/**
 * Alan adından KISA etiket üretir (ay takvimi hücresi gibi dar yerler için).
 * Tam ad her zaman `title` özniteliğinde ve resmî A4 çizelgede korunur.
 */
export function shortAreaLabel(name: string): string {
  const n = (name || '').replace(/\s+/g, ' ').trim();
  if (!n) return 'Alan';
  const low = n.toLocaleLowerCase('tr-TR');
  if (low.includes('bahçe') || low.includes('bahce')) return 'Bahçe';
  if (low.includes('kat') || low.includes('koridor') || low.includes('lavabo')) return 'Kat';
  if (low.includes('anasınıfı') || low.includes('anasinifi') || low.includes('okul öncesi'))
    return 'Anasınıfı';
  if (low.includes('özel eğitim') || low.includes('ozel egitim')) return 'Özel Eğitim';
  const words = n.split(' ');
  return words.length > 2 ? `${words.slice(0, 2).join(' ')}…` : n;
}

/** Gün + alan eşleşmesiyle atamayı bulur (tüm görünümler bu tek kaynağı kullanır). */
export function findAssignment(
  assignments: DutyAssignment[],
  date: string,
  areaId: string
): DutyAssignment | undefined {
  return assignments.find((a) => a.date === date && a.areaId === areaId);
}

/**
 * Bir haftada AYNI öğretmene yazılmış ikinci (çift) nöbeti olan öğretmenlerin kimlikleri.
 * Rozetler bu kümeye göre konur; hafta içi sayım (yük) esastır.
 */
export function doubleDutyTeacherIds(
  assignments: DutyAssignment[],
  weekDates: string[]
): Set<string> {
  const weekSet = new Set(weekDates);
  const counts: Record<string, number> = {};
  assignments.forEach((a) => {
    if (a.teacherId && weekSet.has(a.date)) {
      counts[a.teacherId] = (counts[a.teacherId] || 0) + 1;
    }
  });
  return new Set(Object.keys(counts).filter((id) => counts[id] > 1));
}

export interface TeacherDutyItem {
  date: string;
  areaId: string;
  areaName: string;
  areaBlock: string;
  /** Aynı hafta içindeki ikinci (çift) nöbet mi? */
  isDouble: boolean;
}

export interface TeacherDutySummaryRow {
  teacher: Teacher;
  duties: TeacherDutyItem[];
}

/**
 * Öğretmen bazlı aylık nöbet listesi ("kim ne zaman nöbetçi").
 * Sıralama rapor kuralıyla AYNIDIR (`sortTeachersForReport`).
 */
export function teacherDutySummary(
  teachers: Teacher[],
  assignments: DutyAssignment[]
): TeacherDutySummaryRow[] {
  return sortTeachersForReport(teachers.filter((t) => t.active)).map((teacher) => {
    const own = assignments
      .filter((a) => a.teacherId === teacher.id)
      .sort((a, b) => a.date.localeCompare(b.date));

    const seenWeeks = new Set<number>();
    const duties: TeacherDutyItem[] = own.map((a) => {
      const week = getWeekNumber(new Date(a.date + 'T00:00:00'));
      const isDouble = seenWeeks.has(week);
      seenWeeks.add(week);
      return {
        date: a.date,
        areaId: a.areaId,
        areaName: a.areaName,
        areaBlock: a.areaBlock,
        isDouble,
      };
    });

    return { teacher, duties };
  });
}

/** Görünümlerin aynı atama kümesini gösterdiğini doğrulamak için kimlik kümesi. */
export function assignmentIdSet(assignments: DutyAssignment[]): Set<string> {
  return new Set(assignments.map((a) => a.id));
}

/**
 * Ay takvimi ızgarası için hücre listesi (Pazartesi → Cuma, haftada TAM 5 hücre).
 * Hafta başı/sonu boşlukları `null` olur; ızgara 5 sütun olarak döşenir. Böylece
 * bir haftanın pazartesisi tatil olsa bile sütunlar KAYMAZ.
 * Hafta sonu tarihleri (plan hafta sonu içeriyorsa) ızgarada gösterilmez; öğretmen
 * bazlı liste ve resmî A4 çizelgede yer alır.
 */
export function monthCalendarCells(dates: string[]): (string | null)[] {
  const weeks = new Map<string, (string | null)[]>();

  Array.from(new Set(dates))
    .sort()
    .forEach((dStr) => {
      const dt = new Date(dStr + 'T00:00:00');
      const dow = dt.getDay(); // 0: Pazar … 6: Cumartesi
      if (dow < 1 || dow > 5) return; // hafta sonu ızgarada gösterilmez

      const d = new Date(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()));
      const dayNum = d.getUTCDay() || 7;
      d.setUTCDate(d.getUTCDate() + 4 - dayNum); // ISO haftanın perşembesi
      const key = `${d.getUTCFullYear()}-${String(getWeekNumber(dt)).padStart(2, '0')}`;

      if (!weeks.has(key)) weeks.set(key, [null, null, null, null, null]);
      weeks.get(key)![dow - 1] = dStr;
    });

  const cells: (string | null)[] = [];
  Array.from(weeks.keys())
    .sort()
    .forEach((key) => weeks.get(key)!.forEach((c) => cells.push(c)));
  return cells;
}
