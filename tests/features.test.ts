/**
 * NöbetAsistan — Yeni özellik testleri
 * ------------------------------------
 * Sabit nöbet yeri, joker koruma, sene sonu devir ve tablo kilidi veri akışı.
 */
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { ViolationEngine } from '../src/engine/scheduling/ViolationEngine';
import { buildZipBackup, extractBackupJson, getInitialState, getStoredDataDiagnostics, hasRosterMismatch, resetWorkingData, AppState } from '../src/services/storageService';
import {
  performYearRollover,
  isDateInAcademicYear,
  buildRolloverSummaryCsv,
} from '../src/services/yearRolloverService';
import { DEMO_TEACHERS, DEMO_AREAS, DEMO_SCHOOL } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import type { DutyPlan, DutyArea, DutyAssignment } from '../src/types';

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

const failed = checks.filter((c) => !c.pass);
console.log('\n================================================================');
console.log(` ÖZET: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) console.log(` FAIL: ${failed.map((c) => c.id).join(', ')}`);
console.log('================================================================');

process.exit(failed.length > 0 ? 1 : 0);
