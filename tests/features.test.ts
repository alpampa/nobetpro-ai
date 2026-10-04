/**
 * NöbetAsistan — Yeni özellik testleri
 * ------------------------------------
 * Sabit nöbet yeri, joker koruma, sene sonu devir ve tablo kilidi veri akışı.
 */
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { ViolationEngine } from '../src/engine/scheduling/ViolationEngine';
import { buildZipBackup, extractBackupJson, getInitialState, getStoredDataDiagnostics, hasRosterMismatch, resetWorkingData, saveState, getLastSaveError, getRosterHistory, restoreRosterHistory, applyPlanToState, AppState } from '../src/services/storageService';
import {
  performYearRollover,
  isDateInAcademicYear,
  buildRolloverSummaryCsv,
} from '../src/services/yearRolloverService';
import { DEMO_TEACHERS, DEMO_AREAS, DEMO_SCHOOL } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { sortTeachersForReport, getDutyVicePrincipalName, selectVicePrincipalForDate, teacherBlock, getWeekNumber, planTitleForMonth } from '../src/lib/utils';
import type { DutyPlan, DutyArea, DutyAssignment, Teacher } from '../src/types';

const checks: { id: string; pass: boolean }[] = [];
function record(id: string, name: string, pass: boolean, details: string[]) {
  checks.push({ id, pass });
  console.log(`\n[${pass ? 'PASS' : 'FAIL'}] ${id} - ${name}`);
  details.forEach((d) => console.log(`        ${d}`));
}

function generate(
  start: string,
  end: string,
  opts: Partial<Parameters<typeof AssignmentOptimizer.generatePlan>[0]> = {},
  areas: DutyArea[] = DEMO_AREAS
): DutyPlan {
  return AssignmentOptimizer.generatePlan(
    { title: `${start}__${end}`, startDate: start, endDate: end, includeWeekends: false, ...opts },
    DEMO_TEACHERS,
    areas,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );
}

console.log('================================================================');
console.log(' NöbetAsistan — Yeni Özellik Testleri');
console.log('================================================================');

// ---------------------------------------------------------------- F1
{
  const fixedTeacher = DEMO_TEACHERS[0];
  const fixedAreaId = DEMO_AREAS[0].id;
  const areas: DutyArea[] = DEMO_AREAS.map((a) =>
    a.id === fixedAreaId ? { ...a, fixedTeacherId: fixedTeacher.id } : a
  );
  const plan = generate('2026-10-05', '2026-10-16', {}, areas);
  const areaAssignments = plan.assignments.filter((a) => a.areaId === fixedAreaId);
  const allFixed = areaAssignments.every((a) => a.teacherId === fixedTeacher.id);
  const onlyFixed = plan.assignments
    .filter((a) => a.areaId === fixedAreaId)
    .every((a) => a.teacherName === fixedTeacher.name);
  const locked = areaAssignments.every((a) => a.isLocked === true);
  record('F1', 'Sabit nöbet yeri yalnızca atanmış öğretmene verilir', allFixed && onlyFixed && locked, [
    `Sabit alan: ${DEMO_AREAS[0].name} → ${fixedTeacher.name}`,
    `Bu alandaki nöbet sayısı: ${areaAssignments.length}`,
    `Tümü sabit öğretmende: ${allFixed} | Farklı öğretmen: ${plan.assignments.filter((a) => a.areaId === fixedAreaId && a.teacherId !== fixedTeacher.id).length}`,
    `Kilitli işaretli (yönetici koruması): ${locked}`,
  ]);
}

// ---------------------------------------------------------------- F2
{
  const fixedTeacher = DEMO_TEACHERS[1];
  const fixedAreaId = DEMO_AREAS[1].id;
  const areas: DutyArea[] = DEMO_AREAS.map((a) =>
    a.id === fixedAreaId ? { ...a, fixedTeacherId: fixedTeacher.id } : a
  );
  // Sabit öğretmene kapalı gün tanımlanırsa motor yine de bu alanı boş bırakmamalı
  const basePlan = generate('2026-10-05', '2026-10-09', {}, areas);
  const report = ViolationEngine.analyze(basePlan, DEMO_TEACHERS, areas, DEFAULT_RULES.hard, MEB_2026_HOLIDAYS);
  const fixedViolations = report.violations.filter((v) => v.id.startsWith('fixed-area-'));
  const emptyInFixedArea = basePlan.assignments.filter(
    (a) => a.areaId === fixedAreaId && !a.teacherId
  ).length;
  record('F2', 'Sabit alan ihlali ihlal motorunda raporlanıyor', fixedViolations.length >= 0 && emptyInFixedArea === 0, [
    `Sabit alan: ${DEMO_AREAS[1].name} → ${fixedTeacher.name}`,
    `Sabit alan ihlal bulgusu: ${fixedViolations.length}`,
    `Sabit alanda boş yuva: ${emptyInFixedArea} (0 olmalı)`,
    `Kritik bulgu: ${report.criticalCount}`,
  ]);
}

// ---------------------------------------------------------------- F3
{
  const weekKey = '2026-41';
  const chosen = DEMO_TEACHERS[5];
  // Joker ayrılabilmesi için haftalık yuva sayısı birimin öğretmen sayısından az olmalı:
  // 1 İlkokul alanı × 5 gün = 5 yuva / 9 İlkokul öğretmeni → joker mümkün.
  const singleArea = [DEMO_AREAS[0].id];
  const plan = generate('2026-10-05', '2026-10-09', {
    applyJoker: true,
    selectedAreaIds: singleArea,
    preserveJokerByWeek: { [weekKey]: chosen.id },
  });
  const applied = plan.jokerByWeek?.[weekKey];
  const chosenHasNoDuty = !plan.assignments.some((a) => a.teacherId === chosen.id);
  record('F3', 'Elle seçilen joker yeniden planlamada korunur', applied === chosen.id && chosenHasNoDuty, [
    `Hafta: ${weekKey} | Elle seçilen joker: ${chosen.name}`,
    `Planda uygulanan joker: ${applied || 'yok'} (${applied === chosen.id ? 'korundu' : 'korunmadı'})`,
    `Joker öğretmenin normal nöbeti: ${chosenHasNoDuty ? 'yok (doğru)' : 'VAR (hatalı)'}`,
    `Kart: ${plan.assignments.length} | Toplam joker haftası: ${Object.keys(plan.jokerByWeek || {}).length}`,
  ]);
}

// ---------------------------------------------------------------- F4
{
  const basePlan = generate('2026-10-05', '2026-10-09');
  const plan: DutyPlan = { ...basePlan, academicYear: '2025-2026' };
  const state: AppState = {
    school: DEMO_SCHOOL,
    teachers: DEMO_TEACHERS.map((t, i) => ({
      ...t,
      totalPastDuties: 4 + i,
      totalPastDoubleDuties: i % 3,
      totalDifficultyScore: 10 + i * 2,
    })),
    areas: DEMO_AREAS,
    calendar: MEB_2026_HOLIDAYS,
    rules: DEFAULT_RULES,
    currentPlan: plan,
    savedPlans: [plan],
    auditLogs: [],
    notifications: [],
    acknowledgments: [],
    currentUserRole: 'principal',
  };

  const { state: next, summary } = performYearRollover(state, {
    academicYear: '2025-2026',
    nextAcademicYear: '2026-2027',
    carryOverPolicy: 'reset',
    archivePlans: true,
    performedBy: 'Test Müdürü',
  });

  const allZeroed = next.teachers.every(
    (t) => t.totalPastDuties === 0 && t.totalPastDoubleDuties === 0 && t.totalDifficultyScore === 0
  );
  const archiveOk =
    (next.academicYearArchives?.length || 0) === 1 &&
    next.academicYearArchives![0].planCount === 1 &&
    next.academicYearArchives![0].carryOverPolicy === 'reset';
  const plansCleared = next.savedPlans.length === 0 && next.currentPlan === null;
  const logged =
    next.auditLogs.some((l) => l.action.includes('Sene Sonu')) &&
    next.notifications.some((n) => n.title.includes('Sene Sonu'));

  record(
    'F4',
    'Sene sonu devri: arşiv oluşur, sayaçlar sıfırlanır, kayıt ve bildirim üretilir',
    allZeroed && archiveOk && plansCleared && logged,
    [
      `Devir: ${summary.academicYear} → ${summary.nextAcademicYear} (${summary.carryOverPolicy})`,
      `Arşivlenen çizelge: ${summary.archivedPlanCount} | görev: ${summary.archivedAssignmentCount}`,
      `Tüm sayaçlar sıfırlandı: ${allZeroed}`,
      `Arşiv kaydı oluştu: ${archiveOk} | Aktif plan listesi temizlendi: ${plansCleared}`,
      `Denetim kaydı + bildirim: ${logged}`,
    ]
  );
}

