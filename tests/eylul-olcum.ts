/**
 * EYLÜL 2026 dönemi adalet ölçümü (14.09.2026 – 02.10.2026, 3 hafta)
 * Kullanıcının gösterdiği resmî belgeyle karşılaştırma için.
 */
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { ViolationEngine } from '../src/engine/scheduling/ViolationEngine';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { getWeekNumber } from '../src/lib/utils';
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
const weekKey = (d: string) => {
  const dt = new Date(d + 'T00:00:00');
  return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
};

const start = '2026-09-14';
const end = '2026-10-02';

const plan = AssignmentOptimizer.generatePlan(
  { title: `EYLÜL 2026`, startDate: start, endDate: end, includeWeekends: false },
  DEMO_TEACHERS,
  DEMO_AREAS,
  MEB_2026_HOLIDAYS,
  DEFAULT_RULES
);

console.log('================================================================================');
console.log(` EYLÜL 2026 ÖLÇÜMÜ (${start} → ${end})  •  kart: ${plan.assignments.length}`);
console.log('================================================================================');

const rows = DEMO_TEACHERS.filter((t) => t.active)
  .map((t) => {
    const duties = plan.assignments.filter((a) => a.teacherId === t.id);
    const byArea: Record<string, number> = {};
    duties.forEach((d) => {
      byArea[d.areaName] = (byArea[d.areaName] || 0) + 1;
    });
    const perWeek: Record<string, number> = {};
    duties.forEach((d) => {
      const wk = weekKey(d.date);
      perWeek[wk] = (perWeek[wk] || 0) + 1;
    });
    return { t, total: duties.length, byArea, perWeek, block: blockOfTeacher(t) };
  })
  .sort((a, b) => b.total - a.total);

console.log('\nÖĞRETMEN BAZLI DAĞILIM');
console.log('Ad Soyad'.padEnd(24) + 'Birim'.padEnd(13) + 'Toplam'.padEnd(8) + 'Hafta başına');
rows.forEach((r) => {
  const perWeek = Object.entries(r.perWeek)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([wk, c]) => `${wk.split('-')[1]}:${c}`)
    .join(' ');
  console.log(
    r.t.name.padEnd(24) +
      r.block.padEnd(13) +
      String(r.total).padEnd(8) +
      perWeek
  );
});

console.log('\nBİRİM BAZLI DENGE (toplam nöbet)');
const byBlock: Record<string, number[]> = {};
rows.forEach((r) => {
  if (r.block === 'İdare') return;
  byBlock[r.block] = byBlock[r.block] || [];
  byBlock[r.block].push(r.total);
});
Object.entries(byBlock).forEach(([b, vals]) => {
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const sum = vals.reduce((s, x) => s + x, 0);
  console.log(
    `${b.padEnd(14)} öğretmen: ${vals.length} | toplam: ${sum} | min-max: ${min}-${max} | FARK: ${max - min}`
  );
});

console.log('\nÇİFT NÖBET KURALLARI');
let adjacent = 0;
let monFri = 0;
const byTeacherWeek: Record<string, number[]> = {};
plan.assignments.forEach((a) => {
  if (!a.teacherId) return;
  const k = `${a.teacherId}|${weekKey(a.date)}`;
  byTeacherWeek[k] = byTeacherWeek[k] || [];
  byTeacherWeek[k].push(a.dayOfWeek);
});
Object.entries(byTeacherWeek).forEach(([k, days]) => {
  if (days.length < 2) return;
  const sorted = [...days].sort((x, y) => x - y);
  const name = DEMO_TEACHERS.find((t) => t.id === k.split('|')[0])?.name || '?';
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] - sorted[i - 1] <= 1) {
      adjacent++;
      console.log(`  ⚠️ ARDIŞIK GÜN: ${name} — ${k.split('|')[1]} (gün ${sorted[i - 1]} → ${sorted[i]})`);
    }
  }
  if (sorted[0] === 1 && sorted[sorted.length - 1] === 5) {
    monFri++;
    // İkili dönerli mod: 2 öğretmenli birimlerde ardışık günü önlemek için bilinçli desen
    const tObj = DEMO_TEACHERS.find((x) => x.id === k.split('|')[0]);
    const blk = tObj ? blockOfTeacher(tObj) : '';
    const staffInBlock = DEMO_TEACHERS.filter(
      (t) => t.active && t.role !== 'Müdür Yardımcısı' && blockOfTeacher(t) === blk
    ).length;
    const mode = staffInBlock === 2 ? 'ℹ️  İKİLİ DÖNERLİ DESEN (ardışık günü önler)' : '⛔ PAZARTESİ+CUMA';
    console.log(`  ${mode}: ${name} — ${k.split('|')[1]}`);
  }
});
console.log(`  Ardışık gün çifti: ${adjacent} | Pzt+Cuma deseni: ${monFri}`);

