import { DutyPlan, Teacher, DutyArea, DutyRuleConfig } from '../../types';
import { hasFullWeekExemption } from '../../lib/exemption';
import { dayAvailabilityOf } from '../../lib/dayAvailability';

export interface ValidationViolation {
  testId: string;
  testName: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface DoubleDutyQueueStatus {
  teacherId: string;
  teacherName: string;
  position: number;
  completedInCycle: boolean;
  totalPastDuties: number;
}

export interface ValidationReport {
  passed: boolean;
  hardRulesPass: boolean;
  totalDutyBalancePass: boolean;
  doubleDutyRotationPass: boolean;
  areaRotationPass: boolean;
  restPeriodPass: boolean;
  dayBalancePass: boolean;
  violations: ValidationViolation[];
  queueStatus: Record<string, DoubleDutyQueueStatus[]>;
  dutyCounts: Record<string, { name: string; count: number; totalPast: number }>;
  maxMinDiff: number;
}

export class ScheduleValidator {
  public static validateSchedule(
    plan: DutyPlan,
    teachers: Teacher[],
    areas: DutyArea[],
    rules: DutyRuleConfig,
    queueStates?: Record<string, { queue: string[]; completedInCurrentCycle: string[] }>
  ): ValidationReport {
    const violations: ValidationViolation[] = [];
    const validTeachers = teachers.filter((t) => t.active && !hasFullWeekExemption(t).exempt);
    const assignments = plan.assignments || [];

    let hardRulesPass = true;
    let totalDutyBalancePass = true;
    let doubleDutyRotationPass = true;
    let areaRotationPass = true;
    let restPeriodPass = true;
    let dayBalancePass = true;

    // Trackers
    const teacherDutyCounts: Record<string, number> = {};
    const teacherDailyDates: Record<string, string[]> = {};
    const teacherAssignmentsList: Record<string, { date: string; areaId: string; areaName: string; areaType: string }[]> = {};
    const teacherWeeklyDutyCounts: Record<string, Record<number, number>> = {};
    const teacherWeeklyAreas: Record<string, Record<number, string[]>> = {};
    const teacherAreaCounts: Record<string, Record<string, number>> = {};

    validTeachers.forEach((t) => {
      teacherDutyCounts[t.id] = 0;
      teacherDailyDates[t.id] = [];
      teacherAssignmentsList[t.id] = [];
      teacherWeeklyDutyCounts[t.id] = {};
      teacherWeeklyAreas[t.id] = {};
      teacherAreaCounts[t.id] = {};
    });

    // -------------------------------------------------------------
    // TEST 0: Çözülemeyen Görev (Yetersiz Uygunluk) Bildirimi
    // -------------------------------------------------------------
    const emptySlots = assignments.filter((a) => !a.teacherId || a.teacherName.includes('Atanmadı'));
    if (emptySlots.length > 0) {
      violations.push({
        testId: 'TEST_0',
        testName: 'Çözülemeyen Görev (Yetersiz Uygunluk)',
        severity: 'warning',
        message: `Takvimde zorunlu kısıtlar ihlal edilmeksizin atanabilen ${assignments.length - emptySlots.length}/${assignments.length} yuva doldurulmuş, ${emptySlots.length} yuva zorunlu kısıt koruması nedeniyle "Çözülemeyen Görev" olarak kalmıştır.`,
      });
    }

    assignments.forEach((a) => {
      if (!a.teacherId || !teacherDutyCounts.hasOwnProperty(a.teacherId)) return;

      teacherDutyCounts[a.teacherId] += 1;
      teacherDailyDates[a.teacherId].push(a.date);

      const areaObj = areas.find((ar) => ar.id === a.areaId);
      const areaType = areaObj?.areaType || (a.areaName.toLowerCase().includes('bahçe') ? 'bahce' : 'kat');

      teacherAssignmentsList[a.teacherId].push({
        date: a.date,
        areaId: a.areaId,
        areaName: a.areaName,
        areaType,
      });

      const dObj = new Date(a.date + 'T00:00:00');
      const weekIndex = Math.floor(dObj.getTime() / (7 * 24 * 60 * 60 * 1000));

      if (!teacherWeeklyDutyCounts[a.teacherId][weekIndex]) {
        teacherWeeklyDutyCounts[a.teacherId][weekIndex] = 0;
        teacherWeeklyAreas[a.teacherId][weekIndex] = [];
      }
      teacherWeeklyDutyCounts[a.teacherId][weekIndex] += 1;
      teacherWeeklyAreas[a.teacherId][weekIndex].push(a.areaId);

      if (!teacherAreaCounts[a.teacherId][a.areaId]) {
        teacherAreaCounts[a.teacherId][a.areaId] = 0;
      }
      teacherAreaCounts[a.teacherId][a.areaId] += 1;
    });

    // -------------------------------------------------------------
    // TEST 1: Aynı Öğretmen Aynı Gün 2 Görev
    // -------------------------------------------------------------
    const dateTeacherMap: Record<string, string[]> = {};
    assignments.forEach((a) => {
      if (!a.teacherId) return;
      const key = `${a.date}_${a.teacherId}`;
      if (dateTeacherMap[key]) {
        hardRulesPass = false;
        violations.push({
          testId: 'TEST_1',
          testName: 'Aynı Gün Birden Fazla Nöbet',
          severity: 'error',
          message: `${a.teacherName} öğretmeni ${a.date} tarihinde 2 kez nöbete yazılmıştır.`,
        });
      } else {
        dateTeacherMap[key] = [a.id];
      }
    });

    // -------------------------------------------------------------
    // TEST 2: Toplam Görev Sayısı Dengesi (Max - Min <= 1)
    // -------------------------------------------------------------
    const blockGroups: Record<string, Teacher[]> = {};
    validTeachers.forEach((t) => {
      const block = t.fixedBlock || 'İlkokul';
      if (!blockGroups[block]) blockGroups[block] = [];
      blockGroups[block].push(t);
    });

    let overallMaxMinDiff = 0;
    Object.keys(blockGroups).forEach((block) => {
      const blockTeachers = blockGroups[block];
      if (blockTeachers.length <= 1) return;

      const counts = blockTeachers.map((t) => teacherDutyCounts[t.id] || 0);
      const maxC = Math.max(...counts);
      const minC = Math.min(...counts);
      const diff = maxC - minC;
      if (diff > overallMaxMinDiff) overallMaxMinDiff = diff;

      if (diff > 1) {
        totalDutyBalancePass = false;
        violations.push({
          testId: 'TEST_2',
          testName: 'Toplam Görev Sayısı Dengesizliği',
          severity: 'error',
          message: `${block} kademesinde nöbet yükü farkı 1'den büyük (${maxC} - ${minC} = ${diff}). Eşitlik bozuldu.`,
        });
      }

      // Long term past duties check
      const sortedByPast = [...blockTeachers].sort(
        (a, b) => (a.totalPastDuties || 0) - (b.totalPastDuties || 0)
      );

      for (let i = 0; i < sortedByPast.length - 1; i++) {
        const lowerPastTeacher = sortedByPast[i];
        const higherPastTeacher = sortedByPast[sortedByPast.length - 1 - i];

        if (
          (lowerPastTeacher.totalPastDuties || 0) < (higherPastTeacher.totalPastDuties || 0) &&
          (teacherDutyCounts[lowerPastTeacher.id] || 0) < (teacherDutyCounts[higherPastTeacher.id] || 0)
        ) {
          totalDutyBalancePass = false;
          violations.push({
            testId: 'TEST_2_LONG_TERM',
            testName: 'Geçmiş Dönem Nöbet Adalet İhlali',
            severity: 'error',
            message: `Geçmişte daha az nöbeti olan ${lowerPastTeacher.name} (${lowerPastTeacher.totalPastDuties || 0} nöbet), geçmişte daha çok nöbeti olan ${higherPastTeacher.name} (${higherPastTeacher.totalPastDuties || 0} nöbet) öğretmeninden daha az nöbet almıştır.`,
          });
          break;
        }
      }
    });

    // -------------------------------------------------------------
    // TEST 2_ROTATION: Kesin Dönerli Rotasyon (A-B-A-B Toggling)
    // -------------------------------------------------------------
    validTeachers.forEach((t) => {
      const isSpecialBlock =
        t.fixedBlock === 'Okul Öncesi' ||
        t.fixedBlock === 'Anaokulu' ||
        t.fixedBlock === 'Özel Eğitim' ||
        t.branch.toLowerCase().includes('anasınıfı') ||
        t.branch.toLowerCase().includes('özel eğitim');

      if (isSpecialBlock) return;

      const teacherList = teacherAssignmentsList[t.id] || [];
      for (let i = 1; i < teacherList.length; i++) {
        const prev = teacherList[i - 1];
        const curr = teacherList[i];

        if (prev.areaType === curr.areaType || prev.areaId === curr.areaId) {
          areaRotationPass = false;
          violations.push({
            testId: 'TEST_2_ROTATION',
            testName: 'Ardışık Alan Rotasyon İhlali (A-B-A-B)',
            severity: 'error',
            message: `${t.name} öğretmenine ${prev.date} ve ${curr.date} tarihlerindeki ardışık nöbetlerinde üst üste aynı alan ('${curr.areaName}') verilmiştir. Nöbet alanları dönüşümlü (Bahçe -> Kat -> Bahçe -> Kat) olmalıdır.`,
          });
        }
      }
    });

    // -------------------------------------------------------------
    // TEST 3 & 4: Çift Nöbet Döngüsü (Double Duty Cycle)
    // -------------------------------------------------------------
    Object.keys(blockGroups).forEach((block) => {
      const blockTeachers = blockGroups[block];
      if (blockTeachers.length <= 1) return;

      const doubleDutyTeachers = blockTeachers.filter(
        (t) => (teacherDutyCounts[t.id] || 0) > t.weeklyLimit
      );

      const qState = queueStates?.[block];
      if (qState) {
        doubleDutyTeachers.forEach((t) => {
          if (qState.completedInCurrentCycle.includes(t.id)) {
            const uncompleted = blockTeachers.filter(
              (bt) => !qState.completedInCurrentCycle.includes(bt.id)
            );
            if (uncompleted.length > 0) {
              doubleDutyRotationPass = false;
              violations.push({
                testId: 'TEST_3',
                testName: 'Çift Nöbet Sıra İhlali',
                severity: 'error',
                message: `${t.name} öğretmeni bu cycle içinde çift nöbet almışken, çift nöbet almamış öğretmenler (${uncompleted.map((u) => u.name).join(', ')}) varken tekrar çift nöbet verilmiştir.`,
              });
            }
          }
        });
      }
    });

    // -------------------------------------------------------------
    // TEST 5: Çift Nöbette Alan Rotasyonu (Aynı hafta Bahçe + Bahçe olamaz)
    // -------------------------------------------------------------
    validTeachers.forEach((t) => {
      const isSpecialBlock =
        t.fixedBlock === 'Okul Öncesi' ||
        t.fixedBlock === 'Anaokulu' ||
        t.fixedBlock === 'Özel Eğitim' ||
        t.branch.toLowerCase().includes('anasınıfı') ||
        t.branch.toLowerCase().includes('özel eğitim');

      if (isSpecialBlock) return;

      Object.keys(teacherWeeklyAreas[t.id] || {}).forEach((weekIdxStr) => {
        const weekIdx = Number(weekIdxStr);
        const areasInWeek = teacherWeeklyAreas[t.id][weekIdx] || [];
        if (areasInWeek.length >= 2) {
          const uniqueAreas = new Set(areasInWeek);
          if (uniqueAreas.size < areasInWeek.length) {
            areaRotationPass = false;
            violations.push({
              testId: 'TEST_5',
              testName: 'Çift Nöbet Aynı Alan İhlali',
              severity: 'error',
              message: `${t.name} öğretmeni aynı hafta içinde aynı nöbet alanında 2 kez görevlendirilmiştir. 1. Nöbet ile 2. Nöbet alanları farklı olmalıdır (Bahçe + Kat).`,
            });
          }
        }
      });
    });

    // -------------------------------------------------------------
    // TEST 6: Dinlenme Süresi (Ardışık gün ve Cuma -> Pazartesi)
    // -------------------------------------------------------------
    validTeachers.forEach((t) => {
      const isSpecialBlock =
        t.fixedBlock === 'Okul Öncesi' ||
        t.fixedBlock === 'Anaokulu' ||
        t.fixedBlock === 'Özel Eğitim' ||
        t.branch.toLowerCase().includes('anasınıfı') ||
        t.branch.toLowerCase().includes('özel eğitim');

      if (isSpecialBlock) return;

      const dates = [...(teacherDailyDates[t.id] || [])].sort();
      for (let i = 1; i < dates.length; i++) {
        const d1 = new Date(dates[i - 1] + 'T00:00:00');
        const d2 = new Date(dates[i] + 'T00:00:00');
        const diffDays = Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));

        const getMondayTime = (dateObj: Date) => {
          const day = dateObj.getDay();
          const diffToMonday = dateObj.getDate() - day + (day === 0 ? -6 : 1);
          const mondayDate = new Date(dateObj);
          mondayDate.setDate(diffToMonday);
          mondayDate.setHours(0, 0, 0, 0);
          return mondayDate.getTime();
        };

        if (diffDays <= 1) {
          restPeriodPass = false;
          violations.push({
            testId: 'TEST_6_CONSECUTIVE',
            testName: 'Ardışık Gün Nöbet İhlali',
            severity: 'error',
            message: `${t.name} öğretmenine ${dates[i - 1]} ve ${dates[i]} günlerinde üst üste nöbet verilmiştir. Ardışık iş günleri yasaktır.`,
          });
        } else if (diffDays === 3 && d1.getDay() === 5 && d2.getDay() === 1) {
          restPeriodPass = false;
          violations.push({
            testId: 'TEST_6_FRIDAY_MONDAY',
            testName: 'Cuma -> Pazartesi Hafta Sonu Sıkışması',
            severity: 'error',
            message: `${t.name} öğretmenine ${dates[i - 1]} Cuma ve ${dates[i]} Pazartesi nöbet verilmiştir. Dinlenme süresi yetersizdir.`,
          });
        } else if (getMondayTime(d1) === getMondayTime(d2) && Math.min(d1.getDay(), d2.getDay()) === 1 && Math.max(d1.getDay(), d2.getDay()) === 5) {
          restPeriodPass = false;
          violations.push({
            testId: 'TEST_6_MONDAY_FRIDAY',
            testName: 'Pazartesi + Cuma Çift Nöbet İhlali',
            severity: 'error',
            message: `${t.name} öğretmenine aynı hafta içinde Pazartesi (${dates[i - 1]}) ve Cuma (${dates[i]}) günlerinde çift nöbet yazılmıştır. Pazartesi + Cuma çift nöbeti KESİNLİKLE YASAKTIR!`,
          });
        }
      }
    });

