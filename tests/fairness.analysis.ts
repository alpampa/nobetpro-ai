/**
 * NöbetAsistan - Adalet ve Haftalık Kapsama Analizi (SALT OKUNUR)
 * -----------------------------------------------------------------
 * Bu dosya YALNIZCA ölçüm/rapor amaçlıdır. src/ altındaki hiçbir dosya değiştirilmez.
 * esbuild ile bundle edilip node ile çalıştırılır:
 *   npx esbuild tests/fairness.analysis.ts --bundle --platform=node --format=cjs \
 *     --outfile=tests/fairness.analysis.cjs --log-level=error && node tests/fairness.analysis.cjs
 */

import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { getWeekNumber, getDayNameTR, toLocalDateISO } from '../src/lib/utils';
import { hasFullWeekExemption } from '../src/lib/exemption';
import type { DutyPlan, Teacher } from '../src/types';

// ------------------------------- yardımcılar -------------------------------
const DAY_ORDER = [1, 2, 3, 4, 5];
const DAY_NAME: Record<number, string> = {
  1: 'Pazartesi',
  2: 'Salı',
  3: 'Çarşamba',
  4: 'Perşembe',
  5: 'Cuma',
};

function parse(iso: string): Date {
  return new Date(iso + 'T00:00:00');
}
function mondayOf(iso: string): string {
  const d = parse(iso);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return toLocalDateISO(d);
}
function mean(a: number[]): number {
  return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
}
function std(a: number[]): number {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length);
}
function spread(a: number[]): number {
  return a.length ? Math.max(...a) - Math.min(...a) : 0;
}
function round(n: number, d = 2): number {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}
function trunc(s: string, n = 18): string {
  return s.length > n ? s.slice(0, n) + '…' : s;
}
function pad(s: string, n: number): string {
  return s.length >= n ? s : s + ' '.repeat(n - s.length);
}
function padL(s: string, n: number): string {
  return s.length >= n ? s : ' '.repeat(n - s.length) + s;
}
function pf(n: number, n2 = 2): string {
  return n.toFixed(n2);
}
function line(ch = '-', n = 92): string {
  return ch.repeat(n);
}

const ELIGIBLE: Teacher[] = DEMO_TEACHERS.filter(
  (t) => t.active && !hasFullWeekExemption(t).exempt
);
const START_PAST: Record<string, number> = {};
ELIGIBLE.forEach((t) => (START_PAST[t.id] = t.totalPastDuties || 0));

function generate(start: string, end: string): DutyPlan {
  return AssignmentOptimizer.generatePlan(
    { title: `${start}__${end}`, startDate: start, endDate: end, includeWeekends: false },
    DEMO_TEACHERS,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );
}

// ------------------------------- metrik modeli -------------------------------
interface Metrics {
  label: string;
  plan: DutyPlan;
  weeks: string[];
  weekAssigned: Record<string, Set<string>>;
  weekMissing: Record<string, string[]>;
  duties: Record<string, number>;
  difficulty: Record<string, number>;
  dayCounts: Record<string, number[]>;
  friday: Record<string, number>;
  doubleWeeks: { id: string; name: string; week: string; days: number[] }[];
  pairCounts: Record<string, number>;
  extraByDay: Record<number, number>;
  secondByDay: Record<number, number>;
  sameAreaConsecutive: Record<string, number>;
  distinctArea: Record<string, number>;
  areaLoad: Record<string, number>;
  hardByTeacher: Record<string, number>;
  hardByArea: Record<string, number>;
  total: number;
  filled: number;
  empty: number;
  emptyByWeek: Record<string, number>;
  filledByWeek: Record<string, number>;
}

