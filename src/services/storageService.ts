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
import { generateId, generateTeacherEmail, selectWeeklyVicePrincipal } from '../lib/utils';
import { migrateLegacyBackup } from './legacyMigrator';

import { ConstraintSolver } from '../engine/scheduling/ConstraintSolver';

const STORAGE_KEY = 'nobetpro_ai_master_state_v1';
const FACTORY_BASELINE_KEY = 'nobetpro_ai_user_factory_baseline_v1';

export interface UserFactoryBaseline {
  school: SchoolProfile;
  teachers: Teacher[];
  areas: DutyArea[];
  calendar: CalendarEvent[];
  rules: DutyRuleConfig;
}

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

export function buildDefaultPlan(teachers: Teacher[], areas: DutyArea[]): DutyPlan {
  try {
    const plan = ConstraintSolver.solve(
      {
        title: '14-18 Eylül 2026 Haftalık Nöbet Çizelgesi',
        startDate: '2026-09-14',
        endDate: '2026-09-18',
        includeWeekends: false,
      },
      teachers,
      areas,
      MEB_2026_HOLIDAYS,
      DEFAULT_RULES
    );
    plan.status = 'published';
    return plan;
  } catch (e) {
    console.error('Failed to generate initial plan:', e);
    return null as any;
  }
}

export function getFactoryBaseline(): UserFactoryBaseline | null {
  const saved = localStorage.getItem(FACTORY_BASELINE_KEY);
  if (saved) {
    try {
      return JSON.parse(saved);
    } catch (e) {
      console.error('Failed to parse factory baseline:', e);
    }
  }
  return null;
}

export function saveAsFactoryDefaults(state: AppState): AppState {
  const baseline: UserFactoryBaseline = {
    school: state.school,
    teachers: state.teachers,
    areas: state.areas,
    calendar: state.calendar,
    rules: state.rules,
  };
  try {
    localStorage.setItem(FACTORY_BASELINE_KEY, JSON.stringify(baseline));
  } catch (e) {
    console.error('Failed to save factory baseline:', e);
  }

  const newState: AppState = {
    ...state,
    auditLogs: [
      ...state.auditLogs,
      {
        id: generateId(),
        timestamp: new Date().toISOString(),
        user: state.school.mudurAdi || 'Sistem',
        action: 'Fabrika Ayarları Güncellendi',
        category: 'system',
        details: `Mevcut ${state.teachers.length} öğretmen, ${state.areas.length} alan ve okul bilgileri yeni Fabrika Ayarları (Varsayılan Baseline) olarak kaydedildi.`,
      },
    ],
    notifications: [
      {
        id: generateId(),
        title: 'Fabrika Ayarları Kaydedildi',
        message: 'Mevcut veri girişleriniz sistemin yeni varsayılan fabrika ayarları olarak tanımlandı.',
        timestamp: new Date().toISOString(),
        type: 'success',
        read: false,
      },
      ...state.notifications,
    ],
  };

  saveState(newState);
  return newState;
}

export function getInitialState(): AppState {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      const baseline = getFactoryBaseline();
      const defaultSchool = baseline ? baseline.school : DEMO_SCHOOL;
      const defaultTeachers = (baseline && baseline.teachers.length > 0) ? baseline.teachers : DEMO_TEACHERS;
      const defaultAreas = (baseline && baseline.areas.length > 0) ? baseline.areas : DEMO_AREAS;

      const finalTeachers = (parsed.teachers && parsed.teachers.length > 0) ? parsed.teachers : defaultTeachers;
      const finalAreas = (parsed.areas && parsed.areas.length > 0) ? parsed.areas : defaultAreas;
      const finalSchool = parsed.school || defaultSchool;

      let initialPlan = parsed.currentPlan;
      if (!initialPlan && finalTeachers.length > 0 && finalAreas.length > 0) {
        initialPlan = buildDefaultPlan(finalTeachers, finalAreas);
      }

      const savedPlans = (parsed.savedPlans && parsed.savedPlans.length > 0)
        ? parsed.savedPlans
        : (initialPlan ? [initialPlan] : []);

      return {
        school: finalSchool,
        teachers: finalTeachers.map((t: Teacher) => ({
          ...t,
          email: t.email || generateTeacherEmail(t.name),
        })),
        areas: finalAreas,
        calendar: parsed.calendar !== undefined ? parsed.calendar : MEB_2026_HOLIDAYS,
        rules: { ...DEFAULT_RULES, ...(parsed.rules || {}) },
        currentPlan: initialPlan,
        savedPlans,
        auditLogs: parsed.auditLogs || [],
        notifications: parsed.notifications || [],
        acknowledgments: parsed.acknowledgments || [],
        currentUserRole: parsed.currentUserRole || 'principal',
        currentTeacherId: parsed.currentTeacherId || (finalTeachers.length > 0 ? finalTeachers[0].id : undefined),
      };
    } catch (e) {
      console.error('Storage parse error:', e);
    }
  }

  // Check if a factory baseline exists
  const baseline = getFactoryBaseline();
  const baseSchool = baseline ? baseline.school : DEMO_SCHOOL;
  const baseTeachers = (baseline && baseline.teachers.length > 0) ? baseline.teachers : DEMO_TEACHERS;
  const baseAreas = (baseline && baseline.areas.length > 0) ? baseline.areas : DEMO_AREAS;
  const baseCalendar = baseline ? baseline.calendar : MEB_2026_HOLIDAYS;
  const baseRules = baseline ? baseline.rules : DEFAULT_RULES;

  const defaultPlan = buildDefaultPlan(baseTeachers, baseAreas);

  return {
    school: baseSchool,
    teachers: baseTeachers,
    areas: baseAreas,
    calendar: baseCalendar,
    rules: baseRules,
    currentPlan: defaultPlan,
    savedPlans: defaultPlan ? [defaultPlan] : [],
    auditLogs: [
      {
        id: generateId(),
        timestamp: new Date().toISOString(),
        user: 'Sistem',
        action: 'Sistem İlklendirildi',
        category: 'system',
        details: '14 kişilik kadro ve nöbet çizelgesi arayüze otomatik olarak yüklendi.',
      },
    ],
    notifications: [],
    acknowledgments: [],
    currentUserRole: 'principal',
    currentTeacherId: baseTeachers.length > 0 ? baseTeachers[0].id : undefined,
  };
}

