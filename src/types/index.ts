export type UserRole = 'super_admin' | 'principal' | 'vice_principal' | 'teacher';

export interface SchoolProfile {
  id: string;
  il: string;
  ilce: string;
  okulAdi: string;
  okulTuru: 'İlkokul' | 'Ortaokul' | 'Lise' | 'Anaokulu' | 'Kampüs';
  ogretimSekli: 'Normal Öğretim' | 'İkili Öğretim' | 'Sabahçı' | 'Öğlenci';
  mudurAdi: string;
  mudurUnvan: string;
  mudurImza?: string; // base64
  mudurYrdAdi: string;
  mudurYrdUnvan: string;
  mudurYrdImza?: string; // base64
  logo?: string;
  /** MEB kurum kodu (KBS puantaj/evrak başlıklarında kullanılır) */
  kurumKodu?: string;
}

export type DayAvailability = 'available' | 'unavailable' | 'restricted';

export interface TeacherLeave {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  type: 'İzin' | 'Rapor' | 'Görevlendirme' | 'Özel';
  reason: string;
}

export interface TeacherExemption {
  id: string;
  type: 'Süt İzni' | 'Sağlık / Engelli' | 'Kıdem (20+ Yıl)' | 'Yüksek Lisans / Doktora' | 'İdari Görev' | 'Rehberlik / PDR' | 'Hamilelik / Analık İzni' | 'Okul İçi Uygulama' | 'Diğer';
  active: boolean;
  notes: string;
  /** Muafiyetin geçerli olduğu günler (0: Pazar ... 5: Cuma). Boş/undefined ise TAM hafta muaftır. */
  appliesToDays?: number[];
}

export interface Teacher {
  id: string;
  name: string;
  branch: string;
  role: 'Öğretmen' | 'Müdür Yardımcısı';
  phone?: string;
  email?: string;
  /** TC Kimlik No (11 hane) — KBS/ek ders puantajı için */
  nationalId?: string;
  /** Çift nöbetten muaf: işaretliyse aynı hafta ikinci nöbet yazılmaz */
  doubleDutyExempt?: boolean;
  sinifSube?: string; // e.g. "9/A", "10/B", "Anaokulu-A", "Özel Eğitim 1"
  active: boolean;
  fixedBlock?: string; // e.g. "İlkokul", "A Blok"
  weeklyLimit: number; // default 1
  availability: Record<number, DayAvailability>; // 1: Pzt, 2: Sal, 3: Çar, 4: Per, 5: Cum, 6: Cmt, 0: Paz
  leaves: TeacherLeave[];
  exemptions: TeacherExemption[];
  totalPastDuties: number; // overall cumulative duties
  totalPastDoubleDuties?: number; // overall cumulative double duties in academic year
  totalDifficultyScore: number; // accumulated difficulty weight
  lastDutyDate?: string;
  lastDoubleDutyDate?: string;
  dutyDayHistory?: Record<number, number>; // 1: Pzt ... 5: Cum past duty count
  dutyAreaHistory?: Record<string, number>; // areaId -> past duty count
  lastAssignedAreaId?: string;
  lastAssignedAreaType?: string;
  lastDutyWeekStart?: string; // e.g. "2026-09-14" for Vice Principal weekly duty rotation
  vpRotationOrder?: number; // rotation order among Vice Principals
  /** Kural 6: Öğretmenin sabit rotasyon sırası. Tanımlıysa çift nöbet kuyruğu
   *  bu sıraya göre kurulur; tanımsızsa eski davranış (totalPastDuties) korunur. */
  rotationOrder?: number;
  lastEmailSentAt?: string;
}

export interface EmailDispatchLog {
  id: string;
  planId?: string;
  planTitle?: string;
  type: 'plan_dispatch' | 'general_announcement';
  sentAt: string;
  recipientCount: number;
  recipients: {
    teacherId: string;
    teacherName: string;
    email: string;
    dutyCount?: number;
    status: 'sent' | 'failed';
  }[];
  subject: string;
  bodyPreview?: string;
}