function computeMetrics(label: string, plan: DutyPlan): Metrics {
  const weeks = Array.from(new Set(plan.assignments.map((a) => mondayOf(a.date)))).sort();
  const weekAssigned: Record<string, Set<string>> = {};
  const weekMissing: Record<string, string[]> = {};
  weeks.forEach((w) => (weekAssigned[w] = new Set()));

  const duties: Record<string, number> = {};
  const difficulty: Record<string, number> = {};
  const dayCounts: Record<string, number[]> = {};
  const friday: Record<string, number> = {};
  const sameAreaConsecutive: Record<string, number> = {};
  const distinctArea: Record<string, number> = {};
  const hardByTeacher: Record<string, number> = {};
  const areaLoad: Record<string, number> = {};
  const hardByArea: Record<string, number> = {};
  const emptyByWeek: Record<string, number> = {};
  const filledByWeek: Record<string, number> = {};
  const extras: Record<number, number> = {};
  const seconds: Record<number, number> = {};
  const pairCounts: Record<string, number> = {};

  ELIGIBLE.forEach((t) => {
    duties[t.id] = 0;
    difficulty[t.id] = 0;
    dayCounts[t.id] = [0, 0, 0, 0, 0];
    friday[t.id] = 0;
    sameAreaConsecutive[t.id] = 0;
    distinctArea[t.id] = 0;
    hardByTeacher[t.id] = 0;
  });
  weeks.forEach((w) => {
    emptyByWeek[w] = 0;
    filledByWeek[w] = 0;
  });

  // öğretmen bazlı kronolojik atama listesi (alan rotasyonu için)
  const byTeacher: Record<string, { date: string; areaId: string; difficulty: number }[]> = {};
  const perWeekDuties: Record<string, Record<string, number[]>> = {}; // week -> teacherId -> [days]
  weeks.forEach((w) => (perWeekDuties[w] = {}));

  plan.assignments.forEach((a) => {
    const w = mondayOf(a.date);
    if (!a.teacherId) {
      emptyByWeek[w] = (emptyByWeek[w] || 0) + 1;
      return;
    }
    filledByWeek[w] = (filledByWeek[w] || 0) + 1;
    weekAssigned[w]?.add(a.teacherId);

    duties[a.teacherId] = (duties[a.teacherId] || 0) + 1;
    difficulty[a.teacherId] = (difficulty[a.teacherId] || 0) + (a.areaDifficulty || 1);
    const di = a.dayOfWeek - 1;
    if (di >= 0 && di < 5) dayCounts[a.teacherId][di] += 1;
    if (a.dayOfWeek === 5) friday[a.teacherId] = (friday[a.teacherId] || 0) + 1;
    if ((a.areaDifficulty || 1) >= 4) {
      hardByTeacher[a.teacherId] = (hardByTeacher[a.teacherId] || 0) + 1;
      hardByArea[a.areaId] = (hardByArea[a.areaId] || 0) + 1;
    }
    areaLoad[a.areaId] = (areaLoad[a.areaId] || 0) + 1;

    (byTeacher[a.teacherId] ||= []).push({
      date: a.date,
      areaId: a.areaId,
      difficulty: a.areaDifficulty || 1,
    });
    (perWeekDuties[w][a.teacherId] ||= []).push(a.dayOfWeek);
  });

  // haftalık kapsama eksikleri
  weeks.forEach((w) => {
    weekMissing[w] = ELIGIBLE.filter((t) => !weekAssigned[w].has(t.id)).map((t) => t.id);
  });

  // alan rotasyonu
  Object.entries(byTeacher).forEach(([id, list]) => {
    list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const set = new Set(list.map((x) => x.areaId));
    distinctArea[id] = set.size;
    for (let i = 1; i < list.length; i++) {
      if (list[i].areaId === list[i - 1].areaId) sameAreaConsecutive[id] += 1;
    }
  });

  // çift nöbet (aynı haftada 2+)
  const doubleWeeks: Metrics['doubleWeeks'] = [];
  Object.entries(perWeekDuties).forEach(([w, map]) => {
    Object.entries(map).forEach(([id, days]) => {
      if (days.length >= 2) {
        const t = ELIGIBLE.find((x) => x.id === id);
        doubleWeeks.push({ id, name: t?.name || id, week: w, days: [...days].sort((a, b) => a - b) });
        const sorted = [...days].sort((a, b) => a - b);
        for (let i = 1; i < sorted.length; i++) {
          extras[sorted[i]] = (extras[sorted[i]] || 0) + 1;
        }
        if (sorted.length >= 2) seconds[sorted[1]] = (seconds[sorted[1]] || 0) + 1;
        for (let i = 0; i < sorted.length; i++) {
          for (let j = i + 1; j < sorted.length; j++) {
            const key = `${sorted[i]}-${sorted[j]}`;
            pairCounts[key] = (pairCounts[key] || 0) + 1;
          }
        }
      }
    });
  });

  const total = plan.assignments.length;
  const filled = plan.assignments.filter((a) => !!a.teacherId).length;

  return {
    label,
    plan,
    weeks,
    weekAssigned,
    weekMissing,
    duties,
    difficulty,
    dayCounts,
    friday,
    doubleWeeks,
    pairCounts,
    extraByDay: extras,
    secondByDay: seconds,
    sameAreaConsecutive,
    distinctArea,
    areaLoad,
    hardByTeacher,
    hardByArea,
    total,
    filled,
    empty: total - filled,
    emptyByWeek,
    filledByWeek,
  };
}