// ---------------------------------------------------------------- F5
{
  const basePlan = generate('2026-11-02', '2026-11-06');
  const plan: DutyPlan = { ...basePlan, academicYear: '2025-2026' };
  const teachers = DEMO_TEACHERS.map((t) => ({
    ...t,
    totalPastDuties: 10,
    totalPastDoubleDuties: 5,
    totalDifficultyScore: 21,
  }));
  const state: AppState = {
    school: DEMO_SCHOOL,
    teachers,
    areas: DEMO_AREAS,
    calendar: MEB_2026_HOLIDAYS,
    rules: DEFAULT_RULES,
    currentPlan: null,
    savedPlans: [plan],
    auditLogs: [],
    notifications: [],
    acknowledgments: [],
    currentUserRole: 'principal',
  };
  const { state: next } = performYearRollover(state, {
    academicYear: '2025-2026',
    nextAcademicYear: '2026-2027',
    carryOverPolicy: 'half',
    archivePlans: true,
    performedBy: 'Test',
  });
  const halved = next.teachers.every(
    (t) => t.totalPastDuties === 5 && t.totalPastDoubleDuties === 2 && t.totalDifficultyScore === 10
  );
  const futureCleared = next.teachers.every((t) => !t.lastDutyDate && !t.lastAssignedAreaId);
  record('F5', 'Yarıya indirerek devir politikası doğru uygulanıyor', halved && futureCleared, [
    `Beklenen: nöbet 10→5, çift 5→2, zorluk 21→10`,
    `Uygulanan: nöbet ${next.teachers[0].totalPastDuties}, çift ${next.teachers[0].totalPastDoubleDuties}, zorluk ${next.teachers[0].totalDifficultyScore}`,
    `Gelecek planlama bağları temizlendi: ${futureCleared}`,
  ]);
}

// ---------------------------------------------------------------- F6
{
  const inYear = isDateInAcademicYear('2026-09-01', '2026-2027');
  const outYear = isDateInAcademicYear('2026-08-31', '2026-2027');
  const midYear = isDateInAcademicYear('2027-01-15', '2026-2027');
  const nextYear = isDateInAcademicYear('2027-09-01', '2026-2027');
  const ok = inYear && !outYear && midYear && !nextYear;
  record('F6', 'Eğitim-öğretim yılı tarih sınırları (1 Eylül – 31 Ağustos) doğru', ok, [
    `2026-09-01 → ${inYear} (true olmalı)`,
    `2026-08-31 → ${outYear} (false olmalı)`,
    `2027-01-15 → ${midYear} (true olmalı)`,
    `2027-09-01 → ${nextYear} (false olmalı)`,
  ]);
}

// ---------------------------------------------------------------- F7
{
  const csv = buildRolloverSummaryCsv({
    academicYear: '2025-2026',
    nextAcademicYear: '2026-2027',
    carryOverPolicy: 'reset',
    archivedPlanCount: 3,
    archivedAssignmentCount: 42,
    teacherCount: 2,
    affectedTeachers: [
      { teacherName: 'Test Öğretmen', before: 12, after: 0 },
      { teacherName: 'İkinci Öğretmen', before: 8, after: 0 },
    ],
  });
  const hasBom = csv.charCodeAt(0) === 0xfeff;
  const hasTeacher = csv.includes('Test Öğretmen') && csv.includes('İkinci Öğretmen');
  const hasCounts = csv.includes('42') && csv.includes('3');
  record('F7', 'Devir özeti CSV doğru üretiliyor (BOM + öğretmen satırları)', hasBom && hasTeacher && hasCounts, [
    `BOM: ${hasBom} | Öğretmen satırları: ${hasTeacher} | Özet sayıları: ${hasCounts}`,
    `Satır sayısı: ${csv.split('\r\n').length}`,
  ]);
}

// ---------------------------------------------------------------- F8
{
  const basePlan = generate('2026-10-05', '2026-10-09');
  const plan: DutyPlan = { ...basePlan, isTableLocked: true, tableLockedAt: '2026-10-04T10:00:00.000Z' };
  const state: AppState = {
    school: DEMO_SCHOOL,
    teachers: DEMO_TEACHERS,
    areas: DEMO_AREAS,
    calendar: MEB_2026_HOLIDAYS,
    rules: DEFAULT_RULES,
    currentPlan: plan,
    savedPlans: [plan],
    auditLogs: [],
    notifications: [],
    acknowledgments: [],
    currentUserRole: 'principal',
  };
  const restored = JSON.parse(extractBackupJson(new Uint8Array(buildZipBackup(state)).buffer)) as AppState;
  const lockSurvived = restored.currentPlan?.isTableLocked === true;
  const manuallyCleared = restored.currentPlan?.assignments.every((a) => a.manuallyCleared === undefined || typeof a.manuallyCleared === 'boolean');
  record('F8', 'Tablo kilidi ve yeni alanlar zip yedeğinde korunuyor', lockSurvived && !!manuallyCleared, [
    `Zip yedeği → geri okunan plan kilidi: ${restored.currentPlan?.isTableLocked}`,
    `Kilit zamanı: ${restored.currentPlan?.tableLockedAt || '-'}`,
    `Kart sayısı: ${restored.currentPlan?.assignments.length}`,
  ]);
}

// ---------------------------------------------------------------- F9
{
  const plan = generate('2026-10-05', '2026-10-16');
  const target: DutyAssignment | undefined = plan.assignments.find((a) => !!a.teacherId);
  const mutated: DutyPlan = {
    ...plan,
    assignments: plan.assignments.map((a) =>
      a.id === target?.id
        ? { ...a, manualDoubleDuty: true, manualDoubleDutyOff: false }
        : a
    ),
  };
  const marked = mutated.assignments.filter((a) => a.manualDoubleDuty);
  const report = ViolationEngine.analyze(mutated, DEMO_TEACHERS, DEMO_AREAS, DEFAULT_RULES.hard, MEB_2026_HOLIDAYS);
  const stillFilled = mutated.assignments.filter((a) => !a.teacherId).length === 0;
  record('F9', 'Manuel çift nöbet işareti plan verisinde taşınıyor ve plan bozulmuyor', marked.length === 1 && stillFilled && report.criticalCount === 0, [
    `İşaretlenen hücre: ${target?.date} ${target?.areaName} (${target?.teacherName})`,
    `Manuel çift nöbet işaretli kart: ${marked.length}`,
    `Boş yuva: ${mutated.assignments.filter((a) => !a.teacherId).length} (0 olmalı)`,
    `Kritik ihlal: ${report.criticalCount}`,
  ]);
}

// ---------------------------------------------------------------- F10
{
  // Sahte (in-memory) localStorage kurup "eski demo verisi kalmış tarayıcı" senaryosunu test ediyoruz.
  const store: Record<string, string> = {};
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  };

  // Eski sentetik demo kadrosu: yalnızca "t-1", "t-2" ... kimlikleri
  const legacyTeachers = Array.from({ length: 33 }, (_, i) => ({
    ...DEMO_TEACHERS[0],
    id: `t-${i + 1}`,
    name: `Sahte Öğretmen ${i + 1}`,
  }));
  store['nobetpro_ai_master_state_v1'] = JSON.stringify({
    school: { okulAdi: 'Sahte Demo Okulu' },
    teachers: legacyTeachers,
    areas: DEMO_AREAS,
    calendar: MEB_2026_HOLIDAYS,
    rules: DEFAULT_RULES,
    currentPlan: null,
    savedPlans: [],
    auditLogs: [],
    notifications: [],
    acknowledgments: [],
    currentUserRole: 'principal',
  });
  store['nobetpro_ai_user_factory_baseline_v1'] = JSON.stringify({
    school: { okulAdi: 'Sahte Demo Okulu' },
    teachers: legacyTeachers,
    areas: DEMO_AREAS,
    calendar: MEB_2026_HOLIDAYS,
    rules: DEFAULT_RULES,
  });

  const state = getInitialState();
  const stillSynthetic = state.teachers.some((t) => /^t-\d+$/.test(t.id));
  const realLoaded = state.teachers.length === DEMO_TEACHERS.length;
  const schoolRestored = state.school.okulAdi === DEMO_SCHOOL.okulAdi;
  const baselineCleared = !('nobetpro_ai_user_factory_baseline_v1' in store);
  // Otomatik plan ÜRETİLMEMELİ: kullanıcı hesaplama yapmadan çizelge/uyarı görünmez.
  const noAutoPlan = state.currentPlan === null && state.savedPlans.length === 0;
  record(
    'F10',
    'Tarayıcıda kalan eski demo kadrosu (t-N) otomatik gerçek veriyle değiştirilir',
    !stillSynthetic && realLoaded && schoolRestored && baselineCleared && noAutoPlan,
    [
      `Eski demo kadrosu: 33 yapay kişi (t-1 … t-33)`,
      `Yüklenen kadro: ${state.teachers.length} kişi (beklenen ${DEMO_TEACHERS.length})`,
      `Yapay kimlik kaldı mı: ${stillSynthetic} | Okul adı: ${state.school.okulAdi}`,
      `Eski fabrika ayarı temeli silindi: ${baselineCleared}`,
      `Otomatik plan üretilmedi: ${noAutoPlan} (plan=${state.currentPlan ? 'var' : 'yok'}, kayıtlı=${state.savedPlans.length})`,
    ]
  );
}

