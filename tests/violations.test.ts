/**
 * NöbetAsistan — İhlal & Uyarı Motoru + Talimatname içeriği testleri
 */
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { ViolationEngine } from '../src/engine/scheduling/ViolationEngine';
import { buildDutyDirective } from '../src/features/exportHub/dutyDirective';
import { DEMO_TEACHERS, DEMO_AREAS, DEMO_SCHOOL } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import type { DutyPlan, DutyAssignment } from '../src/types';

const checks: { id: string; pass: boolean }[] = [];
function record(id: string, name: string, pass: boolean, details: string[]) {
  checks.push({ id, pass });
  console.log(`\n[${pass ? 'PASS' : 'FAIL'}] ${id} - ${name}`);
  details.forEach((d) => console.log(`        ${d}`));
}

function generate(start: string, end: string, includeWeekends = false): DutyPlan {
  return AssignmentOptimizer.generatePlan(
    { title: `${start}__${end}`, startDate: start, endDate: end, includeWeekends },
    DEMO_TEACHERS,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );
}

const clone = (plan: DutyPlan): DutyPlan => ({
  ...plan,
  assignments: plan.assignments.map((a) => ({ ...a })),
});

console.log('================================================================');
console.log(' NöbetAsistan — İhlal Motoru & Talimatname Testi');
console.log('================================================================');
console.log(` Öğretmen: ${DEMO_TEACHERS.length} | Alan: ${DEMO_AREAS.length}`);

const basePlan = generate('2026-10-05', '2026-10-16');
const baseReport = ViolationEngine.analyze(
  basePlan,
  DEMO_TEACHERS,
  DEMO_AREAS,
  DEFAULT_RULES.hard,
  MEB_2026_HOLIDAYS
);

// ---------------------------------------------------------------- V1
{
  const emptySlots = basePlan.assignments.filter((a) => !a.teacherId).length;
  const ok = baseReport.criticalCount === 0 && emptySlots === 0;
  record('V1', 'Motor çıktısı kritik ihlal ve boş yuva içermiyor', ok, [
    `Boş yuva: ${emptySlots} | Kart: ${basePlan.assignments.length}`,
    `Uyumluluk skoru: %${baseReport.complianceScore}`,
    `Kritik: ${baseReport.criticalCount} | Uyarı: ${baseReport.warningCount} | Bilgi: ${baseReport.infoCount}`,
    `Kritik bulgular: ${baseReport.violations.filter((v) => v.severity === 'critical').map((v) => v.title).join(' | ') || 'yok'}`,
  ]);
}

// ---------------------------------------------------------------- V2
{
  const plan = clone(basePlan);
  // O hafta YALNIZCA 1 nöbeti olan bir öğretmenin nöbetini boşaltalım; böylece kesin olarak
  // hem "boş yuva" hem "haftalık kapsama" bulgusu oluşur (2 nöbeti olan öğretmende kapsama bozulmaz).
  const weekKeyOf = (d: string) => {
    const dt = new Date(d + 'T00:00:00');
    return `${dt.getFullYear()}-${dt.getMonth()}-${Math.floor(dt.getTime() / 604800000)}`;
  };
  const counts: Record<string, number> = {};
  plan.assignments.forEach((a) => {
    if (!a.teacherId) return;
    const k = `${weekKeyOf(a.date)}|${a.teacherId}`;
    counts[k] = (counts[k] || 0) + 1;
  });
  const target =
    plan.assignments.find(
      (a) => !!a.teacherId && counts[`${weekKeyOf(a.date)}|${a.teacherId}`] === 1
    ) || plan.assignments.find((a) => !!a.teacherId)!;
  const tName = target.teacherName;
  target.teacherId = null;
  target.teacherName = '';
  const report = ViolationEngine.analyze(plan, DEMO_TEACHERS, DEMO_AREAS, DEFAULT_RULES.hard, MEB_2026_HOLIDAYS);
  const emptyViolation = report.violations.find((v) => v.category === 'empty-slot');
  const coverageViolations = report.violations.filter((v) => v.category === 'coverage');
  const ok =
    !!emptyViolation &&
    emptyViolation.severity === 'critical' &&
    emptyViolation.suggestion.length > 10 &&
    coverageViolations.length >= 1;
  record('V2', 'Boşaltılan yuva kritik bulgu + kapsama ihlali üretiyor', ok, [
    `Boşaltılan: ${target.date} ${target.areaName} (öğretmen: ${tName})`,
    `empty-slot bulgusu: ${!!emptyViolation} | önem: ${emptyViolation?.severity || '-'}`,
    `Üretilen çözüm önerisi: "${emptyViolation?.suggestion.slice(0, 80)}..."`,
    `Kapsama (coverage) bulgusu: ${coverageViolations.length}`,
    `Skor düştü mü: %${baseReport.complianceScore} -> %${report.complianceScore}`,
  ]);
}

