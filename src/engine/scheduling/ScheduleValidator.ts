import { DutyPlan, Teacher, DutyArea, DutyRuleConfig } from '../../types';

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
    const validTeachers = teachers.filter((t) => t.active && !t.exemptions?.some((e) => e.active));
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
    const teacherWeeklyDutyCounts: Record<string, Record<number, number>> = {};
    const teacherWeeklyAreas: Record<string, Record<number, string[]>> = {};
    const teacherAreaCounts: Record<string, Record<string, number>> = {};

    validTeachers.forEach((t) => {
      teacherDutyCounts[t.id] = 0;
      teacherDailyDates[t.id] = [];
      teacherWeeklyDutyCounts[t.id] = {};
      teacherWeeklyAreas[t.id] = {};
      teacherAreaCounts[t.id] = {};
    });

    assignments.forEach((a) => {
      if (!a.teacherId || !teacherDutyCounts.hasOwnProperty(a.teacherId)) return;

      teacherDutyCounts[a.teacherId] += 1;
      teacherDailyDates[a.teacherId].push(a.date);

      const dObj = new Date(a.date + 'T00:00:00');
      // Simple week index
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

      // Check if teachers with FEWER past duties received MORE duties in this plan (long term fairness)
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
            // Check if there are teachers in block who HAVEN'T had double duty in cycle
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
          // Check duplicate areas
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

        if (diffDays <= 1) {
          restPeriodPass = false;
          violations.push({
            testId: 'TEST_6_CONSECUTIVE',
            testName: 'Ardışık Gün Nöbet İhlali',
            severity: 'error',
            message: `${t.name} öğretmenine ${dates[i - 1]} ve ${dates[i]} günlerinde üst üste nöbet verilmiştir. Ardışık iş günleri yasaktır.`,
          });
        } else if (diffDays === 3 && d1.getDay() === 5 && d2.getDay() === 1) {
          // Cuma -> Pazartesi (3 calendar days)
          // If teacher has double duty, Cuma -> Pazartesi is too tight (< 2 full rest days between duties)
          restPeriodPass = false;
          violations.push({
            testId: 'TEST_6_FRIDAY_MONDAY',
            testName: 'Cuma -> Pazartesi Hafta Sonu Sıkışması',
            severity: 'error',
            message: `${t.name} öğretmenine ${dates[i - 1]} Cuma ve ${dates[i]} Pazartesi nöbet verilmiştir. Dinlenme süresi yetersizdir.`,
          });
        }
      }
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