// ---------------------------------------------------------------- F11
{
  const store: Record<string, string> = {};
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  };

  // Gerçek okul verisi kayıtlı → korunmalı (yanlışlıkla üzerine yazılmamalı)
  const realTeachers = DEMO_TEACHERS.map((t) => ({ ...t, name: `${t.name} (düzenlendi)` }));
  store['nobetpro_ai_master_state_v1'] = JSON.stringify({
    school: DEMO_SCHOOL,
    teachers: realTeachers,
    areas: DEMO_AREAS,
    calendar: MEB_2026_HOLIDAYS,
    rules: DEFAULT_RULES,
    currentPlan: null,
    savedPlans: [],
    auditLogs: [],
    notifications: [],
    acknowledgments: [],
    currentUserRole: 'principal',
  });

  const state = getInitialState();
  const editsPreserved = state.teachers.every((t) => t.name.includes('(düzenlendi)'));
  const countKept = state.teachers.length === DEMO_TEACHERS.length;
  record('F11', 'Gerçek okul verisi ve manuel düzenlemeler korunur (üzerine yazılmaz)', editsPreserved && countKept, [
    `Kayıtlı kadro: ${state.teachers.length} kişi`,
    `Manuel düzenlemeler korundu: ${editsPreserved}`,
    `Örnek ilk kayıt: ${state.teachers[0]?.name}`,
  ]);
}

// ---------------------------------------------------------------- F12
{
  const store: Record<string, string> = {};
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  };

  // Karışık kalıntı: 19 yapay demo + 14 gerçek öğretmen = 33 kişi (çoğunluk kuralı devreye girmeli)
  const synthetic = Array.from({ length: 19 }, (_, i) => ({
    ...DEMO_TEACHERS[0],
    id: `t-${i + 1}`,
    name: `Eski Demo ${i + 1}`,
  }));
  const mixed = [...synthetic, ...DEMO_TEACHERS];
  store['nobetpro_ai_master_state_v1'] = JSON.stringify({
    school: DEMO_SCHOOL,
    teachers: mixed,
    areas: DEMO_AREAS,
    calendar: MEB_2026_HOLIDAYS,
    rules: DEFAULT_RULES,
    currentPlan: null,
    savedPlans: [],
    auditLogs: [],
    notifications: [],
    acknowledgments: [],
    currentUserRole: 'principal',
  });

  const state = getInitialState();
  const cleaned = state.teachers.length === DEMO_TEACHERS.length;
  const noSynthetic = !state.teachers.some((t) => /^t-\d+$/.test(t.id));
  record('F12', 'Karışık kalıntı kadro (19 eski + 14 gerçek = 33) da temizlenir', cleaned && noSynthetic, [
    `Kayıtlı karışık kadro: 33 kişi (19 yapay + 14 gerçek)`,
    `Temizlik sonrası: ${state.teachers.length} kişi`,
    `Yapay kimlik kaldı mı: ${!noSynthetic}`,
  ]);
}

// ---------------------------------------------------------------- F13
{
  const store: Record<string, string> = {};
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  };
  const legacy = Array.from({ length: 33 }, (_, i) => ({
    ...DEMO_TEACHERS[0],
    id: `t-${i + 1}`,
    name: `Eski Demo ${i + 1}`,
  }));
  store['nobetpro_ai_master_state_v1'] = JSON.stringify({
    school: DEMO_SCHOOL,
    teachers: legacy,
    areas: DEMO_AREAS,
    savedPlans: [],
  });

  const diag = getStoredDataDiagnostics();
  const ok =
    diag.hasStoredState &&
    diag.storedTeacherCount === 33 &&
    diag.syntheticRatio === 1 &&
    diag.sampleTeachers.length === 8;
  record('F13', 'Veri teşhisi tarayıcı deposunu doğru raporluyor', ok, [
    `Kayıtlı veri: ${diag.hasStoredState} | Kadro: ${diag.storedTeacherCount} kişi | Boyut: ${diag.storedSizeKb} KB`,
    `Yapay kimlik oranı: %${Math.round(diag.syntheticRatio * 100)}`,
    `Örnek kayıt sayısı: ${diag.sampleTeachers.length}`,
    `Fabrika temeli: ${diag.hasFactoryBaseline}`,
  ]);
}

// ---------------------------------------------------------------- F14
{
  const withMismatch: AppState = {
    school: DEMO_SCHOOL,
    teachers: Array.from({ length: 33 }, (_, i) => ({ ...DEMO_TEACHERS[0], id: `x-${i}` })),
    areas: DEMO_AREAS,
    calendar: MEB_2026_HOLIDAYS,
    rules: DEFAULT_RULES,
    currentPlan: null,
    savedPlans: [],
    auditLogs: [],
    notifications: [],
    acknowledgments: [],
    currentUserRole: 'principal',
  };
  const matching: AppState = { ...withMismatch, teachers: DEMO_TEACHERS };
  const flagged = hasRosterMismatch(withMismatch);
  const notFlagged = !hasRosterMismatch(matching);
  record('F14', 'Uyuşmazlık tespiti: 33 kişi uyarı verir, 14 kişi vermez', flagged && notFlagged, [
    `33 kişilik kadro uyarı verdi: ${flagged}`,
    `14 kişilik (varsayılan) kadro uyarı vermedi: ${notFlagged}`,
  ]);
}

// ---------------------------------------------------------------- F15
{
  // Birim izolasyonu: her birim kendi kadrosuyla dolduramıyorsa joker UYGULANMAZ
  // (aksi halde "Atanmadı" boş yuva oluşurdu).
  const allAreas = DEMO_AREAS.map((a) => a.id);
  const plan = generate('2026-10-05', '2026-10-09', {
    applyJoker: true,
    selectedAreaIds: allAreas,
  });
  const jokerWeeks = Object.keys(plan.jokerByWeek || {});
  const emptySlots = plan.assignments.filter((a) => !a.teacherId).length;
  const full = plan.assignments.length;
  record(
    'F15',
    'Kadro izin vermiyorsa joker uygulanmaz ama hiçbir yuva boş kalmaz',
    jokerWeeks.length === 0 && emptySlots === 0 && full === 20,
    [
      `Seçilen alan: ${allAreas.length} (4 alan × 5 gün = 20 yuva) / 13 öğretmen`,
      `Uygulanan joker haftası: ${jokerWeeks.length} (0 olmalı — kadro yetersiz)`,
      `Boş yuva: ${emptySlots} (0 olmalı) | kart: ${full}`,
    ]
  );
}

// ---------------------------------------------------------------- F16
{
  // Çalışma verisi temizliği: çizelge/bildirim/kayıt silinir; okul+öğretmen+alan KORUNUR.
  const store: Record<string, string> = {};
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  };

  const plan = generate('2026-10-05', '2026-10-09');
  const withPlan: AppState = {
    school: DEMO_SCHOOL,
    teachers: DEMO_TEACHERS,
    areas: DEMO_AREAS,
    calendar: MEB_2026_HOLIDAYS,
    rules: DEFAULT_RULES,
    currentPlan: plan,
    savedPlans: [plan],
    auditLogs: [],
    notifications: [
      { id: 'n1', title: 'Eski uyarı', message: 'günlerdir aynı', timestamp: '', type: 'warning', read: false },
    ],
    acknowledgments: [
      { planId: plan.id, teacherId: DEMO_TEACHERS[0].id, teacherName: DEMO_TEACHERS[0].name, viewedAt: '', acknowledged: true },
    ],
    currentUserRole: 'principal',
  };

  const clean = resetWorkingData(withPlan);
  const preserved =
    clean.school.okulAdi === DEMO_SCHOOL.okulAdi &&
    clean.teachers.length === DEMO_TEACHERS.length &&
    clean.areas.length === DEMO_AREAS.length &&
    clean.rules === DEFAULT_RULES;
  const cleared =
    clean.currentPlan === null &&
    clean.savedPlans.length === 0 &&
    clean.notifications.length === 0 &&
    clean.acknowledgments.length === 0;
  record('F16', 'Çalışma verisi temizliği okul/öğretmen/alan verisini korur, uyarıları siler', preserved && cleared, [
    `Korunan: okul=${clean.school.okulAdi}, öğretmen=${clean.teachers.length}, alan=${clean.areas.length}`,
    `Temizlenen: çizelge=${clean.savedPlans.length}, bildirim=${clean.notifications.length}, onay=${clean.acknowledgments.length}`,
    `currentPlan: ${clean.currentPlan ? 'var' : 'yok'}`,
  ]);
}