// ------------------------------- yazdırma -------------------------------
function printCoverage(m: Metrics) {
  console.log(`\n### (a) HAFTALIK KAPSAMA — ${m.label}   [uygun öğretmen: ${ELIGIBLE.length}]`);
  console.log(pad('Hafta (Pzt)', 14) + padL('Dolu', 6) + padL('Eksik', 6) + '  Nöbeti olmayan öğretmenler');
  m.weeks.forEach((w) => {
    const missing = m.weekMissing[w];
    const names = missing.map((id) => ELIGIBLE.find((t) => t.id === id)?.name || id);
    console.log(
      pad(`${w} (h${getWeekNumber(parse(w))})`, 14) +
        padL(String(m.weekAssigned[w].size), 6) +
        padL(String(missing.length), 6) +
        '  ' +
        (names.length ? names.join(', ') : '— (hedef sağlandı)')
    );
  });
}

function printTeacherTable(m: Metrics) {
  console.log(`\n### (b/c/d/f) ÖĞRETMEN BAZLI ADALET — ${m.label}`);
  console.log(
    pad('Öğretmen', 22) +
      padL('Nöbet', 6) +
      padL('Başlangıç', 10) +
      padL('Bitiş', 6) +
      padL('Zorluk', 7) +
      padL('Pzt', 4) +
      padL('Sal', 4) +
      padL('Çrş', 4) +
      padL('Per', 4) +
      padL('Cum', 4) +
      padL('Alan', 5) +
      padL('AArd', 5) +
      padL('Zor≥4', 6)
  );
  console.log(line('-', 108));
  ELIGIBLE.forEach((t) => {
    const d = m.duties[t.id] || 0;
    const start = START_PAST[t.id] || 0;
    const dc = m.dayCounts[t.id];
    console.log(
      pad(trunc(t.name, 21), 22) +
        padL(String(d), 6) +
        padL(String(start), 10) +
        padL(String(start + d), 6) +
        padL(pf(m.difficulty[t.id] || 0, 0), 7) +
        padL(String(dc[0]), 4) +
        padL(String(dc[1]), 4) +
        padL(String(dc[2]), 4) +
        padL(String(dc[3]), 4) +
        padL(String(dc[4]), 4) +
        padL(String(m.distinctArea[t.id] || 0), 5) +
        padL(String(m.sameAreaConsecutive[t.id] || 0), 5) +
        padL(String(m.hardByTeacher[t.id] || 0), 6)
    );
  });

  const vals = ELIGIBLE.map((t) => m.duties[t.id] || 0);
  const diffs = ELIGIBLE.map((t) => m.difficulty[t.id] || 0);
  const fr = ELIGIBLE.map((t) => m.friday[t.id] || 0);
  console.log(line('-', 108));
  console.log(
    `Nöbet: min=${Math.min(...vals)} max=${Math.max(...vals)} ort=${pf(mean(vals))} std=${pf(
      std(vals)
    )} fark=${spread(vals)} | Zorluk: min=${Math.min(...diffs)} max=${Math.max(
      ...diffs
    )} ort=${pf(mean(diffs))} std=${pf(std(diffs))} | Cuma: min=${Math.min(...fr)} max=${Math.max(
      ...fr
    )} std=${pf(std(fr))}`
  );

  const sameDay = ELIGIBLE.filter((t) => {
    const d = m.duties[t.id] || 0;
    if (d < 2) return false;
    return Math.max(...m.dayCounts[t.id]) / d >= 0.5;
  });
  console.log(
    `Tek güne yığılma (bir günün payı >= %50): ${
      sameDay.length ? sameDay.map((t) => `${t.name}(${m.dayCounts[t.id].findIndex((x) => x === Math.max(...m.dayCounts[t.id])) + 1}.gün)`) .join(', ') : 'yok'
    }`
  );

  const topFri = [...ELIGIBLE].sort((a, b) => (m.friday[b.id] || 0) - (m.friday[a.id] || 0)).slice(0, 5);
  console.log('En çok Cuma tutan ilk 5: ' + topFri.map((t) => `${t.name}=${m.friday[t.id] || 0}`).join(', '));
}

