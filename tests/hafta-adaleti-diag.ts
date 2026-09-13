// KESİN KURAL TESTİ: Kısa hafta (29 Ekim) dahil — her hafta herkese 1 nöbet,
// kimseye çift nöbet yazılmadan.
// Kullanıcının tablosu: Ekim 2026, İlkokul 8 kişi. 4. hafta 4 iş günü × 2 alan = 8 yuva,
// 8 öğretmen → herkese TAM 1 nöbet olmalı. (Önceden Çiğdem 2, Tülay 0 idi.)
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { getWeekNumber, teacherBlock } from '../src/lib/utils';
import { Teacher } from '../src/types';

const RANGE = { startDate: '2026-10-05', endDate: '2026-10-30' };

const weekKey = (d: string) => {
  const dt = new Date(d + 'T00:00:00');
  return `${dt.getFullYear()}-${String(getWeekNumber(dt)).padStart(2, '0')}`;
};

// Kullanıcının kadrosu: İlkokul 8 (Gül ayrıldı)
const teachers: Teacher[] = DEMO_TEACHERS.filter((t) => t.id !== '1769939609376.898');

const plan = AssignmentOptimizer.generatePlan(
  { title: 'ekim', ...RANGE, includeWeekends: false },
  teachers,
  DEMO_AREAS,
  MEB_2026_HOLIDAYS,
  DEFAULT_RULES
);

console.log('=== EKİM 2026 HAFTALIK ADALET TESTİ (İlkokul 8 kişi) ===');
console.log(`Yuva: ${plan.assignments.length} | Boş: ${plan.assignments.filter((a) => !a.teacherId).length}\n`);

const weeks = Array.from(new Set(plan.assignments.map((a) => weekKey(a.date)))).sort();
let problems = 0;

weeks.forEach((wk) => {
  const inWeek = plan.assignments.filter((a) => weekKey(a.date) === wk);
  const days = Array.from(new Set(inWeek.map((a) => a.date))).sort();
  const counts: Record<string, number> = {};
  inWeek.forEach((a) => {
    if (a.teacherId) counts[a.teacherId] = (counts[a.teacherId] || 0) + 1;
  });

  console.log(`──── ${wk} | iş günü: ${days.length} (${days.map((d) => d.slice(8) + '.' + d.slice(5, 7)).join(', ')}) | yuva: ${inWeek.length} ────`);

  ['İlkokul', 'Okul Öncesi', 'Özel Eğitim'].forEach((b) => {
    const staff = teachers.filter(
      (t) => t.active && t.role !== 'Müdür Yardımcısı' && teacherBlock(t) === b
    );
    const slots = inWeek.filter((a) => {
      const t = teachers.find((x) => x.id === a.teacherId);
      return t ? teacherBlock(t) === b : false;
    }).length;

    const entries = staff
      .map((t) => ({ name: t.name, n: counts[t.id] || 0 }))
      .sort((x, y) => y.n - x.n || x.name.localeCompare(y.name, 'tr'));

    const zeros = entries.filter((e) => e.n === 0);
    const multi = entries.filter((e) => e.n >= 2);
    // KURAL: biri 2+ alırken başkası 0 ise İHLAL (kaçınılmaz değilse)
    const violation = zeros.length > 0 && multi.length > 0;
    // Yuva kadroya eşit/fazlaysa herkes 1+ almalı
    const coverageFault = slots >= staff.length && zeros.length > 0;
    if (violation || coverageFault) problems += 1;

    const flag = violation || coverageFault ? '❌' : '✅';
    if (zeros.length || multi.length) {
      console.log(
        `   ${flag} ${b.padEnd(12)} kadro=${staff.length} yuva=${slots} | ${entries
          .map((e) => `${e.name.split(' ')[0]}(${e.n})`)
          .join(', ')}`
      );
    } else {
      console.log(`   ${flag} ${b.padEnd(12)} kadro=${staff.length} yuva=${slots} | herkes 1 nöbet`);
    }
  });
});

console.log(
  problems === 0
    ? '\n✅ SORUN YOK: Hiçbir hafta/birimde "biri çift, biri boş" veya "yuva yeterken nöbetsiz" durumu yok.'
    : `\n>>> ❌ ${problems} SORUNLU hafta/birim var.`
);
