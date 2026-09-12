import { AppState, AcademicYearArchive } from './storageService';
import { DutyPlan, Teacher } from '../types';
import { generateId } from '../lib/utils';

export interface YearRolloverOptions {
  /** Kapatılacak eğitim-öğretim yılı, ör. "2025-2026" */
  academicYear: string;
  /** Yeni eğitim-öğretim yılı, ör. "2026-2027" */
  nextAcademicYear: string;
  /**
   * Adalet sayaçlarının devir politikası:
   *  - reset: tüm geçmiş nöbet sayaçları sıfırlanır (en adil/temiz başlangıç)
   *  - half : sayaçlar yarıya indirilerek devredilir (yumuşak geçiş)
   *  - carry: geçmiş yük aynen yeni yıla taşınır (telafi amaçlı)
   */
  carryOverPolicy: 'reset' | 'half' | 'carry';
  /** Kapatılan yılın çizelgeleri arşive taşınsın mı? (önerilir) */
  archivePlans: boolean;
  /** İşlemi yapan kullanıcı adı (denetim kaydı için) */
  performedBy: string;
}

export interface YearRolloverSummary {
  academicYear: string;
  nextAcademicYear: string;
  carryOverPolicy: 'reset' | 'half' | 'carry';
  archivedPlanCount: number;
  archivedAssignmentCount: number;
  teacherCount: number;
  affectedTeachers: { teacherName: string; before: number; after: number }[];
}

export interface YearRolloverResult {
  state: AppState;
  summary: YearRolloverSummary;
}

const POLICY_LABEL: Record<YearRolloverOptions['carryOverPolicy'], string> = {
  reset: 'Sayaçları sıfırla',
  half: 'Yarıya indirerek devret',
  carry: 'Aynen devret',
};

export function carryOverPolicyLabel(policy: YearRolloverOptions['carryOverPolicy']): string {
  return POLICY_LABEL[policy];
}

/** Tarih, verilen eğitim-öğretim yılına (1 Eylül – 31 Ağustos) ait mi? */
export function isDateInAcademicYear(date: string, academicYear: string): boolean {
  const startYear = parseInt(academicYear.split('-')[0], 10);
  if (Number.isNaN(startYear)) return false;
  return date >= `${startYear}-09-01` && date <= `${startYear + 1}-08-31`;
}

/** Bir plan kapatılan yıla ait mi? */
function planBelongsToYear(plan: DutyPlan, academicYear: string): boolean {
  if (plan.academicYear) return plan.academicYear === academicYear;
  return isDateInAcademicYear(plan.startDate, academicYear);
}

function applyPolicy(value: number | undefined, policy: YearRolloverOptions['carryOverPolicy']): number {
  const v = value || 0;
  if (policy === 'reset') return 0;
  if (policy === 'half') return Math.floor(v / 2);
  return v;
}

/**
 * SENE SONU DEVİR SİHİRBAZI
 * -------------------------
 * Kapanan eğitim-öğretim yılının çizelgelerini arşive alır, adalet sayaçlarını seçilen
 * politikaya göre yeni yıla devreder ve denetim kaydı + bildirim üretir.
 * Saf fonksiyondur: yeni state döndürür, yan etki oluşturmaz.
 */