export interface MonthlyPuantajRecord {
  teacherId: string;
  teacherName: string;
  branch: string;
  role: 'Öğretmen' | 'Müdür Yardımcısı';
  weeklyDuties: Record<number, number>; // weekNumber -> dutyCount
  totalDuties: number;
  totalEkDersHours: number; // e.g. each week with at least 1 duty = 3 ek ders hours
}

export interface DutySlot {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
}

export interface DutyArea {
  id: string;
  block: string;
  name: string;
  areaType?: 'bahce' | 'kat' | 'ozel';
  description?: string;
  /** Ortak Alan: farklı kademelerin (blokların) öğretmenleri birlikte nöbet tutabilir */
  isShared?: boolean;
  requiredTeachers: number; // default 1
  difficultyWeight: number; // 1 (Çok Kolay) - 5 (Çok Zor / Bahçe)
  activeDays: number[];     // [1,2,3,4,5]
  slotType: 'full_day' | 'time_slots';
  timeSlots?: DutySlot[];
  color?: string;
  /** Sabit Nöbet Yeri: bu alana her zaman aynı öğretmen atanır (ör. idare nöbeti) */
  fixedTeacherId?: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  type: 'holiday' | 'semester' | 'midterm' | 'exam' | 'activity' | 'special';
  isNoDutyDay: boolean; // if true, no duties generated
  /** Yarım gün: nöbet planını engellemez, bilgilendirme amaçlıdır (örn. 28 Ekim, arefe). */
  halfDay?: boolean;
}

export interface HardConstraints {
  preventOnLeave: boolean;
  preventOnExempt: boolean;
  preventOnUnavailableDays: boolean;
  preventConsecutiveDays: boolean;
  minDaysBetweenDuties: number; // e.g. 1
  enforceFixedBlockOnly: boolean;
}

export interface SoftConstraints {
  balanceTotalDutiesWeight: number;      // 1-10
  balanceDifficultyWeight: number;       // 1-10
  balanceAreaRotationWeight: number;     // 1-10
  balanceDayDistributionWeight: number;  // 1-10
  balanceFridayFairnessWeight: number;   // 1-10
  balanceMondayFairnessWeight: number;   // 1-10
  prioritizeLongestRest: boolean;
}

export interface DutyRuleConfig {
  hard: HardConstraints;
  soft: SoftConstraints;
}

export interface DutyAssignment {
  id: string;
  date: string; // YYYY-MM-DD
  dayOfWeek: number; // 0-6
  dayName: string;
  areaId: string;
  areaName: string;
  areaBlock: string;
  areaDifficulty: number;
  slotId?: string;
  slotName?: string;
  teacherId: string | null;
  teacherName: string;
  teacherRole: 'Öğretmen' | 'Müdür Yardımcısı';
  isLocked: boolean;
  /**
   * İDARE ONAYLI NÖBET DEĞİŞİMİ: bu hücre bir takas talebiyle değiştirildi.
   * Tüm görünümlerde ve resmî A4'te “🔄” ile işaretlenir; kilitli olduğu için
   * yeniden hesaplamada rotasyon onarımı bu hücreye dokunamaz.
   */
  swapApproved?: boolean;
  /** Yönetici bu hücreyi elle boşalttı: yeniden planlamada boş ve kilitli kalır. */
  manuallyCleared?: boolean;
  /** Yönetici bu hücreyi elle "çift nöbet" olarak işaretledi (otomatik tespite ek). */
  manualDoubleDuty?: boolean;
  /** Yönetici bu hücredeki otomatik çift nöbet işaretini kaldırdı. */
  manualDoubleDutyOff?: boolean;
  isSubstitute?: boolean;
  explanation?: string; // "Neden bu öğretmen atandı?"
  conflictLevel: 'none' | 'warning' | 'critical';
  conflictReason?: string;
}

export interface DoubleDutyState {
  block: string;
  cycleNumber: number;
  queue: string[]; // teacherIds in FIFO order
  completedInCurrentCycle: string[]; // teacherIds who finished double duty in this cycle
}

