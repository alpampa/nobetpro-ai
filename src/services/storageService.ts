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
  SchoolTimetable,
  DutyAssistantSettings,
  BellTime,
  ActiveTimetableGroups,
} from '../types';
import { DEMO_SCHOOL, DEMO_TEACHERS, DEMO_AREAS } from './demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../lib/constants';
import { generateId, generateTeacherEmail, getWeekNumber, selectWeeklyVicePrincipal, toLocalDateISO, formatDateTR } from '../lib/utils';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { migrateLegacyBackup } from './legacyMigrator';

import { ConstraintSolver } from '../engine/scheduling/ConstraintSolver';

const STORAGE_KEY = 'nobetpro_ai_master_state_v1';
const FACTORY_BASELINE_KEY = 'nobetpro_ai_user_factory_baseline_v1';
/** "Tarayıcıdaki veri ile varsayılan kadro farklı" uyarısı kullanıcı tarafından kapatıldı mı? */
const MISMATCH_DISMISSED_KEY = 'nobetpro_ai_mismatch_dismissed_v1';
/**
 * Yıkıcı bir işlem (varsayılana sıfırlama / geri yükleme) öncesi alınan otomatik anlık yedek.
 * Öğretmen, alan ve okul verisi hiçbir koşulda geri dönüşsüz silinmez.
 */
const AUTO_SNAPSHOT_KEY = 'nobetpro_ai_auto_snapshot_v1';
/**
 * KADRO GEÇMİŞİ: öğretmen / alan / okul verisinin son sürümleri.
 * Her değişiklikten ÖNCEKİ liste saklanır; kullanıcı tek tuşla geri dönebilir.
 * İmza görselleri hariç tutulur (küçük kalsın ve depoyu doldurmasın).
 */
const ROSTER_HISTORY_KEY = 'nobetpro_ai_roster_history_v1';
const ROSTER_HISTORY_LIMIT = 12;

/**
 * KALICI İMZA & MÜHÜR DEPOSU
 * ---------------------------
 * İmza ve mühür görselleri, genel state'ten ve bulut eşitlemelerinden bağımsız olarak
 * cihazda kalıcı bir anahtarda saklanır. Böylece bulut eşitlemesi, sene sonu devri veya
 * tarayıcı budaması sırasında okul müdürü / müdür yardımcısı imzaları ASLA kaybolmaz.
 */
const SIGNATURES_STORAGE_KEY = 'nobetpro_ai_school_signatures_v1';

export interface PermanentSignatures {
  mudurImza?: string;
  mudurYrdImza?: string;
}

export function getPermanentSignatures(): PermanentSignatures {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(SIGNATURES_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

export function savePermanentSignatures(signatures: PermanentSignatures): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = getPermanentSignatures();
    const merged = {
      mudurImza: signatures.mudurImza !== undefined ? signatures.mudurImza : existing.mudurImza,
      mudurYrdImza: signatures.mudurYrdImza !== undefined ? signatures.mudurYrdImza : existing.mudurYrdImza,
    };
    localStorage.setItem(SIGNATURES_STORAGE_KEY, JSON.stringify(merged));
  } catch (e) {
    console.error('Kalıcı imza kaydedilemedi:', e);
  }
}

export function removePermanentSignature(type: 'mudur' | 'mudurYrd'): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = getPermanentSignatures();
    if (type === 'mudur') delete existing.mudurImza;
    if (type === 'mudurYrd') delete existing.mudurYrdImza;
    localStorage.setItem(SIGNATURES_STORAGE_KEY, JSON.stringify(existing));
  } catch {
    /* yoksay */
  }
}

export interface UserFactoryBaseline {
  school: SchoolProfile;
  teachers: Teacher[];
  areas: DutyArea[];
  calendar: CalendarEvent[];
  rules: DutyRuleConfig;
}