export function performYearRollover(state: AppState, options: YearRolloverOptions): YearRolloverResult {
  const {
    academicYear,
    nextAcademicYear,
    carryOverPolicy,
    archivePlans,
    performedBy,
  } = options;

  const yearPlans = state.savedPlans.filter((p) => planBelongsToYear(p, academicYear));
  const archivedPlanIds = new Set(yearPlans.map((p) => p.id));
  const archivedAssignmentCount = yearPlans.reduce(
    (sum, p) => sum + p.assignments.filter((a) => !!a.teacherId).length,
    0
  );

  const archive: AcademicYearArchive = {
    id: generateId(),
    academicYear,
    closedAt: new Date().toISOString(),
    closedBy: performedBy,
    carryOverPolicy,
    planCount: yearPlans.length,
    totalAssignments: archivedAssignmentCount,
    plans: yearPlans.map((p) => ({ ...p, status: 'archived' as const })),
    teacherCarryOver: state.teachers.map((t) => ({
      teacherId: t.id,
      teacherName: t.name,
      branch: t.branch,
      totalPastDuties: t.totalPastDuties || 0,
      totalPastDoubleDuties: t.totalPastDoubleDuties || 0,
      totalDifficultyScore: t.totalDifficultyScore || 0,
    })),
  };

  const affectedTeachers = state.teachers.map((t) => {
    const before = t.totalPastDuties || 0;
    return { teacherName: t.name, before, after: applyPolicy(before, carryOverPolicy) };
  });

  const rolloverTeachers: Teacher[] = state.teachers.map((t) => {
    if (carryOverPolicy === 'carry') {
      // Aynen devir: yalnızca hafta bağı sıfırlanır, kümülatif yük korunur
      return { ...t, lastDutyWeekStart: undefined };
    }
    const carriedDayHistory: Record<number, number> = {};
    const carriedAreaHistory: Record<string, number> = {};
    if (carryOverPolicy === 'half') {
      Object.entries(t.dutyDayHistory || {}).forEach(([k, v]) => {
        const half = Math.floor((v as number) / 2);
        if (half > 0) carriedDayHistory[Number(k)] = half;
      });
      Object.entries(t.dutyAreaHistory || {}).forEach(([k, v]) => {
        const half = Math.floor((v as number) / 2);
        if (half > 0) carriedAreaHistory[k] = half;
      });
    }
    return {
      ...t,
      totalPastDuties: applyPolicy(t.totalPastDuties, carryOverPolicy),
      totalPastDoubleDuties: applyPolicy(t.totalPastDoubleDuties, carryOverPolicy),
      totalDifficultyScore: applyPolicy(t.totalDifficultyScore, carryOverPolicy),
      dutyDayHistory: carriedDayHistory,
      dutyAreaHistory: carriedAreaHistory,
      lastDutyDate: undefined,
      lastDoubleDutyDate: undefined,
      lastAssignedAreaId: undefined,
      lastAssignedAreaType: undefined,
      lastDutyWeekStart: undefined,
      lastEmailSentAt: undefined,
    };
  });

  // Kapanan yılın planları aktif listeden çıkarılır (arşivde korunur)
  const remainingPlans = state.savedPlans.filter((p) => !archivedPlanIds.has(p.id));
  const currentPlanClosed =
    !!state.currentPlan && archivedPlanIds.has(state.currentPlan.id);

  const nextState: AppState = {
    ...state,
    teachers: rolloverTeachers,
    savedPlans: archivePlans ? remainingPlans : state.savedPlans,
    currentPlan: currentPlanClosed ? null : state.currentPlan,
    academicYearArchives: [...(state.academicYearArchives || []), archive],
    auditLogs: [
      {
        id: generateId(),
        timestamp: new Date().toISOString(),
        user: performedBy,
        action: 'Sene Sonu Devri Tamamlandı',
        category: 'system',
        details: `${academicYear} eğitim-öğretim yılı kapatıldı. ${yearPlans.length} çizelge arşive alındı (${archivedAssignmentCount} görev). Adalet sayacı politikası: ${POLICY_LABEL[carryOverPolicy]}. Yeni yıl: ${nextAcademicYear}.`,
      },
      ...state.auditLogs,
    ],
    notifications: [
      {
        id: generateId(),
        title: '📅 Sene Sonu Devri Tamamlandı',
        message: `${academicYear} yılı kapatıldı ve ${nextAcademicYear} yılına geçildi. ${yearPlans.length} çizelge arşivlendi. Sayaç politikası: ${POLICY_LABEL[carryOverPolicy]}.`,
        timestamp: new Date().toISOString(),
        type: 'success',
        read: false,
        linkTab: 'dashboard',
      },
      ...state.notifications,
    ],
  };

  return {
    state: nextState,
    summary: {
      academicYear,
      nextAcademicYear,
      carryOverPolicy,
      archivedPlanCount: yearPlans.length,
      archivedAssignmentCount,
      teacherCount: rolloverTeachers.length,
      affectedTeachers,
    },
  };
}

/** Devir özetini CSV olarak üretir (Excel ile açılabilir). */
export function buildRolloverSummaryCsv(summary: YearRolloverSummary): string {
  const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines: string[] = [];
  lines.push(cell(`SENE SONU DEVİR ÖZETİ — ${summary.academicYear} → ${summary.nextAcademicYear}`));
  lines.push('');
  lines.push(
    [cell('Öğretmen'), cell('Devir Öncesi Nöbet'), cell('Devir Sonrası Nöbet')].join(';')
  );
  summary.affectedTeachers.forEach((t) => {
    lines.push([cell(t.teacherName), cell(t.before), cell(t.after)].join(';'));
  });
  lines.push('');
  lines.push([cell('Kapanan çizelge sayısı'), cell(summary.archivedPlanCount)].join(';'));
  lines.push([cell('Arşivlenen görev sayısı'), cell(summary.archivedAssignmentCount)].join(';'));
  lines.push([cell('Sayaç politikası'), cell(carryOverPolicyLabel(summary.carryOverPolicy))].join(';'));
  return '\uFEFF' + lines.join('\r\n');
}