function printDifficultyAreas(m: Metrics) {
  console.log(`\n### (c) ZOR ALAN DAĞILIMI (difficultyWeight>=4) — ${m.label}`);
  const hardAreas = DEMO_AREAS.filter((a) => (a.difficultyWeight || 1) >= 4);
  console.log(
    'Alanlar: ' + hardAreas.map((a) => `${a.name}(w${a.difficultyWeight})=${m.hardByArea[a.id] || 0}`).join(' | ')
  );
  const top = [...ELIGIBLE]
    .sort((a, b) => (m.hardByTeacher[b.id] || 0) - (m.hardByTeacher[a.id] || 0))
    .slice(0, 5);
  console.log('Zor alanı en çok alan 5: ' + top.map((t) => `${t.name}=${m.hardByTeacher[t.id] || 0}`).join(', '));
}

function printDoubleDuty(m: Metrics) {
  console.log(`\n### (e) ÇİFT NÖBET ANALİZİ — ${m.label}`);
  console.log(`Aynı haftada 2+ nöbet alan (öğretmen-hafta) sayısı: ${m.doubleWeeks.length}`);
  m.doubleWeeks.slice(0, 20).forEach((d) => {
    const t = ELIGIBLE.find((x) => x.id === d.id);
    const special = t && (t.fixedBlock === 'Okul Öncesi' || t.fixedBlock === 'Özel Eğitim');
    console.log(
      `  ${pad(trunc(d.name, 21), 22)} ${d.week} → ${d.days.map((x) => DAY_NAME[x]).join(' + ')}${
        special ? '   [ÖZEL BLOK: gün kuralları atlanıyor]' : ''
      }`
    );
  });
  if (m.doubleWeeks.length > 20) console.log(`  ... (+${m.doubleWeeks.length - 20} kayıt)`);

  const pairNames: Record<string, string> = {};
  const pairs = Object.entries(m.pairCounts).sort((a, b) => b[1] - a[1]);
  pairs.forEach(([k]) => {
    const [a, b] = k.split('-').map(Number);
    pairNames[k] = `${DAY_NAME[a]}-${DAY_NAME[b]}`;
  });
  console.log('Gün çiftleri: ' + (pairs.length ? pairs.map(([k, v]) => `${pairNames[k]}=${v}`).join(', ') : 'yok'));

  const cnt = (pred: (a: number, b: number) => boolean) =>
    Object.entries(m.pairCounts)
      .filter(([k]) => {
        const [a, b] = k.split('-').map(Number);
        return pred(a, b);
      })
      .reduce((s, [, v]) => s + v, 0);

  console.log(
    `Pzt+Cuma=${cnt((a, b) => a === 1 && b === 5)} (0 olmalı) | Ardışık gün=${
    cnt((a, b) => b - a === 1)} (0 olmalı) | Fark=2: ${cnt((a, b) => b - a === 2)} | Fark>=3: ${cnt((a, b) => b - a >= 3)}`
  );
  const ex = DAY_ORDER.map((d) => `${DAY_NAME[d]}=${m.extraByDay[d] || 0}`).join(', ');
  const se = DAY_ORDER.map((d) => `${DAY_NAME[d]}=${m.secondByDay[d] || 0}`).join(', ');
  const exTotal = DAY_ORDER.reduce((s, d) => s + (m.extraByDay[d] || 0), 0);
  const fridayShare = exTotal ? ((m.extraByDay[5] || 0) / exTotal) * 100 : 0;
  console.log(`İkinci/ek nöbet gün dağılımı (ilk nöbet dışı): ${ex}`);
  console.log(`2. nöbet (kronolojik 2. gün) dağılımı: ${se}`);
  console.log(`Ek nöbetlerin Cuma payı: %${pf(fridayShare, 1)} (beş gün eşit dağılsa beklenen ~%20)`);
}