/** Sene sonu devri: kapanan eğitim-öğretim yılının arşiv kaydı */
export interface AcademicYearArchive {
  id: string;
  academicYear: string;
  closedAt: string;
  closedBy: string;
  /** Devir politikası: sayaçları sıfırla / aynen devret / yarıya indirerek devret */
  carryOverPolicy: 'reset' | 'carry' | 'half';
  planCount: number;
  totalAssignments: number;
  plans: DutyPlan[];
  teacherCarryOver: {
    teacherId: string;
    teacherName: string;
    branch: string;
    totalPastDuties: number;
    totalPastDoubleDuties: number;
    totalDifficultyScore: number;
  }[];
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
  /** Sene sonu devir arşivi: kapanan eğitim-öğretim yılları */
  academicYearArchives?: AcademicYearArchive[];
  timetable?: SchoolTimetable;
  dutyAssistantSettings?: DutyAssistantSettings;
  /** Bulut Senkronizasyonu (GitHub üzerinden otomatik) */
  cloudSyncEnabled?: boolean;
  lastCloudSyncAt?: string;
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

/**
 * Kayıtlı veri okunamadığında (bozuk kayıt) üzerine yazmayı engelleyen bayrak.
 * true ise ilk `saveState` çağrısı atlanır; böylece kurtarılabilir kayıt yok edilmez.
 */
let pendingPreserveStoredRecord = false;

/**
 * Kayıtlı ham veriden uygulama durumu üretir.
 *
 * KORUMA TASARIMI: Bu fonksiyon "hoşgörülü"dür — eksik/bozuk alanları varsayılanla
tamamlar ama **kullanıcının kadrosunu, alanlarını ve okulunu asla gömülü veriyle
değiştirmez** (yalnızca o alan hiç yoksa varsayılana düşer). Hata fırlatması beklenmez;
bu yüzden çağıran taraf gömülü veriye düşmek zorunda kalmaz.
 */

export const DEFAULT_PRIMARY_MORNING_PERIODS: BellTime[] = [
  { id: 'p1', name: '1. Ders', startTime: '09:00', endTime: '09:40', isRecess: false },
  { id: 'r1', name: '1. Teneffüs', startTime: '09:40', endTime: '09:55', isRecess: true },
  { id: 'p2', name: '2. Ders', startTime: '09:55', endTime: '10:35', isRecess: false },
  { id: 'r2', name: '2. Teneffüs', startTime: '10:35', endTime: '10:50', isRecess: true },
  { id: 'p3', name: '3. Ders', startTime: '10:50', endTime: '11:30', isRecess: false },
  { id: 'r3', name: '3. Teneffüs', startTime: '11:30', endTime: '11:45', isRecess: true },
  { id: 'p4', name: '4. Ders', startTime: '11:45', endTime: '12:25', isRecess: false },
  { id: 'r4', name: 'Öğle Arası', startTime: '12:25', endTime: '13:05', isRecess: true },
  { id: 'p5', name: '5. Ders', startTime: '13:05', endTime: '13:45', isRecess: false },
  { id: 'r5', name: '5. Teneffüs', startTime: '13:45', endTime: '14:00', isRecess: true },
  { id: 'p6', name: '6. Ders', startTime: '14:00', endTime: '14:40', isRecess: false },
];

export const DEFAULT_PRIMARY_AFTERNOON_PERIODS: BellTime[] = [
  { id: 'pa1', name: '1. Ders (Öğle)', startTime: '13:10', endTime: '13:50', isRecess: false },
  { id: 'ra1', name: '1. Teneffüs', startTime: '13:50', endTime: '14:05', isRecess: true },
  { id: 'pa2', name: '2. Ders', startTime: '14:05', endTime: '14:45', isRecess: false },
  { id: 'ra2', name: '2. Teneffüs', startTime: '14:45', endTime: '15:00', isRecess: true },
  { id: 'pa3', name: '3. Ders', startTime: '15:00', endTime: '15:40', isRecess: false },
  { id: 'ra3', name: '3. Teneffüs', startTime: '15:40', endTime: '15:55', isRecess: true },
  { id: 'pa4', name: '4. Ders', startTime: '15:55', endTime: '16:35', isRecess: false },
  { id: 'ra4', name: '4. Teneffüs', startTime: '16:35', endTime: '16:50', isRecess: true },
  { id: 'pa5', name: '5. Ders', startTime: '16:50', endTime: '17:30', isRecess: false },
  { id: 'ra5', name: '5. Teneffüs', startTime: '17:30', endTime: '17:45', isRecess: true },
  { id: 'pa6', name: '6. Ders', startTime: '17:45', endTime: '18:25', isRecess: false },
];

export const DEFAULT_PRESCHOOL_MORNING_PERIODS: BellTime[] = [
  { id: 'pre_m1', name: '1. Etkinlik (Sabah)', startTime: '08:00', endTime: '08:50', isRecess: false },
  { id: 'pre_m2', name: '2. Etkinlik', startTime: '08:50', endTime: '09:40', isRecess: false },
  { id: 'pre_m3', name: '3. Etkinlik / Kahvaltı', startTime: '09:40', endTime: '10:30', isRecess: false },
  { id: 'pre_m4', name: '4. Etkinlik', startTime: '10:30', endTime: '11:20', isRecess: false },
  { id: 'pre_m5', name: '5. Etkinlik', startTime: '11:20', endTime: '12:10', isRecess: false },
  { id: 'pre_m6', name: '6. Etkinlik', startTime: '12:10', endTime: '13:00', isRecess: false },
];

export const DEFAULT_PRESCHOOL_AFTERNOON_PERIODS: BellTime[] = [
  { id: 'pre_a1', name: '1. Etkinlik (Öğle)', startTime: '13:10', endTime: '14:00', isRecess: false },
  { id: 'pre_a2', name: '2. Etkinlik', startTime: '14:00', endTime: '14:50', isRecess: false },
  { id: 'pre_a3', name: '3. Etkinlik / İkindi', startTime: '14:50', endTime: '15:40', isRecess: false },
  { id: 'pre_a4', name: '4. Etkinlik', startTime: '15:40', endTime: '16:30', isRecess: false },
  { id: 'pre_a5', name: '5. Etkinlik', startTime: '16:30', endTime: '17:20', isRecess: false },
  { id: 'pre_a6', name: '6. Etkinlik', startTime: '17:20', endTime: '18:10', isRecess: false },
];

export const DEFAULT_ACTIVE_TIMETABLE_GROUPS: ActiveTimetableGroups = {
  primaryMorning: true,
  primaryAfternoon: false, // Kullanıcı okulu ve çoğu okul sadece sabahçı/normal öğretimdir
  preschoolMorning: true,
  preschoolAfternoon: true,
};

export const DEFAULT_TIMETABLE: SchoolTimetable = {
  periods: DEFAULT_PRIMARY_MORNING_PERIODS,
  primaryAfternoonPeriods: DEFAULT_PRIMARY_AFTERNOON_PERIODS,
  preschoolPeriods: DEFAULT_PRESCHOOL_MORNING_PERIODS,
  preschoolAfternoonPeriods: DEFAULT_PRESCHOOL_AFTERNOON_PERIODS,
  activeGroups: DEFAULT_ACTIVE_TIMETABLE_GROUPS,
};

const DEFAULT_ASSISTANT_SETTINGS: DutyAssistantSettings = {
  morningNotificationEnabled: true,
  morningMusicEnabled: true,
  recessReminderEnabled: true,
  recessSoundEnabled: false,
  reminderMinutesBefore: 2,
  notificationDurationSeconds: 8,
};

export function normalizeState(parsed: unknown): AppState {
  const baseline = getFactoryBaseline();
  const src: any = parsed && typeof parsed === 'object' ? parsed : {};

  const teachers: Teacher[] =
    Array.isArray(src.teachers) && src.teachers.length > 0
      ? src.teachers
      : baseline && baseline.teachers.length > 0
        ? baseline.teachers
        : DEMO_TEACHERS;

  const areas: DutyArea[] =
    Array.isArray(src.areas) && src.areas.length > 0
      ? src.areas
      : baseline && baseline.areas.length > 0
        ? baseline.areas
        : DEMO_AREAS;

  const rawSchool: SchoolProfile =
    src.school && typeof src.school === 'object'
      ? src.school
      : baseline
        ? baseline.school
        : DEMO_SCHOOL;

  // Kalıcı imza koruması: school nesnesinde imza yoksa kalıcı imza deposundan tamamla
  const permSigs = getPermanentSignatures();
  const school: SchoolProfile = {
    ...rawSchool,
    mudurImza: rawSchool.mudurImza || permSigs.mudurImza,
    mudurYrdImza: rawSchool.mudurYrdImza || permSigs.mudurYrdImza,
  };

  let savedPlans = Array.isArray(src.savedPlans) ? src.savedPlans : [];
  
  // --- OTOMATİK ARŞİV TEMİZLİĞİ KAPATILDI ---
  // Kullanıcının aynı gün içinde yayımladığı birden fazla onaylı listenin
  // otomatik olarak iptal edilmemesi için kapatıldı.
  /*
  const publishedPlans = savedPlans.filter((p: any) => p.status === 'published');
  const startDateMap = new Map();
  for (const p of publishedPlans) {
    if (!startDateMap.has(p.startDate)) {
      startDateMap.set(p.startDate, []);
    }
    startDateMap.get(p.startDate).push(p);
  }
  
  for (const plansArr of startDateMap.values()) {
    if (plansArr.length > 1) {
      plansArr.sort((a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      for (let i = 1; i < plansArr.length; i++) {
        plansArr[i].status = 'draft';
        plansArr[i].title += ' (Hatalı/Çift Onay - İptal Edildi)';
      }
    }
  }
  */

  return {
    school,
    timetable: src.timetable
      ? {
          periods: Array.isArray(src.timetable.periods) && src.timetable.periods.length > 0
            ? src.timetable.periods
            : DEFAULT_PRIMARY_MORNING_PERIODS,
          primaryAfternoonPeriods: Array.isArray(src.timetable.primaryAfternoonPeriods) && src.timetable.primaryAfternoonPeriods.length > 0
            ? src.timetable.primaryAfternoonPeriods
            : DEFAULT_PRIMARY_AFTERNOON_PERIODS,
          preschoolPeriods: Array.isArray(src.timetable.preschoolPeriods) && src.timetable.preschoolPeriods.length > 0
            ? src.timetable.preschoolPeriods
            : DEFAULT_PRESCHOOL_MORNING_PERIODS,
          preschoolAfternoonPeriods: Array.isArray(src.timetable.preschoolAfternoonPeriods) && src.timetable.preschoolAfternoonPeriods.length > 0
            ? src.timetable.preschoolAfternoonPeriods
            : DEFAULT_PRESCHOOL_AFTERNOON_PERIODS,
          activeGroups: {
            primaryMorning: src.timetable.activeGroups?.primaryMorning ?? DEFAULT_ACTIVE_TIMETABLE_GROUPS.primaryMorning,
            primaryAfternoon: src.timetable.activeGroups?.primaryAfternoon ?? DEFAULT_ACTIVE_TIMETABLE_GROUPS.primaryAfternoon,
            preschoolMorning: src.timetable.activeGroups?.preschoolMorning ?? DEFAULT_ACTIVE_TIMETABLE_GROUPS.preschoolMorning,
            preschoolAfternoon: src.timetable.activeGroups?.preschoolAfternoon ?? DEFAULT_ACTIVE_TIMETABLE_GROUPS.preschoolAfternoon,
          },
        }
      : DEFAULT_TIMETABLE,
    dutyAssistantSettings: src.dutyAssistantSettings || DEFAULT_ASSISTANT_SETTINGS,
    teachers: teachers.map((t: Teacher) => ({
      ...t,
      email: t.email || generateTeacherEmail(t.name),
      // ACİL DÜZELTME: Kullanıcının onaylayıp silmesiyle şişen (24, 12 gibi) geçmiş verileri sıfırlıyoruz.
      // İlk nöbet haftası olduğu için herkes eşit başlamalı. 
      // Sistem zaten geçmişi onaylı "savedPlans" üzerinden dinamik hesaplıyor.
      totalPastDuties: 0,
      totalPastDoubleDuties: 0,
    })),
    areas,
    calendar: Array.isArray(src.calendar) ? src.calendar : MEB_2026_HOLIDAYS,
    rules: { ...DEFAULT_RULES, ...(src.rules || {}) },
    currentPlan: src.currentPlan ?? null,
    savedPlans,
    auditLogs: Array.isArray(src.auditLogs) ? src.auditLogs : [],
    notifications: Array.isArray(src.notifications) ? src.notifications : [],
    acknowledgments: Array.isArray(src.acknowledgments) ? src.acknowledgments : [],
    currentUserRole: src.currentUserRole || 'principal',
    currentTeacherId:
      src.currentTeacherId || (teachers.length > 0 ? teachers[0].id : undefined),
    academicYearArchives: Array.isArray(src.academicYearArchives)
      ? src.academicYearArchives
      : undefined,
  };
}

/**
 * Kayıt okunamadığında yedeklerden kurtarma: önce yıkıcı işlem öncesi anlık yedek,
 * sonra kadro geçmişinin en yeni sürümü. Böylece bozuk kayıt veri kaybına dönüşmez.
 */
function recoverFromBackups(): AppState | null {
  // 1) Anlık yedek
  try {
    const raw = localStorage.getItem(AUTO_SNAPSHOT_KEY);
    if (raw) {
      const wrapper = JSON.parse(raw);
      const snapshot = JSON.parse(wrapper.raw);
      if (snapshot && Array.isArray(snapshot.teachers) && snapshot.teachers.length > 0) {
        return normalizeState(snapshot);
      }
    }
  } catch {
    /* sıradaki kaynağı dene */
  }

  // 2) Kadro geçmişinin en yeni sürümü
  try {
    const raw = localStorage.getItem(ROSTER_HISTORY_KEY);
    if (raw) {
      const list = JSON.parse(raw);
      const entry = Array.isArray(list) ? list[0] : null;
      if (entry && Array.isArray(entry.teachers) && entry.teachers.length > 0) {
        const base = buildEmbeddedDefaultState();
        return {
          ...base,
          teachers: entry.teachers,
          areas: Array.isArray(entry.areas) && entry.areas.length > 0 ? entry.areas : base.areas,
          school: entry.schoolLite || base.school,
        };
      }
    }
  } catch {
    /* kurtarma yok */
  }

  return null;
}

/**
 * Bu tarayıcıda kullanıcının gerçek kaydı (localStorage) var mı?
 * Yalnızca okur; hiçbir veriyi değiştirmez. Bulut senkronu, "gerçek verisi olan cihaz"
 * ile "henüz hiç kaydı olmayan yeni cihazı" ayırt etmek için kullanır.
 */
export function hasLocalStoredState(): boolean {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return !!raw && raw.trim().length > 0;
  } catch {
    return false;
  }
}

