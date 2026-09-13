/**
 * NÖBET YERİ (ALAN) ROTASYONU TEŞHİSİ
 * -----------------------------------
 * KESİN KURAL: Bir öğretmen üst üste aynı nöbet alanında görev alamaz.
 * Nöbet yerleri dönüşümlü olmalıdır (Bahçe → Kat → Bahçe → Kat ...).
 *
 * Bu betik, üretilen planı öğretmen öğretmen dolaşır ve ARDIŞIK iki nöbetinde
 * aynı alanı (veya aynı alan türünü) tekrar alan öğretmenleri listeler.
 */
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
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
const short = (name: string) => {
  const parts = name.split(' ');
  return `${parts[0]} ${parts[parts.length - 1].slice(0, 3)}.`;
};

const start = process.argv[2] || '2026-09-14';
const end = process.argv[3] || '2026-10-30';
const NOGUL = process.argv.includes('nogul');

/** İlkokul 8 kişilik senaryo: branş öğretmeni (7. sıra) kimliğe göre çıkarılır. */
const BRANS_TEACHER_ID = '1769939609376.898';
const roster = NOGUL
  ? DEMO_TEACHERS.filter((t) => t.id !== BRANS_TEACHER_ID)
  : DEMO_TEACHERS;

const plan = AssignmentOptimizer.generatePlan(
  { title: 'Alan Rotasyon Testi', startDate: start, endDate: end, includeWeekends: false },
  roster,
  DEMO_AREAS,
  MEB_2026_HOLIDAYS,
  DEFAULT_RULES
);

const areaMap = new Map(DEMO_AREAS.map((a) => [a.id, a]));
const areaTypeOf = (areaId: string, areaName: string) =>
  areaMap.get(areaId)?.areaType ||
  (areaName.toLowerCase().includes('bahçe') ? 'bahce' : 'kat');

console.log('================================================================================');
console.log(` NÖBET YERİ (ALAN) ROTASYONU — A-B-A-B  (${start} → ${end})`);
console.log('================================================================================');

let totalRepeatArea = 0;
let totalRepeatType = 0;
let checkedTeachers = 0;

const multiAreaBlocks = new Set<string>();
['İlkokul'].forEach((b) => {
  const cnt = DEMO_AREAS.filter((a) => blockOfArea(a) === b).length;
  if (cnt >= 2) multiAreaBlocks.add(b);
});

const teachers = roster.filter(
  (t) => t.active && multiAreaBlocks.has(blockOfTeacher(t))
);

teachers.forEach((t) => {
  const mine = plan.assignments
    .filter((a) => a.teacherId === t.id)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (mine.length === 0) return;
  checkedTeachers += 1;

  const seq = mine.map((a) => {
    const w = weekKey(a.date);
    const wk = Number(w.split('-')[1]);
    return {
      date: a.date,
      areaId: a.areaId,
      areaName: areaName(a.areaId, a.areaName),
      type: areaTypeOf(a.areaId, a.areaName),
      week: wk,
      double: mine.filter((x) => weekKey(x.date) === w).length > 1,
    };
  });

  const badArea: number[] = [];
  const badType: number[] = [];
  for (let i = 1; i < seq.length; i += 1) {
    if (seq[i].areaId === seq[i - 1].areaId) badArea.push(i);
    if (seq[i].type === seq[i - 1].type) badType.push(i);
  }
  totalRepeatArea += badArea.length;
  totalRepeatType += badType.length;

  const flag = badArea.length === 0 ? '✅' : '❌';
  console.log(
    `\n${flag} ${short(t.name).padEnd(18)} nöbet:${String(seq.length).padStart(2)}  ` +
      `üst üste aynı ALAN: ${badArea.length}  aynı TÜR: ${badType.length}`
  );
  console.log(
    '   ' +
      seq
        .map(
          (s, i) =>
            `${s.date.slice(5)}/${s.areaName.slice(0, 6)}${badArea.includes(i) ? '❗' : ''}`
        )
        .join(' → ')
  );
  if (badArea.length > 0) {
    badArea.forEach((idx) => {
      const cur = mine[idx];
      const prev = mine[idx - 1];
      console.log(`   ❗ ${cur.date} ← ${cur.areaName}`);
      console.log(`      önceki: ${prev.date} ${prev.areaName}`);
      console.log(`      isLocked=${cur.isLocked} manuallyCleared=${!!cur.manuallyCleared} manualDouble=${!!cur.manualDoubleDuty} conflict=${cur.conflictLevel}`);
      console.log(`      açıklama: ${cur.explanation || '-'}`);
    });
  }
});

function areaName(areaId: string, fallback: string): string {
  return areaMap.get(areaId)?.name || fallback;
}

console.log('\n================================================================');
console.log(' ÖZET');
console.log('================================================================');
console.log(`  İncelenen öğretmen          : ${checkedTeachers}`);
console.log(`  Üst üste AYNI ALAN toplamı  : ${totalRepeatArea}  (0 olmalı)`);
console.log(`  Üst üste AYNI TÜR toplamı   : ${totalRepeatType}  (0 olmalı)`);
console.log('================================================================');
