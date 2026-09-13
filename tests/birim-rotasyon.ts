/**
 * BİRİM İÇİ DÖNERLİ ROTASYON DOĞRULAMASI
 * --------------------------------------
 * İlkokul / Okul Öncesi / Özel Eğitim birimlerinin HER BİRİ kendi içinde dönerli
 * çalışıyor mu? Ardışık gün var mı? Birimler birbirine karışıyor mu?
 */
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { getWeekNumber, getDayNameTR } from '../src/lib/utils';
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
const DAYS_TR = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const dayNameOf = (n: number) => DAYS_TR[n] || '?';
const short = (name: string) => {
  const parts = name.split(' ');
  const first = parts[0];
  const last = parts[parts.length - 1];
  return `${first} ${last.slice(0, 3)}.`;
};

const start = '2026-09-14';
const end = '2026-10-30';

const plan = AssignmentOptimizer.generatePlan(
  { title: 'Eylül-Ekim 2026', startDate: start, endDate: end, includeWeekends: false },
  DEMO_TEACHERS,
  DEMO_AREAS,
  MEB_2026_HOLIDAYS,
  DEFAULT_RULES
);

const weeks = Array.from(new Set(plan.assignments.map((a) => weekKey(a.date)))).sort();
const dates = Array.from(new Set(plan.assignments.map((a) => a.date))).sort();

console.log('================================================================================');
console.log(` BİRİM İÇİ DÖNERLİ ROTASYON  (${start} → ${end})`);
console.log('================================================================================');

let totalAdjacent = 0;
let totalCrossUnit = 0;
let totalEmpty = 0;

['İlkokul', 'Okul Öncesi', 'Özel Eğitim'].forEach((block) => {
  const blockAreas = DEMO_AREAS.filter((a) => blockOfArea(a) === block);
  const blockTeachers = DEMO_TEACHERS.filter((t) => t.active && blockOfTeacher(t) === block);

  console.log(`\n████ ${block.toUpperCase()} — ${blockTeachers.length} öğretmen, ${blockAreas.length} alan`);
  console.log(`     Öğretmenler: ${blockTeachers.map((t) => short(t.name)).join(', ')}`);
  console.log(`     Alanlar: ${blockAreas.map((a) => a.name).join(' | ')}`);

  // Haftalık ızgara
  weeks.forEach((wk) => {
    const weekDates = dates.filter((d) => weekKey(d) === wk);
    console.log(`\n  ── ${wk} ──`);
    weekDates.forEach((d) => {
      const cells = blockAreas.map((area) => {
        const a = plan.assignments.find((x) => x.date === d && x.areaId === area.id);
        const t = a?.teacherId ? DEMO_TEACHERS.find((x) => x.id === a.teacherId) : null;
        if (a && !a.teacherId) totalEmpty++;
        if (t && blockOfTeacher(t) !== block) totalCrossUnit++;
        return `${area.name}: ${t ? short(t.name) : '— BOŞ —'}`;
      });
      console.log(`     ${getDayNameTR(d).padEnd(10)} ${cells.join('   |   ')}`);
    });

    // O hafta bu birimde ardışık gün var mı?
    const weekAdjacent: string[] = [];
    blockTeachers.forEach((t) => {
      const days = plan.assignments
        .filter((a) => a.teacherId === t.id && weekDates.includes(a.date))
        .map((a) => a.dayOfWeek)
        .sort((x, y) => x - y);
      for (let i = 1; i < days.length; i++) {
        if (days[i] - days[i - 1] <= 1) {
          weekAdjacent.push(`${short(t.name)} (${dayNameOf(days[i - 1])}→${dayNameOf(days[i])})`);
        }
      }
    });
    totalAdjacent += weekAdjacent.length;
    console.log(
      `     → ardışık gün: ${weekAdjacent.length === 0 ? '✅ 0' : `❌ ${weekAdjacent.join(', ')}`}`
    );
  });

  // Öğretmen bazlı özet
  console.log(`\n  📊 ÖĞRETMEN ÖZETİ (${block})`);
  blockTeachers.forEach((t) => {
    const duties = plan.assignments
      .filter((a) => a.teacherId === t.id)
      .sort((x, y) => x.date.localeCompare(y.date));
    const areaSeq = duties.map((a) => (a.areaName.includes('Bahçe') ? 'B' : blockAreas.length > 1 ? 'K' : 'A')).join(' ');
    const dayNames = duties.map((a) => dayNameOf(a.dayOfWeek).slice(0, 3)).join(' ');
    let adj = 0;
    for (let i = 1; i < duties.length; i++) {
      const diff = Math.round(
        (new Date(duties[i].date + 'T00:00:00').getTime() -
          new Date(duties[i - 1].date + 'T00:00:00').getTime()) /
          86400000
      );
      if (diff <= 1) adj++;
    }
    console.log(
      `     ${adj === 0 ? '✅' : '❌'} ${t.name.padEnd(24)} toplam:${String(duties.length).padEnd(3)} alan:[${areaSeq}] günler:[${dayNames}] ardışık:${adj}`
    );
  });
});

console.log('\n================================================================');
console.log(' TOPLAM');
console.log('================================================================');
console.log(`  Ardışık gün (3 birim toplamı): ${totalAdjacent} (0 olmalı)`);
console.log(`  Birim dışı atama: ${totalCrossUnit} (0 olmalı)`);
console.log(`  Boş yuva: ${totalEmpty} (0 olmalı)`);
console.log(`  Kart: ${plan.assignments.length}`);
console.log('================================================================');

process.exit(totalAdjacent === 0 && totalCrossUnit === 0 && totalEmpty === 0 ? 0 : 1);