/**
 * Eldeki durum YALNIZCA gömülü ÖRNEK veri mi? (hiç düzenlenmemiş)
 *
 * Neden gerekli: tarayıcıda hiç kayıt yokken uygulama gömülü örnek kadroyu yükler ve ilk
 * kayıt efekti onu localStorage'a yazar. Bundan sonra `hasLocalStoredState()` "true" döner
 * ve bulut senkronu örnek kadroyu "kullanıcının verisi" sanıp gerçek veriyi YÜKLEMEZ
 * (kullanıcı "verilerim değişti" görür). Bu yardımcı, örnek ile gerçek kaydı ayırır.
 *
 * GÜVENLİK (Kural 0): "Örnek" sayılmak için durumun örnekle **birebir** aynı olması şart.
 * Kullanıcı örnek kadroyu başlangıç alıp bir isim/branş/alan bile değiştirdiyse bu artık
 * KULLANICI VERİSİDİR ve bulutla ezilmez. Bu yüzden yalnızca kimlikler değil, görünen
 * alanlar da karşılaştırılır.
 *
 * Yalnızca okur; hiçbir veriyi değiştirmez.
 */
export function isEmbeddedSampleState(state: AppState | null | undefined): boolean {
  if (!state || !Array.isArray(state.teachers) || state.teachers.length === 0) return false;
  if (state.school?.id !== DEMO_SCHOOL.id) return false;
  if (
    state.school?.okulAdi !== DEMO_SCHOOL.okulAdi ||
    state.school?.mudurAdi !== DEMO_SCHOOL.mudurAdi ||
    state.school?.il !== DEMO_SCHOOL.il ||
    state.school?.ilce !== DEMO_SCHOOL.ilce
  ) {
    return false;
  }

  const fingerprint = (teachers: Teacher[]) =>
    teachers
      .map((t) => `${t?.id}|${t?.name}|${t?.branch}|${t?.role}|${t?.fixedBlock ?? ''}`)
      .sort()
      .join(';');

  if (fingerprint(state.teachers) !== fingerprint(DEMO_TEACHERS)) return false;

  const areaFingerprint = (areas: Array<{ id?: string; name?: string; block?: string }> = []) =>
    areas
      .map((a) => `${a?.id}|${a?.name}|${a?.block ?? ''}`)
      .sort()
      .join(';');
  if (state.areas && state.areas.length > 0) {
    if (areaFingerprint(state.areas) !== areaFingerprint(DEMO_AREAS)) return false;
  }

  // Kayıtlı çizelge veya gerçek kullanıcı denetim kaydı varsa bu cihaz gerçekten kullanılmıştır → örnek sayılmaz.
  const hasUserAudit = (state.auditLogs || []).some(
    (l) => l.action !== 'Sistem İlklendirildi' && l.action !== 'Varsayılan Okul Verisi Yüklendi'
  );
  const hasWork =
    (state.savedPlans && state.savedPlans.length > 0) ||
    hasUserAudit ||
    state.currentPlan != null;
  return !hasWork;
}