    // -------------------------------------------------------------
    // TEST 7: Haftalık Sıfır Nöbet İhlali (Her Hafta Herkese En Az 1 Nöbet)
    // -------------------------------------------------------------
    const weeklyTeacherAssignments: Record<string, Record<number, number>> = {};
    assignments.forEach((a) => {
      if (!a.teacherId) return;
      const dObj = new Date(a.date + 'T00:00:00');
      const weekIndex = Math.floor(dObj.getTime() / (7 * 24 * 60 * 60 * 1000));
      if (!weeklyTeacherAssignments[a.teacherId]) {
        weeklyTeacherAssignments[a.teacherId] = {};
      }
      weeklyTeacherAssignments[a.teacherId][weekIndex] = (weeklyTeacherAssignments[a.teacherId][weekIndex] || 0) + 1;
    });

    const allWeekIndices = Array.from(
      new Set(
        assignments.map((a) => {
          const dObj = new Date(a.date + 'T00:00:00');
          return Math.floor(dObj.getTime() / (7 * 24 * 60 * 60 * 1000));
        })
      )
    );

    Object.keys(blockGroups).forEach((block) => {
      const blockTeachers = blockGroups[block];
      if (blockTeachers.length <= 1) return;

      allWeekIndices.forEach((wIdx) => {
        const zeroDutyInWeek = blockTeachers.filter((t) => {
          if (!t.active || hasFullWeekExemption(t).exempt) return false;
          const countInWeek = weeklyTeacherAssignments[t.id]?.[wIdx] || 0;
          return countInWeek === 0;
        });

        const doubleDutyInWeek = blockTeachers.some((t) => {
          const countInWeek = weeklyTeacherAssignments[t.id]?.[wIdx] || 0;
          return countInWeek >= 2;
        });

        if (zeroDutyInWeek.length > 0 && doubleDutyInWeek) {
          totalDutyBalancePass = false;
          violations.push({
            testId: 'TEST_7_WEEKLY_ZERO_DUTY',
            testName: 'Haftalık Sıfır Nöbet İhlali',
            severity: 'error',
            message: `${block} kademesinde bazı öğretmenler çift nöbet almışken, ${zeroDutyInWeek.map((z) => z.name).join(', ')} öğretmen(ler)ine ilgili haftada HİÇBİR nöbet yazılmamıştır! Her aktif öğretmenin HER HAFTA en az 1 nöbeti olmak zorundadır.`,
          });
        }
      });
    });

