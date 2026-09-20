import { Teacher, DutyArea, HardConstraints, SoftConstraints } from '../../types';
import { getGradeLevel } from './DoubleDutyQueueManager';
import { isExemptOnDay } from '../../lib/exemption';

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

    // 3. Muafiyet kontrolü (tam hafta VEYA gün bazlı kısmi muafiyet)
    if (ctx.hardRules.preventOnExempt) {
      const ex = isExemptOnDay(teacher, ctx.dayOfWeek);
      if (ex.exempt) {
        return { allowed: false, reason: `Muafiyet: ${ex.reason}` };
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
    let score = 100000;
    const reasons: string[] = [];

    const isSpecialBlockTeacher =
      teacher.fixedBlock === 'Okul Öncesi' ||
      teacher.fixedBlock === 'Anaokulu' ||
      teacher.fixedBlock === 'Özel Eğitim' ||
      teacher.branch.toLowerCase().includes('anasınıfı') ||
      teacher.branch.toLowerCase().includes('okul öncesi') ||
      teacher.branch.toLowerCase().includes('anaokulu') ||
      teacher.branch.toLowerCase().includes('özel eğitim');

    if (isSpecialBlockTeacher) {
      // -------------------------------------------------------------
      // OKUL ÖNCESİ & ÖZEL EĞİTİM YALIN DÖNERLİ MANTIK (A-B-A-B-A...)
      // -------------------------------------------------------------
      const periodCount = ctx.periodDutyTracker[teacher.id] || 0;
      const currentWeekCount = ctx.weeklyDutyTracker[`${weekNum}_${teacher.id}`] || 0;

      // Tier 1: Toplam dönemlik görev sayısı (Az görev alan öncelikli)
      score += (100 - periodCount) * 1000;

      // Tier 2: Haftalık görev dengesi
      score += (10 - currentWeekCount) * 100;

      // Tier 3: Günlük dinlenme aralığı (En uzun süredir nöbet tutmayan öncelikli)
      if (ctx.lastDutyDateTracker[teacher.id]) {
        const lastDate = new Date(ctx.lastDutyDateTracker[teacher.id] + 'T00:00:00');
        const currDate = new Date(ctx.dateStr + 'T00:00:00');
        const diffDays = Math.round((currDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
        score += Math.min(diffDays, 30) * 10;
      } else {
        score += 500;
      }
    } else {
      // -------------------------------------------------------------
      // GENEL BLOK (İLKOKUL / ORTAOKUL VB.) KADEMELİ KUSURSUZ ROTASYON
      // -------------------------------------------------------------

      // TİER 1: DÖNEMLİK TOPLAM NÖBET EŞİTLİĞİ (En az nöbet tutan HER ZAMAN önceliklidir)
      const periodCount = ctx.periodDutyTracker[teacher.id] || 0;
      score += (200 - periodCount) * 10000;

      // TİER 2: DÖNÜŞÜMLÜ ÇİFT NÖBET GARANTİSİ (Herkes 1 kez çift nöbet tutmadan kimse 2. kez tutamaz)
      const currentWeekCount = ctx.weeklyDutyTracker[`${weekNum}_${teacher.id}`] || 0;
      if (currentWeekCount >= teacher.weeklyLimit) {
        const doubleDutyCount = ctx.periodDoubleDutyTracker?.[teacher.id] || 0;
        score += (50 - doubleDutyCount) * 1000;

        // Çift Nöbet Gün Aralığı (En az 2-3 gün dinlenme süresi)
        if (ctx.lastDutyDateTracker[teacher.id]) {
          const lastDate = new Date(ctx.lastDutyDateTracker[teacher.id] + 'T00:00:00');
          const currDate = new Date(ctx.dateStr + 'T00:00:00');
          const diffDays = Math.round((currDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));

          if (diffDays === 1) {
            score -= 300;
          } else if (lastDate.getDay() === 1 && currDate.getDay() === 5 && diffDays === 4) {
            score -= 500000; // Monday + Friday in same week strictly penalized
          } else if (diffDays === 2) {
            score += 20;
          } else if (diffDays >= 3) {
            score += 200;
            reasons.push(`Çift nöbetler arası ideal dinlenme süresi (${diffDays} gün fark)`);
          }
        }

        if (doubleDutyCount === 0) {
          reasons.push('Bu dönem henüz çift nöbet tutmadı (Dönüşümlü çift nöbet önceliği)');
        }

        // SINIF HİYERARŞİSİ (ÇİFT NÖBET KURALI):
        // 4. sınıflar en önce, 1. sınıflar en son çift nöbet alır.
        const gradeLevel = getGradeLevel(teacher);
        if (gradeLevel > 0) {
          // 4. sınıf = 0 ceza
          // 3. sınıf = -100,000
          // 2. sınıf = -200,000
          // 1. sınıf = -500,000 (ilk hafta çok daha ağır ceza)
          const penaltyBase = (4 - gradeLevel) * 100000;
          if (penaltyBase > 0) {
            if (gradeLevel === 1 && weekNum === 1) {
              score -= 500000; // 1. sınıflar ilk hafta hiç almasın
            } else {
              score -= penaltyBase;
            }
          }
        }
      } else {
        score += 500;
        reasons.push('Bu hafta henüz nöbet görevi bulunmuyor');
      }

      // TİER 3: DİNLENME SÜRESİ / KURU KUTU DÖNGÜSÜ (En uzun süredir nöbet tutmayan öğretmen önceliklidir)
      // Bu sayede T1,T2 -> T3,T4 -> T5,T6 -> T7,T8 kurgusu kusursuz tur atar!
      if (ctx.lastDutyDateTracker[teacher.id]) {
        const lastDate = new Date(ctx.lastDutyDateTracker[teacher.id] + 'T00:00:00');
        const currDate = new Date(ctx.dateStr + 'T00:00:00');
        const diffDays = Math.round((currDate.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24));
        score += Math.min(diffDays, 30) * 80;
      } else {
        score += 2000; // Hiç nöbet tutmamış öğretmene en yüksek tur hakkı
      }

      // TİER 4: NÖBET YERİ ROTASYONU (Aynı öğretmene 1. nöbetinde Bahçe verildiyse 2. nöbetinde Kat verilir)
      const timesAtThisArea = ctx.teacherAreaHistory[teacher.id]?.[ctx.area.id] || 0;
      score += (50 - timesAtThisArea) * 15;
    }

    // Kısıtlı gün cezası (Restricted)
    if (teacher.availability?.[ctx.dayOfWeek] === 'restricted') {
      score -= 30;
    }

    return { score, reasons };
  }
}