export function getInitialState(): AppState {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch (e) {
    console.error('localStorage.getItem engellendi:', e);
  }

  if (saved) {
    let parsed: unknown = null;
    let parsedOk = false;
    try {
      parsed = JSON.parse(saved);
      parsedOk = !!parsed && typeof parsed === 'object';
    } catch (e) {
      console.error('Kayıtlı veri okunamadı (bozuk kayıt):', e);
    }

    if (parsedOk) {
      // --- ESKİ SENTETİK DEMO VERİSİ TEMİZLİĞİ ---
      // Yalnızca "t-1", "t-2" … gibi yapay kimlikli ESKİ demo kadrosu için çalışır.
      // Gerçek okul verisi (ör. 1769939609376.898) bu kurala hiçbir zaman takılmaz.
      const rawBaseline = getFactoryBaseline();
      if (
        isLegacySyntheticTeachers(rawBaseline?.teachers) ||
        isLegacySyntheticTeachers((parsed as any).teachers)
      ) {
        try {
          localStorage.removeItem(STORAGE_KEY);
          localStorage.removeItem(FACTORY_BASELINE_KEY);
          localStorage.removeItem(MISMATCH_DISMISSED_KEY);
        } catch {
          /* tarayıcı erişimi kapalı olabilir; yoksay */
        }
        return buildEmbeddedDefaultState(
          'Tarayıcıda kalan eski demo verisi (yapay kadro) otomatik olarak gerçek okul verisiyle değiştirildi.'
        );
      }

      // KORUMA: normalizeState hoşgörülüdür; hata fırlatsa bile gömülü veriye DÜŞÜLMEZ.
      try {
        return normalizeState(parsed);
      } catch (e) {
        console.error('Kayıtlı veri normalleştirilemedi:', e);
      }
    }

    // Bozuk/okunamayan kayıt → yedeklerden kurtarmayı dene.
    const recovered = recoverFromBackups();
    if (recovered) {
      console.warn('Kayıtlı veri okunamadı; yedekten kurtarıldı.');
      return recovered;
    }

    // Son çare: gömülü varsayılan. Ancak KAYITLI VERİYİ SİLMEYİZ (üzerine yazma engellenir).
    pendingPreserveStoredRecord = true;
    return buildEmbeddedDefaultState(
      'Kayıtlı veri okunamadı; gömülü varsayılan yüklendi. Kayıtlı veri SİLİNMEDİ.'
    );
  }

  return buildEmbeddedDefaultState();
}

/**
 * Yapay (eski demo) kadro tespiti.
 * Eski demo kadrosu "t-1", "t-2" ... biçiminde yapay kimlikler kullanıyordu. Kadronun
 * yarısından fazlası bu biçimdeyse kayıt gerçek okul verisi değildir (karışık kalmış demo).
 */
function isLegacySyntheticTeachers(list: { id: string }[] | undefined | null): boolean {
  if (!list || list.length === 0) return false;
  const synthetic = list.filter((t) => /^t-\d+$/.test(t.id)).length;
  if (synthetic === list.length) return true;
  return synthetic / list.length >= 0.5;
}

/**
 * Kadro yapay/eski demo verisi gibi mi görünüyor?
 * Yalnızca gerçekten şüpheli kayıtları yakalar; kadro sayısına BAKMAZ.
 * Böylece öğretmen ekleyip çıkardığınızda (14 dışında bir sayı) gerçek veriniz
 * "eski demo" sanılıp sıfırlanmaz.
 */
function looksLikeSyntheticRoster(
  list: { id: string; name?: string }[] | undefined | null
): boolean {
  if (!list || list.length === 0) return false;
  // 1) Yapay kimlik deseni: t-1, x-0, ab-12 ...
  const syntheticIds = list.filter((t) => /^[a-z]{1,2}-\d+$/i.test(t.id)).length;
  if (syntheticIds / list.length >= 0.5) return true;
  // 2) Aynı ismin tekrarı: kadronun yarısı aynı adı taşıyorsa bu gerçek kadro değildir.
  const names = list.map((t) => (t.name || '').trim()).filter(Boolean);
  if (names.length >= 4 && new Set(names).size / names.length <= 0.5) return true;
  return false;
}

/**
 * Tarayıcıdaki veri ile gömülü varsayılan kadro arasında uyuşmazlık var mı?
 *
 * KORUMA KURALI: Kadro sayısının gömülü veriden farklı olması normaldir ve TEK BAŞINA
 * uyarı üretmez. Aksi halde gerçek veri "sıfırlanabilir" sanılıp yanlışlıkla silinebilirdi.
 */
export function hasRosterMismatch(state: AppState): boolean {
  return looksLikeSyntheticRoster(state.teachers);
}

/**
 * Elde tam `AppState` yokken kullanılabilen hafif sürüm.
 * Kadro eski/yapay demo verisi gibi görünüyorsa true döner.
 */
export function looksLikeLegacyRoster(
  list: { id: string; name?: string }[] | undefined | null
): boolean {
  return looksLikeSyntheticRoster(list);
}

