import { DutyAssignment, Teacher, DutyArea, HardConstraints, SubstituteCandidate } from '../../types';
import { ConflictDetector } from './ConflictDetector';

export class MinimumDisruption {
  static findSubstitutes(
    assignment: DutyAssignment,
    allAssignments: DutyAssignment[],
    teachers: Teacher[],
    areas: DutyArea[],
    hardRules: HardConstraints
  ): SubstituteCandidate[] {
    const targetArea = areas.find((a) => a.id === assignment.areaId);
    if (!targetArea) return [];

    const candidates: SubstituteCandidate[] = [];

    teachers.forEach((t) => {
      // Mevcut atanan öğretmen ise atla
      if (t.id === assignment.teacherId) return;

      const check = ConflictDetector.checkAssignment(
        assignment.date,
        targetArea,
        t,
        allAssignments,
        hardRules,
        assignment.id
      );

      if (check.level === 'critical') {
        // Hard constraint ihlali varsa aday olamaz
        return;
      }

      let matchScore = 95;
      const reasons: string[] = [];

      reasons.push(`${assignment.dayName} günü için müsait`);

      if (check.level === 'warning') {
        matchScore -= 15;
        reasons.push(check.message);
      } else {
        matchScore += 5;
      }

      // O hafta nöbeti var mı?
      const targetDate = new Date(assignment.date + 'T00:00:00');
      const sameWeekAssignments = allAssignments.filter((a) => {
        if (a.teacherId !== t.id || a.id === assignment.id) return false;
        const d = new Date(a.date + 'T00:00:00');
        const diffDays = Math.abs((d.getTime() - targetDate.getTime()) / (1000 * 60 * 60 * 24));
        return diffDays <= 4;
      });

      if (sameWeekAssignments.length === 0) {
        matchScore += 10;
        reasons.push('Bu hafta başka nöbeti yok');
      } else {
        matchScore -= 15;
        reasons.push(`Bu hafta ${sameWeekAssignments.length} görevi var`);
      }

      // Alan blok uyumu
      if (t.fixedBlock && t.fixedBlock === targetArea.block) {
        matchScore += 10;
        reasons.push(`Alan bloğu ile birebir uyumlu (${targetArea.block})`);
      }

      // Nöbet yükü
      if (t.totalPastDuties <= 5) {
        matchScore += 5;
        reasons.push('Dönemlik nöbet yükü düşük');
      }

      candidates.push({
        teacher: t,
        matchScore: Math.min(100, Math.max(50, matchScore)),
        reasons,
        isAvailable: true,
        conflictDetails: check.level === 'warning' ? check.message : undefined,
      });
    });

    // En yüksek uygunluk puanına göre sırala
    candidates.sort((a, b) => b.matchScore - a.matchScore);

    return candidates;
  }
}
