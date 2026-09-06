import { DutyAssignment, FairnessScoreResult, Teacher, DutyArea } from '../../types';

export class FairnessCalculator {
  static calculate(
    assignments: DutyAssignment[],
    teachers: Teacher[],
    areas: DutyArea[]
  ): FairnessScoreResult {
    const validTeachers = teachers.filter(
      (t) => t.active && !t.exemptions?.some((e) => e.active)
    );

    if (assignments.length === 0 || validTeachers.length === 0) {
      return {
        overallScore: 100,
        dutyCountScore: 100,
        difficultyScore: 100,
        dayDistributionScore: 100,
        areaRotationScore: 100,
        fridayFairnessScore: 100,
        explanations: ['Henüz atanmış nöbet görevi bulunmuyor.'],
      };
    }

    // Haritalar
    const teacherDutyCounts: Record<string, number> = {};
    const teacherDifficulty: Record<string, number> = {};
    const teacherFridayCounts: Record<string, number> = {};
    const teacherAreaCounts: Record<string, Record<string, number>> = {};

    validTeachers.forEach((t) => {
      teacherDutyCounts[t.id] = 0;
      teacherDifficulty[t.id] = 0;
      teacherFridayCounts[t.id] = 0;
      teacherAreaCounts[t.id] = {};
    });

    assignments.forEach((a) => {
      if (!a.teacherId || !teacherDutyCounts.hasOwnProperty(a.teacherId)) return;
      teacherDutyCounts[a.teacherId] = (teacherDutyCounts[a.teacherId] || 0) + 1;
      teacherDifficulty[a.teacherId] =
        (teacherDifficulty[a.teacherId] || 0) + (a.areaDifficulty || 3);

      if (a.dayOfWeek === 5) {
        teacherFridayCounts[a.teacherId] = (teacherFridayCounts[a.teacherId] || 0) + 1;
      }

      if (!teacherAreaCounts[a.teacherId]) teacherAreaCounts[a.teacherId] = {};
      teacherAreaCounts[a.teacherId][a.areaId] =
        (teacherAreaCounts[a.teacherId][a.areaId] || 0) + 1;
    });

    // 1. Nöbet Sayısı Dengesi (Duty Count Score)
    const counts = Object.values(teacherDutyCounts);
    const countScore = this.computeDeviationScore(counts);

    // 2. Zorluk Puanı Dengesi (Difficulty Score)
    const diffs = Object.values(teacherDifficulty);
    const difficultyScore = this.computeDeviationScore(diffs);

    // 3. Cuma Nöbeti Dengesi (Friday Fairness Score)
    const fridays = Object.values(teacherFridayCounts);
    const fridayScore = this.computeDeviationScore(fridays);

    // 4. Alan Rotasyonu Dengesi (Area Rotation Score)
    let rotationScoreSum = 0;
    validTeachers.forEach((t) => {
      const distinctAreas = Object.keys(teacherAreaCounts[t.id] || {}).length;
      const totalDuties = teacherDutyCounts[t.id] || 0;
      if (totalDuties <= 1) {
        rotationScoreSum += 100;
      } else {
        // En az 2 veya 3 farklı alanda nöbet tutması rotasyonu artırır
        const ratio = Math.min(1, distinctAreas / Math.min(totalDuties, Math.max(1, areas.length - 1)));
        rotationScoreSum += Math.round(ratio * 100);
      }
    });
    const areaRotationScore = Math.round(rotationScoreSum / validTeachers.length);

    // 5. Gün Dağılımı Dengesi
    const dayDistributionScore = Math.round((countScore * 0.5) + (fridayScore * 0.5));

    // Ağırlıklı Genel Adalet Skoru
    const overallScore = Math.round(
      countScore * 0.35 +
      difficultyScore * 0.25 +
      areaRotationScore * 0.20 +
      fridayScore * 0.20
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

    return {
      overallScore: Math.min(100, Math.max(0, overallScore)),
      dutyCountScore: Math.min(100, Math.max(0, countScore)),
      difficultyScore: Math.min(100, Math.max(0, difficultyScore)),
      dayDistributionScore: Math.min(100, Math.max(0, dayDistributionScore)),
      areaRotationScore: Math.min(100, Math.max(0, areaRotationScore)),
      fridayFairnessScore: Math.min(100, Math.max(0, fridayScore)),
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
    // Standart sapma 0 ise 100, ortalamanın %50'si kadar sapma varsa ~60 puan
    const relativeDev = stdDev / (avg || 1);
    const score = Math.max(40, Math.round(100 - relativeDev * 80));
    return score;
  }
}
