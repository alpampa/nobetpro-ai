#!/usr/bin/env node
/**
 * Nöbet planı referans denetimi (tek dosya, taşınabilir)
 * Kullanım: node scripts/audit_nobet_reference.cjs [--plan <id>]
 *
 * 1) Resmî Kasım listesinin kural denetimi (görev/çift/alan/tur kilidi)
 * 2) Tur devamlılığı (Eylül+Ekim+Kasım, aynı gün sıralaması duyarlı)
 * 3) Tüm Kasım planlarının karşılaştırma tablosu
 * 4) Resmî listeyle birebir aynı plan var mı?
 */
const fs = require('fs');
const path = require('path');

const STATE = path.join(__dirname, '..', 'data', 'school_state.json');
const S = JSON.parse(fs.readFileSync(STATE, 'utf8')).state;
const ILK = 'İlkokul';
const group = S.teachers.filter(t => t.active && t.fixedBlock === ILK).map(t => t.name);
const G = group.length;

/* Resmî Kasım 2026 listesi — İlkokul: [tarih, Bahçe ve Bina Girişi, 1. ve 2. Kat] */
const OFF = [
  ['2026-11-02', 'Mehri ATASOY', 'Çiğdem AYDIN'],
  ['2026-11-03', 'Nurseven BALKANCI', 'Filiz YOKUŞ'],
  ['2026-11-04', 'Pınar Ece ALPASLAN', 'Özlem ÖZOĞLU BOYRAZ'],
  ['2026-11-05', 'Filiz YOKUŞ', 'Mehri ATASOY'],
  ['2026-11-06', 'Özlem ÖZOĞLU BOYRAZ', 'Tülay AKYOL'],
  ['2026-11-09', 'Çiğdem AYDIN', 'Pınar Ece ALPASLAN'],
  ['2026-11-10', 'Tülay AKYOL', 'Filiz YOKUŞ'],
  ['2026-11-11', 'Mehri ATASOY', 'Nurseven BALKANCI'],
  ['2026-11-12', 'Pınar Ece ALPASLAN', 'Özlem ÖZOĞLU BOYRAZ'],
  ['2026-11-13', 'Nurseven BALKANCI', 'Tülay AKYOL'],
  ['2026-11-23', 'Özlem ÖZOĞLU BOYRAZ', 'Mehri ATASOY'],
  ['2026-11-24', 'Çiğdem AYDIN', 'Tülay AKYOL'],
  ['2026-11-25', 'Nurseven BALKANCI', 'Pınar Ece ALPASLAN'],
  ['2026-11-26', 'Mehri ATASOY', 'Özlem ÖZOĞLU BOYRAZ'],
  ['2026-11-27', 'Filiz YOKUŞ', 'Çiğdem AYDIN'],
];

const monday = d => { const dt = new Date(d + 'T00:00:00'); const m = new Date(dt); const w = dt.getDay(); m.setDate(dt.getDate() - (w === 0 ? 6 : w - 1)); return m.toISOString().slice(0, 10); };
const dayDiff = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);
const short = n => n.split(' ')[0];

