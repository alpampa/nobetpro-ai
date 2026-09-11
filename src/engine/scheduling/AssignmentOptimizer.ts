import {
  DutyPlan,
  DutyAssignment,
  Teacher,
  DutyArea,
  CalendarEvent,
  DutyRuleConfig,
} from '../../types';
import { generateId, getDayNameTR, getWeekNumber, toLocalDateISO } from '../../lib/utils';
import { ConstraintEvaluator, EvaluatorContext } from './ConstraintEvaluator';
import { FairnessCalculator } from './FairnessCalculator';
import { ExplanationGenerator } from './ExplanationGenerator';

export interface PlanGenerationOptions {
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  includeWeekends: boolean;
  selectedAreaIds?: string[];
  preserveLockedAssignments?: DutyAssignment[];
}

export class AssignmentOptimizer {
  static generatePlan(
    options: PlanGenerationOptions,
    teachers: Teacher[],
    areas: DutyArea[],
    calendar: CalendarEvent[],
    rules: DutyRuleConfig
  ): DutyPlan {
    const activeAreas = areas.filter(
      (a) => !options.selectedAreaIds || options.selectedAreaIds.includes(a.id)
    );

    const assignments: DutyAssignment[] = [];

    // Trackers
    const lastDutyDateTracker: Record<string, string> = {};
    const assignedTodayTracker: Record<string, string[]> = {};
    const weeklyDutyTracker: Record<string, number> = {};
    const weeklyTeacherAreaTracker: Record<string, string[]> = {};
    const periodDutyTracker: Record<string, number> = {};
    const periodDifficultyTracker: Record<string, number> = {};
    const periodDoubleDutyTracker: Record<string, number> = {};
    const teacherAreaHistory: Record<string, Record<string, number>> = {};
    const teacherDayHistory: Record<string, Record<number, number>> = {};

    teachers.forEach((t) => {
      periodDutyTracker[t.id] = 0;
      periodDifficultyTracker[t.id] = 0;
      periodDoubleDutyTracker[t.id] = 0;
      teacherAreaHistory[t.id] = {};
      teacherDayHistory[t.id] = {};
      if (t.lastDutyDate) {
        lastDutyDateTracker[t.id] = t.lastDutyDate;
      }
    });

    // 1. Kilitli görevleri koru ve tracker'lara işle
    if (options.preserveLockedAssignments && options.preserveLockedAssignments.length > 0) {
      options.preserveLockedAssignments.forEach((locked) => {
        if (locked.isLocked && locked.teacherId) {
          assignments.push({ ...locked });
          const dateObj = new Date(locked.date + 'T00:00:00');
          const weekNum = getWeekNumber(dateObj);

          if (!assignedTodayTracker[locked.date]) assignedTodayTracker[locked.date] = [];
          assignedTodayTracker[locked.date].push(locked.teacherId);

          const weekKey = `${weekNum}_${locked.teacherId}`;
          weeklyDutyTracker[weekKey] = (weeklyDutyTracker[weekKey] || 0) + 1;
          if (!weeklyTeacherAreaTracker[weekKey]) weeklyTeacherAreaTracker[weekKey] = [];
          weeklyTeacherAreaTracker[weekKey].push(locked.areaId);

          periodDutyTracker[locked.teacherId] =
            (periodDutyTracker[locked.teacherId] || 0) + 1;
          periodDifficultyTracker[locked.teacherId] =
            (periodDifficultyTracker[locked.teacherId] || 0) + locked.areaDifficulty;
          lastDutyDateTracker[locked.teacherId] = locked.date;

          if (!teacherAreaHistory[locked.teacherId]) teacherAreaHistory[locked.teacherId] = {};
          teacherAreaHistory[locked.teacherId][locked.areaId] =
            (teacherAreaHistory[locked.teacherId][locked.areaId] || 0) + 1;

          if (!teacherDayHistory[locked.teacherId]) teacherDayHistory[locked.teacherId] = {};
          teacherDayHistory[locked.teacherId][locked.dayOfWeek] =
            (teacherDayHistory[locked.teacherId][locked.dayOfWeek] || 0) + 1;
        }
      });
    }

    // 2. Gün döngüsü
    const start = new Date(options.startDate + 'T00:00:00');
    const end = new Date(options.endDate + 'T00:00:00');
    const curr = new Date(start);

    // Shuffle helper for tie-breaker randomness (Fisher-Yates)
    const shuffle = <T>(arr: T[]): T[] => {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    };

    while (curr <= end) {
      // DİKKAT: toISOString() UTC kullandığı için (TR UTC+3) tarihi bir gün
      // geriye kaydırırdı; bu yüzden yerel tarih dönüştürücü kullanılır.
      const dateStr = toLocalDateISO(curr);
      const dayOfWeek = curr.getDay(); // 0: Paz, 1: Pzt, ..., 6: Cmt
      const dayName = getDayNameTR(dateStr);
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
      const weekNum = getWeekNumber(curr);

      // Tatil kontrolü
      const holiday = calendar.find(
        (h) => dateStr >= h.startDate && dateStr <= h.endDate && h.isNoDutyDay
      );
      const isDayOff = !!holiday || (isWeekend && !options.includeWeekends);

      if (!isDayOff) {
        if (!assignedTodayTracker[dateStr]) assignedTodayTracker[dateStr] = [];

        // Alan bazlı atama (Önce daha yüksek zorluklu alanlar doldurulur)
        const sortedAreas = [...activeAreas].sort((a, b) => b.difficultyWeight - a.difficultyWeight);

        for (const area of sortedAreas) {
          // Bu günde bu alan aktif mi?
          if (area.activeDays && !area.activeDays.includes(dayOfWeek)) {
            continue;
          }

          // Alan için gereken slot sayısı (varsayılan requiredTeachers)
          let targetSlots = area.requiredTeachers || 1;

          const isAnaokuluArea =
            area.block === 'Okul Öncesi' ||
            area.block === 'Anaokulu' ||
            area.name.toLowerCase().includes('anasınıfı') ||
            area.name.toLowerCase().includes('okul öncesi') ||
            area.name.toLowerCase().includes('anaokulu');

          const isOzelEgitimArea =
            area.block === 'Özel Eğitim' ||
            area.name.toLowerCase().includes('özel eğitim');

          if (isAnaokuluArea || isOzelEgitimArea) {
            const blockTeachers = teachers.filter((t) => {
              if (!t.active) return false;
              if (isAnaokuluArea) {
                return (
                  t.fixedBlock === 'Okul Öncesi' ||
                  t.fixedBlock === 'Anaokulu' ||
                  t.branch.toLowerCase().includes('anasınıfı') ||
                  t.branch.toLowerCase().includes('okul öncesi') ||
                  t.branch.toLowerCase().includes('anaokulu')
                );
              }
              if (isOzelEgitimArea) {
                return (
                  t.fixedBlock === 'Özel Eğitim' ||
                  t.branch.toLowerCase().includes('özel eğitim')
                );
              }
              return false;
            });

            // 3 veya daha fazla öğretmen varsa, Perşembe (4) ve Cuma (5) günleri 2. nöbetçi açılır
            if (blockTeachers.length >= 3 && (dayOfWeek === 4 || dayOfWeek === 5)) {
              targetSlots = Math.max(targetSlots, 2);
            }
          }

          for (let slotIndex = 0; slotIndex < targetSlots; slotIndex++) {
            // Bu gün ve alan için kaç görev atanmış (kilitli veya önceden eklenmiş)?
            const existingAssignmentsForArea = assignments.filter(
              (a) => a.date === dateStr && a.areaId === area.id
            );

            if (existingAssignmentsForArea.length >= targetSlots) {
              break;
            }

            const ctx: EvaluatorContext = {
              dateStr,
              dayOfWeek,
              area,
              hardRules: rules.hard,
              softRules: rules.soft,
              lastDutyDateTracker,
              assignedTodayTracker,
              weeklyDutyTracker,
              weeklyTeacherAreaTracker,
              periodDutyTracker,
              periodDifficultyTracker,
              periodDoubleDutyTracker,
              teacherAreaHistory,
              teacherDayHistory,
            };

            // Uygun adayları filtrele
            const candidateTeachers = teachers.filter((t) => {
              const hardCheck = ConstraintEvaluator.checkHardConstraints(t, ctx);
              return hardCheck.allowed;
            });

            if (candidateTeachers.length > 0) {
              // Soft constraint skoruna göre puanla ve sırala
              const scoredCandidates = shuffle(candidateTeachers).map((t) => {
                const evalRes = ConstraintEvaluator.evaluateSuitabilityScore(t, ctx, weekNum);
                return {
                  teacher: t,
                  score: evalRes.score,
                  reasons: evalRes.reasons,
                };
              });

              scoredCandidates.sort((a, b) => b.score - a.score);
              const bestChoice = scoredCandidates[0];
              const chosenTeacher = bestChoice.teacher;

              const weeklyBefore = weeklyDutyTracker[`${weekNum}_${chosenTeacher.id}`] || 0;
              const periodBefore = periodDutyTracker[chosenTeacher.id] || 0;

              const isSpecialBlock =
                chosenTeacher.fixedBlock === 'Okul Öncesi' ||
                chosenTeacher.fixedBlock === 'Anaokulu' ||
                chosenTeacher.fixedBlock === 'Özel Eğitim' ||
                chosenTeacher.branch.toLowerCase().includes('anasınıfı') ||
                chosenTeacher.branch.toLowerCase().includes('okul öncesi') ||
                chosenTeacher.branch.toLowerCase().includes('anaokulu') ||
                chosenTeacher.branch.toLowerCase().includes('özel eğitim');

              if (!isSpecialBlock && weeklyBefore >= chosenTeacher.weeklyLimit) {
                periodDoubleDutyTracker[chosenTeacher.id] = (periodDoubleDutyTracker[chosenTeacher.id] || 0) + 1;
              }

              const explanation = ExplanationGenerator.generate(
                chosenTeacher,
                area,
                dateStr,
                dayName,
                bestChoice.reasons,
                weeklyBefore,
                periodBefore
              );

              // Tracker'ları güncelle
              assignedTodayTracker[dateStr].push(chosenTeacher.id);
              const teacherWeekKey = `${weekNum}_${chosenTeacher.id}`;
              weeklyDutyTracker[teacherWeekKey] = weeklyBefore + 1;
              if (!weeklyTeacherAreaTracker[teacherWeekKey]) weeklyTeacherAreaTracker[teacherWeekKey] = [];
              weeklyTeacherAreaTracker[teacherWeekKey].push(area.id);

              periodDutyTracker[chosenTeacher.id] = periodBefore + 1;
              periodDifficultyTracker[chosenTeacher.id] =
                (periodDifficultyTracker[chosenTeacher.id] || 0) + area.difficultyWeight;
              lastDutyDateTracker[chosenTeacher.id] = dateStr;

              if (!teacherAreaHistory[chosenTeacher.id]) teacherAreaHistory[chosenTeacher.id] = {};
              teacherAreaHistory[chosenTeacher.id][area.id] =
                (teacherAreaHistory[chosenTeacher.id][area.id] || 0) + 1;

              if (!teacherDayHistory[chosenTeacher.id]) teacherDayHistory[chosenTeacher.id] = {};
              teacherDayHistory[chosenTeacher.id][dayOfWeek] =
                (teacherDayHistory[chosenTeacher.id][dayOfWeek] || 0) + 1;

              assignments.push({
                id: generateId(),
                date: dateStr,
                dayOfWeek,
                dayName,
                areaId: area.id,
                areaName: area.name,
                areaBlock: area.block,
                areaDifficulty: area.difficultyWeight,
                teacherId: chosenTeacher.id,
                teacherName: chosenTeacher.name,
                teacherRole: chosenTeacher.role,
                isLocked: false,
                explanation,
                conflictLevel: 'none',
              });
            } else {
              // Yalnızca 1. slot için boş görev kartı üret, fazla boş görev tekrarlarını engelle
              if (slotIndex === 0 && existingAssignmentsForArea.length === 0) {
                assignments.push({
                  id: generateId(),
                  date: dateStr,
                  dayOfWeek,
                  dayName,
                  areaId: area.id,
                  areaName: area.name,
                  areaBlock: area.block,
                  areaDifficulty: area.difficultyWeight,
                  teacherId: null,
                  teacherName: 'Atanmadı (Boş Görev)',
                  teacherRole: 'Öğretmen',
                  isLocked: false,
                  explanation: 'Kuralları sağlayan uygun öğretmen bulunamadı.',
                  conflictLevel: 'warning',
                  conflictReason: 'Bu tarih ve alana atanabilecek müsait öğretmen bulunamadı.',
                });
              }
              break;
            }
          }
        }
      }

      curr.setDate(curr.getDate() + 1);
    }

    // Tarihe göre sırala
    assignments.sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return b.areaDifficulty - a.areaDifficulty;
    });

    const fairness = FairnessCalculator.calculate(assignments, teachers, activeAreas);
    const planId = generateId();

    return {
      id: planId,
      title: options.title,
      startDate: options.startDate,
      endDate: options.endDate,
      includeWeekends: options.includeWeekends,
      status: 'draft',
      assignments,
      fairnessScore: fairness,
      versions: [
        {
          version: 1,
          timestamp: new Date().toISOString(),
          note: 'Otomatik Kısıt Tabanlı İlk Dağıtım Planı',
          assignments: [...assignments],
          fairnessScore: fairness,
        },
      ],
      currentVersion: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }
}
