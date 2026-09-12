import { DutyAssignment, FairnessScoreResult, Teacher, DutyArea } from '../../types';
import { hasFullWeekExemption } from '../../lib/exemption';

function blockOfTeacher(t: Teacher): string {
  if (t.role === 'Müdür Yardımcısı') return 'İdare';
  const branch = (t.branch || '').toLowerCase();
  const fixed = (t.fixedBlock || '').toLowerCase();
  if (fixed.includes('anasınıfı') || fixed.includes('okul öncesi') || fixed.includes('anaokulu') || branch.includes('anasınıfı') || branch.includes('okul öncesi') || branch.includes('anaokulu')) {
    return 'Okul Öncesi';
  }
  if (fixed.includes('özel eğitim') || branch.includes('özel eğitim')) {
    return 'Özel Eğitim';
  }
  return 'İlkokul';
}

export class FairnessCalculator {
  static calculate(
    assignments: DutyAssignment[],
    teachers: Teacher[],
    areas: DutyArea[]
  ): FairnessScoreResult {
    const validTeachers = teachers.filter((t) => t.active && !hasFullWeekExemption(t).exempt);

    if (assignments.length === 0 || validTeachers.length === 0) {
      return {
        overallScore: 100,
        dutyCountScore: 100,
        difficultyScore: 100,
        dayDistributionScore: 100,
        areaRotationScore: 100,
        fridayFairnessScore: 100,
        doubleDutyFairnessScore: 100,
        restBalanceScore: 100,
        weeklyMaxMinDiff: {},
        monthlyMaxMinDiff: {},
        yearlyMaxMinDiff: {},
        yearlyDoubleDutyMaxMinDiff: {},
        blockScores: {},
        explanations: ['Henüz atanmış nöbet görevi bulunmuyor.'],
      };
    }

    // Per-teacher tracking
    const teacherDutyCounts: Record<string, number> = {};
    const teacherDifficulty: Record<string, number> = {};
    const teacherFridayCounts: Record<string, number> = {};
    const teacherAreaCounts: Record<string, Record<string, number>> = {};
    const teacherAssignmentsByDate: Record<string, string[]> = {};

    validTeachers.forEach((t) => {
      teacherDutyCounts[t.id] = 0;
      teacherDifficulty[t.id] = 0;
      teacherFridayCounts[t.id] = 0;
      teacherAreaCounts[t.id] = {};
      teacherAssignmentsByDate[t.id] = [];
    });

    assignments.forEach((a) => {
      if (!a.teacherId || !teacherDutyCounts.hasOwnProperty(a.teacherId)) return;
      teacherDutyCounts[a.teacherId] = (teacherDutyCounts[a.teacherId] || 0) + 1;
      teacherDifficulty[a.teacherId] =
        (teacherDifficulty[a.teacherId] || 0) + (a.areaDifficulty || 3);
      teacherAssignmentsByDate[a.teacherId].push(a.date);

      if (a.dayOfWeek === 5) {
        teacherFridayCounts[a.teacherId] = (teacherFridayCounts[a.teacherId] || 0) + 1;
      }

      if (!teacherAreaCounts[a.teacherId]) teacherAreaCounts[a.teacherId] = {};
      teacherAreaCounts[a.teacherId][a.areaId] =
        (teacherAreaCounts[a.teacherId][a.areaId] || 0) + 1;
    });

    // Group teachers by block
    const blockMap: Record<string, Teacher[]> = {};
    validTeachers.forEach((t) => {
      const b = blockOfTeacher(t);
      if (!blockMap[b]) blockMap[b] = [];
      blockMap[b].push(t);
    });

    const weeklyMaxMinDiff: Record<string, { max: number; min: number; diff: number }> = {};
    const monthlyMaxMinDiff: Record<string, { max: number; min: number; diff: number }> = {};
    const yearlyMaxMinDiff: Record<string, { max: number; min: number; diff: number }> = {};
    const yearlyDoubleDutyMaxMinDiff: Record<string, { max: number; min: number; diff: number }> = {};
    const blockScores: Record<string, number> = {};

    const explanations: string[] = [];

    Object.keys(blockMap).forEach((blockName) => {
      const bTeachers = blockMap[blockName];
      if (bTeachers.length === 0) return;

      const planCounts = bTeachers.map((t) => teacherDutyCounts[t.id] || 0);
      const planMax = Math.max(...planCounts);
      const planMin = Math.min(...planCounts);
      weeklyMaxMinDiff[blockName] = { max: planMax, min: planMin, diff: planMax - planMin };
      monthlyMaxMinDiff[blockName] = { max: planMax, min: planMin, diff: planMax - planMin };

      const yearlyCounts = bTeachers.map((t) => (t.totalPastDuties || 0) + (teacherDutyCounts[t.id] || 0));
      const yMax = Math.max(...yearlyCounts);
      const yMin = Math.min(...yearlyCounts);
      yearlyMaxMinDiff[blockName] = { max: yMax, min: yMin, diff: yMax - yMin };

      const doubleCounts = bTeachers.map(
        (t) => (t.totalPastDoubleDuties || 0) + Math.max(0, (teacherDutyCounts[t.id] || 0) - 1)
      );
      const dMax = Math.max(...doubleCounts);
      const dMin = Math.min(...doubleCounts);
      yearlyDoubleDutyMaxMinDiff[blockName] = { max: dMax, min: dMin, diff: dMax - dMin };

      const bCountScore = this.computeDeviationScore(yearlyCounts);
      const bDoubleScore = this.computeDeviationScore(doubleCounts);
      const bBlockScore = Math.round(bCountScore * 0.6 + bDoubleScore * 0.4);
      blockScores[blockName] = bBlockScore;

      explanations.push(
        `📌 ${blockName} Bölümü: Yıllık toplam nöbet farkı ${yMax - yMin} (Min: ${yMin}, Max: ${yMax}), Yıllık çift nöbet farkı ${dMax - dMin} (Min: ${dMin}, Max: ${dMax}).`
      );
    });

    // 1. Global Duty Count Score
    const allYearlyCounts = validTeachers.map(
      (t) => (t.totalPastDuties || 0) + (teacherDutyCounts[t.id] || 0)
    );
    const countScore = this.computeDeviationScore(allYearlyCounts);

    // 2. Difficulty Score
    const diffs = Object.values(teacherDifficulty);
    const difficultyScore = this.computeDeviationScore(diffs);

    // 3. Friday Fairness Score
    const fridays = Object.values(teacherFridayCounts);
    const fridayScore = this.computeDeviationScore(fridays);

    // 4. Area Rotation Score
    let rotationScoreSum = 0;
    validTeachers.forEach((t) => {
      const distinctAreas = Object.keys(teacherAreaCounts[t.id] || {}).length;
      const totalDuties = teacherDutyCounts[t.id] || 0;
      if (totalDuties <= 1) {
        rotationScoreSum += 100;
      } else {
        const ratio = Math.min(1, distinctAreas / Math.min(totalDuties, Math.max(1, areas.length - 1)));
        rotationScoreSum += Math.round(ratio * 100);
      }
    });
    const areaRotationScore = Math.round(rotationScoreSum / validTeachers.length);

    // 5. Double Duty Fairness Score
    const allDoubleCounts = validTeachers.map(
      (t) => (t.totalPastDoubleDuties || 0) + Math.max(0, (teacherDutyCounts[t.id] || 0) - 1)
    );
    const doubleDutyFairnessScore = this.computeDeviationScore(allDoubleCounts);

    // 6. Rest Balance Score
    let restScoreSum = 0;
    validTeachers.forEach((t) => {
      const dates = teacherAssignmentsByDate[t.id].sort();
      if (dates.length <= 1) {
        restScoreSum += 100;
      } else {
        let minGap = 999;
        for (let i = 1; i < dates.length; i++) {
          const d1 = new Date(dates[i - 1] + 'T00:00:00');
          const d2 = new Date(dates[i] + 'T00:00:00');
          const gap = Math.round((d2.getTime() - d1.getTime()) / (1000 * 60 * 60 * 24));
          if (gap < minGap) minGap = gap;
        }
        if (minGap >= 3) restScoreSum += 100;
        else if (minGap === 2) restScoreSum += 85;
        else if (minGap === 1) restScoreSum += 50;
        else restScoreSum += 30;
      }
    });
    const restBalanceScore = Math.round(restScoreSum / validTeachers.length);

    // 7. Day Distribution Score
    const dayDistributionScore = Math.round(countScore * 0.5 + fridayScore * 0.5);

    // Overall Weighted Fairness Score
    const overallScore = Math.round(
      countScore * 0.35 +
      doubleDutyFairnessScore * 0.20 +
      difficultyScore * 0.15 +
      areaRotationScore * 0.10 +
      fridayScore * 0.10 +
      restBalanceScore * 0.10
    );

    return {
      overallScore: Math.min(100, Math.max(0, overallScore)),
      dutyCountScore: Math.min(100, Math.max(0, countScore)),
      difficultyScore: Math.min(100, Math.max(0, difficultyScore)),
      dayDistributionScore: Math.min(100, Math.max(0, dayDistributionScore)),
      areaRotationScore: Math.min(100, Math.max(0, areaRotationScore)),
      fridayFairnessScore: Math.min(100, Math.max(0, fridayScore)),
      doubleDutyFairnessScore: Math.min(100, Math.max(0, doubleDutyFairnessScore)),
      restBalanceScore: Math.min(100, Math.max(0, restBalanceScore)),
      weeklyMaxMinDiff,
      monthlyMaxMinDiff,
      yearlyMaxMinDiff,
      yearlyDoubleDutyMaxMinDiff,
      blockScores,
      explanations,
    };
  }