/* ---------- ortak analiz ---------- */
const analyse = (asg) => {
  const duty = {}, wk = {}, dl = {}, areaWeek = {};
  group.forEach(n => { duty[n] = 0; wk[n] = {}; dl[n] = []; areaWeek[n] = {}; });
  asg.forEach(a => {
    if (!(a.teacherName in duty)) return;
    duty[a.teacherName]++;
    const k = monday(a.date);
    (wk[a.teacherName][k] ||= []).push(a.date);
    ((areaWeek[a.teacherName][k] ||= {})[a.areaName] ||= []).push(a.date);
    dl[a.teacherName].push(a.date);
  });
  Object.values(dl).forEach(v => v.sort());
  const ev = [];
  group.forEach(n => Object.entries(wk[n]).forEach(([k, arr]) => { arr.sort(); if (arr.length >= 2) ev.push({ date: arr[1], teacher: n }); }));
  ev.sort((a, b) => a.date.localeCompare(b.date) || a.teacher.localeCompare(b.teacher, 'tr'));
  const dbl = {}; group.forEach(n => dbl[n] = 0); ev.forEach(e => dbl[e.teacher]++);
  let cons = 0;
  group.forEach(n => { for (let i = 1; i < dl[n].length; i++) if (dayDiff(dl[n][i - 1], dl[n][i]) === 1) cons++; });
  let swsa = 0;
  group.forEach(n => Object.values(areaWeek[n]).forEach(m => Object.values(m).forEach(arr => { if (arr.length > 1) swsa++; })));
  const minGap = {};
  group.forEach(n => { let m = 99; for (let i = 1; i < dl[n].length; i++) m = Math.min(m, dayDiff(dl[n][i - 1], dl[n][i])); minGap[n] = m; });
  return { duty, dbl, ev, cons, swsa, minGap, dates: dl };
};

/* ---------- tur devamlılığı (aynı gün duyarlı) ---------- */
const cycleAudit = (events) => {
  const byDate = {};
  events.forEach(e => (byDate[e.date] ||= []).push(e.teacher));
  let seen = new Set(); const viol = []; let cycles = 0;
  const resetIfFull = () => { if (seen.size >= G) { seen = new Set(); cycles++; return true; } return false; };
  for (const d of Object.keys(byDate).sort()) {
    let names = byDate[d].slice();
    const completes = names.filter(n => !seen.has(n) && seen.size === G - 1);
    completes.forEach(n => seen.add(n));
    if (resetIfFull()) names = names.filter(n => !completes.includes(n));
    const dup = names.filter(n => seen.has(n));
    if (dup.length) viol.push({ d, dup, before: seen.size });
    names.forEach(n => seen.add(n));
    resetIfFull();
  }
  return { viol, cycles };
};

/* ---------- 1) RESMİ LİSTE DENETİMİ ---------- */
const offAsg = OFF.flatMap(([d, a, b], i) => [
  { date: d, teacherName: a, areaName: 'Bahçe ve Bina Girişi', areaId: S.areas[0].id },
  { date: d, teacherName: b, areaName: '1. ve 2. Kat', areaId: S.areas[1].id },
]);
const A = analyse(offAsg);
const C = cycleAudit(A.ev);
const dv = group.map(n => A.duty[n]), bv = group.map(n => A.dbl[n]);
const line = (...x) => console.log(x.join(' '));

line('=== 1) RESMİ KASIM 2026 LİSTESİ — KURAL DENETİMİ ===');
line('Öğretmen: ' + G + ' | Gün: ' + OFF.length + ' | İlkokul slot: ' + (OFF.length * 2));
line('');
line('Görev sayıları:');
group.forEach(n => line('  ' + n.padEnd(26) + ' görev=' + A.duty[n] + '  çift=' + A.dbl[n] + '  en kısa ara=' + A.minGap[n] + ' gün'));
line('  fark: görev ' + (Math.max(...dv) - Math.min(...dv)) + ' | çift nöbet ' + (Math.max(...bv) - Math.min(...bv)));
line('');
line('Çift nöbet olayları (' + A.ev.length + '):');
A.ev.forEach(e => line('  ' + e.date + '  ' + e.teacher));
line('  sıfır çift nöbetli öğretmen: ' + (group.filter(n => !A.dbl[n]).map(short).join(', ') || 'YOK'));
line('');
line('Tur kilidi (herkes 1 kez almadan 2. yok): ihlal=' + C.viol.length);
C.viol.forEach(v => line('  İHLAL ' + v.d + ' -> ' + v.dup.map(short).join(', ') + ' (o an tur ' + v.before + '/' + G + ')'));
line('');
line('Diğer sert kurallar:');
line('  aynı hafta aynı alan tekrarı: ' + (A.swsa || 'YOK'));
line('  ardışık gün nöbet: ' + (A.cons || 'YOK'));
const oct = S.savedPlans.find(p => p.id === 'musr819iu7pp9');
if (oct) {
  const lastOct = {};
  oct.assignments.filter(a => a.areaBlock === ILK).forEach(a => { if (!lastOct[a.teacherName] || a.date > lastOct[a.teacherName]) lastOct[a.teacherName] = a.date; });
  line('  Ekim son görevden Kasım ilk göreve ara:');
  group.forEach(n => line('    ' + n.padEnd(26) + ' son=' + (lastOct[n] || '-') + ' ilk=' + A.dates[n][0] + ' ara=' + (lastOct[n] ? dayDiff(lastOct[n], A.dates[n][0]) : '-') + ' gün'));
}

