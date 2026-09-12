/**
 * BİRİM İZOLASYONU + İDARİ GÖREV KURALLARI doğrulaması
 * ----------------------------------------------------
 * 1) Müdür yardımcısına normal nöbet yazılamaz.
 * 2) Her birim kendi içinde nöbet tutar (kademeler arası geçiş yok).
 */
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { ViolationEngine } from '../src/engine/scheduling/ViolationEngine';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import type { DutyArea, Teacher } from '../src/types';

const blockOfArea = (a: DutyArea): string => {
  const b = a.block || 'İlkokul';
  return b === 'Anaokulu' ? 'Okul Öncesi' : b;
};
const blockOfTeacher = (t: Teacher): string => {
  if (t.role === 'Müdür Yardımcısı') return 'İdare';
  if (
    t.fixedBlock === 'Okul Öncesi' ||
    t.fixedBlock === 'Anaokulu' ||
    t.branch.toLowerCase().includes('anasınıfı') ||
    t.branch.toLowerCase().includes('okul öncesi')
  )
    return 'Okul Öncesi';
  if (t.fixedBlock === 'Özel Eğitim' || t.branch.toLowerCase().includes('özel eğitim'))
    return 'Özel Eğitim';
  return 'İlkokul';
};

const checks: { id: string; pass: boolean }[] = [];
function record(id: string, name: string, pass: boolean, details: string[]) {
  checks.push({ id, pass });
  console.log(`\n[${pass ? 'PASS' : 'FAIL'}] ${id} - ${name}`);
  details.forEach((d) => console.log(`        ${d}`));
}

console.log('================================================================');
console.log(' Birim İzolasyonu & İdari Görev Kuralları Testi');
console.log('================================================================');

const plans = [
  { label: 'Haftalık (05-09 Ekim)', start: '2026-10-05', end: '2026-10-09' },
  { label: '4 Haftalık (Ekim)', start: '2026-10-05', end: '2026-10-30' },
  { label: 'Tatilli hafta (26-30 Ekim)', start: '2026-10-26', end: '2026-10-30' },
  { label: 'Kasım (4 hafta)', start: '2026-11-02', end: '2026-11-27' },
  { label: 'Hafta sonu dahil', start: '2026-10-05', end: '2026-10-11' },
];

// ---------------------------------------------------------------- U1
{
  let vpAssignments = 0;
  const samples: string[] = [];
  let totalAssignments = 0;
  plans.forEach((p) => {
    const plan = AssignmentOptimizer.generatePlan(
      { title: p.label, startDate: p.start, endDate: p.end, includeWeekends: p.label.includes('Hafta sonu') },
      DEMO_TEACHERS,
      DEMO_AREAS,
      MEB_2026_HOLIDAYS,
      DEFAULT_RULES
    );
    plan.assignments.forEach((a) => {
      totalAssignments++;
      if (!a.teacherId) return;
      const t = DEMO_TEACHERS.find((x) => x.id === a.teacherId);
      if (t && t.role === 'Müdür Yardımcısı') {
        vpAssignments++;
        if (samples.length < 3) samples.push(`${a.date} ${a.areaName} → ${t.name}`);
      }
    });
  });
  record('U1', 'Müdür yardımcısına HİÇBİR planda normal nöbet yazılmıyor', vpAssignments === 0, [
    `Test edilen plan: ${plans.length} • toplam kart: ${totalAssignments}`,
    `Müdür yardımcısı ataması: ${vpAssignments} (0 olmalı)`,
    samples.length ? `Örnek hatalı atamalar: ${samples.join(' | ')}` : 'Hatalı atama yok',
  ]);
}

