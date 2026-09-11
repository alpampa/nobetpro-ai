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
  weeklyTeacherAreaTracker?: Record<string, string[]>; // "weekNum_teacherId" -> areaId[]
  periodDutyTracker: Record<string, number>; // teacherId -> count in this plan
  periodDifficultyTracker: Record<string, number>; // teacherId -> total difficulty in this plan
  periodDoubleDutyTracker?: Record<string, number>; // teacherId -> total double duties in this plan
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

    const isSpecialBlockAreaOrTeacher = isAnaokuluArea || isAnaokuluTeacher || isOzelEgitimArea || isOzelEgitimTeacher;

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

    // 6.1. Aynı HAFTA içinde aynı nöbet alanına 2. kez verilmesini engelleme (Çift Nöbet Alan Rotasyonu)
    // DİKKAT: Anaokulu ve Özel Eğitim alanlarında tek nöbet yeri olduğundan bu kural bu bloklar için uygulanmaz.
    if (ctx.weeklyTeacherAreaTracker && !isSpecialBlockAreaOrTeacher) {
      const currentWeekKey = Object.keys(ctx.weeklyTeacherAreaTracker).find((k) => k.endsWith(`_${teacher.id}`));
      if (currentWeekKey && ctx.weeklyTeacherAreaTracker[currentWeekKey]?.includes(ctx.area.id)) {
        return {
          allowed: false,
          reason: `Aynı hafta içinde aynı alanda ('${ctx.area.name}') ikinci kez görev verilemez. Her seferinde farklı bir nöbet alanına yazılmalıdır.`,
        };
      }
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
    // DİKKAT: Anaokulu ve Özel Eğitim öğretmenleri öğretmen sayısı azlığından zorunlu ardışık gün nöbeti tutarlar.
    if (ctx.hardRules.preventConsecutiveDays && ctx.lastDutyDateTracker[teacher.id] && !isSpecialBlockAreaOrTeacher) {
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

    const isSpecialBlockTeacher =
      teacher.fixedBlock === 'Okul Öncesi' ||
      teacher.fixedBlock === 'Anaokulu' ||
      teacher.fixedBlock === 'Özel Eğitim' ||
      teacher.branch.toLowerCase().includes('anasınıfı') ||
      teacher.branch.toLowerCase().includes('okul öncesi') ||
      teacher.branch.toLowerCase().includes('anaokulu') ||
      teacher.branch.toLowerCase().includes('özel eğitim');

    // 1. Haftalık Nöbet Yükü Cezası & Dönüşümlü Çift Nöbet Adaleti
    const currentWeekCount = ctx.weeklyDutyTracker[`${weekNum}_${teacher.id}`] || 0;
    if (!isSpecialBlockTeacher) {
      if (currentWeekCount >= teacher.weeklyLimit) {
        // Bu öğretmen bu hafta 2. nöbetini (Çift Nöbet) alacak demektir.
        // 1.1. Dönemlik Çift Nöbet Sayısı Dengesi (Tüm öğretmenler 1 kez çift nöbet tutmadan kimse 2. kez çift nöbet tutamaz)
        const doubleDutyCount = ctx.periodDoubleDutyTracker?.[teacher.id] || 0;
        score -= doubleDutyCount * 1000; // Çift nöbet tutmuş olanlara devasa ceza verilerek tutmayanlara sıra verilmesi garanti edilir.

        // 1.2. Çift Nöbet Gün Aralığı Dengesi (Pazartesi nöbet tutan 2. nöbetini Perşembe/Cuma tutmalıdır, dinlenme süresi verilir)
        if (ctx.lastDutyDateTracker[teacher.id]) {
          const lastDate = new Date(ctx.lastDutyDateTracker[teacher.id] + 'T00:00:00');
          const currDate = new Date(ctx.dateStr + 'T00:00:00');
          const diffDays = Math.round((currDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));

          if (diffDays === 1) {
            score -= 400; // Arka arkaya güne çift nöbet kalırsa ağır ceza
          } else if (diffDays === 2) {
            score -= 50;
          } else if (diffDays >= 3) {
            score += 150; // En az 3 gün dinlenme (Pzt -> Per/Cum)
            reasons.push(`Çift nöbetler arası ideal dinlenme süresi (${diffDays} gün fark)`);
          }
        }

        if (doubleDutyCount === 0) {
          reasons.push('Bu dönem henüz çift nöbet tutmadı (Dönüşümlü çift nöbet adalet önceliği)');
        }
      } else {
        score += 50;
        reasons.push('Bu hafta henüz nöbet görevi bulunmuyor');
      }

      // 2. Dönemlik Toplam Nöbet Dengesi (AĞIR CEZA: Az nöbet tutan her zaman önceliklidir!)
      const periodCount = ctx.periodDutyTracker[teacher.id] || 0;
      score -= periodCount * 150; // Her nöbet için -150 puan ceza ile toplam nöbet sayıları eşitlenir

      // 3. Toplam Zorluk Puanı Dengesi
      const periodDifficulty = ctx.periodDifficultyTracker[teacher.id] || 0;
      score -= periodDifficulty * 10;

      // 4. Alan Rotasyonu & Eşitleme (Bahçe vs Kat eşitliği)
      const timesAtThisArea = ctx.teacherAreaHistory[teacher.id]?.[ctx.area.id] || 0;
      if (timesAtThisArea > 0) {
        score -= timesAtThisArea * 90;
      } else {
        score += 60;
        reasons.push(`${ctx.area.name} alanında bu dönem henüz nöbet tutmamış (Alan eşitleme önceliği)`);
      }
    } else {
      // Anaokulu ve Özel Eğitim için mutlak dönüşümlü adalet dengesi
      const periodCount = ctx.periodDutyTracker[teacher.id] || 0;
      score -= periodCount * 250;

      score -= currentWeekCount * 80;
      reasons.push(`Blok içi adil nöbet dönüşümü (Bu hafta ${currentWeekCount} nöbet tuttu)`);

      if (ctx.lastDutyDateTracker[teacher.id]) {
        const lastDate = new Date(ctx.lastDutyDateTracker[teacher.id] + 'T00:00:00');
        const currDate = new Date(ctx.dateStr + 'T00:00:00');
        const diffDays = Math.round((currDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
        score += Math.min(diffDays, 7) * 20;
      }
    }

    // 4.5. Günleri Sabitleme / Tutarlılık Önceliği (Ders programına göre gün tutarlılığı)
    const dayHistory = ctx.teacherDayHistory[teacher.id] || {};
    const previousDutiesOnThisDay = dayHistory[ctx.dayOfWeek] || 0;
    if (previousDutiesOnThisDay > 0) {
      score += 15; // Öğretmenin daha önce görev aldığı sabit gün ise gün tutarlılığı için ödüllendir
      reasons.push(`Sabit gün uyumu (${previousDutiesOnThisDay}. kez aynı gün)`);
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