// ---------------------------------------------------------------- V3
{
  const plan = clone(basePlan);
  // Aynı öğretmene Pazartesi + Cuma çift nöbeti zorla yaz
  const monday = plan.assignments.find((a) => a.dayOfWeek === 1)!;
  const friday = plan.assignments.find((a) => a.dayOfWeek === 5)!;
  const teacher = DEMO_TEACHERS.find((t) => t.role === 'Öğretmen')!;
  [monday, friday].forEach((a) => {
    a.teacherId = teacher.id;
    a.teacherName = teacher.name;
    a.teacherRole = teacher.role;
  });
  const report = ViolationEngine.analyze(plan, DEMO_TEACHERS, DEMO_AREAS, DEFAULT_RULES.hard, MEB_2026_HOLIDAYS);
  const pair = report.violations.find((v) => v.category === 'forbidden-pair');
  const ok = !!pair && pair.severity === 'critical' && pair.scope.teacherName === teacher.name;
  record('V3', 'Pazartesi + Cuma çift nöbeti kritik ihlal olarak yakalanıyor', ok, [
    `Zorlanan öğretmen: ${teacher.name} (${monday.date} Pzt + ${friday.date} Cum)`,
    `forbidden-pair bulgusu: ${!!pair}`,
    `Ayrıntı: ${pair?.detail || '-'}`,
    `Çözüm: ${pair?.suggestion || '-'}`,
  ]);
}

// ---------------------------------------------------------------- V4
{
  const plan = clone(basePlan);
  const assignment = plan.assignments.find((a) => !!a.teacherId)!;
  const victim = DEMO_TEACHERS.find((t) => t.id !== assignment.teacherId)!;
  assignment.teacherId = victim.id;
  assignment.teacherName = victim.name;
  // Kurban öğretmenin o gün nöbete kapalı olduğunu varsay
  const t = plan.assignments.find((a) => a.id === assignment.id)!;
  const report = ViolationEngine.analyze(
    plan,
    DEMO_TEACHERS.map((x) =>
      x.id === victim.id
        ? { ...x, availability: { ...x.availability, [t.dayOfWeek]: 'unavailable' as const } }
        : x
    ),
    DEMO_AREAS,
    DEFAULT_RULES.hard,
    MEB_2026_HOLIDAYS
  );
  const unavail = report.violations.find((v) => v.id.startsWith('unavail-'));
  const ok = !!unavail && unavail.scope.teacherName === victim.name;
  record('V4', 'Kapalı güne yazılan nöbet uyarı olarak yakalanıyor', ok, [
    `Öğretmen: ${victim.name} | Tarih: ${t.date} (gün: ${t.dayOfWeek})`,
    `Bulgu: ${unavail ? 'var' : 'yok'} | önem: ${unavail?.severity || '-'}`,
    `Ayrıntı: ${unavail?.detail || '-'}`,
  ]);
}

