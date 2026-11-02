/*
  FINAL: Rotasyon devamliligi kanit tablolari
  - Cift nobet = ayni hafta icinde 2+ gorev (haftanin 2. gorev tarihi = olay tarihi)
  - Kural 2.5 denetimi TIE-BAGIMSIZ: ayni tarihli olaylar tek grup; grupta turda zaten
    olan biri varsa ihlal (sira ne olursa olsun).
*/
const fs = require('fs');
const path = require('path');
const P = path.join(__dirname, '..', 'data', 'school_state.json');
const S = JSON.parse(fs.readFileSync(P, 'utf8')).state;
const ILK = 'İlkokul';
const group = S.teachers.filter(t => t.active && t.fixedBlock === ILK).map(t => t.name).sort((a, b) => a.localeCompare(b, 'tr'));
const G = group.length;
const byId = {}; S.savedPlans.forEach(p => byId[p.id] = p);

const monday = d => { const dt = new Date(d + 'T00:00:00'); const m = new Date(dt); const w = dt.getDay(); m.setDate(dt.getDate() - (w === 0 ? 6 : w - 1)); return m.toISOString().slice(0, 10); };

function info(plan) {
  const duties = {}, wk = {};
  for (const a of plan.assignments) {
    if (a.areaBlock !== ILK) continue;
    if (!group.includes(a.teacherName)) continue;
    duties[a.teacherName] = (duties[a.teacherName] || 0) + 1;
    const w = monday(a.date);
    wk[w] ||= {}; wk[w][a.teacherName] ||= [];
    wk[w][a.teacherName].push(a.date);
  }
  const ev = [];
  for (const w in wk) for (const n in wk[w]) { const ds = wk[w][n].sort(); if (ds.length >= 2) ev.push({ date: ds[1], teacher: n, week: w }); }
  ev.sort((a, b) => a.date.localeCompare(b.date) || a.teacher.localeCompare(b.teacher, 'tr'));
  return { duties, ev };
}

function tieIndep(ev, label) {
  const groups = {}; ev.forEach(e => (groups[e.date] ||= []).push(e.teacher));
  let seen = new Set(); const viol = []; const rows = [];
  for (const d of Object.keys(groups).sort()) {
    const names = groups[d];
    const dup = names.filter(n => seen.has(n));
    rows.push({ d, names, dup, before: seen.size });
    if (dup.length) viol.push({ d, dup, before: seen.size, missing: group.filter(n => !seen.has(n)) });
    names.forEach(n => seen.add(n));
    if (seen.size >= G) seen = new Set();
  }
  return { rows, viol };
}

const out = [];
const w = (...a) => out.push(a.join(' '));

const SEP = info(byId['muadycilewcj7']);
const OCT = info(byId['musr819iu7pp9']);
const PRINT = info(byId['mvygusfi6bsrl']);   // kullanicinin yazdirdigi/paylastigi tablo
const CUR = info(byId[S.currentPlan.id]);    // uygulamadaki yururlukteki plan

w('KANIT RAPORU — ' + new Date().toISOString());
w('Grup (' + G + '): ' + group.join(' | '));
w('');

const show = (t, x) => {
  w('--- ' + t + ' — cift nobet olaylari (' + x.ev.length + ') ---');
  x.ev.forEach(e => w('   ' + e.date + '  ' + e.teacher));
  w('   toplam gorev: ' + group.map(n => n.split(' ')[0] + '=' + (x.duties[n] || 0)).join(', '));
  w('');
};

show('EYLUL (muadycilewcj7)', SEP);
show('EKIM (musr819iu7pp9, published)', OCT);
show('KASIM — YAZDIRILAN PLAN (mvygusfi6bsrl)', PRINT);
show('KASIM — UYGULAMADAKI PLAN (' + S.currentPlan.id + ')', CUR);

/* Birlesik zincir */
const chain = [];
SEP.ev.forEach(e => chain.push({ ...e, p: 'EYLUL' }));
OCT.ev.forEach(e => chain.push({ ...e, p: 'EKIM' }));
chain.sort((a, b) => a.date.localeCompare(b.date) || a.teacher.localeCompare(b.teacher, 'tr'));
w('=== ORTAK ZINCIR (Eylul+Ekim, ' + chain.length + ' olay) KURAL 2.5 ===');
const ci = tieIndep(chain);
ci.rows.forEach(r => w('  ' + r.d + ' : ' + r.names.join(', ') + '   (once tur ' + Math.min(r.before, G) + '/' + G + ')' + (r.dup.length ? '  << IHLAL: ' + r.dup.join(', ') : '')));
w('  IHLAL: ' + (ci.viol.length ? ci.viol.map(v => v.d + '(' + v.dup.join('/') + ')').join(' ; ') : 'YOK'));
w('');

/* Kasim sonuclari: iki plan icin ayri */
for (const [label, x] of [['YAZDIRILAN KASIM (mvygusfi6bsrl)', PRINT], ['UYGULAMADAKI KASIM (' + S.currentPlan.id + ')', CUR]]) {
  w('=== ' + label + ' — KURAL 2.5 (tie-bagimsiz) ===');
  const r = tieIndep(x.ev);
  r.rows.forEach(q => w('  ' + q.d + ' : ' + q.names.join(', ') + '   (once tur ' + Math.min(q.before, G) + '/' + G + ')' + (q.dup.length ? '  << IHLAL: ' + q.dup.join(', ') : '')));
  const cnt = {}; x.ev.forEach(e => cnt[e.teacher] = (cnt[e.teacher] || 0) + 1);
  w('  Kasim cift nobet sayilari: ' + group.map(n => n.split(' ')[0] + '=' + (cnt[n] || 0)).join(', ') + '  (toplam ' + x.ev.length + ')');
  const cf = group.map(n => (cnt[n] || 0)); 
  w('  Kasim cift nobet dagilimi: en az=' + Math.min(...cf) + ' en cok=' + Math.max(...cf) + '  |  ideal: 9 olay/7 kisi -> 2 kisi 2, 5 kisi 1');
  w('  SONUC: ' + (r.viol.length ? 'IHLAL VAR (' + r.viol.length + ' tarih)' : 'IHLAL YOK'));
  w('');
}

/* Kümülatif (Eylul+Ekim+Kasim) */
for (const [label, x] of [['YAZDIRILAN', PRINT], ['UYGULAMADAKI', CUR]]) {
  const tot = {}, dbl = {};
  const acc = (o) => { for (const n in o.duties) tot[n] = (tot[n] || 0) + o.duties[n]; o.ev.forEach(e => dbl[e.teacher] = (dbl[e.teacher] || 0) + 1); };
  acc(SEP); acc(OCT); acc(x);
  w('=== KUMULATIF (Eylul+Ekim+Kasim) — ' + label + ' ===');
  w('   ' + group.map(n => n.split(' ')[0] + ': gorev=' + (tot[n] || 0) + ' cift=' + (dbl[n] || 0)).join(' | '));
  const cv = group.map(n => tot[n] || 0), cd = group.map(n => dbl[n] || 0);
  w('   gorev farki=' + (Math.max(...cv) - Math.min(...cv)) + '  cift farki=' + (Math.max(...cd) - Math.min(...cd)));
  w('');
}

console.log(out.join('\n'));