function printAreaRotation(m: Metrics) {
  console.log(`\n### (f) ALAN ROTASYONU & YÜK — ${m.label}`);
  const distinct = ELIGIBLE.map((t) => m.distinctArea[t.id] || 0);
  const consec = ELIGIBLE.filter((t) => (m.sameAreaConsecutive[t.id] || 0) > 0);
  console.log(`Farklı alan sayısı: min=${Math.min(...distinct)} max=${Math.max(...distinct)} ort=${pf(mean(distinct))}`);
  console.log(
    `Üst üste aynı alan toplamı=${ELIGIBLE.reduce((s, t) => s + (m.sameAreaConsecutive[t.id] || 0), 0)} | Etkilenen öğretmen=${
      consec.length ? consec.map((t) => `${t.name}(${m.sameAreaConsecutive[t.id]})`).join(', ') : 'yok'}`
  );
  const loads = Object.entries(m.areaLoad)
    .map(([id, v]) => `${DEMO_AREAS.find((a) => a.id === id)?.name || id}=${v}`)
    .join(' | ');
  console.log('Alan yükü: ' + loads);
}

function printEmpty(m: Metrics) {
  console.log(`\n### (g) BOŞ GÖREV — ${m.label}`);
  console.log(
    `Toplam yuva=${m.total} dolu=${m.filled} boş=${m.empty} (boş oranı %${pf(
      m.total ? (m.empty / m.total) * 100 : 0,
      1
    )})`
  );
  console.log(
    'Haftalara göre boş: ' + m.weeks.map((w) => `${w}=${m.emptyByWeek[w] || 0}`).join(', ')
  );
}

function printRepeatability(label: string, a: Metrics, b: Metrics) {
  console.log(`\n### (h) TEKRARLANABİLİRLİK — ${label}`);
  const ids = ELIGIBLE.map((t) => t.id);
  const diffs = ids.filter((id) => (a.duties[id] || 0) !== (b.duties[id] || 0));
  const maxDiff = Math.max(...ids.map((id) => Math.abs((a.duties[id] || 0) - (b.duties[id] || 0))));
  const coverDiffWeeks = a.weeks.filter((w) => {
    const av = [...(a.weekMissing[w] || [])].sort().join(',');
    const bv = [...(b.weekMissing[w] || [])].sort().join(',');
    return av !== bv;
  });
  console.log(
    `Üretim#1: dolu=${a.filled} boş=${a.empty} | Üretim#2: dolu=${b.filled} boş=${b.empty}`
  );
  console.log(
    `Nöbet sayısı farklılaşan öğretmen=${diffs.length}/${ids.length} (maks sapma=${maxDiff}) | Kapsama farklı hafta=${
      coverDiffWeeks.length
    } | Boş görev farkı=${Math.abs(a.empty - b.empty)}`
  );
  console.log(
    diffs.length || coverDiffWeeks.length || a.empty !== b.empty
      ? 'SONUÇ: Üretimler arasında fark VAR → zaman bütçesi/greedy fallback rastgeleliği adaleti etkiliyor.'
      : 'SONUÇ: Üretimler birebir aynı → mevcut girdide tekrarlanabilirlik sağlanıyor.'
  );
}

// ------------------------------- ana akış -------------------------------
console.log('='.repeat(108));
console.log(' NöbetAsistan — ADALET & HAFTALIK KAPSAMA ANALİZ RAPORU');
console.log(` Node ${process.version} | Uygun öğretmen ${ELIGIBLE.length}/${DEMO_TEACHERS.length} | Alan ${DEMO_AREAS.length} | Tatil kaydı ${MEB_2026_HOLIDAYS.length} | Örnek gün: 2026-10-05 = ${getDayNameTR('2026-10-05')}`);
console.log('='.repeat(108));

const SCEN = [
  { name: 'S1: 2026-10-05..2026-10-30 (Ekim, 4 hafta)', start: '2026-10-05', end: '2026-10-30' },
  { name: 'S2: 2026-11-02..2026-11-27 (Kasım, ara tatil dahil)', start: '2026-11-02', end: '2026-11-27' },
];

const all: Metrics[] = [];
const runs: Record<string, [Metrics, Metrics]> = {};
const RUN_TIMES: { name: string; t1: number; t2: number }[] = [];