    // -------------------------------------------------------------
    // TEST 8 (Kural 7 / Madde 2): Çift Nöbet Kuyruğu Sıra Tespiti
    // -------------------------------------------------------------
    if (queueStates) {
      const allTeacherIdSet = new Set(teachers.map((t) => t.id));
      Object.keys(queueStates).forEach((block) => {
        const qState = queueStates[block];
        if (!qState || !Array.isArray(qState.queue) || qState.queue.length === 0) return;
        const seen = new Set<string>();
        let hasDuplicate = false;
        let hasUnknown = false;
        qState.queue.forEach((id) => {
          if (seen.has(id)) hasDuplicate = true;
          seen.add(id);
          if (!allTeacherIdSet.has(id)) hasUnknown = true;
        });
        if (hasDuplicate || hasUnknown) {
          const parts: string[] = [];
          if (hasDuplicate) parts.push('tekrarlanan öğretmen');
          if (hasUnknown) parts.push('tanınmayan (silinmiş) öğretmen');
          violations.push({
            testId: 'TEST_8_ORDER',
            testName: 'Çift Nöbet Kuyruğu Sıra Tespiti Bozuk',
            severity: 'warning',
            message: `${block} kademesinin çift nöbet kuyruğunda ${parts.join(' ve ')} tespit edildi. Öğretmen sırası doğru tespit edilmemiş olabilir.`,
          });
        }
      });
    }