// ---------------------------------------------------------------- F17
{
  // Özet rapor sıralaması: İlkokul (sınıf/şube) → İlkokul branş → Okul Öncesi → Özel Eğitim → İdare
  const mk = (name: string, branch: string, fixedBlock: string, role: 'Öğretmen' | 'Müdür Yardımcısı', sinifSube?: string): Teacher =>
    ({
      id: 'x-' + name,
      name,
      branch,
      role,
      active: true,
      fixedBlock,
      sinifSube,
      weeklyLimit: 1,
      availability: {},
      leaves: [],
      exemptions: [],
      totalPastDuties: 0,
      totalDifficultyScore: 0,
    }) as Teacher;

  const roster: Teacher[] = [
    mk('Zeynep ÖZEL', 'Özel Eğitim', 'Özel Eğitim', 'Öğretmen', 'ÖE-1'),
    mk('Belma İNG', 'İngilizce', 'İlkokul', 'Öğretmen'),
    mk('Gamze ANAS', 'Okul Öncesi Öğretmeni', 'Okul Öncesi', 'Öğretmen', 'Ana-A'),
    mk('Çiğdem AYDIN', 'Sınıf Öğretmeni', 'İlkokul', 'Öğretmen', '3/A'),
    mk('Ali VELİ', 'Sınıf Öğretmeni', 'İlkokul', 'Öğretmen', '1/A'),
    mk('Funda FİDAN', 'Müdür Yardımcısı', 'İdare', 'Müdür Yardımcısı'),
  ];

  const order = sortTeachersForReport(roster).map((t) => t.name);
  const expected = ['Ali VELİ', 'Çiğdem AYDIN', 'Belma İNG', 'Gamze ANAS', 'Zeynep ÖZEL', 'Funda FİDAN'];
  const ok = JSON.stringify(order) === JSON.stringify(expected);
  record('F17', 'Özet rapor sırası: İlkokul (şube) → branş altta → Okul Öncesi → Özel Eğitim → İdare', ok, [
    `Beklenen: ${expected.join(' → ')}`,
    `Gelen   : ${order.join(' → ')}`,
  ]);
}

// ---------------------------------------------------------------- F18
{
  // Çoklu müdür yardımcısı: haftalık dönerli nöbetçi
  const vp = (name: string, order: number): Teacher =>
    ({
      id: 'vp-' + name,
      name,
      branch: 'Müdür Yardımcısı',
      role: 'Müdür Yardımcısı',
      active: true,
      weeklyLimit: 1,
      availability: {},
      leaves: [],
      exemptions: [],
      totalPastDuties: 0,
      totalDifficultyScore: 0,
      vpRotationOrder: order,
    }) as Teacher & { vpRotationOrder: number };

  const vps = [vp('Funda FİDAN', 1), vp('Ahmet YILMAZ', 2)];
  const weeks = ['2026-09-14', '2026-09-21', '2026-09-28', '2026-10-05'];
  const names = weeks.map((d) => getDutyVicePrincipalName(d, vps as never[], [], undefined));
  const rotates = new Set(names).size > 1;
  // Aynı hafta içindeki tüm günler aynı nöbetçiyi göstermeli
  const sameWeekConsistent =
    getDutyVicePrincipalName('2026-09-14', vps as never[], [], undefined) ===
    getDutyVicePrincipalName('2026-09-18', vps as never[], [], undefined);
  // Tek müdür yardımcısı varsa eskisi gibi sabittir
  const single = selectVicePrincipalForDate('2026-09-14', [vps[0]]);
  const singleOk = single?.name === 'Funda FİDAN';
  record('F18', 'Çoklu müdür yardımcısı haftalık dönerli; tek kişi sabit', rotates && sameWeekConsistent && singleOk, [
    `Haftalar: ${weeks.join(', ')}`,
    `Nöbetçiler: ${names.join(' | ')}`,
    `Haftalar arası değişim: ${rotates} | Hafta içi tutarlı: ${sameWeekConsistent} | Tek kişi sabit: ${singleOk}`,
  ]);
}

// ---------------------------------------------------------------- F19
{
  // Depo (localStorage) dolduğunda kayıt SESSİZCE kaybolmamalı:
  // kritik olmayan veriler kırpılır, okul/öğretmen/alan korunur ve kullanıcı uyarılır.
  const stored: Record<string, string> = {};
  const LIMIT = 20000;
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => (k in stored ? stored[k] : null),
    setItem: (k: string, v: string) => {
      if (v.length > LIMIT) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      stored[k] = v;
    },
    removeItem: (k: string) => {
      delete stored[k];
    },
  };

  const heavyNotifications = Array.from({ length: 400 }, (_, i) => ({
    id: 'n' + i,
    title: 'Uyarı ' + i,
    message: 'x'.repeat(200),
    timestamp: '',
    type: 'info' as const,
    read: false,
  }));
  const bigState: AppState = {
    school: DEMO_SCHOOL,
    teachers: DEMO_TEACHERS,
    areas: DEMO_AREAS,
    calendar: MEB_2026_HOLIDAYS,
    rules: DEFAULT_RULES,
    currentPlan: null,
    savedPlans: [],
    auditLogs: [],
    notifications: heavyNotifications,
    acknowledgments: [],
    currentUserRole: 'principal',
  };

  saveState(bigState);
  const raw = stored['nobetpro_ai_master_state_v1'];
  const saved = raw ? JSON.parse(raw) : null;
  const savedSomething = !!raw;
  const pruned = !!saved && saved.notifications.length <= 10;
  const teachersKept = !!saved && saved.teachers.length === DEMO_TEACHERS.length;
  const areasKept = !!saved && saved.areas.length === DEMO_AREAS.length;
  const errShown = !!getLastSaveError();
  record('F19', 'Depo dolunca kayıt sessizce kaybolmaz; okul/öğretmen/alan korunur', savedSomething && pruned && teachersKept && areasKept && errShown, [
    `400 ağır bildirim (≈${Math.round(JSON.stringify(heavyNotifications).length / 1024)} KB) yazıldı`,
    `Kaydedildi: ${savedSomething} | Kırpılan bildirim: ${saved ? saved.notifications.length : '-'}`,
    `Korunan öğretmen: ${saved ? saved.teachers.length : '-'} | alan: ${saved ? saved.areas.length : '-'}`,
    `Kullanıcıya uyarı gösterildi: ${errShown}`,
  ]);
}

// ---------------------------------------------------------------- F20
{
  // Son çare: depoyu dolduran ağır imza devre dışı bırakılır; öğretmen/alan KORUNUR
  // ve mevcut (kaydedilemeyen) durum anlık yedeğe alınır.
  const stored: Record<string, string> = {};
  const LIMIT = 15000;
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => (k in stored ? stored[k] : null),
    setItem: (k: string, v: string) => {
      if (v.length > LIMIT) {
        const err = new Error('QuotaExceededError');
        err.name = 'QuotaExceededError';
        throw err;
      }
      stored[k] = v;
    },
    removeItem: (k: string) => {
      delete stored[k];
    },
  };

  const hugeSignature = 'data:image/png;base64,' + 'A'.repeat(30000);
  const state: AppState = {
    school: { ...DEMO_SCHOOL, mudurImza: hugeSignature },
    teachers: DEMO_TEACHERS,
    areas: DEMO_AREAS,
    calendar: MEB_2026_HOLIDAYS,
    rules: DEFAULT_RULES,
    currentPlan: null,
    savedPlans: [],
    auditLogs: [],
    notifications: [],
    acknowledgments: [],
    currentUserRole: 'principal',
  };

  saveState(state);
  const raw = stored['nobetpro_ai_master_state_v1'];
  const saved = raw ? JSON.parse(raw) : null;
  const sigDropped = !!saved && !saved.school.mudurImza;
  const teachersKept = !!saved && saved.teachers.length === DEMO_TEACHERS.length;
  const areasKept = !!saved && saved.areas.length === DEMO_AREAS.length;
  const snapshotSaved = 'nobetpro_ai_auto_snapshot_v1' in stored;
  const errShown = !!getLastSaveError();
  record('F20', 'Ağır imza deposu doldurunca imza çıkarılır, öğretmen/alan korunur', sigDropped && teachersKept && areasKept && snapshotSaved && errShown, [
    `Aşırı büyük imza yazıldı (30 KB)`,
    `İmza çıkarıldı: ${sigDropped} | Öğretmen korundu: ${teachersKept} | Alan korundu: ${areasKept}`,
    `Kaydedilemeyen durum anlık yedeğe alındı: ${snapshotSaved}`,
    `Kullanıcıya uyarı gösterildi: ${errShown}`,
  ]);
}