  private static computeDeviationScore(values: number[]): number {
    if (values.length <= 1) return 100;
    const avg = values.reduce((a, b) => a + b, 0) / values.length;
    if (avg === 0) return 100;
    const maxVal = Math.max(...values);
    const minVal = Math.min(...values);
    const diff = maxVal - minVal;
    
    // Strict penalty for max-min difference
    if (diff <= 1) return 100;
    if (diff === 2) return 85;
    if (diff === 3) return 70;
    
    const variance =
      values.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0) / values.length;
    const stdDev = Math.sqrt(variance);
    const relativeDev = stdDev / (avg || 1);
    const score = Math.max(30, Math.round(100 - relativeDev * 90 - (diff - 1) * 10));
    return score;
  }

  /**
   * Dynamically evaluates candidate impact for in-loop candidate selection in solver.
   */
  public static calculateCandidateImpact(
    t: Teacher,
    slotDayOfWeek: number,
    slotAreaId: string,
    slotAreaType: string,
    currentDutyCount: number,
    currentDoubleDutyCount: number,
    teacherDayHistory: Record<number, number>,
    teacherAreaHistory: Record<string, number>,
    blockAverageDuties: number
  ): number {
    let score = 500; // Base score

    // 1. Telafi Score: Total yearly duties below block average gets huge bonus
    const yearlyTotal = (t.totalPastDuties || 0) + currentDutyCount;
    const diffFromAvg = blockAverageDuties - yearlyTotal;
    score += diffFromAvg * 80;

    // 2. Double Duty Penalty / Bonus
    const yearlyDouble = (t.totalPastDoubleDuties || 0) + currentDoubleDutyCount;
    score -= yearlyDouble * 40;

    // 3. Day Frequency Penalty: Higher count on this specific day of week penalized
    const dayFreq = teacherDayHistory[slotDayOfWeek] || 0;
    score -= dayFreq * 50;

    // 4. Area Frequency Penalty: Repeating same area penalized
    const areaFreq = teacherAreaHistory[slotAreaId] || 0;
    score -= areaFreq * 60;

    return score;
  }
}
