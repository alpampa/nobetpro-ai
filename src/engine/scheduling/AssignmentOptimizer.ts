import {
  DutyPlan,
  DutyAssignment,
  Teacher,
  DutyArea,
  CalendarEvent,
  DutyRuleConfig,
} from '../../types';
import { ConstraintSolver, PlanGenerationOptions, computePlanSignature } from './ConstraintSolver';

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
    return ConstraintSolver.solve(options, teachers, areas, calendar, rules);
  }

  static generateAlternativePlan(
    options: PlanGenerationOptions,
    teachers: Teacher[],
    areas: DutyArea[],
    calendar: CalendarEvent[],
    rules: DutyRuleConfig,
    excludedSignatures?: string[]
  ): DutyPlan {
    return ConstraintSolver.solveAlternative(options, teachers, areas, calendar, rules, excludedSignatures);
  }
}
