import type { DutyArea, DutyAssignment, DutyPlan, Teacher } from '../../types';
import { dayAvailabilityOf } from '../../lib/dayAvailability';
import { isExemptOnDay } from '../../lib/exemption';
import { getIsoWeekKey, teacherBlock } from '../../lib/utils';

export interface SubstituteCandidate {
  teacher: Teacher;
  /** Düşük puan = daha uygun yedek */
  penaltyScore: number;
  weekDutyCount: number;
  periodDutyCount: number;
  reasons: string[];
  isIdeal: boolean;
}

const areaBlockOf = (area?: DutyArea): string => {
  const b = area?.block || 'İlkokul';
  return b === 'Anaokulu' ? 'Okul Öncesi' : b;
};

/**
 * Belirli bir nöbet ataması (ör. bugün raporlu/izinli olan öğretmen) için
 * aynı birimden en uygun yedek öğretmen adaylarını sıralar.
 */
export function findSubstituteCandidates(
  target: DutyAssignment,
  plan: DutyPlan,
  teachers: Teacher[],
  areas: DutyArea[]
): SubstituteCandidate[] {
  const area = areas.find((a) => a.id === target.areaId);
  const targetBlock = area ? areaBlockOf(area) : target.areaBlock || 'İlkokul';
  const targetWeek = getIsoWeekKey(target.date);
  const targetMs = new Date(target.date + 'T00:00:00').getTime();

  const assignments = plan.assignments || [];
  const candidates: SubstituteCandidate[] = [];

  for (const t of teachers) {
    if (!t.active) continue;
    if (t.id === target.teacherId) continue;

    if (targetBlock === 'İdare') {
      if (t.role !== 'Müdür Yardımcısı') continue;
    } else {
      if (t.role === 'Müdür Yardımcısı') continue;
      if (!area?.isShared && teacherBlock(t) !== targetBlock) continue;
    }

    // İzinli, muaf veya o gün kesin kapalı olanlar elenir
    if (t.leaves?.some((l) => target.date >= l.startDate && target.date <= l.endDate)) continue;
    if (isExemptOnDay(t, target.dayOfWeek).exempt) continue;
    if (t.availability?.[target.dayOfWeek] === 'unavailable') continue;

    // Aynı gün zaten nöbeti olan elenir
    const tDuties = assignments.filter((a) => a.teacherId === t.id);
    if (tDuties.some((a) => a.date === target.date)) continue;

    const weekDuties = tDuties.filter((a) => getIsoWeekKey(a.date) === targetWeek);
    const weekDutyCount = weekDuties.length;
    const periodDutyCount = tDuties.length;

    let penaltyScore = periodDutyCount * 10 + weekDutyCount * 35;
    const reasons: string[] = [];

    // Kısıtlı gün kontrolü
    const avail = dayAvailabilityOf(t, target.dayOfWeek);
    if (avail === 'restricted') {
      penaltyScore += weekDutyCount === 0 ? 120 : 25;
      reasons.push(weekDutyCount === 0 ? 'Kısıtlı gün (tek nöbet)' : 'Kısıtlı gün');
    } else {
      reasons.push('Tam müsait');
    }

    // Ardışık gün kontrolü
    const hasAdjacent = tDuties.some((a) => {
      const diffDays = Math.abs(
        Math.round((new Date(a.date + 'T00:00:00').getTime() - targetMs) / 86400000)
      );
      return diffDays === 1;
    });
    if (hasAdjacent) {
      penaltyScore += 90;
      reasons.push('Ardışık gün');
    }

    // Aynı hafta Pazartesi + Cuma kontrolü
    const hasMonFri = weekDuties.some(
      (a) =>
        Math.min(a.dayOfWeek, target.dayOfWeek) === 1 &&
        Math.max(a.dayOfWeek, target.dayOfWeek) === 5
    );
    if (hasMonFri) {
      penaltyScore += 150;
      reasons.push('Pzt+Cuma çakışması');
    }

    // Aynı alanda tekrar kontrolü
    const sameAreaThisWeek = weekDuties.some((a) => a.areaId === target.areaId);
    if (sameAreaThisWeek) {
      penaltyScore += 40;
      reasons.push('Haftada aynı alan');
    }

    if (weekDutyCount === 0) {
      reasons.push('Bu hafta nöbeti yok');
    } else {
      reasons.push(`Bu hafta ${weekDutyCount}. nöbet`);
    }

    const isIdeal =
      avail === 'available' && !hasAdjacent && !hasMonFri && !sameAreaThisWeek && weekDutyCount <= 1;

    candidates.push({
      teacher: t,
      penaltyScore,
      weekDutyCount,
      periodDutyCount,
      reasons,
      isIdeal,
    });
  }

  return candidates.sort(
    (a, b) =>
      a.penaltyScore - b.penaltyScore ||
      a.periodDutyCount - b.periodDutyCount ||
      a.teacher.name.localeCompare(b.teacher.name, 'tr')
  );
}
