import {
  SchoolProfile,
  Teacher,
  DutyArea,
  CalendarEvent,
  DutyRuleConfig,
  DutyPlan,
  AuditLog,
  AppNotification,
  PlanAcknowledgment,
  UserRole,
} from '../types';
import { DEMO_SCHOOL, DEMO_TEACHERS, DEMO_AREAS } from './demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../lib/constants';
import { generateId, generateTeacherEmail } from '../lib/utils';
import { migrateLegacyBackup } from './legacyMigrator';

const STORAGE_KEY = 'nobetpro_ai_master_state_v1';

export interface AppState {
  school: SchoolProfile;
  teachers: Teacher[];
  areas: DutyArea[];
  calendar: CalendarEvent[];
  rules: DutyRuleConfig;
  currentPlan: DutyPlan | null;
  savedPlans: DutyPlan[];
  auditLogs: AuditLog[];
  notifications: AppNotification[];
  acknowledgments: PlanAcknowledgment[];
  currentUserRole: UserRole;
  currentTeacherId?: string; // used when role is teacher
}

export function getInitialState(): AppState {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      return {
        school: parsed.school || DEMO_SCHOOL,
        teachers: (parsed.teachers !== undefined ? parsed.teachers : DEMO_TEACHERS).map((t: Teacher) => ({
          ...t,
          email: t.email || generateTeacherEmail(t.name),
        })),
        areas: parsed.areas !== undefined ? parsed.areas : DEMO_AREAS,
        calendar: parsed.calendar !== undefined ? parsed.calendar : MEB_2026_HOLIDAYS,
        rules: { ...DEFAULT_RULES, ...(parsed.rules || {}) },
        currentPlan: parsed.currentPlan !== undefined ? parsed.currentPlan : null,
        savedPlans: parsed.savedPlans || [],
        auditLogs: parsed.auditLogs || [],
        notifications: parsed.notifications || [
          {
            id: 'notif-welcome',
            title: 'NÖBETPRO AI Sistemine Hoş Geldiniz',
            message: 'Okulunuz için akıllı nöbet planlama altyapısı hazır.',
            timestamp: new Date().toISOString(),
            type: 'info',
            read: false,
          },
        ],
        acknowledgments: parsed.acknowledgments || [],
        currentUserRole: parsed.currentUserRole || 'principal',
        currentTeacherId: parsed.currentTeacherId,
      };
    } catch (e) {
      console.error('Storage parse error:', e);
    }
  }

  // First time bootstrap
  return {
    school: DEMO_SCHOOL,
    teachers: DEMO_TEACHERS,
    areas: DEMO_AREAS,
    calendar: MEB_2026_HOLIDAYS,
    rules: DEFAULT_RULES,
    currentPlan: null,
    savedPlans: [],
    auditLogs: [
      {
        id: generateId(),
        timestamp: new Date().toISOString(),
        user: 'Sistem',
        action: 'Sistem İlklendirildi',
        category: 'system',
        details: 'Zeynep Kamil İlkokulu demo verileri başarıyla yüklendi.',
      },
    ],
    notifications: [
      {
        id: 'notif-welcome',
        title: 'NÖBETPRO AI Sistemine Hoş Geldiniz',
        message: 'Okulunuz için akıllı nöbet planlama altyapısı hazır. 30 öğretmen ve 8 nöbet alanı yüklendi.',
        timestamp: new Date().toISOString(),
        type: 'info',
        read: false,
      },
    ],
    acknowledgments: [],
    currentUserRole: 'principal',
    currentTeacherId: DEMO_TEACHERS[3].id,
  };
}

export function saveState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    console.error('Failed to save state to localStorage:', e);
  }
}

export function resetToDemo(): AppState {
  localStorage.removeItem(STORAGE_KEY);
  const state = getInitialState();
  saveState(state);
  return state;
}

export function exportBackup(state: AppState): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `NobetPro_AI_Yedek_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export function importBackup(fileContent: string, currentState: AppState): AppState {
  const parsed = JSON.parse(fileContent);

  // Check if it's a legacy NobetAsistan backup
  if (parsed.personel && parsed.config && !parsed.teachers) {
    const migrated = migrateLegacyBackup(parsed);
    const newState: AppState = {
      ...currentState,
      school: { ...currentState.school, ...(migrated.school || {}) },
      teachers: migrated.teachers.length > 0 ? migrated.teachers : currentState.teachers,
      areas: migrated.areas.length > 0 ? migrated.areas : currentState.areas,
      calendar: migrated.holidays.length > 0 ? migrated.holidays : currentState.calendar,
      auditLogs: [
        ...currentState.auditLogs,
        {
          id: generateId(),
          timestamp: new Date().toISOString(),
          user: currentState.school.mudurAdi,
          action: 'Eski NöbetAsistan Yedeği İçe Aktarıldı',
          category: 'system',
          details: `${migrated.teachers.length} öğretmen, ${migrated.areas.length} alan başarıyla dönüştürüldü.`,
        },
      ],
    };
    saveState(newState);
    return newState;
  }

  // It's a modern NobetPro backup
  const newState: AppState = {
    ...currentState,
    ...parsed,
  };
  saveState(newState);
  return newState;
}

/**
 * Applies an approved DutyPlan to state, updating persistent rotation state for teachers and saving state.
 */
export function applyPlanToState(plan: DutyPlan, state: AppState): AppState {
  const teacherMap: Record<string, Teacher> = {};
  state.teachers.forEach((t) => {
    teacherMap[t.id] = {
      ...t,
      dutyDayHistory: { ...(t.dutyDayHistory || {}) },
      dutyAreaHistory: { ...(t.dutyAreaHistory || {}) },
    };
  });

  const weekTeacherCounts: Record<string, Record<string, number>> = {};

  plan.assignments.forEach((a) => {
    if (!a.teacherId || !teacherMap[a.teacherId]) return;
    const t = teacherMap[a.teacherId];
    t.totalPastDuties += 1;
    t.lastDutyDate = a.date;
    t.dutyDayHistory![a.dayOfWeek] = (t.dutyDayHistory![a.dayOfWeek] || 0) + 1;
    t.dutyAreaHistory![a.areaId] = (t.dutyAreaHistory![a.areaId] || 0) + 1;
    t.lastAssignedAreaId = a.areaId;
    const areaType = a.areaName.toLowerCase().includes('bahçe') ? 'bahce' : 'kat';
    t.lastAssignedAreaType = areaType;

    const d = new Date(a.date + 'T00:00:00');
    const wk = `${d.getFullYear()}-W${Math.ceil(d.getDate() / 7)}`;
    if (!weekTeacherCounts[wk]) weekTeacherCounts[wk] = {};
    weekTeacherCounts[wk][a.teacherId] = (weekTeacherCounts[wk][a.teacherId] || 0) + 1;
  });

  // Calculate double duty counts
  Object.values(weekTeacherCounts).forEach((wkCounts) => {
    Object.entries(wkCounts).forEach(([tId, count]) => {
      if (count > 1 && teacherMap[tId]) {
        const extra = count - 1;
        teacherMap[tId].totalPastDoubleDuties = (teacherMap[tId].totalPastDoubleDuties || 0) + extra;
      }
    });
  });

  const updatedTeachers = Object.values(teacherMap);
  const updatedSavedPlans = [plan, ...state.savedPlans.filter((p) => p.id !== plan.id)];

  const newState: AppState = {
    ...state,
    teachers: updatedTeachers,
    currentPlan: plan,
    savedPlans: updatedSavedPlans,
  };

  saveState(newState);
  return newState;
}