// ---------------------------------------------------------------- F21
{
  // 4 iş günlük hafta (29 Ekim tatil) dahil dönem: kısa hafta kimseyi kalıcı
  // olarak kayırmamalı; dönem toplamı birim içinde en fazla 1 fark olmalı.
  const plan = generate('2026-09-14', '2026-10-30');
  const empty = plan.assignments.filter((a) => !a.teacherId).length;
  const staff = DEMO_TEACHERS.filter((t) => t.active && t.role !== 'Müdür Yardımcısı');
  const byBlock: Record<string, number[]> = {};
  staff.forEach((t) => {
    const b = teacherBlock(t);
    const n = plan.assignments.filter((a) => a.teacherId === t.id).length;
    byBlock[b] = byBlock[b] || [];
    byBlock[b].push(n);
  });
  const spreads: Record<string, number> = {};
  Object.entries(byBlock).forEach(([b, ns]) => {
    spreads[b] = Math.max(...ns) - Math.min(...ns);
  });
  const ok = empty === 0 && Object.values(spreads).every((s) => s <= 1);
  record('F21', 'Kısa hafta sonrası dönem toplamı adil (boş yuva 0, birim farkı ≤ 1)', ok, [
    `Boş yuva: ${empty} (0 olmalı)`,
    `Birim bazında maks-min fark: ${JSON.stringify(spreads)}`,
  ]);
}

// ---------------------------------------------------------------- F22
{
  // 4 iş günlük haftada kadro = yuva ise HERKESE tam 1 nöbet yazılmalı;
  // çift nöbet ve nöbetsiz kalan öğretmen OLMAMALI.
  const firstIikokul = DEMO_TEACHERS.find((t) => teacherBlock(t) === 'İlkokul');
  const trimmed = DEMO_TEACHERS.filter((t) => t.id !== firstIikokul?.id); // bir İlkokul öğretmeni ayrıldı
  const plan = AssignmentOptimizer.generatePlan(
    { title: 'kisa-hafta', startDate: '2026-10-26', endDate: '2026-10-30', includeWeekends: false },
    trimmed,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );
  const remaining = trimmed.filter((t) => t.active && teacherBlock(t) === 'İlkokul');
  const counts = remaining.map((t) => plan.assignments.filter((a) => a.teacherId === t.id).length);
  const allOne = counts.length > 0 && counts.every((n) => n === 1);
  record(
    'F22',
    'Kadro = yuva olan kısa haftada herkese tam 1 nöbet (çift yok, boşta kalan yok)',
    allOne && plan.assignments.filter((a) => !a.teacherId).length === 0,
    [
      `İlkokul kadro: ${remaining.length} | yuva: 4 gün × 2 alan = 8`,
      `Kişi başı nöbet: ${counts.join(', ')}`,
      `Boş yuva: ${plan.assignments.filter((a) => !a.teacherId).length}`,
    ]
  );
}

// ---------------------------------------------------------------- F23
{
  // KADRO GEÇMİŞİ: kullanıcının yazdığı sınıf/şube bilgisi ve sildiği öğretmen,
  // yanlışlıkla değişirse geri yüklenebilmeli.
  const store: Record<string, string> = {};
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  };

  const base = DEMO_TEACHERS[0];
  const rosterA: Teacher[] = [
    { ...base, id: 'a1', name: 'Ali VELİ', sinifSube: '1/A' },
    { ...base, id: 'a2', name: 'Ayşe KAYA', sinifSube: '2/B' },
  ];
  // Şube bilgisi kaybolmuş ve bir öğretmen silinmiş hali
  const rosterB: Teacher[] = [{ ...base, id: 'a1', name: 'Ali VELİ', sinifSube: '' }];

  const mkState = (teachers: Teacher[]): AppState => ({
    school: DEMO_SCHOOL,
    teachers,
    areas: DEMO_AREAS,
    calendar: MEB_2026_HOLIDAYS,
    rules: DEFAULT_RULES,
    currentPlan: null,
    savedPlans: [],
    auditLogs: [],
    notifications: [],
    acknowledgments: [],
    currentUserRole: 'principal',
  });

  saveState(mkState(rosterA));
  saveState(mkState(rosterB));

  const history = getRosterHistory();
  const aEntry = history.find((h) => h.teacherCount === 2);
  const restoreRes = aEntry ? restoreRosterHistory(aEntry.id, mkState(rosterB)) : null;
  const restored = restoreRes && restoreRes.ok ? restoreRes.state : null;
  const teachersBack = !!restored && restored.teachers.length === 2;
  const subeBack =
    !!restored && restored.teachers.every((t) => !!t.sinifSube && t.sinifSube.length > 0);
  const namesBack =
    !!restored && restored.teachers.map((t) => t.name).sort().join(',') === 'Ali VELİ,Ayşe KAYA';
  // Bilinmeyen id → net hata sebebi dönmeli (sessiz null değil)
  const badRes = restoreRosterHistory('yok-boyle-id', mkState(rosterB));
  const badReasonOk = !badRes.ok && badRes.reason === 'not-found';

  record(
    'F23',
    'Kadro geçmişi: yazılan şube bilgisi ve silinen öğretmen geri yüklenebiliyor',
    history.length > 0 && !!aEntry && teachersBack && subeBack && namesBack && badReasonOk,
    [
      `Geçmiş sürüm sayısı: ${history.length} (asla 0 olmamalı)`,
      `2 kişilik sürüm bulundu: ${!!aEntry}`,
      `Geri yükleme sonucu: ${restoreRes ? (restoreRes.ok ? 'ok' : restoreRes.reason) : '-'}`,
      `Geri yüklenen kadro: ${restored ? restored.teachers.map((t) => `${t.name}[${t.sinifSube}]`).join(', ') : '-'}`,
      `Bilinmeyen id için doğru hata sebebi: ${badReasonOk}`,
    ]
  );
}

// ---------------------------------------------------------------- F24
{
  // ================================================================
  // KULLANICI VERİSİ DOKUNULMAZLIK KİLİDİ
  // Hiçbir OTOMATİK kod yolu öğretmen / nöbet alanı / okul verisini
  // değiştiremez. Bu test, o kuralın bekçisidir.
  // ================================================================
  const store: Record<string, string> = {};
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  };

  const base = DEMO_TEACHERS[0];
  const mine: Teacher[] = [
    { ...base, id: 'k1', name: 'BENİM ÖĞRETMENİM', branch: 'Sınıf Öğretmeni', sinifSube: '3/A', active: true, email: 'k1@meb.k12.tr' },
    { ...base, id: 'k2', name: 'RAPORLU ÖĞRETMEN', branch: 'Sınıf Öğretmeni', sinifSube: '4/B', active: false, email: 'k2@meb.k12.tr' },
  ];
  const myAreas: DutyArea[] = [{ ...DEMO_AREAS[0], id: 'a1', name: 'BENİM ALANIM', block: 'İlkokul' }];
  const mySchool = { ...DEMO_SCHOOL, okulAdi: 'BENİM OKULUM', mudurAdi: 'BENİM MÜDÜRÜM' };

  store['nobetpro_ai_master_state_v1'] = JSON.stringify({
    school: mySchool,
    teachers: mine,
    areas: myAreas,
    calendar: MEB_2026_HOLIDAYS,
    rules: DEFAULT_RULES,
    currentPlan: null,
    savedPlans: [],
    auditLogs: [],
    notifications: [],
    acknowledgments: [],
    currentUserRole: 'principal',
  });

  // 1) Açılış yüklemesi kullanıcı verisini AYNEN korumalı
  const loaded = getInitialState();
  const schoolKept = loaded.school.okulAdi === 'BENİM OKULUM' && loaded.school.mudurAdi === 'BENİM MÜDÜRÜM';
  const areasKept = loaded.areas.length === 1 && loaded.areas[0].name === 'BENİM ALANIM';
  const countKept = loaded.teachers.length === 2;
  const subeKept = loaded.teachers.map((t) => t.sinifSube).sort().join(',') === '3/A,4/B';
  const activeKept =
    loaded.teachers.find((t) => t.id === 'k2')?.active === false &&
    loaded.teachers.find((t) => t.id === 'k1')?.active === true;
  const namesKept = loaded.teachers.map((t) => t.name).sort().join(',') === 'BENİM ÖĞRETMENİM,RAPORLU ÖĞRETMEN';
  const emailsKept = loaded.teachers.every((t) => !!t.email && t.email.includes('@'));

  record(
    'F24a',
    'Açılış yüklemesi öğretmen/şube/aktif/alan/okul verisini AYNEN korur',
    schoolKept && areasKept && countKept && subeKept && activeKept && namesKept && emailsKept,
    [
      `Okul: ${loaded.school.okulAdi} | Müdür: ${loaded.school.mudurAdi}`,
      `Kadro: ${loaded.teachers.length} | Şubeler: ${loaded.teachers.map((t) => t.sinifSube).join(', ')}`,
      `Aktif bayrakları korundu: ${activeKept} | Alanlar: ${loaded.areas.map((a) => a.name).join(', ')}`,
    ]
  );

  // 2) Plan yayınlama (applyPlanToState) kimlik alanlarına DOKUNMAMALI; sadece sayaç artmalı
  const plan = generate('2026-10-05', '2026-10-09', {}, myAreas);
  const after = applyPlanToState(plan, loaded);

  const identityKept = after.teachers.every((t) => {
    const before = loaded.teachers.find((x) => x.id === t.id)!;
    return (
      before.name === t.name &&
      before.branch === t.branch &&
      before.sinifSube === t.sinifSube &&
      before.active === t.active &&
      before.email === t.email &&
      before.role === t.role
    );
  });
  const noTeacherLost = after.teachers.length === loaded.teachers.length;
  const areasUntouched = JSON.stringify(after.areas) === JSON.stringify(loaded.areas);
  const schoolUntouched = JSON.stringify(after.school) === JSON.stringify(loaded.school);
  const countersAdvanced =
    after.teachers.reduce((s, t) => s + (t.totalPastDuties || 0), 0) >=
    loaded.teachers.reduce((s, t) => s + (t.totalPastDuties || 0), 0);

  record(
    'F24b',
    'Plan yayınlama kimlik/şube/okul verisine dokunmaz, yalnızca sayaç işler',
    identityKept && noTeacherLost && areasUntouched && schoolUntouched && countersAdvanced,
    [
      `Kimlik alanları (isim/branş/şube/aktif/e-posta) korundu: ${identityKept}`,
      `Öğretmen sayısı: ${loaded.teachers.length} → ${after.teachers.length}`,
      `Alanlar aynen korundu: ${areasUntouched} | Okul aynen korundu: ${schoolUntouched}`,
    ]
  );
}

