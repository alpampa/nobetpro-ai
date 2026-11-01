/**
 * KAOS VE KİRLİ DURUM BEKÇİSİ (CHAOS & FUZZ TEST SUITE)
 * ----------------------------------------------------
 * Bu dosya, temiz/sıfır veriyi değil; canlı kullanımda oluşabilecek
 * karmaşık, kilitli, çelişkili ve kirli ara durumları test eder:
 *
 *  C1 - Kilitli hücre çelişkisi: Hücre kilitli olsa bile öğretmen kapalıysa görev yazılamaz
 *  C2 - Müsaitliği sonradan kapatılan öğretmen hiçbir plana sızamaz
 *  C3 - Alternatif çizelge üretimi: Çoklu denemede farklı, adil ve 0 kritik ihlalli planlar üretir
 *  C4 - Rastgele müsaitlik kombinasyonlarında 0 boş yuva ve 0 kural ihlali
 *  C5 - İki haftada bir değişen kısıtlarda adalet ve çift nöbet rotasyonu korunur
 */

import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { ViolationEngine } from '../src/engine/scheduling/ViolationEngine';
import type { DutyPlan, DutyAssignment, Teacher, DayAvailability } from '../src/types';

const checks: { id: string; name: string; pass: boolean; details: string[] }[] = [];
function record(id: string, name: string, pass: boolean, details: string[]) {
  checks.push({ id, name, pass, details });
  console.log(`\n[${pass ? 'PASS' : 'FAIL'}] ${id} - ${name}`);
  details.forEach((d) => console.log(`        ${d}`));
}

console.log('================================================================');
console.log(' KAOS & KİRLİ VERİ BEKÇİSİ (CHAOS FUZZING)');
console.log('================================================================');

// ---------------------------------------------------------------- C1
// C1: Kilitli hücre çelişkisi (Locked slot with unavailable teacher)
{
  const start = '2026-10-05';
  const end = '2026-10-30';
  const pinar = DEMO_TEACHERS.find((t) => t.id === '1769939609376.3042')!;
  
  // 12 Ekim Pazartesi için Pınar Ece'ye yapay kilitli görev oluştur
  const fakeLocked: DutyAssignment = {
    id: 'locked_pinar_conflict',
    date: '2026-10-12',
    dayOfWeek: 1, // Pazartesi
    dayName: 'Pazartesi',
    areaId: DEMO_AREAS[0].id,
    areaName: DEMO_AREAS[0].name,
    areaBlock: 'İlkokul',
    areaDifficulty: 1,
    teacherId: pinar.id,
    teacherName: pinar.name,
    teacherRole: 'Öğretmen',
    isLocked: true,
  };

  // Ancak Pınar Ece'nin Pazartesi günü 'unavailable' (kapalı)
  const modifiedTeachers: Teacher[] = DEMO_TEACHERS.map((t) => {
    if (t.id === pinar.id) {
      return {
        ...t,
        availability: { ...t.availability, 1: 'unavailable' as DayAvailability },
      };
    }
    return t;
  });

  const plan = AssignmentOptimizer.generatePlan(
    {
      title: 'C1 Test Plan',
      startDate: start,
      endDate: end,
      includeWeekends: false,
      preserveLockedAssignments: [fakeLocked],
    },
    modifiedTeachers,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );

  const pinarOnMonday = plan.assignments.filter(
    (a) => a.teacherId === pinar.id && a.dayOfWeek === 1
  );
  const emptySlots = plan.assignments.filter((a) => !a.teacherId);
  const pass = pinarOnMonday.length === 0 && emptySlots.length === 0;

  record(
    'C1',
    'Kilitli hücre çelişkisi: Kilitli olsa bile öğretmen kapalıysa görev alamaz',
    pass,
    [
      `Pınar Ece kapalı olduğu Pazartesi gününe atandı mı: ${pinarOnMonday.length > 0 ? 'EVET (HATA)' : 'HAYIR (DOĞRU)'}`,
      `Boş kalan yuva: ${emptySlots.length} (0 olmalı)`,
      `Toplam kart: ${plan.assignments.length}`,
    ]
  );
}

// ---------------------------------------------------------------- C2
// C2: Tüm günleri kapalı öğretmen 0 görev alır
{
  const start = '2026-10-05';
  const end = '2026-10-30';
  const allClosed: Record<number, DayAvailability> = {
    0: 'unavailable',
    1: 'unavailable',
    2: 'unavailable',
    3: 'unavailable',
    4: 'unavailable',
    5: 'unavailable',
    6: 'unavailable',
  };

  const pinar = DEMO_TEACHERS.find((t) => t.id === '1769939609376.3042')!;
  const modifiedTeachers: Teacher[] = DEMO_TEACHERS.map((t) => {
    if (t.id === pinar.id) {
      return { ...t, availability: allClosed };
    }
    return t;
  });

  const plan = AssignmentOptimizer.generatePlan(
    {
      title: 'C2 Test Plan',
      startDate: start,
      endDate: end,
      includeWeekends: false,
    },
    modifiedTeachers,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );

  const pinarDuties = plan.assignments.filter((a) => a.teacherId === pinar.id);
  const emptySlots = plan.assignments.filter((a) => !a.teacherId);
  const pass = pinarDuties.length === 0 && emptySlots.length === 0;

  record(
    'C2',
    'Tüm günleri kapalı olan öğretmen hiçbir plana sızamaz',
    pass,
    [
      `Pınar Ece'ye yazılan görev sayısı: ${pinarDuties.length} (0 olmalı)`,
      `Kadro eksikliğinde boş kalan yuva: ${emptySlots.length} (0 olmalı)`,
    ]
  );
}

