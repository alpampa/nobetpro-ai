import {
  DutyAssignment,
  Teacher,
  DutyArea,
  CalendarEvent,
  DutyRuleConfig,
  DutyPlan,
} from '../../types';
import { generateId, getDayNameTR, getWeekNumber, toLocalDateISO } from '../../lib/utils';
import { hasFullWeekExemption, isExemptOnDay } from '../../lib/exemption';
import { DoubleDutyQueueManager, isFirstGradeTeacher } from './DoubleDutyQueueManager';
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

interface RequiredSlot {
  dateStr: string;
  dayOfWeek: number;
  weekNum: number;
  area: DutyArea;
  areaType: string;
}

export class ConstraintSolver {
  /**
   * Solve scheduling problem using Recursive Backtracking with Strict A-B-A-B Area Rotation & Automatic Validation Gatekeeper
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
    const validTeachers = teachers.filter((t) => t.active && !hasFullWeekExemption(t).exempt);

    // Group teachers by block
    const blockGroups: Record<string, Teacher[]> = {};
    validTeachers.forEach((t) => {
      const block =
        t.fixedBlock ||
        (t.branch.toLowerCase().includes('anasınıfı') || t.branch.toLowerCase().includes('okul öncesi')
          ? 'Okul Öncesi'
          : t.branch.toLowerCase().includes('özel eğitim')
          ? 'Özel Eğitim'
          : 'İlkokul');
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

    // 2. Build list of ALL required slots
    const allSlots: RequiredSlot[] = [];
    activeDates.forEach(({ dateStr, dayOfWeek, weekNum }) => {
      activeAreas.forEach((area) => {
        // includeWeekends=true ise hafta sonu günleri için alanın activeDays kısıtı esnetilir
        const weekendOverride =
          options.includeWeekends && (dayOfWeek === 0 || dayOfWeek === 6);
        if (weekendOverride || !area.activeDays || area.activeDays.includes(dayOfWeek)) {
          let requiredCount = area.requiredTeachers || 1;

          const isAnaokuluArea =
            area.block === 'Okul Öncesi' ||
            area.block === 'Anaokulu' ||
            area.name.toLowerCase().includes('anasınıfı');

          const isOzelEgitimArea =
            area.block === 'Özel Eğitim' || area.name.toLowerCase().includes('özel eğitim');

          if (isAnaokuluArea || isOzelEgitimArea) {
            const blockKey = isAnaokuluArea ? 'Okul Öncesi' : 'Özel Eğitim';
            const bTeachers = blockGroups[blockKey] || [];
            if (bTeachers.length >= 3 && (dayOfWeek === 4 || dayOfWeek === 5)) {
              requiredCount = Math.max(requiredCount, 2);
            }
          }

          const areaType = area.areaType || (area.name.toLowerCase().includes('bahçe') ? 'bahce' : 'kat');

          for (let s = 0; s < requiredCount; s++) {
            allSlots.push({
              dateStr,
              dayOfWeek,
              weekNum,
              area,
              areaType,
            });
          }
        }
      });
    });

    // 3. Pre-calculate exact duty target caps per teacher per block
    const teacherMaxBudget: Record<string, number> = {};
    const teacherMinBudget: Record<string, number> = {};

    Object.keys(blockGroups).forEach((block) => {
      const bTeachers = blockGroups[block];
      if (bTeachers.length === 0) return;

      const slotsForBlock = allSlots.filter((slot) => {
        if (block === 'Okul Öncesi') {
          return (
            slot.area.block === 'Okul Öncesi' ||
            slot.area.block === 'Anaokulu' ||
            slot.area.name.toLowerCase().includes('anasınıfı') ||
            slot.area.name.toLowerCase().includes('okul öncesi')
          );
        }
        if (block === 'Özel Eğitim') {
          return slot.area.block === 'Özel Eğitim' || slot.area.name.toLowerCase().includes('özel eğitim');
        }
        const isOkulOncesi =
          slot.area.block === 'Okul Öncesi' ||
          slot.area.block === 'Anaokulu' ||
          slot.area.name.toLowerCase().includes('anasınıfı') ||
          slot.area.name.toLowerCase().includes('okul öncesi');
        const isOzelEgitim =
          slot.area.block === 'Özel Eğitim' || slot.area.name.toLowerCase().includes('özel eğitim');
        return !isOkulOncesi && !isOzelEgitim;
      }).length;

      const count = bTeachers.length;
      const baseShare = Math.floor(slotsForBlock / count);
      const remainder = slotsForBlock % count;

      // Sort by totalPastDuties ASCENDING; 1st grade teachers go LAST so non-1st grade teachers get extra/double duties first
      const sortedByPast = [...bTeachers].sort((a, b) => {
        const aIs1 = isFirstGradeTeacher(a) ? 1 : 0;
        const bIs1 = isFirstGradeTeacher(b) ? 1 : 0;
        if (aIs1 !== bIs1) return aIs1 - bIs1; // 1st grade teachers go LAST
        return (a.totalPastDuties || 0) - (b.totalPastDuties || 0) || a.name.localeCompare(b.name, 'tr');
      });

      sortedByPast.forEach((t, index) => {
        const maxB = index < remainder ? baseShare + 1 : baseShare;
        teacherMaxBudget[t.id] = maxB;
        teacherMinBudget[t.id] = baseShare;
      });
    });

    // Attempt Solver runs
    let bestPlan: DutyPlan | null = null;
    let bestValidation: ValidationReport | null = null;
    // PERFORMANS: Geri izleme (backtracking) büyük planlarda üstel büyür; her deneme
    // için zaman bütçesi verilir, süre aşılırsa hızlı (greedy) doldurma devreye girer.
    const maxAttempts = 4;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const assignedTeachersPerSlot: (Teacher | null)[] = new Array(allSlots.length).fill(null);
      const periodDutyTracker: Record<string, number> = {};
      const dailyAssigned: Record<string, string[]> = {};
      const teacherWeeklyAreas: Record<string, Record<number, string[]>> = {};
      const teacherWeeklyDays: Record<string, Record<number, number[]>> = {};
      const lastDutyDateTracker: Record<string, string> = {};
      const teacherLastAreaId: Record<string, string> = {};
      const teacherLastAreaType: Record<string, string> = {};
      const teacherAreaCounts: Record<string, Record<string, number>> = {};

      validTeachers.forEach((t) => {
        periodDutyTracker[t.id] = 0;
        teacherWeeklyAreas[t.id] = {};
        teacherWeeklyDays[t.id] = {};
        teacherAreaCounts[t.id] = {};
        if (t.lastDutyDate) lastDutyDateTracker[t.id] = t.lastDutyDate;
      });

      // Her deneme için arama zaman bütçesi (ms) — UI kilitlenmesini önler
      const attemptDeadline = Date.now() + 2500;

      // Helper: Hard Constraint Check for Backtracking Candidate
      const isCandidateAllowed = (teacher: Teacher, slot: RequiredSlot): boolean => {
        const isAnaokuluArea =
          slot.area.block === 'Okul Öncesi' ||
          slot.area.block === 'Anaokulu' ||
          slot.area.name.toLowerCase().includes('anasınıfı');

        const isAnaokuluTeacher =
          teacher.fixedBlock === 'Okul Öncesi' ||
          teacher.fixedBlock === 'Anaokulu' ||
          teacher.branch.toLowerCase().includes('anasınıfı') ||
          teacher.branch.toLowerCase().includes('okul öncesi');

        if (isAnaokuluArea && !isAnaokuluTeacher) return false;
        if (!isAnaokuluArea && isAnaokuluTeacher) return false;

        const isOzelEgitimArea =
          slot.area.block === 'Özel Eğitim' || slot.area.name.toLowerCase().includes('özel eğitim');

        const isOzelEgitimTeacher =
          teacher.fixedBlock === 'Özel Eğitim' || teacher.branch.toLowerCase().includes('özel eğitim');

        if (isOzelEgitimArea && !isOzelEgitimTeacher) return false;
        if (!isOzelEgitimArea && isOzelEgitimTeacher) return false;

        const isMdArea = slot.area.block === 'İdare' || slot.area.name.toLowerCase().includes('müdür yardımcısı');
        if (isMdArea && teacher.role !== 'Müdür Yardımcısı') return false;
        if (!isMdArea && teacher.role === 'Müdür Yardımcısı') return false;

        // Haftalık limit KESİN bir üst sınırdır (özel bloklar dahil): limit dolduysa atama yapılamaz.
        {
          const weekCountNow = (teacherWeeklyDays[teacher.id]?.[slot.weekNum] || []).length;
          if (weekCountNow >= teacher.weeklyLimit) return false;
        }

        // Leaves & Exemptions (gün bazlı kısmi muafiyet destekli)
        if (isExemptOnDay(teacher, slot.dayOfWeek).exempt) return false;
        if (teacher.leaves?.some((l) => slot.dateStr >= l.startDate && slot.dateStr <= l.endDate)) return false;

        // Availability
        if (teacher.availability?.[slot.dayOfWeek] === 'unavailable') return false;

        // Same day multiple duties
        const todayList = dailyAssigned[slot.dateStr] || [];
        if (todayList.includes(teacher.id)) return false;

        // Fixed Block match
        if (rules.hard.enforceFixedBlockOnly && teacher.fixedBlock && teacher.fixedBlock !== slot.area.block) {
          return false;
        }

        // Budget limit check
        const currentCount = periodDutyTracker[teacher.id] || 0;
        const maxAllowed = teacherMaxBudget[teacher.id] ?? 99;
        if (currentCount >= maxAllowed) return false;

        const isSpecialBlock = isAnaokuluTeacher || isOzelEgitimTeacher;

        // STRICT AREA ROTATION: A teacher CANNOT be assigned to the same areaType or areaId twice in a row!
        if (!isSpecialBlock) {
          if (
            teacherLastAreaId[teacher.id] === slot.area.id ||
            teacherLastAreaType[teacher.id] === slot.areaType
          ) {
            return false; // Consecutive same area/areaType forbidden! Must alternate Bahçe -> Kat -> Bahçe -> Kat!
          }

          const maxAreaCap = Math.ceil(maxAllowed / 2);
          const areaCountSoFar = teacherAreaCounts[teacher.id]?.[slot.area.id] || 0;
          if (areaCountSoFar >= maxAreaCap) {
            return false;
          }
        }

        // KESİNLİKLE YASAK ÇİFT NÖBET GÜN KOMBİNASYONLARI (AYNI HAFTA İÇİNDE):
        // 1) Pazartesi (1) ve Cuma (5) ÇİFT NÖBETİ KESİNLİKLE YASAKTIR!
        // 2) Ardışık gün nöbetleri KESİNLİKLE YASAKTIR! (En az 1 veya 2 gün aralık olmalıdır)
        if (!isSpecialBlock) {
          const existingDaysInWeek = teacherWeeklyDays[teacher.id]?.[slot.weekNum] || [];
          if (existingDaysInWeek.length > 0) {
            const currentDay = slot.dayOfWeek;
            for (const prevDay of existingDaysInWeek) {
              const minDay = Math.min(prevDay, currentDay);
              const maxDay = Math.max(prevDay, currentDay);

              // PAZARTESİ - CUMA ÇİFT NÖBETİ KESİNLİKLE YASAK!
              if (minDay === 1 && maxDay === 5) {
                return false;
              }

              // ARDIŞIK GÜN ÇİFT NÖBETİ YASAK! (minDaysBetweenDuties kuralına göre boşluk)
              const requiredGap = Math.max(2, (rules.hard.minDaysBetweenDuties || 1) + 1);
              if (maxDay - minDay < requiredGap) {
                return false;
              }
            }
          }
        }

        // ACROSS-WEEK SPACING RULE:
        // Cuma günü nöbet tutan öğretmen takip eden haftanın Pazartesi günü nöbet tutamaz (3 gün fark)
        if (!isSpecialBlock && lastDutyDateTracker[teacher.id]) {
          const lastD = new Date(lastDutyDateTracker[teacher.id] + 'T00:00:00');
          const currD = new Date(slot.dateStr + 'T00:00:00');
          const diffDays = Math.round((currD.getTime() - lastD.getTime()) / (1000 * 60 * 60 * 24));

          if (diffDays <= 1) return false; // Consecutive workdays forbidden

          if (diffDays <= 3 && lastD.getDay() === 5 && currD.getDay() === 1) {
            return false; // Cuma -> Pazartesi geçişi KESİNLİKLE YASAK!
          }
        }

        // Same week area rotation check
        if (!isSpecialBlock) {
          const areasInWeek = teacherWeeklyAreas[teacher.id]?.[slot.weekNum] || [];
          if (areasInWeek.includes(slot.area.id)) return false;
        }

        return true;
      };

      const currentPeriodCount = (tId: string): number => periodDutyTracker[tId] || 0;

      // Recursive Backtracking function
      const backtrack = (slotIdx: number): boolean => {
        // Zaman bütçesi aşıldıysa aramayı bırak (greedy doldurma devralır)
        if (Date.now() > attemptDeadline) {
          return false;
        }

        if (slotIdx >= allSlots.length) {
          return true; // All slots filled!
        }

        const slot = allSlots[slotIdx];
        const candidateTeachers = validTeachers.filter((t) => isCandidateAllowed(t, slot));

        const block = slot.area.block || 'İlkokul';

        // Tie-breaker shuffling with priority: Prefer 2-day gap (Pzt-Prş: 1,4 or Salı-Cuma: 2,5)
        candidateTeachers.sort((a, b) => {
          // Tier 1: Weekly Duty Coverage (CRITICAL)
          // Teachers with 0 duties in THIS WEEK MUST come BEFORE teachers who already have 1 duty in this week!
          const weekDaysA = (teacherWeeklyDays[a.id]?.[slot.weekNum] || []).length;
          const weekDaysB = (teacherWeeklyDays[b.id]?.[slot.weekNum] || []).length;
          if (weekDaysA !== weekDaysB) {
            return weekDaysA - weekDaysB;
          }

          // Tier 2: Period Duty Balance
          const countDiff = currentPeriodCount(a.id) - currentPeriodCount(b.id);
          if (countDiff !== 0) return countDiff;

          // Tier 3: Double Duty FIFO Queue Priority
          const qPriorityA = qManager.getQueuePriority(a.id, block);
          const qPriorityB = qManager.getQueuePriority(b.id, block);
          if (qPriorityA !== qPriorityB) return qPriorityB - qPriorityA;

          // Tier 4: Double Duty Day Spacing Bonus (Dynamic rotation per week for variety)
          if (weekDaysA > 0 && weekDaysB > 0) {
            const existingDaysA = teacherWeeklyDays[a.id]?.[slot.weekNum] || [];
            const existingDaysB = teacherWeeklyDays[b.id]?.[slot.weekNum] || [];

            const getDayPairScore = (firstDay: number, currentDay: number, week: number) => {
              const minD = Math.min(firstDay, currentDay);
              const maxD = Math.max(firstDay, currentDay);

              if (minD === 1 && maxD === 5) return -1000; // Pzt-Cum FORBIDDEN
              if (maxD - minD <= 1) return -1000; // Consecutive FORBIDDEN

              const weekMod = week % 3;
              if (weekMod === 1) {
                if (minD === 2 && maxD === 5) return 150; // Sal-Cum
                if (minD === 1 && maxD === 4) return 140; // Pzt-Prş
                if (minD === 1 && maxD === 3) return 110; // Pzt-Çrş
                if (minD === 2 && maxD === 4) return 110; // Sal-Prş
                if (minD === 3 && maxD === 5) return 110; // Çrş-Cum
              } else if (weekMod === 2) {
                if (minD === 1 && maxD === 3) return 150; // Pzt-Çrş
                if (minD === 2 && maxD === 4) return 140; // Sal-Prş
                if (minD === 1 && maxD === 4) return 110; // Pzt-Prş
                if (minD === 2 && maxD === 5) return 110; // Sal-Cum
                if (minD === 3 && maxD === 5) return 110; // Çrş-Cum
              } else {
                if (minD === 3 && maxD === 5) return 150; // Çrş-Cum
                if (minD === 1 && maxD === 4) return 140; // Pzt-Prş
                if (minD === 2 && maxD === 5) return 110; // Sal-Cum
                if (minD === 1 && maxD === 3) return 110; // Pzt-Çrş
                if (minD === 2 && maxD === 4) return 110; // Sal-Prş
              }
              return 50;
            };

            let bonusA = 0;
            if (existingDaysA.length > 0) {
              bonusA = getDayPairScore(existingDaysA[0], slot.dayOfWeek, slot.weekNum);
            }

            let bonusB = 0;
            if (existingDaysB.length > 0) {
              bonusB = getDayPairScore(existingDaysB[0], slot.dayOfWeek, slot.weekNum);
            }

            if (bonusA !== bonusB) return bonusB - bonusA;
          }

          // Tier 5: Past Duties / Deterministic Equity
          return (a.totalPastDuties || 0) - (b.totalPastDuties || 0) || a.name.localeCompare(b.name, 'tr');
        });

        for (const t of candidateTeachers) {
          assignedTeachersPerSlot[slotIdx] = t;
          periodDutyTracker[t.id] = (periodDutyTracker[t.id] || 0) + 1;

          if (!dailyAssigned[slot.dateStr]) dailyAssigned[slot.dateStr] = [];
          dailyAssigned[slot.dateStr].push(t.id);

          if (!teacherWeeklyAreas[t.id][slot.weekNum]) teacherWeeklyAreas[t.id][slot.weekNum] = [];
          teacherWeeklyAreas[t.id][slot.weekNum].push(slot.area.id);

          if (!teacherWeeklyDays[t.id][slot.weekNum]) teacherWeeklyDays[t.id][slot.weekNum] = [];
          teacherWeeklyDays[t.id][slot.weekNum].push(slot.dayOfWeek);

          if (!teacherAreaCounts[t.id][slot.area.id]) teacherAreaCounts[t.id][slot.area.id] = 0;
          teacherAreaCounts[t.id][slot.area.id] += 1;

          const prevLastDate = lastDutyDateTracker[t.id];
          lastDutyDateTracker[t.id] = slot.dateStr;

          const prevLastArea = teacherLastAreaId[t.id];
          teacherLastAreaId[t.id] = slot.area.id;

          const prevLastAreaType = teacherLastAreaType[t.id];
          teacherLastAreaType[t.id] = slot.areaType;

          if (backtrack(slotIdx + 1)) {
            return true;
          }

          // Backtrack undo
          assignedTeachersPerSlot[slotIdx] = null;
          periodDutyTracker[t.id] -= 1;
          dailyAssigned[slot.dateStr].pop();
          teacherWeeklyAreas[t.id][slot.weekNum].pop();
          teacherWeeklyDays[t.id][slot.weekNum].pop();
          teacherAreaCounts[t.id][slot.area.id] -= 1;
          if (prevLastDate) lastDutyDateTracker[t.id] = prevLastDate;
          else delete lastDutyDateTracker[t.id];

          if (prevLastArea) teacherLastAreaId[t.id] = prevLastArea;
          else delete teacherLastAreaId[t.id];

          if (prevLastAreaType) teacherLastAreaType[t.id] = prevLastAreaType;
          else delete teacherLastAreaType[t.id];
        }

        return false;
      };

      const solved = backtrack(0);

      // Zaman aşımı nedeniyle çözülemediyse: kalan boş yuvaları hızlı doldur
      // (Aday filtreleri aynen uygulanır: Pzt+Cuma, ardışık gün, alan rotasyonu vb.)
      if (!solved) {
        for (let i = 0; i < allSlots.length; i++) {
          if (assignedTeachersPerSlot[i]) continue;

          const slot = allSlots[i];
          const cands = validTeachers.filter((t) => isCandidateAllowed(t, slot));
          cands.sort((a, b) => {
            const wa = (teacherWeeklyDays[a.id]?.[slot.weekNum] || []).length;
            const wb = (teacherWeeklyDays[b.id]?.[slot.weekNum] || []).length;
            if (wa !== wb) return wa - wb;
            return (periodDutyTracker[a.id] || 0) - (periodDutyTracker[b.id] || 0);
          });

          const pick = cands[0];
          if (!pick) continue;

          assignedTeachersPerSlot[i] = pick;
          periodDutyTracker[pick.id] = (periodDutyTracker[pick.id] || 0) + 1;

          if (!dailyAssigned[slot.dateStr]) dailyAssigned[slot.dateStr] = [];
          dailyAssigned[slot.dateStr].push(pick.id);

          if (!teacherWeeklyAreas[pick.id][slot.weekNum]) teacherWeeklyAreas[pick.id][slot.weekNum] = [];
          teacherWeeklyAreas[pick.id][slot.weekNum].push(slot.area.id);

          if (!teacherWeeklyDays[pick.id][slot.weekNum]) teacherWeeklyDays[pick.id][slot.weekNum] = [];
          teacherWeeklyDays[pick.id][slot.weekNum].push(slot.dayOfWeek);

          if (!teacherAreaCounts[pick.id][slot.area.id]) teacherAreaCounts[pick.id][slot.area.id] = 0;
          teacherAreaCounts[pick.id][slot.area.id] += 1;

          lastDutyDateTracker[pick.id] = slot.dateStr;
          teacherLastAreaId[pick.id] = slot.area.id;
          teacherLastAreaType[pick.id] = slot.areaType;
        }
      }

      const assignments: DutyAssignment[] = [];

      allSlots.forEach((slot, index) => {
        const chosenTeacher = assignedTeachersPerSlot[index];
        if (chosenTeacher) {
          const isSpecialBlock =
            chosenTeacher.fixedBlock === 'Okul Öncesi' ||
            chosenTeacher.fixedBlock === 'Anaokulu' ||
            chosenTeacher.fixedBlock === 'Özel Eğitim' ||
            chosenTeacher.branch.toLowerCase().includes('anasınıfı') ||
            chosenTeacher.branch.toLowerCase().includes('özel eğitim');

          const weekCount = (teacherWeeklyAreas[chosenTeacher.id]?.[slot.weekNum] || []).length;
          if (!isSpecialBlock && weekCount > chosenTeacher.weeklyLimit) {
            const block = chosenTeacher.fixedBlock || 'İlkokul';
            const blockTeacherIds = validTeachers
              .filter((vt) => (vt.fixedBlock || 'İlkokul') === block)
              .map((vt) => vt.id);
            qManager.recordDoubleDuty(chosenTeacher.id, block, blockTeacherIds);
          }

          assignments.push({
            id: generateId(),
            date: slot.dateStr,
            dayOfWeek: slot.dayOfWeek,
            dayName: getDayNameTR(slot.dateStr),
            areaId: slot.area.id,
            areaName: slot.area.name,
            areaBlock: slot.area.block,
            areaDifficulty: slot.area.difficultyWeight || 1,
            teacherId: chosenTeacher.id,
            teacherName: chosenTeacher.name,
            teacherRole: chosenTeacher.role,
            isLocked: false,
            explanation: `${slot.area.name} nöbetine dönüşümlü (A-B-A-B) rotasyonla atandı.`,
            conflictLevel: 'none',
          });
        } else {
          assignments.push({
            id: generateId(),
            date: slot.dateStr,
            dayOfWeek: slot.dayOfWeek,
            dayName: getDayNameTR(slot.dateStr),
            areaId: slot.area.id,
            areaName: slot.area.name,
            areaBlock: slot.area.block,
            areaDifficulty: slot.area.difficultyWeight || 1,
            teacherId: null,
            teacherName: 'Atanmadı (Boş Görev)',
            teacherRole: 'Öğretmen',
            isLocked: false,
            conflictLevel: 'warning',
            conflictReason: 'Bu tarih ve alan için hiçbir uygun aday bulunamadı.',
          });
        }
      });

      const fairnessScore = FairnessCalculator.calculate(assignments, teachers, areas);

      const candidatePlan: DutyPlan = {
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
            note: 'Otomatik Üretim (Strict A-B-A-B Rotation Solver)',
            assignments: [...assignments],
            fairnessScore,
          },
        ],
        currentVersion: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      // Automatic Validation Gatekeeper Check
      const validation = ScheduleValidator.validateSchedule(
        candidatePlan,
        teachers,
        areas,
        rules,
        qManager.getAllStates()
      );

      if (validation.passed) {
        return candidatePlan;
      }

      if (!bestValidation || validation.violations.length < bestValidation.violations.length) {
        bestPlan = candidatePlan;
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