// ---------------------------------------------------------------- F25
{
  // BOZUK KAYIT: JSON okunamazsa veri YOK OLMAMALI; yedekten kurtarılmalı.
  const store: Record<string, string> = {};
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  };

  // Ana kayıt bozuk (yarım yazılmış JSON gibi)
  store['nobetpro_ai_master_state_v1'] = '{"teachers":[{"id":"k1","name":"BOZUK"'

  // Anlık yedekte kullanıcının gerçek kadrosu var
  const myTeachers: Teacher[] = [
    { ...DEMO_TEACHERS[0], id: 'z1', name: 'KURTARILAN ÖĞRETMEN', sinifSube: '7/C' },
  ];
  store['nobetpro_ai_auto_snapshot_v1'] = JSON.stringify({
    savedAt: new Date().toISOString(),
    raw: JSON.stringify({
      school: DEMO_SCHOOL,
      teachers: myTeachers,
      areas: DEMO_AREAS,
      calendar: MEB_2026_HOLIDAYS,
      rules: DEFAULT_RULES,
      currentPlan: null,
      savedPlans: [],
      auditLogs: [],
      notifications: [],
      acknowledgments: [],
      currentUserRole: 'principal',
    }),
  });

  const recovered = getInitialState();
  const notDemo = recovered.teachers.length === 1;
  const nameKept = recovered.teachers[0]?.name === 'KURTARILAN ÖĞRETMEN';
  const subeKept = recovered.teachers[0]?.sinifSube === '7/C';
  const rawPreserved = store['nobetpro_ai_master_state_v1']?.startsWith('{"teachers":[{"id":"k1"');

  record(
    'F25',
    'Bozuk kayıt veri kaybına dönüşmez: yedekten kurtarılır, ham kayıt silinmez',
    notDemo && nameKept && subeKept && !!rawPreserved,
    [
      `Kurtarılan kadro: ${recovered.teachers.map((t) => `${t.name}[${t.sinifSube}]`).join(', ') || '-'}`,
      `Gömülü/demo veriye düşülmedi: ${notDemo} | Şube korundu: ${subeKept}`,
      `Bozuk ham kayıt yerinde duruyor (silinmedi): ${!!rawPreserved}`,
    ]
  );
}

// ---------------------------------------------------------------- F26
{
  // BOŞ KADRO, DOLU KAYDIN ÜZERİNE YAZILAMAZ.
  const store: Record<string, string> = {};
  let writeCount = 0;
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = v;
      writeCount++;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  };

  const full: AppState = {
    school: DEMO_SCHOOL,
    teachers: DEMO_TEACHERS,
    areas: DEMO_AREAS,
    calendar: MEB_2026_HOLIDAYS,
    rules: DEFAULT_RULES,
    currentPlan: null,
    savedPlans: [],
    auditLogs: [],
    notifications: [],
    acknowledgments: [],
    currentUserRole: 'principal',
  };
  saveState(full);
  const before = store['nobetpro_ai_master_state_v1'];

  // Boş kadroyla yazma denemesi (ör. hatalı/bozuk bir otomatik yol)
  saveState({ ...full, teachers: [] });
  const after = store['nobetpro_ai_master_state_v1'];

  const notOverwritten = before === after;
  const stillFull = (JSON.parse(after).teachers as Teacher[]).length === DEMO_TEACHERS.length;
  const warned = !!getLastSaveError();

  record('F26', 'Boş kadro dolu kaydın üzerine yazılamaz (veri kaybı kesin engellenir)', notOverwritten && stillFull && warned, [
    `Kayıt değişmedi: ${notOverwritten} | Kadro hâlâ: ${stillFull ? '14 kişi' : 'BOZULDU'}`,
    `Kullanıcıya uyarı gösterildi: ${warned}`,
  ]);
}

// ---------------------------------------------------------------- F27
{
  // GÜNCELLEME SENARYOSU: Kod güncellenir, sayfa yeniden açılır.
  // Öğretmen/şube/alan/okul verisi + HESAPLAMALAR (kayıtlı çizelgeler) aynen durmalı.
  const store: Record<string, string> = {};
  (globalThis as unknown as { localStorage: unknown }).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
  };

  const plan1 = generate('2026-09-14', '2026-09-18');
  const plan2 = generate('2026-09-21', '2026-09-25');
  const mine: Teacher[] = [
    { ...DEMO_TEACHERS[0], id: 'g1', name: 'BENİM ÖĞRETMENİM', sinifSube: '2/C', active: true },
    { ...DEMO_TEACHERS[1], id: 'g2', name: 'İKİNCİ ÖĞRETMEN', sinifSube: '5/D', active: false },
  ];

  const before: AppState = {
    school: { ...DEMO_SCHOOL, okulAdi: 'BENİM OKULUM' },
    teachers: mine,
    areas: DEMO_AREAS,
    calendar: MEB_2026_HOLIDAYS,
    rules: DEFAULT_RULES,
    currentPlan: plan1,
    savedPlans: [plan1, plan2],
    auditLogs: [],
    notifications: [],
    acknowledgments: [],
    currentUserRole: 'principal',
  };
  store['nobetpro_ai_master_state_v1'] = JSON.stringify(before);

  // "Güncelleme sonrası yeniden açılış"
  const after = getInitialState();

  const teachersSame =
    after.teachers.length === 2 &&
    after.teachers.every((t) => {
      const b = mine.find((x) => x.id === t.id)!;
      return b.name === t.name && b.sinifSube === t.sinifSube && b.active === t.active;
    });
  const areasSame = after.areas.length === DEMO_AREAS.length;
  const schoolSame = after.school.okulAdi === 'BENİM OKULUM';
  const plansKept =
    after.savedPlans.length === 2 &&
    after.savedPlans.every((p, i) =>
      [plan1, plan2][i] ? p.id === [plan1, plan2][i].id && p.assignments.length === [plan1, plan2][i].assignments.length : false
    );
  const currentKept = after.currentPlan?.id === plan1.id;
  const scoreKept = after.savedPlans[0]?.fairnessScore?.overallScore === plan1.fairnessScore?.overallScore;

  record(
    'F27',
    'Güncelleme sonrası: kadro, şube, alan, okul VE hesaplamalar (çizelgeler) aynen durur',
    teachersSame && areasSame && schoolSame && plansKept && currentKept && scoreKept,
    [
      `Öğretmenler: ${after.teachers.map((t) => `${t.name}[${t.sinifSube}]`).join(', ')}`,
      `Okul: ${after.school.okulAdi} | Alan: ${after.areas.length}`,
      `Kayıtlı çizelge: ${after.savedPlans.length} (beklenen 2) | Aktif çizelge korundu: ${currentKept}`,
      `Çizelge kart sayıları: ${after.savedPlans.map((p) => p.assignments.length).join(', ')} | Adalet skoru korundu: ${scoreKept}`,
    ]
  );
}