// ---------------------------------------------------------------- V5
{
  const withoutJoker = ViolationEngine.analyze(basePlan, DEMO_TEACHERS, DEMO_AREAS, DEFAULT_RULES.hard, MEB_2026_HOLIDAYS);
  const jokerPlan = generate('2026-10-05', '2026-10-09');
  const withJoker = ViolationEngine.analyze(jokerPlan, DEMO_TEACHERS, DEMO_AREAS, DEFAULT_RULES.hard, MEB_2026_HOLIDAYS);
  const summaryLabels = withoutJoker.summary.map((s) => s.label);
  const expected = ['Boş yuva (Atanmadı)', 'Haftalık kapsama', 'Çift nöbet aralığı', 'İzin / muafiyet', 'Denge uyarıları'];
  const missing = expected.filter((e) => !summaryLabels.includes(e));
  const ok = missing.length === 0 && withJoker.summary.length === withoutJoker.summary.length;
  record('V5', 'Özet paneli tüm kural başlıklarını üretiyor', ok, [
    `Özet başlıkları: ${summaryLabels.join(' • ')}`,
    `Eksik başlık: ${missing.length === 0 ? 'yok' : missing.join(', ')}`,
    `Jokerli/jokersiz özet tutarlı: ${withJoker.summary.length === withoutJoker.summary.length}`,
  ]);
}

// ---------------------------------------------------------------- V6
{
  const directive = buildDutyDirective(DEMO_SCHOOL, basePlan, DEMO_TEACHERS, DEMO_AREAS, MEB_2026_HOLIDAYS);
  const hasAim = directive.sections.some((s) => s.heading.includes('AMAÇ'));
  const hasRotation = directive.sections.some((s) => s.heading.includes('NÖBET TUTMA ESASLARI'));
  const hasDutyRules = directive.sections.some((s) => s.heading.includes('NÖBETÇİ ÖĞRETMENİN'));
  const rotationText = directive.sections
    .flatMap((s) => s.items || [])
    .join(' ');
  const mentionsFairness = rotationText.includes('en az bir nöbet');
  const mentionsMondayFriday = rotationText.includes('Cuma');
  const signatoriesOk =
    directive.signatories.length === 2 &&
    directive.signatories.some((s) => s.title.includes('Müdür')) &&
    directive.signatories.some((s) => s.title.includes('Müdür Yardımcısı'));
  const areasOk = directive.areaRows.length === DEMO_AREAS.length;
  const ok = hasAim && hasRotation && hasDutyRules && mentionsFairness && mentionsMondayFriday && signatoriesOk && areasOk;
  record('V6', 'Talimatname resmi içeriği eksiksiz üretiliyor', ok, [
    `Bölüm sayısı: ${directive.sections.length} | başlıklar: ${directive.sections.map((s) => s.heading.split('.')[0]).join(',')}`,
    `AMAÇ: ${hasAim} | NÖBET TUTMA ESASLARI: ${hasRotation} | NÖBETÇİ GÖREVLERİ: ${hasDutyRules}`,
    `Adalet kuralı metinde: ${mentionsFairness} | Pazartesi/Cuma kuralı metinde: ${mentionsMondayFriday}`,
    `İmza bloğu (2 imza): ${signatoriesOk} | Nöbet yeri satırı: ${directive.areaRows.length}/${DEMO_AREAS.length}`,
    `Dönem: ${directive.periodLine}`,
  ]);
}

// ---------------------------------------------------------------- V7
{
  let threw = false;
  try {
    ViolationEngine.analyze(
      { ...basePlan, assignments: [] as DutyAssignment[] },
      DEMO_TEACHERS,
      DEMO_AREAS,
      DEFAULT_RULES.hard,
      MEB_2026_HOLIDAYS
    );
  } catch (e) {
    threw = true;
  }
  record('V7', 'Boş plan verildiğinde motor çökmüyor', !threw, [
    `Çökme: ${threw ? 'var' : 'yok'}`,
  ]);
}

const failed = checks.filter((c) => !c.pass);
console.log('\n================================================================');
console.log(` ÖZET: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) console.log(` FAIL: ${failed.map((c) => c.id).join(', ')}`);
console.log('================================================================');

process.exit(failed.length > 0 ? 1 : 0);