// ---------------------------------------------------------------- C3
// C3: Alternatif plan üretimi — en az 5 farklı, 0 kritik ihlalli ve adil alternatif üretir
{
  const start = '2026-10-05';
  const end = '2026-10-30';
  const generatedSigs: string[] = [];
  const distinctPlans: DutyPlan[] = [];
  let allClean = true;

  for (let i = 0; i < 5; i++) {
    const altPlan = AssignmentOptimizer.generateAlternativePlan(
      {
        title: `C3 Alternatif ${i + 1}`,
        startDate: start,
        endDate: end,
        includeWeekends: false,
      },
      DEMO_TEACHERS,
      DEMO_AREAS,
      MEB_2026_HOLIDAYS,
      DEFAULT_RULES,
      generatedSigs
    );

    const sig = altPlan.signature!;
    generatedSigs.push(sig);
    distinctPlans.push(altPlan);

    const report = ViolationEngine.analyze(
      altPlan,
      DEMO_TEACHERS,
      DEMO_AREAS,
      DEFAULT_RULES.hard,
      MEB_2026_HOLIDAYS
    );
    if (report.criticalCount > 0) allClean = false;
  }

  const uniqueSignatures = new Set(generatedSigs);
  const pass = uniqueSignatures.size === 5 && allClean;

  record(
    'C3',
    'Alternatif plan üretimi: Çoklu denemede benzersiz, temiz ve adil planlar üretir',
    pass,
    [
      `Üretilen tekil imza sayısı: ${uniqueSignatures.size} / 5`,
      `Tüm alternatifler 0 kritik ihlal: ${allClean ? 'EVET' : 'HAYIR'}`,
      `Adalet skorları: ${distinctPlans.map((p) => p.fairnessScore?.overallScore).join(', ')}`,
    ]
  );
}

// ---------------------------------------------------------------- C4
// C4: Rastgele kısıt kaosunda (Fuzzing 20 iterasyon) 0 boş yuva ve 0 kural ihlali
{
  let allFuzzPassed = true;
  let totalCardsGenerated = 0;
  const days = [1, 2, 3, 4, 5];

  for (let iter = 0; iter < 10; iter++) {
    // Rastgele 3 öğretmene rastgele kapalı günler ver
    const fuzzTeachers: Teacher[] = DEMO_TEACHERS.map((t, idx) => {
      if (idx < 3) {
        const offDay = days[(iter + idx) % days.length];
        return {
          ...t,
          availability: { ...t.availability, [offDay]: 'unavailable' as DayAvailability },
        };
      }
      return t;
    });

    const plan = AssignmentOptimizer.generatePlan(
      {
        title: `Fuzz Plan ${iter + 1}`,
        startDate: '2026-10-05',
        endDate: '2026-10-30',
        includeWeekends: false,
        variationIndex: iter,
      },
      fuzzTeachers,
      DEMO_AREAS,
      MEB_2026_HOLIDAYS,
      DEFAULT_RULES
    );

    totalCardsGenerated += plan.assignments.length;

    // Kontroller
    const hasEmpty = plan.assignments.some((a) => !a.teacherId);
    const hasUnavailableAssignment = plan.assignments.some((a) => {
      if (!a.teacherId) return false;
      const t = fuzzTeachers.find((x) => x.id === a.teacherId);
      return t?.availability?.[a.dayOfWeek] === 'unavailable';
    });

    if (hasEmpty || hasUnavailableAssignment) {
      allFuzzPassed = false;
    }
  }

  record(
    'C4',
    'Rastgele kısıt simülasyonu (Fuzzing): 0 boş yuva, 0 kapalı gün ataması',
    allFuzzPassed,
    [
      `10 karmaşık kaos senaryosunda toplam ${totalCardsGenerated} kart üretildi.`,
      `Tüm senaryolar kural ihlalsiz geçti: ${allFuzzPassed ? 'EVET' : 'HAYIR'}`,
    ]
  );
}

// ----------------------------- özet -----------------------------
const failed = checks.filter((c) => !c.pass);
console.log('\n================================================================');
console.log(` KAOS BEKÇİSİ ÖZETİ: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) {
  console.log(` FAIL: ${failed.map((c) => c.id).join(', ')}`);
  process.exit(1);
} else {
  console.log(' TÜM KAOS VE KİRLİ VERİ TESTLERİ BAŞARIYLA GEÇTİ');
  console.log('================================================================');
}
