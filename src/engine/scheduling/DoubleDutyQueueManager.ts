import { Teacher, DoubleDutyState } from '../../types';

export function getGradeLevel(t: Teacher): number {
  const branch = (t.branch || '').toLowerCase();
  const sube = (t.sinifSube || '').toLowerCase();
  
  if (t.fixedBlock === 'Okul Öncesi' || branch.includes('anasınıfı') || branch.includes('okul öncesi')) return -1;
  if (t.fixedBlock === 'Özel Eğitim' || branch.includes('özel eğitim')) return -1;

  // Sınıf öğretmeni veya İlkokul bloğundaysa sınıf seviyesini bulalım
  const text = `${branch} ${sube}`.toLowerCase();
  
  // Önce açıkça 4, 3, 2, 1 arıyoruz
  if (text.includes('4.') || text.includes('4-') || text.includes('4/') || /\b4\s*[a-z]\b/i.test(text) || /\b4\b/.test(text)) return 4;
  if (text.includes('3.') || text.includes('3-') || text.includes('3/') || /\b3\s*[a-z]\b/i.test(text) || /\b3\b/.test(text)) return 3;
  if (text.includes('2.') || text.includes('2-') || text.includes('2/') || /\b2\s*[a-z]\b/i.test(text) || /\b2\b/.test(text)) return 2;
  if (text.includes('1.') || text.includes('1-') || text.includes('1/') || /\b1\s*[a-z]\b/i.test(text) || /\b1\b/.test(text)) return 1;

  return 0; // Branş öğretmenleri veya numarası bulunamayanlar
}

export function isFirstGradeTeacher(t: Teacher): boolean {
  return getGradeLevel(t) === 1;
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
        // Sort deterministically: rotation order (Kural 6) -> past duties -> grade -> name.
        // rotationOrder tanımlıysa mutlak sıra odur; değilse eski davranış (totalPastDuties) korunur.
        const teacherIds = blockGroups[block]
          .sort((a, b) => {
            const ordA = a.rotationOrder ?? a.totalPastDuties ?? 0;
            const ordB = b.rotationOrder ?? b.totalPastDuties ?? 0;
            const diffPast = ordA - ordB;
            if (diffPast !== 0) return diffPast;
            
            if (block === 'İlkokul') {
              const gradeA = getGradeLevel(a);
              const gradeB = getGradeLevel(b);
              if (gradeA !== gradeB) {
                return gradeB - gradeA; // Descending: 4 > 3 > 2 > 1 > 0
              }
            }
            return a.name.localeCompare(b.name, 'tr');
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