    // -------------------------------------------------------------
    // TEST_ROTATION_ORDER_PROTECT (Kural 7 / Madde 8): Öğretmen Sırası Koruması
    // -------------------------------------------------------------
    if (queueStates) {
      Object.keys(queueStates).forEach((block) => {
        const qState = queueStates[block];
        if (!qState || !Array.isArray(qState.queue)) return;
        const ordTeachers = qState.queue
          .map((id) => teachers.find((t) => t.id === id))
          .filter((t): t is Teacher => !!t && t.rotationOrder !== undefined && t.rotationOrder !== null);
        if (ordTeachers.length < 2) return;
        const ordSet = new Set(ordTeachers.map((t) => t.id));
        const subQueue = qState.queue.filter((id) => ordSet.has(id));
        const base = [...ordTeachers]
          .sort((a, b) => (a.rotationOrder! - b.rotationOrder!) || a.name.localeCompare(b.name, 'tr'))
          .map((t) => t.id);
        let ok = false;
        for (let shift = 0; shift < base.length; shift++) {
          let match = true;
          for (let i = 0; i < base.length; i++) {
            if (subQueue[i] !== base[(i + shift) % base.length]) {
              match = false;
              break;
            }
          }
          if (match) {
            ok = true;
            break;
          }
        }
        if (!ok) {
          const names = ordTeachers.map((t) => `${t.name}(#${t.rotationOrder})`).join(', ');
          violations.push({
            testId: 'TEST_ROTATION_ORDER_PROTECT',
            testName: 'Öğretmen Rotasyon Sırası Korunmadı',
            severity: 'warning',
            message: `${block} kademesinde tanımlı rotasyon sırası (${names}) ile çift nöbet kuyruğu uyuşmuyor. Öğretmen sırası korunmamış olabilir.`,
          });
        }
      });
    }