const report = ViolationEngine.analyze(plan, DEMO_TEACHERS, DEMO_AREAS, DEFAULT_RULES.hard, MEB_2026_HOLIDAYS);
console.log('\nUYGULAMA İHLAL RAPORU');
console.log(
  `  Uyumluluk: %${report.complianceScore} | kritik: ${report.criticalCount} | uyarı: ${report.warningCount} | bilgi: ${report.infoCount}`
);
report.violations
  .filter((v) => v.severity !== 'info')
  .forEach((v) => console.log(`  [${v.severity}] ${v.category} — ${v.detail}`));
console.log(
  `  Boş yuva: ${plan.assignments.filter((a) => !a.teacherId).length} | Müdür yrd. nöbeti: ${
    plan.assignments.filter((a) => DEMO_TEACHERS.find((t) => t.id === a.teacherId)?.role === 'Müdür Yardımcısı').length
  }`
);

// ---------------------------------------------------------------------------
// AYNI HAFTA AYNI ALAN — zorunlu tekrarlar
// ---------------------------------------------------------------------------
console.log('\nAYNI HAFTA AYNI ALAN (DÖNERLİ ROTASYON)');
let repeatCount = 0;
const byTW: Record<string, Record<string, number>> = {};
plan.assignments.forEach((a) => {
  if (!a.teacherId) return;
  const k = `${a.teacherId}|${weekKey(a.date)}`;
  byTW[k] = byTW[k] || {};
  byTW[k][a.areaId] = (byTW[k][a.areaId] || 0) + 1;
});
Object.entries(byTW).forEach(([k, byArea]) => {
  const name = DEMO_TEACHERS.find((t) => t.id === k.split('|')[0])?.name || '?';
  Object.entries(byArea).forEach(([areaId, c]) => {
    if (c < 2) return;
    repeatCount++;
    const areaName = DEMO_AREAS.find((x) => x.id === areaId)?.name || '?';
    console.log(`  ⚠️ AYNI ALANA ${c} KEZ: ${name} — ${areaName} (${k.split('|')[1]})`);
  });
});
console.log(`  Zorunlu tekrar sayısı: ${repeatCount}`);

console.log('\nDÖNERLİ ALAN ROTASYONU (kronolojik — ardışık nöbetler farklı alanda olmalı)');
let rotationBreaks = 0;
rows.forEach((r) => {
  if (r.block !== 'İlkokul') return;
  const seq = plan.assignments
    .filter((a) => a.teacherId === r.t.id)
    .sort((x, y) => x.date.localeCompare(y.date))
    .map((a) => DEMO_AREAS.find((x) => x.id === a.areaId)?.name || '?');
  let broken = false;
  for (let i = 1; i < seq.length; i++) {
    if (seq[i] === seq[i - 1]) broken = true;
  }
  if (broken) rotationBreaks++;
  const short = seq.map((s) => (s.includes('Bahçe') ? 'B' : s.includes('Kat') ? 'K' : '?')).join(' ');
  console.log(`  ${broken ? '❌' : '✅'} ${r.t.name.padEnd(24)} ${short}`);
});
console.log(`  Rotasyonu bozulan öğretmen: ${rotationBreaks} (0 olmalı)`);

// ---------------------------------------------------------------------------
// "AYNI HAFTA AYNI ALANA İKİNCİ NÖBET YASAK" KURALI MUTLAK OLSAYDI NE OLURDU?
// ---------------------------------------------------------------------------
console.log('\nKURAL ÇAKIŞMA ANALİZİ — "aynı hafta aynı alana ikinci nöbet yasak" MUTLAK olsaydı:');
const weeks = Array.from(new Set(plan.assignments.map((a) => weekKey(a.date)))).sort();
let totalUnfillable = 0;
weeks.forEach((wk) => {
  DEMO_AREAS.forEach((area) => {
    const areaDays = new Set(
      plan.assignments.filter((a) => a.areaId === area.id && weekKey(a.date) === wk).map((a) => a.date)
    ).size;
    if (areaDays === 0) return;
    const block = blockOfArea(area);
    const staff = DEMO_TEACHERS.filter(
      (t) => t.active && t.role !== 'Müdür Yardımcısı' && blockOfTeacher(t) === block
    ).length;
    const fillable = Math.min(areaDays, staff);
    const empty = areaDays - fillable;
    if (empty > 0) {
      totalUnfillable += empty;
      console.log(
        `  ${wk}: ${area.name} (${block}) → ${areaDays} nöbet günü, ${staff} öğretmen → en fazla ${fillable} doldurulabilir, ${empty} yuva BOŞ KALIR`
      );
    }
  });
});
console.log(`  TOPLAM: ${totalUnfillable} yuva "Atanmadı" olurdu (kabul edilemez).`);
console.log('================================================================================');