SCEN.forEach((s, idx) => {
  console.log(`\n${'#'.repeat(3)} SENARYO ${idx + 1}: ${s.name}`);
  let t0 = Date.now();
  const p1 = generate(s.start, s.end);
  const t1 = Date.now();
  const p2 = generate(s.start, s.end);
  const t2 = Date.now();
  console.log(`Üretim süreleri: #1=${t1 - t0}ms, #2=${t2 - t1}ms (solver deneme bütçesi 4 x 2500ms = 10000ms; süre ~10sn ise backtracking zaman aşımına uğrayıp greedy fallback devreye giriyor)`);
  RUN_TIMES.push({ name: s.name, t1: t1 - t0, t2: t2 - t1 });
  const m1 = computeMetrics(`${s.name} [Üretim #1]`, p1);
  const m2 = computeMetrics(`${s.name} [Üretim #2]`, p2);
  runs[s.name] = [m1, m2];
  all.push(m1);

  printCoverage(m1);
  printTeacherTable(m1);
  printDifficultyAreas(m1);
  printDoubleDuty(m1);
  printAreaRotation(m1);
  printEmpty(m1);
  printRepeatability(s.name, m1, m2);
});

// ------------------------------- ÖZET & KARAR -------------------------------
function collectProblems(m: Metrics): { metric: string; value: string; cause: string; weight: number }[] {
  const p: { metric: string; value: string; cause: string; weight: number }[] = [];
  const missingWeeks = m.weeks.filter((w) => (m.weekMissing[w] || []).length > 0);
  if (missingWeeks.length) {
    p.push({
      metric: 'Haftalık kapsama (nöbeti olmayan öğretmen)',
      value: `${missingWeeks.length} haftada eksik`,
      cause: 'ConstraintSolver.solve Tier-1 sıralaması + haftalık limit',
      weight: 10,
    });
  }
  const pztCum = ['1-5'].reduce((s, k) => s + (m.pairCounts[k] || 0), 0);
  const consec = Object.entries(m.pairCounts)
    .filter(([k]) => {
      const [a, b] = k.split('-').map(Number);
      return b - a === 1;
    })
    .reduce((s, [, v]) => s + v, 0);
  if (pztCum > 0)
    p.push({
      metric: 'Pzt+Cuma çift nöbet',
      value: `${pztCum} adet`,
      cause: 'isSpecialBlock (satır 288) gün kurallarını atlıyor',
      weight: 10,
    });
  if (consec > 0)
    p.push({
      metric: 'Ardışık gün çift nöbet',
      value: `${consec} adet`,
      cause: 'isSpecialBlock (satır 288) minDaysBetweenDuties kontrolünü atlıyor',
      weight: 9,
    });
  const emptyPct = m.total ? (m.empty / m.total) * 100 : 0;
  if (emptyPct > 10)
    p.push({
      metric: 'Boş görev oranı',
      value: `%${pf(emptyPct, 1)} (${m.empty}/${m.total})`,
      cause: 'weeklyLimit=1 + blok başına kadro yetersizliği (teacherMaxBudget)',
      weight: 8,
    });
  const diffs = ELIGIBLE.map((t) => m.difficulty[t.id] || 0);
  if (spread(diffs) >= 8)
    p.push({
      metric: 'Zorluk puanı farkı (min-max)',
      value: `${spread(diffs)} (min ${Math.min(...diffs)} / max ${Math.max(...diffs)})`,
      cause: 'Zor alanların blok/kadro dağılımı ve greedy fallback',
      weight: 7,
    });
  const fr = ELIGIBLE.map((t) => m.friday[t.id] || 0);
  if (spread(fr) >= 3)
    p.push({
      metric: 'Cuma nöbeti dengesizliği',
      value: `min ${Math.min(...fr)} / max ${Math.max(...fr)} (std ${pf(std(fr))})`,
      cause: 'getDayPairScore Tier-4 bonusu + Cuma uygunluğu kısıtları',
      weight: 6,
    });
  const vals = ELIGIBLE.map((t) => m.duties[t.id] || 0);
  if (spread(vals) >= 3)
    p.push({
      metric: 'Toplam nöbet farkı (min-max)',
      value: `${spread(vals)} (min ${Math.min(...vals)} / max ${Math.max(...vals)})`,
      cause: 'Bloklar arası ayrık budget (teacherMaxBudget) ve weeklyLimit farkları',
      weight: 5,
    });
  return p.sort((a, b) => b.weight - a.weight);
}