    // -------------------------------------------------------------
    // TEST_5_RESTRICTED_DAY (Kural 7 / Madde 5): Kısıtlı Gün Önceliği
    // -------------------------------------------------------------
    validTeachers.forEach((t) => {
      const list = teacherAssignmentsList[t.id] || [];
      const weekStates: Record<number, { restricted: boolean; available: boolean }> = {};
      list.forEach((a) => {
        const dObj = new Date(a.date + 'T00:00:00');
        const wk = Math.floor(dObj.getTime() / (7 * 24 * 60 * 60 * 1000));
        const dow = dObj.getDay();
        const state = dayAvailabilityOf(t, dow);
        if (!weekStates[wk]) weekStates[wk] = { restricted: false, available: false };
        if (state === 'restricted') weekStates[wk].restricted = true;
        if (state === 'available') weekStates[wk].available = true;
      });
      Object.keys(weekStates).forEach((wk) => {
        const w = weekStates[Number(wk)];
        if (w.restricted && !w.available) {
          violations.push({
            testId: 'TEST_5_RESTRICTED_DAY',
            testName: 'Kısıtlı Gün Önceliği İhlali',
            severity: 'warning',
            message: `${t.name} öğretmeninin bir haftadaki tüm nöbeti kısıtlı günlere yazılmış; müsait gününe nöbet konulmamış. Kısıtlı gün yalnızca ikinci nöbet ayağı olarak kullanılmalıdır.`,
          });
        }
      });
    });

