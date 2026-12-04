import { AssignmentOptimizer } from './AssignmentOptimizer';
import type { PlanGenerationOptions } from './ConstraintSolver';
import type { CalendarEvent, DutyArea, DutyPlan, DutyRuleConfig, Teacher } from '../../types';
import type { SchedulerWorkerRequest, SchedulerWorkerResponse } from '../../workers/schedulerWorker';

/**
 * Çizelge motorunu Web Worker üzerinde çalıştırarak ana arayüz iş parçacığının
 * donmasını engeller. Worker desteklenmeyen ortamlarda (ör. Node testleri) doğrudan
 * senkron `AssignmentOptimizer.generatePlan` çağrısına düşer.
 */
export function generatePlanAsync(
  options: PlanGenerationOptions,
  teachers: Teacher[],
  areas: DutyArea[],
  calendar: CalendarEvent[],
  rules: DutyRuleConfig
): Promise<DutyPlan> {
  if (typeof Worker === 'undefined') {
    return Promise.resolve(
      AssignmentOptimizer.generatePlan(options, teachers, areas, calendar, rules)
    );
  }

  return new Promise<DutyPlan>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('../../workers/schedulerWorker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      try {
        resolve(AssignmentOptimizer.generatePlan(options, teachers, areas, calendar, rules));
      } catch (err) {
        reject(err);
      }
      return;
    }

    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const cleanup = () => {
      try {
        worker.terminate();
      } catch {
        /* yoksay */
      }
    };

    worker.onmessage = (event: MessageEvent<SchedulerWorkerResponse>) => {
      const msg = event.data;
      if (!msg || msg.id !== requestId) return;
      cleanup();
      if (msg.ok) {
        resolve(msg.plan);
      } else {
        reject(new Error(msg.error));
      }
    };

    worker.onerror = () => {
      cleanup();
      // Worker yüklenemezse kullanıcıyı bloklamadan senkron motora düş
      try {
        resolve(AssignmentOptimizer.generatePlan(options, teachers, areas, calendar, rules));
      } catch (err) {
        reject(err);
      }
    };

    const payload: SchedulerWorkerRequest = {
      id: requestId,
      options,
      teachers,
      areas,
      calendar,
      rules,
    };
    worker.postMessage(payload);
  });
}