const s1 = runs[SCEN[0].name][0];
const s2 = runs[SCEN[1].name][0];

console.log('\n' + '='.repeat(108));
console.log(' ÖZET');
console.log('='.repeat(108));
const probs1 = collectProblems(s1);
const probs2 = collectProblems(s2);
console.log('En kötü 3 problem:');
const worstAll = [...probs1, ...probs2].sort((a, b) => b.weight - a.weight);
const seenMetrics = new Set<string>();
const worst = worstAll.filter((p) => (seenMetrics.has(p.metric) ? false : (seenMetrics.add(p.metric), true))).slice(0, 3);
worst.forEach((p, i) => console.log(`  ${i + 1}. ${p.metric} → ${p.value} | kök neden: ${p.cause}`));

console.log(
  `\nS1 tek cümle: Kapsama ${
    probs1.some((x) => x.metric.startsWith('Haftalık')) ? 'KÖTÜ' : 'İYİ'
  }, boş görev %${pf(s1.total ? (s1.empty / s1.total) * 100 : 0, 1)}, nöbet std=${pf(
    std(ELIGIBLE.map((t) => s1.duties[t.id] || 0))
  )}, zorluk std=${pf(std(ELIGIBLE.map((t) => s1.difficulty[t.id] || 0)))}, Cuma std=${pf(
    std(ELIGIBLE.map((t) => s1.friday[t.id] || 0))
  )}.`
);
console.log(
  `S2 tek cümle: Kapsama ${
    probs2.some((x) => x.metric.startsWith('Haftalık')) ? 'KÖTÜ' : 'İYİ'
  }, boş görev %${pf(s2.total ? (s2.empty / s2.total) * 100 : 0, 1)}, nöbet std=${pf(
    std(ELIGIBLE.map((t) => s2.duties[t.id] || 0))
  )}, zorluk std=${pf(std(ELIGIBLE.map((t) => s2.difficulty[t.id] || 0)))}, Cuma std=${pf(
    std(ELIGIBLE.map((t) => s2.friday[t.id] || 0))
  )}.`
);

console.log(
  `\nÖLÇÜLEN ÜRETİM SÜRELERİ: ${RUN_TIMES.map((r) => `${r.name.slice(0, 2)} #1=${r.t1}ms/#2=${r.t2}ms`).join(' | ')}`
);
console.log('\nKÖK NEDEN HİPOTEZLERİ:');
console.log(
  '  (i) Greedy fallback: ConstraintSolver.solve satır 475-510 — backtracking 2500ms/deneme içinde bitmezse zaman aşımı tüm atamaları geri alır (satır 338-340), ardından tek geçişli greedy yalnızca (haftalık adet, dönem adet) ile doldurur; zorluk/Cuma/kapsama/alan rotasyonu tamamen devre dışı kalır ve sonraki yuvalar geri dönüşsüz boş kalır.'
);
console.log(
  '  (ii) Tier sıralaması: satır 352-420 — Tier-1 yalnızca "bu hafta nöbeti olmayan"ı öne alır; eşitlik bozucu Tier-5 totalPastDuties (DEMO veride 0) olduğundan isim sırasına düşer, blok içi adalet rastlantısaldır.'
);
console.log(
  '  (iii) weeklyLimit=2 blokları: Okul Öncesi/Özel Eğitim/İdare öğretmenleri haftada 2 nöbet alırken İlkokul weeklyLimit=1; blok içi budget (satır 137-180) bloklar arası yük farkını normalize etmez → zorluk toplamları ayrışır.'
);
console.log(
  '  (iv) getDayPairScore: satır 375-403 — Cuma içeren çiftlere hafta moduna göre +110/+150 bonus verir; bu, ikinci nöbetin Cuma\'ya kaymasını teşvik eder ve (özel bloklarda hard engel olmadığı için) uygulanır.'
);
console.log(
  '  (v) Haftalar arası kapsama: satır 310-322 across-week boşluk kuralı ve lastDutyDateTracker global; ancak greedy fallback bu durumu güncellese de geriye dönük hafta dengelemesi yapmaz, hafta sonunda kapsama hedefi garanti edilmez.'
);