/** Uyuşmazlık uyarısı kullanıcı tarafından kapatılmış mı? */
export function isMismatchNoticeDismissed(): boolean {
  try {
    return localStorage.getItem(MISMATCH_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

/** Uyuşmazlık uyarısını kalıcı olarak kapat. */
export function dismissMismatchNotice(): void {
  try {
    localStorage.setItem(MISMATCH_DISMISSED_KEY, '1');
  } catch {
    /* yoksay */
  }
}

/**
 * Uygulamaya gömülü varsayılan (gerçek okul) verisinden temiz bir başlangıç durumu üretir.
 * Fabrika ayarı temeli (baseline) varsa o kullanılır.
 */
function buildEmbeddedDefaultState(auditNote?: string): AppState {
  const baseline = getFactoryBaseline();
  const baseSchool = baseline ? baseline.school : DEMO_SCHOOL;
  const baseTeachers = (baseline && baseline.teachers.length > 0) ? baseline.teachers : DEMO_TEACHERS;
  const baseAreas = (baseline && baseline.areas.length > 0) ? baseline.areas : DEMO_AREAS;
  const baseCalendar = baseline ? baseline.calendar : MEB_2026_HOLIDAYS;
  const baseRules = baseline ? baseline.rules : DEFAULT_RULES;

  return {
    school: baseSchool,
    timetable: DEFAULT_TIMETABLE,
    dutyAssistantSettings: DEFAULT_ASSISTANT_SETTINGS,
    teachers: baseTeachers,
    areas: baseAreas,
    calendar: baseCalendar,
    rules: baseRules,
    // KORUMA: Varsayılan veri yüklenirken de plan ÜRETİLMEZ; çizelge kullanıcı isteğiyle
    // (veya buluttan) oluşturulur. Gömülü varsayılan state'e plan koymak, F10'daki gibi
    // "eski demo kadrosu temizlenirken" istenmeyen hayalet çizelge üretiyordu (09/2026).
    currentPlan: null,
    savedPlans: [],
    auditLogs: [
      {
        id: generateId(),
        timestamp: new Date().toISOString(),
        user: 'Sistem',
        action: auditNote ? 'Varsayılan Okul Verisi Yüklendi' : 'Sistem İlklendirildi',
        category: 'system',
        details:
          auditNote ||
          `${baseTeachers.length} kişilik kadro ve ${baseAreas.length} nöbet alanı yüklendi. Çizelge henüz oluşturulmadı.`,
      },
    ],
    notifications: [],
    acknowledgments: [],
    currentUserRole: 'principal',
    currentTeacherId: baseTeachers.length > 0 ? baseTeachers[0].id : undefined,
    cloudSyncEnabled: false,
  };
}

/** Son kaydetme denemesinde oluşan hata (yoksa null). Arayûz kullanıcıyı uyarır. */
let lastSaveError: string | null = null;

export function getLastSaveError(): string | null {
  return lastSaveError;
}

/**
 * Kota dolarsa kritik OLMAYAN verileri budar.
 * Okul bilgisi, öğretmen kadrosu, nöbet alanları, takvim ve kurallar ASLA budanmaz.
 */
function pruneForStorage(state: AppState): AppState {
  const allPlans = state.savedPlans || [];
  const currentId = state.currentPlan?.id;
  const protectedPlans = allPlans.filter((p) => p.status === 'published' || p.id === currentId);
  const draftPlans = allPlans
    .filter((p) => p.status !== 'published' && p.id !== currentId)
    .slice(0, 5);
  return {
    ...state,
    notifications: (state.notifications || []).slice(0, 10),
    acknowledgments: (state.acknowledgments || []).slice(-20),
    auditLogs: (state.auditLogs || []).slice(0, 20),
    savedPlans: [...protectedPlans, ...draftPlans],
    academicYearArchives: (state.academicYearArchives || []).slice(0, 2),
  };
}

/**
 * SON ÇARE: Depoyu dolduran ağır görselleri (imza/mühür) devre dışı bırakır.
 * Öğretmen, alan ve okul metin bilgileri yine korunur; görseller geri yüklenebilir
 * (kayıt öncesi anlık yedek alınır ve kullanıcıya açıkça bildirilir).
 */
function pruneHeavyImages(state: AppState): AppState {
  return {
    ...pruneForStorage(state),
    school: { ...state.school, mudurImza: undefined, mudurYrdImza: undefined },
  };
}

export function saveState(state: AppState): void {
  lastSaveError = null;

  // KORUMA 1: Kayıtlı veri okunamamışsa ilk yazmayı atla — kurtarılabilir kayıt yok edilmesin.
  if (pendingPreserveStoredRecord) {
    pendingPreserveStoredRecord = false;
    lastSaveError =
      'Kayıtlı veri okunamadığı için bu oturumdaki değişiklikler yazılmadı; mevcut kayıt KORUNDU. Ayarlar → "Son Otomatik Yedeği Geri Yükle" veya "Kadro Geçmişi" ile kurtarmayı deneyin.';
    return;
  }

  // KORUMA 2: Boş kadro, dolu kaydın üzerine YAZILAMAZ (veri kaybını kesin engeller).
  try {
    if ((state.teachers?.length ?? 0) === 0) {
      const existing = localStorage.getItem(STORAGE_KEY);
      if (existing) {
        const ex = JSON.parse(existing);
        if (Array.isArray(ex?.teachers) && ex.teachers.length > 0) {
          lastSaveError =
            'Boş kadro kaydedilmek istendi; mevcut kayıt korundu (üzerine yazılmadı).';
          return;
        }
      }
    }
  } catch {
    /* koruma kontrolü başarısızsa normal akışa devam */
  }

  // KADRO GEÇMİŞİ: her farklı kadro/alan/okul sürümünü sakla (geri alınabilir olsun).
  recordRosterHistory(state);

  // KALICI İMZA GÜNCELLEMESİ: Okul profilinde imza varsa kalıcı imza deposuna da işle
  if (state.school) {
    if (state.school.mudurImza !== undefined || state.school.mudurYrdImza !== undefined) {
      savePermanentSignatures({
        mudurImza: state.school.mudurImza,
        mudurYrdImza: state.school.mudurYrdImza,
      });
    }
  }

  const write = (s: AppState) => localStorage.setItem(STORAGE_KEY, JSON.stringify(s));

  try {
    write(state);
  } catch (e) {
    // KOTA DOLDU (ör. tam çözünürlüklü imza fotoğrafı).
    // 1. adım: kritik olmayan veriler budanır.
    try {
      write(pruneForStorage(state));
      lastSaveError =
        'Tarayıcı depolama alanı doldu. Bildirimler ve eski kayıtlar kırpılarak kaydedildi; okul, öğretmen ve nöbet alanı verileri korundu.';
      return;
    } catch {
      // 2. adım (son çare): depoyu dolduran ağır görseller çıkarılır.
      // Önce kullanıcının METİN verileri (öğretmen/alan/okul) anlık yedeğe alınır.
      writeSnapshotOf(pruneHeavyImages(state));
      try {
        write(pruneHeavyImages(state));
        lastSaveError =
          'Tarayıcı depolama alanı doldu. Öğretmen/alan/okul bilgileri kaydedildi; yer sorunu nedeniyle imza görselleri geçici olarak kaldırıldı. İmzayı yeniden ekleyebilirsiniz (eski hali otomatik yedekte).';
        return;
      } catch (e2) {
        lastSaveError =
          'Tarayıcı depolama alanı dolu; son değişiklikler KAYDEDİLEMEDİ. Lütfen Ayarlar → "Yedek Al (Zip)" ile yedek alıp tarayıcı verisini temizleyin.';
        console.error('saveState failed after pruning:', e, e2);
        return;
      }
    }
  }

  // Fabrika temeli yalnızca yokken bir kez yazılır (depoyu gereksiz şişirmez).
  try {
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
  } catch {
    // Temel yazılamazsa uygulama çalışmaya devam eder; bu kritik değildir.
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

/** Uygulamaya gömülü varsayılan okul verisinin özeti (tarayıcı verisiyle karşılaştırma için). */
export function getEmbeddedDefaultSnapshot() {
  return {
    schoolName: DEMO_SCHOOL.okulAdi,
    teacherCount: DEMO_TEACHERS.length,
    areaCount: DEMO_AREAS.length,
    principal: DEMO_SCHOOL.mudurAdi,
  };
}

/**
 * Çalışma verisini temizler: çizelgeler, bildirimler, kayıtlar ve arşivler silinir.
 *
 * KORUNANLAR: okul bilgisi, öğretmen kadrosu, nöbet alanları, takvim ve kurallar.
 * Amaç: kullanıcının emek vererek girdiği tanımlar dururken, biriken uyarı/gürültü temizlenir.
 */
export function resetWorkingData(state: AppState): AppState {
  writeAutoSnapshot();
  const clean: AppState = {
    ...state,
    currentPlan: null,
    savedPlans: [],
    notifications: [],
    acknowledgments: [],
    academicYearArchives: [],
    auditLogs: [
      {
        id: generateId(),
        timestamp: new Date().toISOString(),
        user: state.school.mudurAdi || 'Sistem',
        action: 'Çalışma Verisi Temizlendi',
        category: 'system',
        details: `Çizelgeler, bildirimler ve kayıtlar temizlendi. Okul bilgisi, ${state.teachers.length} öğretmen ve ${state.areas.length} nöbet alanı korundu.`,
      },
    ],
  };
  saveState(clean);
  return clean;
}

/**
 * Tarayıcıdaki kayıtlı veriyi VE fabrika ayarı temelini siler; uygulamaya gömülü
 * varsayılan okul verisine döner.
 *
 * Neden gerekli: Uygulama verisini tarayıcının localStorage'ında tutar ve kayıtlı veri
 * gömülü veriye göre önceliklidir. Eski bir demo/deneme verisi tarayıcıda kalmışsa yeni
 * gömülü (gerçek) okul verisi görünmez. Bu fonksiyon o durumu temizler.
 */
export function resetToEmbeddedDefaults(): AppState {
  // KORUMA: Silmeden önce mevcut durumu sessizce yedekle; veri geri dönüşsüz kaybolmaz.
  writeAutoSnapshot();
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(FACTORY_BASELINE_KEY);
    localStorage.removeItem(MISMATCH_DISMISSED_KEY);
  } catch (e) {
    console.error('Tarayıcı verisi temizlenemedi:', e);
  }
  const fresh = getInitialState();
  saveState(fresh);
  return fresh;
}

/** İmza görsellerini çıkarır — kadro geçmişi küçük ve kota dostu kalsın. */
function stripSignatureImages(school: SchoolProfile): SchoolProfile {
  return { ...school, mudurImza: undefined, mudurYrdImza: undefined };
}

/** Kadro/alan/okul içeriğinin parmak izi (değişiklik tespiti için). */
function rosterSignature(state: AppState): string {
  const t = (state.teachers || [])
    .map((x) => `${x.id}|${x.name}|${x.branch}|${x.sinifSube || ''}|${x.active ? 1 : 0}|${x.role}`)
    .join(';');
  const a = (state.areas || []).map((x) => `${x.id}|${x.name}|${x.block}|${x.activeDays?.join(',')}`).join(';');
  const s = state.school
    ? `${state.school.okulAdi}|${state.school.mudurAdi}|${state.school.mudurYrdAdi}`
    : '';
  return `${t}::${a}::${s}`;
}

/**
 * Her kayıtta çağrılır: kadro/alan/okul içeriği değiştiyse yeni bir sürüm saklar.
 *
 * Amaç: kullanıcının girdiği sınıf/şube, kadro ve okul bilgileri HER ZAMAN geri
alınabilir olsun. Liste asla boş kalmaz (en yeni kayıt da geçmişte bulunur), böylece
 * "Geri Yükle" düğmesi her durumda çalışır. İmza görselleri saklanmaz (küçük kalsın).
 */
function recordRosterHistory(state: AppState): void {
  try {
    const sig = rosterSignature(state);
    const raw = localStorage.getItem(ROSTER_HISTORY_KEY);
    let list: RosterHistoryEntry[] = [];
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) list = parsed;
      } catch {
        list = [];
      }
    }
    // Aynı içerik zaten en başta duruyorsa tekrar ekleme.
    if (list.length > 0 && list[0]?.sig === sig) return;

    const entry: RosterHistoryEntry = {
      id: generateId(),
      sig,
      savedAt: new Date().toISOString(),
      teachers: state.teachers || [],
      areas: state.areas || [],
      schoolLite: stripSignatureImages(state.school),
    };
    const next = [entry, ...list].slice(0, ROSTER_HISTORY_LIMIT);
    localStorage.setItem(ROSTER_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Geçmiş tutmak "en iyi çaba"dır; başarısız olsa da normal kayıt sürer.
  }
}

/** Kadro geçmişi kaydı (imza görselleri hariç). */
interface RosterHistoryEntry {
  id: string;
  sig: string;
  savedAt: string;
  teachers: Teacher[];
  areas: DutyArea[];
  schoolLite: SchoolProfile;
}

/** Kullanıcıya gösterilecek kadro geçmişi özeti. */
export function getRosterHistory(): {
  id: string;
  savedAt: string;
  teacherCount: number;
  areaCount: number;
  sample: string[];
}[] {
  try {
    const raw = localStorage.getItem(ROSTER_HISTORY_KEY);
    if (!raw) return [];
    const list: RosterHistoryEntry[] = JSON.parse(raw);
    return list.map((e) => ({
      id: e.id,
      savedAt: e.savedAt,
      teacherCount: e.teachers?.length || 0,
      areaCount: e.areas?.length || 0,
      sample: (e.teachers || []).slice(0, 3).map((t) => t.name),
    }));
  } catch {
    return [];
  }
}

/**
 * Kadro geçmişinden bir sürümü geri yükler.
 * Yalnızca öğretmen / alan / okul metin bilgileri geri alınır; mevcut imza korunur.
 *
 * DİKKAT: Bu fonksiyon **senkron** çalışır ve sonucu döner. Çağıran taraf, React
 * `setState` updater'ı içinde DEĞİL, doğrudan çağırmalıdır (aksi halde updater
 * gecikmeli çalıştığı için sonuç `null` görünür — geçmişte bu hata yanlış
 * "kayıt bulunamadı" uyarısı üretti).
 */
export type RosterRestoreResult =
  | { ok: true; state: AppState; teacherCount: number }
  | { ok: false; reason: 'no-history' | 'not-found' | 'empty-entry' };

export function restoreRosterHistory(id: string, current: AppState): RosterRestoreResult {
  try {
    const raw = localStorage.getItem(ROSTER_HISTORY_KEY);
    if (!raw) return { ok: false, reason: 'no-history' };

    let list: RosterHistoryEntry[] = [];
    try {
      list = JSON.parse(raw);
    } catch {
      return { ok: false, reason: 'no-history' };
    }
    if (!Array.isArray(list) || list.length === 0) return { ok: false, reason: 'no-history' };

    const entry = list.find((e) => e?.id === id);
    if (!entry) {
      console.warn(
        'Kadro geçmişi: id bulunamadı.',
        id,
        'mevcut idler:',
        list.map((e) => e?.id)
      );
      return { ok: false, reason: 'not-found' };
    }
    if (!Array.isArray(entry.teachers) || entry.teachers.length === 0) {
      return { ok: false, reason: 'empty-entry' };
    }

    writeSnapshotOf(current);
    const restored: AppState = {
      ...current,
      teachers: entry.teachers,
      areas: entry.areas?.length ? entry.areas : current.areas,
      school: {
        ...entry.schoolLite,
        mudurImza: current.school.mudurImza,
        mudurYrdImza: current.school.mudurYrdImza,
      },
    };
    saveState(restored);
    return { ok: true, state: restored, teacherCount: restored.teachers.length };
  } catch (e) {
    console.error('Kadro geçmişi geri yüklenemedi:', e);
    return { ok: false, reason: 'not-found' };
  }
}

/** Yıkıcı işlem öncesi mevcut durumu sessizce yedekler (kurtarma güvencesi). */
function writeAutoSnapshot(): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    localStorage.setItem(
      AUTO_SNAPSHOT_KEY,
      JSON.stringify({ savedAt: new Date().toISOString(), raw })
    );
  } catch {
    /* tarayıcı erişimi kapalı olabilir; yoksay */
  }
}

