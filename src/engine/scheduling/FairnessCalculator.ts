import { DutyAssignment, FairnessScoreResult, Teacher, DutyArea } from '../../types';
import { hasFullWeekExemption } from '../../lib/exemption';

export class FairnessCalculator {
  static calculate(
    assignments: DutyAssignment[],
    teachers: Teacher[],
    areas: DutyArea[]
  ): FairnessScoreResult {
    // Kısmi (gün bazlı) muafiyeti olan öğretmenler adalet hesabına DAHİL edilir;
    // yalnızca tam hafta muaf olanlar hariç tutulur.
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
        explanations: ['Henüz atanmış nöbet görevi bulunmuyor.'],
      };
    }

    // Maps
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

    // 1. Duty Count Score
    const counts = Object.values(teacherDutyCounts);
    const countScore = this.computeDeviationScore(counts);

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
    const doubleDutyCounts = validTeachers.map((t) => Math.max(0, (teacherDutyCounts[t.id] || 0) - 1));
    const doubleDutyFairnessScore = this.computeDeviationScore(doubleDutyCounts);

    // 6. Rest Balance Score (Average gap between duties)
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
      countScore * 0.30 +
      difficultyScore * 0.20 +
      areaRotationScore * 0.15 +
      fridayScore * 0.15 +
      doubleDutyFairnessScore * 0.10 +
      restBalanceScore * 0.10
    );

    const explanations: string[] = [];
    if (countScore >= 90) {
      explanations.push('Öğretmenler arası nöbet sayısı dağılımı mükemmel dengelendi.');
    } else {
      explanations.push(`Nöbet sayısı farkı: En az ${Math.min(...counts)}, en çok ${Math.max(...counts)} nöbet.`);
    }

    if (difficultyScore >= 85) {
      explanations.push('Bahçe ve giriş gibi zor alanlar öğretmenler arasında adilce paylaştırıldı.');
    } else {
      explanations.push('Zorluk puanı yükünde kısmi dengesizlik gözlemlendi.');
    }

    if (fridayScore >= 90) {
      explanations.push('Cuma nöbetleri eşit şekilde dağıtıldı.');
    }

    if (doubleDutyFairnessScore >= 90) {
      explanations.push('Çift nöbet yükü öğretmenler arasında tam adil sırayla (FIFO döngü) paylaştırıldı.');
    }

    return {
      overallScore: Math.min(100, Math.max(0, overallScore)),
      dutyCountScore: Math.min(100, Math.max(0, countScore)),
      difficultyScore: Math.min(100, Math.max(0, difficultyScore)),
      dayDistributionScore: Math.min(100, Math.max(0, dayDistributionScore)),
      areaRotationScore: Math.min(100, Math.max(0, areaRotationScore)),
      fridayFairnessScore: Math.min(100, Math.max(0, fridayScore)),
      doubleDutyFairnessScore: Math.min(100, Math.max(0, doubleDutyFairnessScore)),
      restBalanceScore: Math.min(100, Math.max(0, restBalanceScore)),
      explanations,
    };
  }

  private static computeDeviationScore(values: number[]): number {
    if (values.length <= 1) return 100;
    const avg = values.reduce((a, b) => a + b, 0) / values.length;
    if (avg === 0) return 100;
    const variance =
      values.reduce((sum, val) => sum + Math.pow(val - avg, 2), 0) / values.length;
    const stdDev = Math.sqrt(variance);
    const relativeDev = stdDev / (avg || 1);
    const score = Math.max(40, Math.round(100 - relativeDev * 80));
    return score;
  }
}
