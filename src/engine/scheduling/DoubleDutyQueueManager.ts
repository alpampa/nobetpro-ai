import { Teacher, DoubleDutyState } from '../../types';

export function isFirstGradeTeacher(t: Teacher): boolean {
  const text = `${t.branch || ''} ${t.sinifSube || ''} ${t.fixedBlock || ''} ${t.name || ''}`.toLowerCase();
  return (
    text.includes('1. sınıf') ||
    text.includes('1.sınıf') ||
    text.includes('1-a') || text.includes('1-b') || text.includes('1-c') || text.includes('1-d') ||
    text.includes('1/a') || text.includes('1/b') || text.includes('1/c') || text.includes('1/d') ||
    /\b1[a-d]\b/i.test(text)
  );
}

export class DoubleDutyQueueManager {
  private states: Record<string, DoubleDutyState> = {};

  constructor(teachers: Teacher[], initialStates?: Record<string, DoubleDutyState>) {
    if (initialStates && Object.keys(initialStates).length > 0) {
      this.states = { ...initialStates };
    } else {
      this.initializeBlockQueues(teachers);
    }
  }

  /**
   * Initializes queue per block if not existing
   */
  public initializeBlockQueues(teachers: Teacher[]): void {
    const blockGroups: Record<string, Teacher[]> = {};

    teachers.forEach((t) => {
      if (!t.active) return;
      const block = t.fixedBlock || (t.branch.toLowerCase().includes('anasınıfı') || t.branch.toLowerCase().includes('okul öncesi') ? 'Okul Öncesi' : t.branch.toLowerCase().includes('özel eğitim') ? 'Özel Eğitim' : 'İlkokul');
      if (!blockGroups[block]) blockGroups[block] = [];
      blockGroups[block].push(t);
    });

    Object.keys(blockGroups).forEach((block) => {
      if (!this.states[block]) {
        // Sort deterministically: 1st grade teachers go LAST in double duty queue
        const teacherIds = blockGroups[block]
          .sort((a, b) => {
            const aIs1 = isFirstGradeTeacher(a) ? 1 : 0;
            const bIs1 = isFirstGradeTeacher(b) ? 1 : 0;
            if (aIs1 !== bIs1) return aIs1 - bIs1;
            return (a.totalPastDuties || 0) - (b.totalPastDuties || 0) || a.name.localeCompare(b.name, 'tr');
          })
          .map((t) => t.id);

        this.states[block] = {
          block,
          cycleNumber: 1,
          queue: teacherIds,
          completedInCurrentCycle: [],
        };
      }
    });
  }

  /**
   * Returns candidates in block prioritized by double duty cycle queue
   */
  public getQueuePriority(teacherId: string, block: string): number {
    const state = this.states[block];
    if (!state) return 0;

    const hasCompleted = state.completedInCurrentCycle.includes(teacherId);
    if (hasCompleted) {
      // Completed in this cycle -> low priority for extra double duty
      return -1000;
    }

    const indexInQueue = state.queue.indexOf(teacherId);
    if (indexInQueue !== -1) {
      // Higher priority for teachers earlier in FIFO queue
      return 1000 - indexInQueue * 50;
    }

    return 0;
  }

  /**
   * Records a double duty completed by a teacher
   */
  public recordDoubleDuty(teacherId: string, block: string, allBlockTeacherIds: string[]): void {
    let state = this.states[block];
    if (!state) {
      this.states[block] = {
        block,
        cycleNumber: 1,
        queue: [...allBlockTeacherIds],
        completedInCurrentCycle: [],
      };
      state = this.states[block];
    }

    if (!state.completedInCurrentCycle.includes(teacherId)) {
      state.completedInCurrentCycle.push(teacherId);
    }

    // Check if cycle is complete
    const eligibleCount = allBlockTeacherIds.length;
    if (state.completedInCurrentCycle.length >= eligibleCount && eligibleCount > 0) {
      // Increment cycle, reset completed list
      state.cycleNumber += 1;
      state.completedInCurrentCycle = [];

      // Rotate queue: move teachers who finished first to back of new queue
      const oldQueue = [...state.queue];
      state.queue = [...oldQueue.slice(1), oldQueue[0]];
    }
  }

  public getState(block: string): DoubleDutyState | undefined {
    return this.states[block];
  }

  public getAllStates(): Record<string, DoubleDutyState> {
    return this.states;
  }
}
