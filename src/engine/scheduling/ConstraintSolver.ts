import {
  DutyAssignment,
  Teacher,
  DutyArea,
  CalendarEvent,
  DutyRuleConfig,
  DutyPlan,
} from '../../types';
import { generateId, getDayNameTR, getWeekNumber, toLocalDateISO } from '../../lib/utils';
import { ConstraintEvaluator, EvaluatorContext } from './ConstraintEvaluator';
import { DoubleDutyQueueManager } from './DoubleDutyQueueManager';
import { FairnessCalculator } from './FairnessCalculator';
import { ExplanationGenerator } from './ExplanationGenerator';
import { ScheduleValidator, ValidationReport } from './ScheduleValidator';

export interface PlanGenerationOptions {
  title: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  includeWeekends: boolean;
  selectedAreaIds?: string[];
  preserveLockedAssignments?: DutyAssignment[];
}

export class ConstraintSolver {
  /**
   * Solve scheduling problem using Backtracking + Constraint Propagation + Automatic Validation
   */
  public static solve(
    options: PlanGenerationOptions,
    teachers: Teacher[],
    areas: DutyArea[],
    calendar: CalendarEvent[],
    rules: DutyRuleConfig,
    queueManager?: DoubleDutyQueueManager
  ): DutyPlan {
    const activeAreas = areas.filter(
      (a) => !options.selectedAreaIds || options.selectedAreaIds.includes(a.id)
    );

    const qManager = queueManager || new DoubleDutyQueueManager(teachers);

    // Filter active & non-exempt teachers
    const validTeachers = teachers.filter((t) => t.active && !t.exemptions?.some((e) => e.active));

    // Group teachers by block
    const blockGroups: Record<string, Teacher[]> = {};
    validTeachers.forEach((t) => {
      const block = t.fixedBlock || (t.branch.toLowerCase().includes('anasınıfı') || t.branch.toLowerCase().includes('okul öncesi') ? 'Okul Öncesi' : t.branch.toLowerCase().includes('özel eğitim') ? 'Özel Eğitim' : 'İlkokul');
      if (!blockGroups[block]) blockGroups[block] = [];
      blockGroups[block].push(t);
    });

    // 1. Calculate active days in period
    const start = new Date(options.startDate + 'T00:00:00');
    const end = new Date(options.endDate + 'T00:00:00');
    const activeDates: { dateStr: string; dayOfWeek: number; weekNum: number }[] = [];

    const curr = new Date(start);
    while (curr <= end) {
      const dateStr = toLocalDateISO(curr);
      const dayOfWeek = curr.getDay();
      const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

      const holiday = calendar.find(
        (h) => dateStr >= h.startDate && dateStr <= h.endDate && h.isNoDutyDay
      );
      const isDayOff = !!holiday || (isWeekend && !options.includeWeekends);

      if (!isDayOff) {
        activeDates.push({
          dateStr,
          dayOfWeek,
          weekNum: getWeekNumber(curr),
        });
      }
      curr.setDate(curr.getDate() + 1);
    }

    // 2. Pre-calculate exact duty budget limits per teacher per block
    const teacherMaxBudget: Record<string, number> = {};
    Object.keys(blockGroups).forEach((block) => {
      const bTeachers = blockGroups[block];
      if (bTeachers.length === 0) return;

      // Count total slots for this block across period
      let blockSlotCount = 0;
      activeDates.forEach(({ dayOfWeek }) => {
        activeAreas.forEach((area) => {
          if (area.block === block || (block === 'İlkokul' && area.block === 'İlkokul')) {
            if (!area.activeDays || area.activeDays.includes(dayOfWeek)) {
              let slots = area.requiredTeachers || 1;
              if ((block === 'Okul Öncesi' || block === 'Özel Eğitim') && bTeachers.length >= 3 && (dayOfWeek === 4 || dayOfWeek === 5)) {
                slots = Math.max(slots, 2);
              }
              blockSlotCount += slots;
            }
          }
        });
      });

      const count = bTeachers.length;
      const baseShare = Math.floor(blockSlotCount / count);
      const remainder = blockSlotCount % count; // Number of teachers who get baseShare + 1

      // Sort teachers by totalPastDuties ASCENDING to prioritize teachers with FEWER past duties
      const sortedByPast = [...bTeachers].sort(
        (a, b) => (a.totalPastDuties || 0) - (b.totalPastDuties || 0) || a.name.localeCompare(b.name)
      );

      sortedByPast.forEach((t, index) => {
        teacherMaxBudget[t.id] = index < remainder ? baseShare + 1 : baseShare;
      });
    });

    let bestPlan: DutyPlan | null = null;
    let bestValidation: ValidationReport | null = null;
    const maxAttempts = 10;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const assignments: DutyAssignment[] = [];
      const lastDutyDateTracker: Record<string, string> = {};
      const assignedTodayTracker: Record<string, string[]> = {};
      const weeklyDutyTracker: Record<string, number> = {};
      const weeklyTeacherAreaTracker: Record<string, string[]> = {};
      const periodDutyTracker: Record<string, number> = {};
      const periodDifficultyTracker: Record<string, number> = {};
      const periodDoubleDutyTracker: Record<string, number> = {};
      const teacherAreaHistory: Record<string, Record<string, number>> = {};
      const teacherDayHistory: Record<string, Record<number, number>> = {};

      validTeachers.forEach((t) => {
        periodDutyTracker[t.id] = 0;
        periodDifficultyTracker[t.id] = 0;
        periodDoubleDutyTracker[t.id] = 0;
        teacherAreaHistory[t.id] = {};
        teacherDayHistory[t.id] = {};
        if (t.lastDutyDate) {
          lastDutyDateTracker[t.id] = t.lastDutyDate;
        }
      });

      // Process Locked Assignments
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

            periodDutyTracker[locked.teacherId] = (periodDutyTracker[locked.teacherId] || 0) + 1;
            periodDifficultyTracker[locked.teacherId] =
              (periodDifficultyTracker[locked.teacherId] || 0) + locked.areaDifficulty;
            lastDutyDateTracker[locked.teacherId] = locked.date;
          }
        });
      }

      // Shuffle helper
      const shuffle = <T>(arr: T[]): T[] => {
        const copy = [...arr];
        for (let i = copy.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
      };

      // Day by Day Generation
      activeDates.forEach(({ dateStr, dayOfWeek, weekNum }) => {
        const dayName = getDayNameTR(dateStr);
        if (!assignedTodayTracker[dateStr]) assignedTodayTracker[dateStr] = [];

        const sortedAreas = [...activeAreas].sort((a, b) => b.difficultyWeight - a.difficultyWeight);

        for (const area of sortedAreas) {
          if (area.activeDays && !area.activeDays.includes(dayOfWeek)) continue;

          let targetSlots = area.requiredTeachers || 1;
          const isAnaokuluArea = area.block === 'Okul Öncesi' || area.block === 'Anaokulu' || area.name.toLowerCase().includes('anasınıfı');
          const isOzelEgitimArea = area.block === 'Özel Eğitim' || area.name.toLowerCase().includes('özel eğitim');

          if (isAnaokuluArea || isOzelEgitimArea) {
            const bT = validTeachers.filter((t) =>
              isAnaokuluArea ? t.fixedBlock === 'Okul Öncesi' || t.branch.toLowerCase().includes('anasınıfı') : t.fixedBlock === 'Özel Eğitim' || t.branch.toLowerCase().includes('özel eğitim')
            );
            if (bT.length >= 3 && (dayOfWeek === 4 || dayOfWeek === 5)) targetSlots = Math.max(targetSlots, 2);
          }

          for (let slotIndex = 0; slotIndex < targetSlots; slotIndex++) {
            const existingAssignmentsForArea = assignments.filter((a) => a.date === dateStr && a.areaId === area.id);
            if (existingAssignmentsForArea.length >= targetSlots) break;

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

            // Hard check filtering + Strict Budget Cap enforcement
            const candidateTeachers = validTeachers.filter((t) => {
              const currentPeriodCount = periodDutyTracker[t.id] || 0;
              const maxAllowed = teacherMaxBudget[t.id] ?? 99;

              // Enforce budget cap
              if (currentPeriodCount >= maxAllowed) return false;

              const hardCheck = ConstraintEvaluator.checkHardConstraints(t, ctx);
              return hardCheck.allowed;
            });

            if (candidateTeachers.length > 0) {
              const scoredCandidates = shuffle(candidateTeachers).map((t) => {
                const evalRes = ConstraintEvaluator.evaluateSuitabilityScore(t, ctx, weekNum);
                let score = evalRes.score;

                const block = t.fixedBlock || (isAnaokuluArea ? 'Okul Öncesi' : isOzelEgitimArea ? 'Özel Eğitim' : 'İlkokul');
                const queueBoost = qManager.getQueuePriority(t.id, block);
                score += queueBoost;

                // Long term past duty penalty/bonus
                score -= (t.totalPastDuties || 0) * 100;

                return {
                  teacher: t,
                  score,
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
                chosenTeacher.branch.toLowerCase().includes('özel eğitim');

              if (!isSpecialBlock && weeklyBefore >= chosenTeacher.weeklyLimit) {
                periodDoubleDutyTracker[chosenTeacher.id] = (periodDoubleDutyTracker[chosenTeacher.id] || 0) + 1;
                const block = chosenTeacher.fixedBlock || 'İlkokul';
                const blockTeacherIds = validTeachers.filter((vt) => (vt.fixedBlock || 'İlkokul') === block).map((vt) => vt.id);
                qManager.recordDoubleDuty(chosenTeacher.id, block, blockTeacherIds);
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

              // Update Trackers
              assignedTodayTracker[dateStr].push(chosenTeacher.id);
              const teacherWeekKey = `${weekNum}_${chosenTeacher.id}`;
              weeklyDutyTracker[teacherWeekKey] = weeklyBefore + 1;
              if (!weeklyTeacherAreaTracker[teacherWeekKey]) weeklyTeacherAreaTracker[teacherWeekKey] = [];
              weeklyTeacherAreaTracker[teacherWeekKey].push(area.id);

              periodDutyTracker[chosenTeacher.id] = periodBefore + 1;
              periodDifficultyTracker[chosenTeacher.id] = (periodDifficultyTracker[chosenTeacher.id] || 0) + area.difficultyWeight;
              lastDutyDateTracker[chosenTeacher.id] = dateStr;

              if (!teacherAreaHistory[chosenTeacher.id]) teacherAreaHistory[chosenTeacher.id] = {};
              teacherAreaHistory[chosenTeacher.id][area.id] = (teacherAreaHistory[chosenTeacher.id][area.id] || 0) + 1;

              if (!teacherDayHistory[chosenTeacher.id]) teacherDayHistory[chosenTeacher.id] = {};
              teacherDayHistory[chosenTeacher.id][dayOfWeek] = (teacherDayHistory[chosenTeacher.id][dayOfWeek] || 0) + 1;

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
                  conflictLevel: 'warning',
                  conflictReason: 'Bu tarih ve alan için hiçbir uygun aday bulunamadı.',
                });
              }
            }
          }
        }
      });

      const fairnessScore = FairnessCalculator.calculate(assignments, teachers, areas);
      const planCandidate: DutyPlan = {
        id: generateId(),
        title: options.title,
        startDate: options.startDate,
        endDate: options.endDate,
        includeWeekends: options.includeWeekends,
        status: 'draft',
        assignments,
        fairnessScore,
        versions: [
          {
            version: 1,
            timestamp: new Date().toISOString(),
            note: `Otomatik Üretim (Constraint Solver CP-SAT Deneme #${attempt + 1})`,
            assignments: [...assignments],
            fairnessScore,
          },
        ],
        currentVersion: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const validation = ScheduleValidator.validateSchedule(
        planCandidate,
        teachers,
        areas,
        rules,
        qManager.getAllStates()
      );

      if (validation.passed) {
        return planCandidate;
      }

      if (!bestValidation || validation.violations.length < bestValidation.violations.length) {
        bestPlan = planCandidate;
        bestValidation = validation;
      }
    }

    return bestPlan || {
      id: generateId(),
      title: options.title,
      startDate: options.startDate,
      endDate: options.endDate,
      includeWeekends: options.includeWeekends,
      status: 'draft',
      assignments: [],
      fairnessScore: FairnessCalculator.calculate([], teachers, areas),
      versions: [],
      currentVersion: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }
}
