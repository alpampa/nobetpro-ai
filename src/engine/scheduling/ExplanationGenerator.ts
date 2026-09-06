import { Teacher, DutyArea } from '../../types';

export class ExplanationGenerator {
  static generate(
    teacher: Teacher,
    area: DutyArea,
    dateStr: string,
    dayName: string,
    reasons: string[],
    weeklyCountBefore: number,
    periodCountBefore: number
  ): string {
    const parts: string[] = [];

    parts.push(`${dayName} günü için müsaitliği tamdı.`);

    if (weeklyCountBefore === 0) {
      parts.push('Bu hafta henüz nöbet görevi bulunmuyordu.');
    } else {
      parts.push(`Haftalık nöbet kotası (${teacher.weeklyLimit}) dahilindeydi.`);
    }

    if (area.difficultyWeight >= 4) {
      parts.push(`Yüksek zorluk seviyeli (${area.difficultyWeight}/5) ${area.name} alanında adil rotasyon sağlandı.`);
    } else {
      parts.push(`${area.name} alanı görevine atandı.`);
    }

    if (reasons && reasons.length > 0) {
      parts.push(reasons.slice(0, 2).join(', ') + '.');
    }

    parts.push(`Toplam dönemlik yükü (${periodCountBefore} nöbet) diğer uygun adaylar arasında dengeliydi.`);

    return parts.join(' ');
  }
}