/* ---------- 2) SEZON DEVAMLILIĞI ---------- */
const seasonAsg = offAsg.slice();
for (const id of ['muadycilewcj7', 'musr819iu7pp9']) {
  const p = S.savedPlans.find(x => x.id === id);
  if (p) p.assignments.filter(a => a.areaBlock === ILK).forEach(a => seasonAsg.push({ date: a.date, teacherName: a.teacherName, areaName: a.areaName }));
}
const AC = analyse(seasonAsg);
const CC = cycleAudit(AC.ev);
line('');
line('=== 2) SEZON DEVAMLILIĞI (Eylül+Ekim+Kasım) ===');
line('Çift nöbet olayı: ' + AC.ev.length + ' | tamamlanan tam tur: ' + CC.cycles + ' | ihlal: ' + CC.viol.length);
CC.viol.forEach(v => line('  İHLAL ' + v.d + ' -> ' + v.dup.map(short).join(', ') + ' (o an tur ' + v.before + '/' + G + ')'));

/* ---------- 3) TÜM KASIM PLANLARI ---------- */
line('');
line('=== 3) KAYITLI KASIM PLANLARI (motorun ürettiği) ===');
line('id'.padEnd(14) + 'oluşturma'.padEnd(18) + 'görev'.padEnd(8) + 'görevFark'.padEnd(11) + 'çiftFark'.padEnd(10) + 'çift=0 olanlar');
const nov = S.savedPlans.filter(p => p.startDate.startsWith('2026-11') && p.assignments.some(a => a.areaBlock === ILK));
for (const p of nov) {
  const a = analyse(p.assignments.filter(x => x.areaBlock === ILK));
  const d2 = group.map(n => a.duty[n] || 0), b2 = group.map(n => a.dbl[n] || 0);
  const zero = group.filter(n => !a.dbl[n]).map(short).join(',') || '-';
  line(p.id.padEnd(14) + String(p.createdAt).slice(0, 16).padEnd(18)
    + (Math.min(...d2) + '..' + Math.max(...d2)).padEnd(8)
    + String(Math.max(...d2) - Math.min(...d2)).padEnd(11)
    + String(Math.max(...b2) - Math.min(...b2)).padEnd(10) + zero);
}

/* ---------- 4) EŞLEŞME ---------- */
const sig = asg => asg.filter(a => a.areaBlock === ILK).map(a => a.date + '|' + a.teacherName + '|' + a.areaId).sort().join(';');
const offSig = offAsg.map(a => a.date + '|' + a.teacherName + '|' + a.areaId).sort().join(';');
const match = S.savedPlans.filter(p => sig(p.assignments) === offSig).map(p => p.id);
line('');
line('=== 4) RESMİ LİSTEYLE BİREBİR AYNI PLAN ===');
line('  eşleşen: ' + (match.join(', ') || 'HİÇBİRİ (liste elle yapılmış)'));
line('  aktif plan: ' + (S.currentPlan && S.currentPlan.id) + (match.includes(S.currentPlan && S.currentPlan.id) ? '  (= resmî liste)' : ''));