    // -------------------------------------------------------------
    // TEST_PENDING_TEACHER (Kural 7 / Madde 9): Bekleyen Öğretmen Kaydı
    // -------------------------------------------------------------
    Object.keys(blockGroups).forEach((block) => {
      const blockTeachers = blockGroups[block];
      if (blockTeachers.length <= 1) return;
      allWeekIndices.forEach((wIdx) => {
        const blockHasDuty = blockTeachers.some(
          (t) => (weeklyTeacherAssignments[t.id]?.[wIdx] || 0) > 0
        );
        if (!blockHasDuty) return;
        const pending = blockTeachers.filter((t) => {
          if (!t.active || hasFullWeekExemption(t).exempt) return false;
          if (t.role !== 'Öğretmen') return false;
          return (weeklyTeacherAssignments[t.id]?.[wIdx] || 0) === 0;
        });
        if (pending.length > 0) {
          violations.push({
            testId: 'TEST_PENDING_TEACHER',
            testName: 'Bekleyen Öğretmen (Haftalık Nöbet Alamadı)',
            severity: 'warning',
            message: `${block} kademesinde bu hafta nöbet alamayan öğretmen(ler): ${pending.map((p) => p.name).join(', ')}. Uygun gün bulunamadığı için sırası sonraki haftaya aktarılmış olabilir; kayıt altına alındı.`,
          });
        }
      });
    });

    const passed =
      hardRulesPass &&
      totalDutyBalancePass &&
      doubleDutyRotationPass &&
      areaRotationPass &&
      restPeriodPass &&
      dayBalancePass;

    // Queue status report formatting
    const queueStatus: Record<string, DoubleDutyQueueStatus[]> = {};
    Object.keys(blockGroups).forEach((block) => {
      const qState = queueStates?.[block];
      const blockTeachers = blockGroups[block];

      queueStatus[block] = blockTeachers.map((t, idx) => ({
        teacherId: t.id,
        teacherName: t.name,
        position: qState ? qState.queue.indexOf(t.id) + 1 : idx + 1,
        completedInCycle: qState ? qState.completedInCurrentCycle.includes(t.id) : false,
        totalPastDuties: t.totalPastDuties || 0,
      }));
    });

    const dutyCounts: Record<string, { name: string; count: number; totalPast: number }> = {};
    validTeachers.forEach((t) => {
      dutyCounts[t.id] = {
        name: t.name,
        count: teacherDutyCounts[t.id] || 0,
        totalPast: t.totalPastDuties || 0,
      };
    });

    return {
      passed,
      hardRulesPass,
      totalDutyBalancePass,
      doubleDutyRotationPass,
      areaRotationPass,
      restPeriodPass,
      dayBalancePass,
      violations,
      queueStatus,
      dutyCounts,
      maxMinDiff: overallMaxMinDiff,
    };
  }
}
