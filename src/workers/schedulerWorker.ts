import { AssignmentOptimizer } from '../engine/scheduling/AssignmentOptimizer';
import type { PlanGenerationOptions } from '../engine/scheduling/ConstraintSolver';
import type { CalendarEvent, DutyArea, DutyPlan, DutyRuleConfig, Teacher } from '../types';

export interface SchedulerWorkerRequest {
  id: string;
  options: PlanGenerationOptions;
  teachers: Teacher[];
  areas: DutyArea[];
  calendar: CalendarEvent[];
  rules: DutyRuleConfig;
}

export type SchedulerWorkerResponse =
  | { id: string; ok: true; plan: DutyPlan }
  | { id: string; ok: false; error: string };

self.onmessage = (event: MessageEvent<SchedulerWorkerRequest>) => {
  const { id, options, teachers, areas, calendar, rules } = event.data;
  try {
    const plan = AssignmentOptimizer.generatePlan(options, teachers, areas, calendar, rules);
    const response: SchedulerWorkerResponse = { id, ok: true, plan };
    self.postMessage(response);
  } catch (err) {
    const response: SchedulerWorkerResponse = {
      id,
      ok: false,
      error: err instanceof Error ? err.message : 'Planlama sırasında hata oluştu.',
    };
    self.postMessage(response);
  }
};