export interface CumulativeRotationState {
  teacherDayHistory: Record<string, Record<number, number>>;
  teacherAreaHistory: Record<string, Record<string, number>>;
  lastAssignedAreaId: Record<string, string>;
  lastAssignedAreaType: Record<string, string>;
  lastDutyDate: Record<string, string>;
  lastDoubleDutyDate?: Record<string, string>;
  cumulativeDuties: Record<string, number>;
  cumulativeDoubleDuties: Record<string, number>;
  doubleDutyStates: Record<string, DoubleDutyState>;
}

export interface FairnessScoreResult {
  overallScore: number;        // 0-100
  dutyCountScore: number;      // 0-100
  difficultyScore: number;     // 0-100
  dayDistributionScore: number;// 0-100
  areaRotationScore: number;   // 0-100
  fridayFairnessScore: number; // 0-100
  doubleDutyFairnessScore?: number; // 0-100
  restBalanceScore?: number;   // 0-100
  weeklyMaxMinDiff?: Record<string, { max: number; min: number; diff: number }>;
  monthlyMaxMinDiff?: Record<string, { max: number; min: number; diff: number }>;
  yearlyMaxMinDiff?: Record<string, { max: number; min: number; diff: number }>;
  yearlyDoubleDutyMaxMinDiff?: Record<string, { max: number; min: number; diff: number }>;
  blockScores?: Record<string, number>;
  explanations: string[];
}

export interface DutyPlanVersion {
  version: number;
  timestamp: string;
  note: string;
  assignments: DutyAssignment[];
  fairnessScore: FairnessScoreResult;
}

export interface DutyPlan {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  academicYear?: string;
  semester?: '1. Dönem' | '2. Dönem';
  includeWeekends: boolean;
  /** Joker nöbeti: hafta anahtarı (YYYY-HaftaNo) → o hafta dinlenen/destek öğretmenin id'si */
  jokerByWeek?: Record<string, string>;
  status: 'draft' | 'published' | 'archived';
  isArchived?: boolean;
  /** Çizelge kilidi: kilitliyken hücre düzenlemeleri (sürükle-bırak, değiştir, temizle) engellenir */
  isTableLocked?: boolean;
  tableLockedAt?: string;
  assignments: DutyAssignment[];
  fairnessScore: FairnessScoreResult;
  signature?: string;
  alternativeWarning?: string;
  versions: DutyPlanVersion[];
  currentVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface SubstituteCandidate {
  teacher: Teacher;
  matchScore: number; // 0-100%
  reasons: string[];
  isAvailable: boolean;
  conflictDetails?: string;
}

export interface PlanAcknowledgment {
  planId: string;
  teacherId: string;
  teacherName: string;
  viewedAt: string;
  acknowledged: boolean;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  user: string;
  action: string;
  category: 'plan' | 'teacher' | 'area' | 'system' | 'substitution';
  details: string;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  timestamp: string;
  type: 'info' | 'success' | 'warning' | 'alert';
  read: boolean;
  linkTab?: string;
}

export interface BellTime {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  isRecess: boolean;
}

export interface ActiveTimetableGroups {
  primaryMorning: boolean;
  primaryAfternoon: boolean;
  preschoolMorning: boolean;
  preschoolAfternoon: boolean;
}

export interface SchoolTimetable {
  periods: BellTime[]; // İlkokul / Ortaokul (Sabah / Normal)
  primaryAfternoonPeriods?: BellTime[]; // İlkokul (Öğle Grubu)
  preschoolPeriods?: BellTime[]; // Anasınıfı / Okul Öncesi (Sabah Grubu)
  preschoolAfternoonPeriods?: BellTime[]; // Anasınıfı / Okul Öncesi (Öğle Grubu)
  /** Okulda aktif olarak uygulanan zaman çizelgesi grupları (seçili/tikli olanlar) */
  activeGroups?: ActiveTimetableGroups;
}

export interface DutyAssistantSettings {
  morningNotificationEnabled: boolean;
  morningMusicEnabled: boolean;
  recessReminderEnabled: boolean;
  recessSoundEnabled: boolean;
  reminderMinutesBefore: number;
  notificationDurationSeconds: number;
}