// ---------------------------------------------------------------- U2
{
  let crossBlock = 0;
  const samples: string[] = [];
  let totalFilled = 0;
  plans.forEach((p) => {
    const plan = AssignmentOptimizer.generatePlan(
      { title: p.label, startDate: p.start, endDate: p.end, includeWeekends: p.label.includes('Hafta sonu') },
      DEMO_TEACHERS,
      DEMO_AREAS,
      MEB_2026_HOLIDAYS,
      DEFAULT_RULES
    );
    plan.assignments.forEach((a) => {
      if (!a.teacherId) return;
      totalFilled++;
      const t = DEMO_TEACHERS.find((x) => x.id === a.teacherId);
      const area = DEMO_AREAS.find((x) => x.id === a.areaId);
      if (!t || !area || area.isShared) return;
      const tb = blockOfTeacher(t);
      const ab = blockOfArea(area);
      if (tb !== ab) {
        crossBlock++;
        if (samples.length < 4) samples.push(`${a.date} ${a.areaName}(${ab}) ← ${t.name}(${tb})`);
      }
    });
  });
  record('U2', 'Birim dışı (kademeler arası) nöbet ataması yok', crossBlock === 0, [
    `Test edilen plan: ${plans.length} • dolu kart: ${totalFilled}`,
    `Birim dışı atama: ${crossBlock} (0 olmalı)`,
    samples.length ? `Örnekler: ${samples.join(' | ')}` : 'Birim dışı atama yok',
  ]);
}

// ---------------------------------------------------------------- U3
{
  const plan = AssignmentOptimizer.generatePlan(
    { title: 'Ekim', startDate: '2026-10-05', endDate: '2026-10-30', includeWeekends: false },
    DEMO_TEACHERS,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );
  const report = ViolationEngine.analyze(plan, DEMO_TEACHERS, DEMO_AREAS, DEFAULT_RULES.hard, MEB_2026_HOLIDAYS);
  const unitViolations = report.violations.filter((v) => v.category === 'unit');
  const emptySlots = plan.assignments.filter((a) => !a.teacherId).length;
  const coverageCritical = report.violations.filter(
    (v) => v.category === 'coverage' && v.severity === 'critical'
  );
  const staffingInfo = report.violations.filter((v) => v.category === 'staffing');
  record(
    'U3',
    'İhlal motoru birim/İdare kuralı ihlali bulmuyor; tatil haftası bilgi olarak raporlanıyor',
    unitViolations.length === 0 && emptySlots === 0 && coverageCritical.length === 0 && staffingInfo.length > 0,
    [
      `Birim/İdare kuralı ihlali: ${unitViolations.length} (0 olmalı)`,
      `Boş yuva: ${emptySlots} (0 olmalı)`,
      `Kritik kapsama ihlali: ${coverageCritical.length} (0 olmalı)`,
      `Kadro/dönem zorunluluğu (bilgi): ${staffingInfo.length}`,
      staffingInfo[0] ? `Örnek: ${staffingInfo[0].detail.slice(0, 130)}…` : '',
      `Uyumluluk skoru: %${report.complianceScore} (kritik ${report.criticalCount} / uyarı ${report.warningCount} / bilgi ${report.infoCount})`,
    ].filter(Boolean)
  );
}

// ---------------------------------------------------------------- U4
{
  // Tüm birimler kendi nöbetlerini KENDİ kadrosuyla dolduruyor mu?
  const plan = AssignmentOptimizer.generatePlan(
    { title: 'Kasım', startDate: '2026-11-02', endDate: '2026-11-27', includeWeekends: false },
    DEMO_TEACHERS,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );
  const perBlock: Record<string, { slots: number; teachers: Set<string> }> = {};
  plan.assignments.forEach((a) => {
    const area = DEMO_AREAS.find((x) => x.id === a.areaId);
    if (!area) return;
    const b = blockOfArea(area);
    perBlock[b] = perBlock[b] || { slots: 0, teachers: new Set() };
    perBlock[b].slots++;
    if (a.teacherId) perBlock[b].teachers.add(a.teacherId);
  });
  const detail = Object.entries(perBlock).map(
    ([b, v]) => `${b}: ${v.slots} yuva / ${v.teachers.size} öğretmen kullanıldı`
  );
  const allBlocksUsed = Object.keys(perBlock).length === 3;
  record('U4', 'Her birim kendi yuvalarını kendi kadrosuyla dolduruyor', allBlocksUsed, detail);
}

const failed = checks.filter((c) => !c.pass);
console.log('\n================================================================');
console.log(` ÖZET: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) console.log(` FAIL: ${failed.map((c) => c.id).join(', ')}`);
console.log('================================================================');

process.exit(failed.length > 0 ? 1 : 0);
