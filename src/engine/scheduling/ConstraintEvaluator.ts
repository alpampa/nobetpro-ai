import { Teacher, DutyArea, HardConstraints, SoftConstraints } from '../../types';

export interface EvaluatorContext {
  dateStr: string;
  dayOfWeek: number; // 0: Paz, 1: Pzt, ..., 5: Cum, 6: Cmt
  area: DutyArea;
  hardRules: HardConstraints;
  softRules: SoftConstraints;
  lastDutyDateTracker: Record<string, string>; // teacherId -> YYYY-MM-DD
  assignedTodayTracker: Record<string, string[]>; // dateStr -> teacherId[]
  weeklyDutyTracker: Record<string, number>; // "weekNum_teacherId" -> count
  periodDutyTracker: Record<string, number>; // teacherId -> count in this plan
  periodDifficultyTracker: Record<string, number>; // teacherId -> total difficulty in this plan
  teacherAreaHistory: Record<string, Record<string, number>>; // teacherId -> areaId -> count
  teacherDayHistory: Record<string, Record<number, number>>; // teacherId -> dayOfWeek -> count
}

export interface HardCheckResult {
  allowed: boolean;
  reason?: string;
}

export class ConstraintEvaluator {
  static checkHardConstraints(teacher: Teacher, ctx: EvaluatorContext): HardCheckResult {
    // 1. Öğretmen aktif mi?
    if (!teacher.active) {
      return { allowed: false, reason: 'Öğretmen pasif durumda.' };
    }

    // 2. Rol uyuşumu: Müdür Yardımcısı vs Öğretmen
    const isMdArea = ctx.area.block === 'İdare' || ctx.area.name.toLowerCase().includes('müdür yardımcısı');
    if (isMdArea && teacher.role !== 'Müdür Yardımcısı') {
      return { allowed: false, reason: 'Bu alan sadece Müdür Yardımcısı için ayrılmıştır.' };
    }
    if (!isMdArea && teacher.role === 'Müdür Yardımcısı') {
      return { allowed: false, reason: 'Müdür Yardımcıları öğretmen nöbet alanlarına doğrudan atanamaz.' };
    }

    // 2.1. Anaokulu / Okul Öncesi Kendi İçinde Nöbet İzolasyonu
    const isAnaokuluArea =
      ctx.area.block === 'Okul Öncesi' ||
      ctx.area.block === 'Anaokulu' ||
      ctx.area.name.toLowerCase().includes('anasınıfı') ||
      ctx.area.name.toLowerCase().includes('okul öncesi') ||
      ctx.area.name.toLowerCase().includes('anaokulu');

    const isAnaokuluTeacher =
      teacher.fixedBlock === 'Okul Öncesi' ||
      teacher.fixedBlock === 'Anaokulu' ||
      teacher.branch.toLowerCase().includes('anasınıfı') ||
      teacher.branch.toLowerCase().includes('okul öncesi') ||
      teacher.branch.toLowerCase().includes('anaokulu');

    if (isAnaokuluArea && !isAnaokuluTeacher) {
      return { allowed: false, reason: 'Anaokulu / Anasınıfı alanlarına sadece Okul Öncesi öğretmenleri atanabilir.' };
    }
    if (!isAnaokuluArea && isAnaokuluTeacher) {
      return { allowed: false, reason: 'Okul Öncesi öğretmenleri genel ilkokul/ortaokul nöbet alanlarına atanmaz (kendi alanlarında nöbet tutar).' };
    }

    // 2.2. Özel Eğitim Kendi İçinde Nöbet İzolasyonu
    const isOzelEgitimArea =
      ctx.area.block === 'Özel Eğitim' ||
      ctx.area.name.toLowerCase().includes('özel eğitim');

    const isOzelEgitimTeacher =
      teacher.fixedBlock === 'Özel Eğitim' ||
      teacher.branch.toLowerCase().includes('özel eğitim');

    if (isOzelEgitimArea && !isOzelEgitimTeacher) {
      return { allowed: false, reason: 'Özel Eğitim alanlarına sadece Özel Eğitim öğretmenleri atanabilir.' };
    }
    if (!isOzelEgitimArea && isOzelEgitimTeacher) {
      return { allowed: false, reason: 'Özel Eğitim öğretmenleri genel nöbet alanlarına atanmaz (kendi sınıflarında nöbet tutar).' };
    }

    // 3. Muafiyet kontrolü
    if (ctx.hardRules.preventOnExempt) {
      const activeExemption = teacher.exemptions?.find((e) => e.active);
      if (activeExemption) {
        return { allowed: false, reason: `Muafiyet (${activeExemption.type}): ${activeExemption.notes || ''}` };
      }
    }

    // 4. İzin / Rapor kontrolü
    if (ctx.hardRules.preventOnLeave) {
      const leave = teacher.leaves?.find(
        (l) => ctx.dateStr >= l.startDate && ctx.dateStr <= l.endDate
      );
      if (leave) {
        return { allowed: false, reason: `${leave.type} (${leave.reason})` };
      }
    }

    // 5. Gün uygunluğu (Haftalık kapalı günler)
    if (ctx.hardRules.preventOnUnavailableDays) {
      const dayAvail = teacher.availability?.[ctx.dayOfWeek];
      if (dayAvail === 'unavailable') {
        return { allowed: false, reason: 'Öğretmenin bu gün için müsaitliği kapalıdır.' };
      }
    }

    // 6. Aynı gün içinde birden fazla nöbet engelleme
    const assignedToday = ctx.assignedTodayTracker[ctx.dateStr] || [];
    if (assignedToday.includes(teacher.id)) {
      return { allowed: false, reason: 'Öğretmen aynı gün başka bir alanda zaten görevli.' };
    }

    // 7. Sabit Blok / Konum uyumu
    if (ctx.hardRules.enforceFixedBlockOnly && teacher.fixedBlock) {
      if (teacher.fixedBlock !== ctx.area.block) {
        return {
          allowed: false,
          reason: `Öğretmen sabit bloğu (${teacher.fixedBlock}) ile alan bloğu (${ctx.area.block}) uyuşmuyor.`,
        };
      }
    }

    // 8. Ardışık gün kuralı (En az dinlenme günü)
    if (ctx.hardRules.preventConsecutiveDays && ctx.lastDutyDateTracker[teacher.id]) {
      const lastDate = new Date(ctx.lastDutyDateTracker[teacher.id] + 'T00:00:00');
      const currDate = new Date(ctx.dateStr + 'T00:00:00');
      const diffDays = Math.round((currDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays > 0 && diffDays <= ctx.hardRules.minDaysBetweenDuties) {
        return {
          allowed: false,
          reason: `Ardışık gün kuralı: Son nöbetinden bu yana en az ${ctx.hardRules.minDaysBetweenDuties + 1} gün geçmeli (Fark: ${diffDays} gün).`,
        };
      }
    }

    return { allowed: true };
  }

  /**
   * Soft constraint skorunu hesaplar (Daha yüksek puan = Göreve daha uygun öğretmen)
   */
  static evaluateSuitabilityScore(teacher: Teacher, ctx: EvaluatorContext, weekNum: number): {
    score: number;
    reasons: string[];
  } {
    let score = 100;
    const reasons: string[] = [];

    // 1. Haftalık Nöbet Yükü Cezası (Haftalık limiti aşmamak en büyük öncelik)
    const currentWeekCount = ctx.weeklyDutyTracker[`${weekNum}_${teacher.id}`] || 0;
    if (currentWeekCount >= teacher.weeklyLimit) {
      score -= 50 * (currentWeekCount - teacher.weeklyLimit + 1);
    } else {
      score += 25; // Henüz haftalık nöbeti yoksa ödüllendir
      reasons.push('Bu hafta henüz nöbet görevi bulunmuyor');
    }

    // 2. Dönemlik Toplam Nöbet Dengesi
    const periodCount = ctx.periodDutyTracker[teacher.id] || 0;
    score -= periodCount * (ctx.softRules.balanceTotalDutiesWeight || 5) * 2;

    // 3. Toplam Zorluk Puanı Dengesi
    const periodDifficulty = ctx.periodDifficultyTracker[teacher.id] || 0;
    score -= periodDifficulty * (ctx.softRules.balanceDifficultyWeight || 5);

    // 4. Alan Rotasyonu (Aynı alana üst üste atanmama)
    const timesAtThisArea = ctx.teacherAreaHistory[teacher.id]?.[ctx.area.id] || 0;
    if (timesAtThisArea > 0) {
      score -= timesAtThisArea * (ctx.softRules.balanceAreaRotationWeight || 5) * 3;
    } else {
      score += 15;
      reasons.push(`${ctx.area.name} alanında bu dönem henüz nöbet tutmamış`);
    }

    // 5. Gün Dağılımı (Cuma & Pazartesi adaleti)
    if (ctx.dayOfWeek === 5) {
      // Cuma günü
      const fridayDuties = ctx.teacherDayHistory[teacher.id]?.[5] || 0;
      score -= fridayDuties * (ctx.softRules.balanceFridayFairnessWeight || 8) * 4;
      if (fridayDuties === 0) {
        reasons.push('Cuma nöbet yükü bulunmuyor');
      }
    } else if (ctx.dayOfWeek === 1) {
      // Pazartesi günü
      const mondayDuties = ctx.teacherDayHistory[teacher.id]?.[1] || 0;
      score -= mondayDuties * (ctx.softRules.balanceMondayFairnessWeight || 6) * 3;
    }

    // 6. Dinlenme süresi (Son nöbetinden bu yana geçen gün)
    if (ctx.lastDutyDateTracker[teacher.id]) {
      const lastDate = new Date(ctx.lastDutyDateTracker[teacher.id] + 'T00:00:00');
      const currDate = new Date(ctx.dateStr + 'T00:00:00');
      const diffDays = Math.round((currDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays >= 7) {
        score += 10;
        reasons.push(`${diffDays} gündür nöbet tutmadı (Dinlenmiş)`);
      }
    } else {
      score += 15;
      reasons.push('Daha önce hiç nöbet tutmadı');
    }

    // 7. Kısıtlı gün cezası (Restricted)
    if (teacher.availability?.[ctx.dayOfWeek] === 'restricted') {
      score -= 30;
    }

    return { score, reasons };
  }
}