/** Verilen durumu (henüz kaydedilememiş kullanıcı değişiklikleri dahil) yedekler. */
function writeSnapshotOf(state: AppState): void {
  try {
    localStorage.setItem(
      AUTO_SNAPSHOT_KEY,
      JSON.stringify({ savedAt: new Date().toISOString(), raw: JSON.stringify(state) })
    );
  } catch {
    /* yoksay */
  }
}

/** Son otomatik yedeğin özeti (kullanıcıya gösterilir). */
export function getAutoSnapshotInfo(): { savedAt: string; teacherCount: number; areaCount: number } | null {
  try {
    const raw = localStorage.getItem(AUTO_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const state = JSON.parse(parsed.raw);
    return {
      savedAt: parsed.savedAt,
      teacherCount: state?.teachers?.length ?? 0,
      areaCount: state?.areas?.length ?? 0,
    };
  } catch {
    return null;
  }
}

/** Son otomatik yedeği geri yükler. Yoksa null döner. */
export function restoreAutoSnapshot(): AppState | null {
  try {
    const raw = localStorage.getItem(AUTO_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const restored = JSON.parse(parsed.raw);
    if (!restored || !Array.isArray(restored.teachers) || restored.teachers.length === 0) {
      return null;
    }
    localStorage.setItem(STORAGE_KEY, parsed.raw);
    const state = getInitialState();
    saveState(state);
    return state;
  } catch (e) {
    console.error('Otomatik yedek geri yüklenemedi:', e);
    return null;
  }
}

/** Tanı için: tarayıcıda kayıtlı ham verinin özeti (kişi sayısı, ilk kayıtlar, boyut). */
export function getStoredDataDiagnostics(): {
  hasStoredState: boolean;
  storedTeacherCount: number;
  storedAreaCount: number;
  savedPlanCount: number;
  storedSizeKb: number;
  sampleTeachers: { id: string; name: string }[];
  hasFactoryBaseline: boolean;
  syntheticRatio: number;
} {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const baseline = getFactoryBaseline();
    if (!raw) {
      return {
        hasStoredState: false,
        storedTeacherCount: 0,
        storedAreaCount: 0,
        savedPlanCount: 0,
        storedSizeKb: 0,
        sampleTeachers: [],
        hasFactoryBaseline: !!baseline,
        syntheticRatio: 0,
      };
    }
    const parsed = JSON.parse(raw);
    const teachers: { id: string; name: string }[] = parsed.teachers || [];
    const synthetic = teachers.filter((t) => /^t-\d+$/.test(t.id)).length;
    return {
      hasStoredState: true,
      storedTeacherCount: teachers.length,
      storedAreaCount: (parsed.areas || []).length,
      savedPlanCount: (parsed.savedPlans || []).length,
      storedSizeKb: Math.round((raw.length / 1024) * 10) / 10,
      sampleTeachers: teachers.slice(0, 8).map((t) => ({ id: t.id, name: t.name })),
      hasFactoryBaseline: !!baseline,
      syntheticRatio: teachers.length > 0 ? Math.round((synthetic / teachers.length) * 100) / 100 : 0,
    };
  } catch {
    return {
      hasStoredState: false,
      storedTeacherCount: 0,
      storedAreaCount: 0,
      savedPlanCount: 0,
      storedSizeKb: 0,
      sampleTeachers: [],
      hasFactoryBaseline: false,
      syntheticRatio: 0,
    };
  }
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

// ---------------------------------------------------------------------------
// ZIP YEDEK (tek dosyada hem geri yüklenebilir JSON hem okunabilir listeler)
// ---------------------------------------------------------------------------

const DAY_NAMES_TR = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

function csvCell(value: unknown): string {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

/** Excel'in Türkçe karakterleri doğru göstermesi için BOM'lu UTF-8 CSV. */
function toCsv(header: string[], rows: (string | number)[][]): Uint8Array {
  const body = [header, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n');
  return strToU8('\uFEFF' + body);
}

function teachersToCsv(teachers: Teacher[]): Uint8Array {
  return toCsv(
    ['Adı Soyadı', 'Branşı', 'Rolü', 'Sabit Blok', 'Haftalık Nöbet Limiti', 'Nöbete Kapalı Günler', 'E-posta', 'Aktif'],
    teachers.map((t) => {
      const offDays = DAY_NAMES_TR.filter((_, idx) => t.availability?.[idx] === 'unavailable');
      return [
        t.name,
        t.branch,
        t.role,
        t.fixedBlock || '',
        t.weeklyLimit ?? 1,
        offDays.length > 0 ? offDays.join(', ') : 'Yok',
        t.email || '',
        t.active ? 'Evet' : 'Hayır',
      ];
    })
  );
}

function areasToCsv(areas: DutyArea[]): Uint8Array {
  return toCsv(
    ['Nöbet Alanı', 'Blok / Kademe', 'Günlük Nöbetçi Sayısı', 'Zorluk (1-5)', 'Aktif Günler', 'Ortak Alan'],
    areas.map((a) => [
      a.name,
      a.block || '',
      Math.max(1, a.requiredTeachers || 1),
      a.difficultyWeight || 1,
      a.activeDays && a.activeDays.length > 0
        ? a.activeDays.map((d) => DAY_NAMES_TR[d]).join(', ')
        : 'Her gün',
      a.isShared ? 'Evet' : 'Hayır',
    ])
  );
}

function calendarToCsv(calendar: CalendarEvent[]): Uint8Array {
  return toCsv(
    ['Başlangıç', 'Bitiş', 'Tatil / Olay', 'Nöbet Verilmez'],
    [...calendar]
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
      .map((c) => [formatDateTR(c.startDate), formatDateTR(c.endDate), c.title, c.isNoDutyDay ? 'Evet' : 'Hayır'])
  );
}

function plansToCsv(plans: DutyPlan[]): Uint8Array {
  return toCsv(
    ['Çizelge Adı', 'Başlangıç', 'Bitiş', 'Durum', 'Nöbet Kartı', 'Atama Yapılan Kart'],
    plans.map((p) => [
      p.title,
      formatDateTR(p.startDate),
      formatDateTR(p.endDate),
      p.status === 'published' ? 'Yayınlandı' : p.status === 'archived' ? 'Arşivlendi' : 'Taslak',
      p.assignments.length,
      p.assignments.filter((a) => a.teacherId).length,
    ])
  );
}

function backupReadme(state: AppState): string {
  const publishedPlans = state.savedPlans.filter((p) => p.status === 'published').length;
  return [
    'NÖBETPRO AI — TAM SİSTEM YEDEĞİ',
    '=================================',
    '',
    `Okul            : ${state.school.okulAdi || '-'}`,
    `İl / İlçe       : ${state.school.il || '-'} / ${state.school.ilce || '-'}`,
    `Okul Müdürü     : ${state.school.mudurAdi || '-'}`,
    `Müdür Yardımcısı: ${state.school.mudurYrdAdi || '-'}`,
    `Yedek Tarihi    : ${new Date().toLocaleString('tr-TR')}`,
    '',
    `Öğretmen sayısı : ${state.teachers.length} (aktif: ${state.teachers.filter((t) => t.active).length})`,
    `Nöbet alanı     : ${state.areas.length}`,
    `Takvim kaydı    : ${state.calendar.length}`,
    `Kayıtlı çizelge : ${state.savedPlans.length} (yayınlanan: ${publishedPlans})`,
    `Denetim kaydı   : ${state.auditLogs.length}`,
    '',
    'Bu arşivdeki dosyalar:',
    '  • NobetPro_AI_Yedek.json  → Uygulamaya geri yüklenen tam veri (tek gerekli dosya)',
    '  • Personel_Listesi.csv    → Öğretmen listesi (Excel ile açılır)',
    '  • Alan_Listesi.csv        → Nöbet alanları',
    '  • Tatil_Takvimi.csv       → MEB tatil / nöbet verilmeyen günler',
    '  • Plan_Ozeti.csv          → Kayıtlı çizelgelerin özeti',
    '',
    'Geri yükleme: Ayarlar → Veri Yönetimi & Yedekleme → Yedekten Geri Yükle, ' +
    've bu zip dosyasını (veya içindeki JSON dosyasını) seçin.',
    '',
  ].join('\n');
}

/** Tek dosyalık ZIP yedeğini bellekte üretir. */
export function buildZipBackup(state: AppState): Uint8Array {
  return zipSync(
    {
      'NobetPro_AI_Yedek.json': strToU8(JSON.stringify(state, null, 2)),
      'Personel_Listesi.csv': teachersToCsv(state.teachers),
      'Alan_Listesi.csv': areasToCsv(state.areas),
      'Tatil_Takvimi.csv': calendarToCsv(state.calendar),
      'Plan_Ozeti.csv': plansToCsv(state.savedPlans),
      'OKU_BENI.txt': strToU8(backupReadme(state)),
    },
    { level: 6 }
  );
}

/** ZIP Yedek Al — tüm veriyi ve okunabilir listeleri tek dosyada indirir. */
export function exportZipBackup(state: AppState): void {
  const bytes = buildZipBackup(state);
  const blob = new Blob([new Uint8Array(bytes)], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `NobetPro_AI_Tam_Yedek_${toLocalDateISO(new Date())}.zip`;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Zip (PK imzalı) veya düz JSON yedeğini ayırt eder ve geri yüklenecek JSON metnini döndürür.
 */
export function extractBackupJson(data: ArrayBuffer | string): string {
  if (typeof data === 'string') return data;
  const bytes = new Uint8Array(data);
  const isZip = bytes.length > 3 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (!isZip) return strFromU8(bytes);

  const entries = unzipSync(bytes);
  const jsonEntry = Object.keys(entries).find((n) => n.toLowerCase().endsWith('.json'));
  if (!jsonEntry) {
    throw new Error('Zip arşivi içinde geri yüklenecek JSON yedek dosyası bulunamadı.');
  }
  return strFromU8(entries[jsonEntry]);
}

/** Zip veya JSON kabul eden geri yükleme girişi. */
export function importBackupData(data: ArrayBuffer | string, currentState: AppState): AppState {
  return importBackup(extractBackupJson(data), currentState);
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
  // Hafta bazında nöbetin EN GEÇ tarihi: çift nöbetin "son çift nöbet tarihi" olarak
  // yazılabilmesi için (motor, FIFO kuyruğunu bu tarihe göre kurar).
  const weekLastDate: Record<string, Record<string, string>> = {};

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
    // Motorun hafta anahtarıyla BİREBİR aynı olmalı (`YYYY-haftaNo`); aksi halde
    // "aynı haftadaki ikinci nöbet" çift nöbet sayılmaz ve rotasyon bozulur.
    const wk = `${d.getFullYear()}-${getWeekNumber(d)}`;
    if (!weekTeacherCounts[wk]) weekTeacherCounts[wk] = {};
    if (!weekLastDate[wk]) weekLastDate[wk] = {};
    weekTeacherCounts[wk][a.teacherId] = (weekTeacherCounts[wk][a.teacherId] || 0) + 1;
    if (!weekLastDate[wk][a.teacherId] || a.date > weekLastDate[wk][a.teacherId]) {
      weekLastDate[wk][a.teacherId] = a.date;
    }
  });

  // Calculate double duty counts
  Object.entries(weekTeacherCounts).forEach(([wk, wkCounts]) => {
    Object.entries(wkCounts).forEach(([tId, count]) => {
      if (count > 1 && teacherMap[tId]) {
        const extra = count - 1;
        teacherMap[tId].totalPastDoubleDuties = (teacherMap[tId].totalPastDoubleDuties || 0) + extra;
        const lastDouble = weekLastDate[wk]?.[tId];
        if (lastDouble && (!teacherMap[tId].lastDoubleDutyDate || lastDouble > teacherMap[tId].lastDoubleDutyDate!)) {
          teacherMap[tId].lastDoubleDutyDate = lastDouble;
        }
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