console.log('\nÇÖZÜM ÖNERİLERİ (kod yazmadan tarif):');
console.log(
  '  • ConstraintSolver.solve: Greedy fallback (475-510) yerine, zaman aşımında yuvaları "en düşük dönem nöbeti + en düşük zorluk + Cuma dengeli" çok kriterli skorla doldurun; fallback\'e de alan rotasyonu ve Cuma adaleti ekleyin.'
);
console.log(
  '  • isCandidateAllowed (satır 288): özel bloklar için gün-pair/ardışık gün kontrollerini tamamen atlamak yerine esnetilmiş versiyon (örn. ardışık yasak + Pzt-Cum yasak korunur) uygulayın.'
);
console.log(
  '  • Tier-1 (352-359): haftalık kapsama ile birlikte "blok içi kapsama" da zorunlu kılın; hafta kapanmadan hiçbir uygun öğretmen 0 nöbetle bırakılmasın (kapsama kilidi).'
);
console.log(
  '  • Blok budget (137-180): bloklar arası toplam yükü kişi başına normalize edin; zorluk ağırlığını budget hesabına katın (ağır alan alan öğretmen daha az nöbet).'
);
console.log(
  '  • getDayPairScore (375-403): Cuma bonuslarını kaldırıp Cuma\'yı ayrı bir denge skoruna bağlayın; hedef her öğretmenin dönemde eşit sayıda Cuma alması.'
);

// ------------------------------- VERDICT -------------------------------
const allProbs = [...probs1, ...probs2];
const badCounts = {
  coverage: allProbs.filter((p) => p.metric.startsWith('Haftalık')).length,
  hard: allProbs.filter((p) => p.metric.includes('Pzt+Cuma') || p.metric.includes('Ardışık')).length,
  empty: allProbs.filter((p) => p.metric.startsWith('Boş')).length,
  balance: allProbs.filter(
    (p) => p.metric.includes('Zorluk') || p.metric.includes('Cuma') || p.metric.includes('Toplam nöbet')
  ).length,
};
let verdict = 'ADIL';
if (badCounts.hard > 0 || badCounts.coverage > 0) verdict = 'ADALETSIZ';
else if (badCounts.empty > 0 || badCounts.balance > 0) verdict = 'KISMEN ADIL';

const reasons: string[] = [];
if (badCounts.coverage > 0) reasons.push('haftalık kapsama eksikleri');
if (allProbs.some((p) => p.metric.includes('Pzt+Cuma'))) reasons.push('Pzt+Cuma çift nöbet ihlali');
if (allProbs.some((p) => p.metric.includes('Ardışık'))) reasons.push('ardışık gün çift nöbet ihlali');
if (badCounts.empty > 0) reasons.push('yüksek boş görev oranı');
if (allProbs.some((p) => p.metric.includes('Zorluk'))) reasons.push('zorluk dağılımı dengesizliği');
if (allProbs.some((p) => p.metric.includes('Cuma'))) reasons.push('Cuma dağılımı dengesizliği');
if (allProbs.some((p) => p.metric.includes('Toplam nöbet'))) reasons.push('nöbet sayısı dengesizliği');
if (!reasons.length) reasons.push('ölçülen tüm metrikler hedef bandında');

console.log(
  `\nVERDICT: ${verdict} — ${reasons.join('; ')}. [S1: boş ${s1.empty}/${s1.total}, nöbet farkı ${spread(
    ELIGIBLE.map((t) => s1.duties[t.id] || 0)
  )}, zorluk farkı ${spread(ELIGIBLE.map((t) => s1.difficulty[t.id] || 0))}, Cuma farkı ${spread(
    ELIGIBLE.map((t) => s1.friday[t.id] || 0)
  )} | S2: boş ${s2.empty}/${s2.total}, nöbet farkı ${spread(
    ELIGIBLE.map((t) => s2.duties[t.id] || 0)
  )}, zorluk farkı ${spread(ELIGIBLE.map((t) => s2.difficulty[t.id] || 0))}, Cuma farkı ${spread(
    ELIGIBLE.map((t) => s2.friday[t.id] || 0)
  )}]`
);
