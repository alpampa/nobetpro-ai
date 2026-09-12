import {
  DutyPlan,
  DutyAssignment,
  Teacher,
  DutyArea,
  CalendarEvent,
  DutyRuleConfig,
} from '../../types';
import { ConstraintSolver, PlanGenerationOptions } from './ConstraintSolver';

export type { PlanGenerationOptions };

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
}