export function saveState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (!localStorage.getItem(FACTORY_BASELINE_KEY) && state.teachers.length > 0) {
      const baseline: UserFactoryBaseline = {
        school: state.school,
        teachers: state.teachers,
        areas: state.areas,
        calendar: state.calendar,
        rules: state.rules,
      };
      localStorage.setItem(FACTORY_BASELINE_KEY, JSON.stringify(baseline));
    }
  } catch (e) {
    console.error('Failed to save state to localStorage:', e);
  }
}

export function resetToFactoryDefaults(currentState: AppState): AppState {
  const baseline = getFactoryBaseline();
  const baseSchool = baseline ? baseline.school : currentState.school || DEMO_SCHOOL;
  const baseTeachers = baseline ? baseline.teachers : currentState.teachers || [];
  const baseAreas = baseline ? baseline.areas : currentState.areas || DEMO_AREAS;
  const baseCalendar = baseline ? baseline.calendar : currentState.calendar || MEB_2026_HOLIDAYS;
  const baseRules = baseline ? baseline.rules : currentState.rules || DEFAULT_RULES;

  const resetTeachers = baseTeachers.map((t) => ({
    ...t,
    totalPastDuties: 0,
    totalPastDoubleDuties: 0,
    lastDutyDate: undefined,
    lastDutyWeekStart: undefined,
    dutyDayHistory: {},
    dutyAreaHistory: {},
    lastAssignedAreaId: undefined,
    lastAssignedAreaType: undefined,
    vpRotationOrder: 1,
  }));

  const newState: AppState = {
    school: baseSchool,
    teachers: resetTeachers,
    areas: baseAreas,
    calendar: baseCalendar,
    rules: baseRules,
    currentPlan: null,
    savedPlans: [],
    auditLogs: [
      ...currentState.auditLogs,
      {
        id: generateId(),
        timestamp: new Date().toISOString(),
        user: baseSchool.mudurAdi || 'Sistem',
        action: 'Fabrika Ayarlarına Sıfırlandı',
        category: 'system',
        details: 'Tüm sistem verileri tanımladığınız varsayılan Fabrika Ayarlarına döndürüldü.',
      },
    ],
    notifications: [
      {
        id: generateId(),
        title: 'Fabrika Ayarlarına Dönüldü',
        message: 'Sistem verileriniz kaydettiğiniz fabrika ayarlarına sıfırlandı.',
        timestamp: new Date().toISOString(),
        type: 'info',
        read: false,
      },
      ...currentState.notifications,
    ],
    acknowledgments: [],
    currentUserRole: 'principal',
  };

  saveState(newState);
  return newState;
}

export function resetToDemo(): AppState {
  const current = getInitialState();
  return resetToFactoryDefaults(current);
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
  let newState: AppState;

  if (parsed.personel && parsed.config && !parsed.teachers) {
    const migrated = migrateLegacyBackup(parsed);
    newState = {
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
  } else {
    newState = {
      ...currentState,
      ...parsed,
    };
  }

  saveState(newState);
  return saveAsFactoryDefaults(newState);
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

  // --- Kalıcı Müdür Yardımcısı Rotasyon Takibi ---
  const activeVPs = Object.values(teacherMap).filter(
    (t) => t.active && (t.role === 'Müdür Yardımcısı' || (t.branch || '').toLowerCase().includes('müdür yardımcısı'))
  );

  if (activeVPs.length > 0) {
    let assignedVpId: string | undefined;

    // Plan içinde idari nöbet ataması var mı kontrol et
    const vpAssign = plan.assignments.find(
      (a) => a.teacherRole === 'Müdür Yardımcısı' && a.teacherId && teacherMap[a.teacherId]
    );

    let alreadyIncrementedInSlots = false;

    if (vpAssign) {
      assignedVpId = vpAssign.teacherId || undefined;
      alreadyIncrementedInSlots = true;
    } else {
      // Çizelge görünümünde seçilen idari nöbetçiyi bul
      const selectedVP = selectWeeklyVicePrincipal(activeVPs);
      if (selectedVP) {
        assignedVpId = selectedVP.id;
      }
    }

    if (assignedVpId && teacherMap[assignedVpId]) {
      const vp = teacherMap[assignedVpId];
      if (!alreadyIncrementedInSlots) {
        vp.totalPastDuties = (vp.totalPastDuties || 0) + 1;
      }
      vp.lastDutyWeekStart = plan.startDate;

      // Rotasyon önceliğini bir sonraki kişiye devret
      if (activeVPs.length > 1) {
        const otherVPs = activeVPs
          .filter((v) => v.id !== assignedVpId)
          .sort((a, b) => (a.vpRotationOrder || 999) - (b.vpRotationOrder || 999));

        otherVPs.forEach((v, idx) => {
          if (teacherMap[v.id]) {
            teacherMap[v.id].vpRotationOrder = idx + 1;
          }
        });
        teacherMap[assignedVpId].vpRotationOrder = activeVPs.length;
      } else {
        teacherMap[assignedVpId].vpRotationOrder = 1;
      }
    }
  }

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