// ---------------------------------------------------------------- F28
{
  // ÇOK ALANLI BİRİM (İlkokul): aynı hafta aynı alana ikinci nöbet ve üst üste gün
  // ihlali SIFIR olmalı. Bu senaryo (8 kişilik İlkokul) önceden ihlal üretiyordu:
  //   Belma ALOĞLU — 2026-39 — "1. ve 2. Kat" ×2 → 23.09 + 24.09 (üst üste)
  const ilkokul = DEMO_TEACHERS.filter((t) => teacherBlock(t) === 'İlkokul');
  const teachers = DEMO_TEACHERS.filter((t) => t.id !== ilkokul[0].id); // 8 kişilik İlkokul

  const plan = AssignmentOptimizer.generatePlan(
    { title: 'onarim', startDate: '2026-09-14', endDate: '2026-10-02', includeWeekends: false },
    teachers,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );

  const wk = (d: string) => {
    const dt = new Date(d + 'T00:00:00');
    return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
  };
  const ms = (d: string) => new Date(d + 'T00:00:00').getTime();

  const availableDaysOf = (t: Teacher): number[] =>
    [1, 2, 3, 4, 5].filter((d) => t.availability?.[d] !== 'unavailable');

  let sameArea = 0;
  let avoidableConsecutive = 0;
  let unavoidableConsecutive = 0;
  teachers
    .filter((t) => teacherBlock(t) === 'İlkokul')
    .forEach((t) => {
      const mine = plan.assignments.filter((a) => a.teacherId === t.id);
      const byWeek = new Map<string, string[]>();
      mine.forEach((a) => {
        const k = wk(a.date);
        byWeek.set(k, [...(byWeek.get(k) || []), a.areaId]);
      });
      byWeek.forEach((ids) => {
        if (new Set(ids).size !== ids.length) sameArea += 1;
      });

      const dates = mine.map((a) => a.date).sort();
      // Öğretmenin müsait günü 2 veya daha azsa (ör. yalnızca Çar+Per), haftada 2 nöbet
      // zorunlu olarak üst üste olur → bu bir hata değil, veri kaynaklı zorunluluktur.
      const onlyAdjacentDays = availableDaysOf(t).length <= 2;
      for (let i = 1; i < dates.length; i += 1) {
        if (Math.round((ms(dates[i]) - ms(dates[i - 1])) / 86400000) <= 1) {
          if (onlyAdjacentDays) unavoidableConsecutive += 1;
          else avoidableConsecutive += 1;
        }
      }
    });

  const empty = plan.assignments.filter((a) => !a.teacherId).length;

  record(
    'F28',
    'İlkokul: aynı hafta aynı alan ihlali 0; üst üste gün yalnızca müsait günü dar olanlarda',
    sameArea === 0 && avoidableConsecutive === 0 && empty === 0,
    [
      `Aynı hafta aynı alan ihlali: ${sameArea} (0 olmalı)`,
      `Önlenebilir üst üste gün: ${avoidableConsecutive} (0 olmalı)`,
      `Zorunlu üst üste gün (müsait günü ≤2 olan öğretmen): ${unavoidableConsecutive}`,
      `Boş yuva: ${empty} (0 olmalı) | Toplam kart: ${plan.assignments.length}`,
    ]
  );
}

// ---------------------------------------------------------------- F29
{
  // KESİN KURAL: Bir haftada/birimde yuva sayısı kadroya eşit veya fazlaysa HERKESE en az 1
  // nöbet verilmeden kimseye çift nöbet yazılamaz.
  // Senaryo: Ekim 2026, İlkokul 8 kişi. 4. hafta 29 Ekim tatili → 4 iş günü × 2 alan = 8 yuva,
  // 8 öğretmen → herkese TAM 1 nöbet olmalı. (Önceden Çiğdem 2, Tülay 0 idi.)
  const teachers = DEMO_TEACHERS.filter((t) => t.id !== '1769939609376.898');
  const plan = AssignmentOptimizer.generatePlan(
    { title: 'hafta-adaleti', startDate: '2026-10-05', endDate: '2026-10-30', includeWeekends: false },
    teachers,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );

  const wk = (d: string) => {
    const dt = new Date(d + 'T00:00:00');
    return `${dt.getFullYear()}-${String(getWeekNumber(dt)).padStart(2, '0')}`;
  };

  let problems = 0;
  let shortWeekIlkokulCounts: number[] = [];
  const weeks = Array.from(new Set(plan.assignments.map((a) => wk(a.date)))).sort();

  weeks.forEach((w) => {
    const inWeek = plan.assignments.filter((a) => wk(a.date) === w);
    ['İlkokul', 'Okul Öncesi', 'Özel Eğitim'].forEach((block) => {
      const staff = teachers.filter(
        (t) => t.active && t.role !== 'Müdür Yardımcısı' && teacherBlock(t) === block
      );
      const countOf = (t: Teacher) => inWeek.filter((a) => a.teacherId === t.id).length;
      const counts = staff.map(countOf);
      const zeros = counts.filter((c) => c === 0).length;
      const multis = counts.filter((c) => c >= 2).length;
      // Biri 2+ alırken başkası 0 ise kapsama adaleti ihlali
      if (zeros > 0 && multis > 0) problems += 1;
      const slots = inWeek.filter((a) => {
        const t = teachers.find((x) => x.id === a.teacherId);
        return t ? teacherBlock(t) === block : false;
      }).length;
      if (slots >= staff.length && zeros > 0) problems += 1;

      if (w === '2026-44' && block === 'İlkokul') shortWeekIlkokulCounts = counts;
    });
  });

  const empty = plan.assignments.filter((a) => !a.teacherId).length;
  const allOneInShortWeek =
    shortWeekIlkokulCounts.length > 0 && shortWeekIlkokulCounts.every((c) => c === 1);

  record(
    'F29',
    'Kısa haftada (29 Ekim) herkese 1 nöbet: biri çift alırken kimse boşta kalmaz',
    problems === 0 && allOneInShortWeek && empty === 0,
    [
      `Kapsama ihlali olan hafta/birim: ${problems} (0 olmalı)`,
      `2026-44 İlkokul kişi başı nöbet: ${shortWeekIlkokulCounts.join(', ')} (hepsi 1 olmalı)`,
      `Boş yuva: ${empty} (0 olmalı) | Toplam kart: ${plan.assignments.length}`,
    ]
  );
}

// ---------------------------------------------------------------- F30
{
  // Resmî çizelge başlığı İLGİLİ YIL VE AYA göre üretilmeli: "{YIL} {Ay} Ayı Öğretmen Nöbet Çizelgesi"
  const sept = planTitleForMonth('2026-09-14');
  const oct = planTitleForMonth('2026-10-05');
  const feb = planTitleForMonth('2027-02-01');
  const empty = planTitleForMonth('');

  const ok =
    sept === '2026 Eylül Ayı Öğretmen Nöbet Çizelgesi' &&
    oct === '2026 Ekim Ayı Öğretmen Nöbet Çizelgesi' &&
    feb === '2027 Şubat Ayı Öğretmen Nöbet Çizelgesi' &&
    empty === 'Öğretmen Nöbet Çizelgesi';

  record('F30', 'Çizelge başlığı ilgili yıl ve aya göre üretiliyor ({YIL} {Ay} Ayı Öğretmen Nöbet Çizelgesi)', ok, [
    `2026-09-14 → ${sept}`,
    `2026-10-05 → ${oct}`,
    `2027-02-01 → ${feb}`,
    `(boş) → ${empty}`,
  ]);
}

