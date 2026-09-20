import {
  DutyPlan,
  DutyAssignment,
  Teacher,
  DutyArea,
  CalendarEvent,
  DutyRuleConfig,
} from '../../types';
import { ConstraintSolver, PlanGenerationOptions, computePlanSignature } from './ConstraintSolver';
import { repairPlanRotations } from './RotationRepair';

export type { PlanGenerationOptions };
export { computePlanSignature };

export class AssignmentOptimizer {
  static generatePlan(
    options: PlanGenerationOptions,
    teachers: Teacher[],
    areas: DutyArea[],
    calendar: CalendarEvent[],
    rules: DutyRuleConfig
  ): DutyPlan {
    const plan = ConstraintSolver.solve(options, teachers, areas, calendar, rules);
    // Yük-nötr takas onarımı: çok alanlı birimlerde "aynı hafta aynı alan" ve "üst üste gün"
    // ihlallerini, nöbet sayılarını değiştirmeden düzeltir (adalet korunur).
    // savedPlans geçirilerek G9 (üst üste çift nöbet yasağı) plan sınırları arasında da korunur.
    return repairPlanRotations(plan, teachers, areas, rules, options.savedPlans);
  }

  static generateAlternativePlan(
    options: PlanGenerationOptions,
    teachers: Teacher[],
    areas: DutyArea[],
    calendar: CalendarEvent[],
    rules: DutyRuleConfig,
    excludedSignatures?: string[]
  ): DutyPlan {
    const plan = ConstraintSolver.solveAlternative(options, teachers, areas, calendar, rules, excludedSignatures);
    return repairPlanRotations(plan, teachers, areas, rules, options.savedPlans);
  }
}