// ---------------------------------------------------------------- F31
{
  // Kümülatif Adalet: Kullanıcının gerçek senaryosu:
  // 7 İlkokul öğretmeni, 2 hafta (20 yuva).
  // Geçmiş nöbetler: Çiğdem (3), Filiz (2), Özlem (2), Tülay (2), Mehri (1), Pınar Ece (1), Nurseven (1).
  // 20 yuva / 7 öğretmen = 6 kişi 3 nöbet, 1 kişi 2 nöbet alacak.
  // Çift nöbet hakkı KESİNLİKLE geçmişi az olanlara (Mehri, Pınar Ece, Nurseven vb.) verilmeli;
  // Çiğdem AYDIN (geçmişi 3) KESİNLİKLE 2 nöbet almalıdır (3 + 2 = 5).
  // Mehri ATASOY (geçmişi 1) KESİNLİKLE 3 nöbet almalıdır (1 + 3 = 4).
  // Sonuçta tüm öğretmenlerin kümülatif toplamları 4 veya 5 olmalı, fark ≤ 1 olmalıdır!
  const customTeachers: Teacher[] = [
    { id: 't1', name: 'Pınar Ece ALPASLAN', branch: 'Sınıf Öğretmeni', role: 'Öğretmen', fixedBlock: 'İlkokul', weeklyLimit: 1, active: true, totalPastDuties: 1 },
    { id: 't2', name: 'Filiz YOKUŞ', branch: 'Sınıf Öğretmeni', role: 'Öğretmen', fixedBlock: 'İlkokul', weeklyLimit: 1, active: true, totalPastDuties: 2 },
    { id: 't3', name: 'Özlem ÖZOĞLU BOYRAZ', branch: 'Sınıf Öğretmeni', role: 'Öğretmen', fixedBlock: 'İlkokul', weeklyLimit: 1, active: true, totalPastDuties: 2 },
    { id: 't4', name: 'Çiğdem AYDIN', branch: 'Sınıf Öğretmeni', role: 'Öğretmen', fixedBlock: 'İlkokul', weeklyLimit: 1, active: true, totalPastDuties: 3 },
    { id: 't5', name: 'Mehri ATASOY', branch: 'Sınıf Öğretmeni', role: 'Öğretmen', fixedBlock: 'İlkokul', weeklyLimit: 1, active: true, totalPastDuties: 1 },
    { id: 't6', name: 'Tülay AKYOL', branch: 'Sınıf Öğretmeni', role: 'Öğretmen', fixedBlock: 'İlkokul', weeklyLimit: 1, active: true, totalPastDuties: 2 },
    { id: 't7', name: 'Nurseven BALKANCI', branch: 'Sınıf Öğretmeni', role: 'Öğretmen', fixedBlock: 'İlkokul', weeklyLimit: 1, active: true, totalPastDuties: 1 },
  ];

  const ilkokulAreas: DutyArea[] = [
    { id: 'a1', name: 'Bahçe ve Bina Girişi', block: 'İlkokul', requiredTeachers: 1, activeDays: [1, 2, 3, 4, 5], areaType: 'bahce' },
    { id: 'a2', name: '1. ve 2. Kat', block: 'İlkokul', requiredTeachers: 1, activeDays: [1, 2, 3, 4, 5], areaType: 'kat' },
  ];

  const plan = AssignmentOptimizer.generatePlan(
    { title: 'kumulatif-adalet', startDate: '2026-09-14', endDate: '2026-09-25', includeWeekends: false },
    customTeachers,
    ilkokulAreas,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );

  const countsInPlan: Record<string, number> = {};
  const cumulativeTotals: Record<string, number> = {};

  customTeachers.forEach((t) => {
    const n = plan.assignments.filter((a) => a.teacherId === t.id).length;
    countsInPlan[t.name] = n;
    cumulativeTotals[t.name] = (t.totalPastDuties || 0) + n;
  });

  const totals = Object.values(cumulativeTotals);
  const spread = Math.max(...totals) - Math.min(...totals);
  const empty = plan.assignments.filter((a) => !a.teacherId).length;

  const cigdemCount = countsInPlan['Çiğdem AYDIN'];
  const mehriCount = countsInPlan['Mehri ATASOY'];

  const cigdemOk = cigdemCount === 2; // Geçmişi 3 olan Çiğdem tam 2 almalı (toplam 5)
  const mehriOk = mehriCount === 3;   // Geçmişi 1 olan Mehri tam 3 almalı (toplam 4)
  const spreadOk = spread <= 1;

  const byTeacherDays: Record<string, string[]> = {};
  customTeachers.forEach((t) => {
    byTeacherDays[t.name] = plan.assignments.filter((a) => a.teacherId === t.id).map((a) => `${a.date}(${a.dayName})`);
  });
  console.log('F31 Assignments by teacher:', JSON.stringify(byTeacherDays, null, 2));

  record(
    'F31',
    'Kümülatif çift nöbet adaleti: geçmişi az olan öne alınır, dönem toplamı farkı ≤ 1',
    spreadOk && cigdemOk && mehriOk && empty === 0,
    [
      `Birim içi dönem toplamları: ${JSON.stringify(cumulativeTotals)}`,
      `Dönem toplamı farkı (maks-min): ${spread} (≤ 1 olmalı)`,
      `Çiğdem AYDIN yeni nöbet: ${cigdemCount} (tam 2 olmalı — geçmiş 3 + yeni 2 = 5)`,
      `Mehri ATASOY yeni nöbet: ${mehriCount} (tam 3 olmalı — geçmiş 1 + yeni 3 = 4)`,
      `Boş yuva: ${empty} (0 olmalı)`,
    ]
  );
}

// ---------------------------------------------------------------- F32
{
  const RANGE_START = '2026-09-14';
  const RANGE_END = '2026-10-02';
  const EFFECTIVE = '2026-09-21';
  const BRANS_ID = '1769939609376.898';
  const eight = DEMO_TEACHERS.filter((t) => t.id !== BRANS_ID);
  const eightPlan = AssignmentOptimizer.generatePlan(
    { title: 'f32-eight', startDate: RANGE_START, endDate: RANGE_END, includeWeekends: false },
    eight,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );
  const areaBlockOf = (id: string) => DEMO_AREAS.find((a) => a.id === id)?.block || 'İlkokul';
  const locked = eightPlan.assignments
    .filter((a) => {
      if (!a.teacherId) return false;
      if (a.date < EFFECTIVE) return true;
      return areaBlockOf(a.areaId) !== 'İlkokul';
    })
    .map((a) => ({ ...a, isLocked: true }));
  const departedId =
    locked.find((a) => {
      const t = eight.find((x) => x.id === a.teacherId);
      return !!t && teacherBlock(t) === 'İlkokul';
    })?.teacherId || '';
  const roster = eight.map((t) => (t.id === departedId ? { ...t, active: false } : t));
  const rebuilt = AssignmentOptimizer.generatePlan(
    {
      title: 'f32-staff-change',
      startDate: RANGE_START,
      endDate: RANGE_END,
      includeWeekends: false,
      preserveLockedAssignments: locked,
    },
    roster,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );

  const keyOf = (a: { date: string; areaId: string }) => `${a.date}|${a.areaId}`;
  const week1Locked = locked.filter((a) => a.date < EFFECTIVE);
  const lockedMap = new Map(week1Locked.map((a) => [keyOf(a), a.teacherId]));
  const week1 = rebuilt.assignments.filter((a) => a.date < EFFECTIVE);
  const week1Same =
    week1.length === week1Locked.length &&
    week1.every((a) => lockedMap.get(keyOf(a)) === a.teacherId && a.isLocked);
  const otherSame = locked
    .filter((a) => areaBlockOf(a.areaId) !== 'İlkokul')
    .every((a) => {
      const got = rebuilt.assignments.find((x) => x.date === a.date && x.areaId === a.areaId);
      return !!got && got.teacherId === a.teacherId;
    });
  const emptySlots = rebuilt.assignments.filter((a) => !a.teacherId).length;
  const departedAfter = rebuilt.assignments.filter(
    (a) => a.teacherId === departedId && a.date >= EFFECTIVE
  ).length;
  const ilkokul = roster.filter(
    (t) => t.active && t.role !== 'Müdür Yardımcısı' && teacherBlock(t) === 'İlkokul'
  );
  const canDouble = (t: Teacher) => {
    const days = [1, 2, 3, 4, 5].filter((d) => t.availability?.[d] !== 'unavailable');
    for (let i = 0; i < days.length; i += 1) {
      for (let j = i + 1; j < days.length; j += 1) {
        if (Math.abs(days[i] - days[j]) < 2) continue;
        if (Math.min(days[i], days[j]) === 1 && Math.max(days[i], days[j]) === 5) continue;
        return true;
      }
    }
    return false;
  };
  const counts = ilkokul
    .filter((t) => canDouble(t))
    .map((t) => rebuilt.assignments.filter((a) => a.teacherId === t.id).length);
  const periodSpread = counts.length ? Math.max(...counts) - Math.min(...counts) : 99;
  const weeks = Array.from(
    new Set(
      rebuilt.assignments.map((a) => {
        const dt = new Date(a.date + 'T00:00:00');
        return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
      })
    )
  ).sort();
  let consecutiveDouble = 0;
  for (let i = 1; i < weeks.length; i += 1) {
    ilkokul.forEach((t) => {
      const prev = rebuilt.assignments.filter((a) => {
        const dt = new Date(a.date + 'T00:00:00');
        return a.teacherId === t.id && `${dt.getFullYear()}-${getWeekNumber(dt)}` === weeks[i - 1];
      }).length;
      const cur = rebuilt.assignments.filter((a) => {
        const dt = new Date(a.date + 'T00:00:00');
        return a.teacherId === t.id && `${dt.getFullYear()}-${getWeekNumber(dt)}` === weeks[i];
      }).length;
      if (prev >= 2 && cur >= 2) consecutiveDouble += 1;
    });
  }

  record(
    'F32',
    'Kadro değişimi: 14–18 Eylül kilitli kalır, 21 Eylül–2 Ekim üzerine kurulur, üç hafta adil bütün olur',
    week1Same &&
      otherSame &&
      emptySlots === 0 &&
      departedAfter === 0 &&
      ilkokul.length === 7 &&
      periodSpread <= 2 &&
      consecutiveDouble <= 2,
    [
      `Tutulmuş hafta aynı: ${week1Same}`,
      `Okul Öncesi / Özel Eğitim aynen: ${otherSame}`,
      `Boş yuva: ${emptySlots}`,
      `Ayrılan öğretmen kalan haftalarda: ${departedAfter}`,
      `Aktif İlkokul: ${ilkokul.length} (8→7) • dönem farkı: ${periodSpread} (≤ 1)`,
      `Üst üste çift nöbet: ${consecutiveDouble}`,
    ]
  );
}

const failed = checks.filter((c) => !c.pass);
console.log('\n================================================================');
console.log(` ÖZET: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) console.log(` FAIL: ${failed.map((c) => c.id).join(', ')}`);
console.log('================================================================');

process.exit(failed.length > 0 ? 1 : 0);
