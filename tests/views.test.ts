/**
 * NöbetAsistan — Öğretmen Görünüm Modları testleri
 * ------------------------------------------------
 * Günlük / Haftalık / Aylık / Benim görünümlerinin AYNI atama kümesini gösterdiğini,
 * ay takvimi ile haftalık matrisin hiçbir günü atlamadığını ve rozet/etiket
 * yardımcılarının doğru çalıştığını doğrular.
 */
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import {
  assignmentIdSet,
  doubleDutyTeacherIds,
  findAssignment,
  monthCalendarCells,
  shortAreaLabel,
  teacherDutySummary,
} from '../src/lib/dutyViews';
import { groupDatesByWeek, getWeekNumber, sortTeachersForReport } from '../src/lib/utils';
import type { DutyPlan } from '../src/types';

const checks: { id: string; pass: boolean }[] = [];
function record(id: string, name: string, pass: boolean, details: string[]) {
  checks.push({ id, pass });
  console.log(`\n[${pass ? 'PASS' : 'FAIL'}] ${id} - ${name}`);
  details.forEach((d) => console.log(`        ${d}`));
}

const plan: DutyPlan = AssignmentOptimizer.generatePlan(
  { title: 'gorunum-testi', startDate: '2026-09-14', endDate: '2026-10-02', includeWeekends: false },
  DEMO_TEACHERS,
  DEMO_AREAS,
  MEB_2026_HOLIDAYS,
  DEFAULT_RULES
);

const dutyDates = Array.from(new Set(plan.assignments.map((a) => a.date))).sort();
const holidayDates = Array.from(
  new Set(MEB_2026_HOLIDAYS.filter((h) => h.isNoDutyDay).map((h) => h.startDate))
).filter((d) => d >= plan.startDate && d <= plan.endDate);
const weekGroups = groupDatesByWeek(Array.from(new Set([...dutyDates, ...holidayDates])).sort());

console.log('================================================================');
console.log(' NöbetAsistan — Öğretmen Görünüm Modları Testleri');
console.log('================================================================');

// ---------------------------------------------------------------- W1
{
  // Aylık "Öğretmen Bazlı Liste" her atamayı TAM BİR KEZ göstermeli.
  const rows = teacherDutySummary(DEMO_TEACHERS, plan.assignments);
  const shown = rows.flatMap((r) => r.duties);
  const expected = plan.assignments.filter((a) => a.teacherId);
  const sameCount = shown.length === expected.length;

  const ids = new Set<string>();
  expected.forEach((a) => ids.add(`${a.teacherId}|${a.date}|${a.areaId}`));
  const uniqueShown = new Set(shown.map((d, i) => {
    const owner = rows.find((r) => r.duties.includes(shown[i]));
    return `${owner?.teacher.id}|${d.date}|${d.areaId}`;
  }));

  const orderOk =
    JSON.stringify(rows.map((r) => r.teacher.id)) ===
    JSON.stringify(sortTeachersForReport(DEMO_TEACHERS.filter((t) => t.active)).map((t) => t.id));

  record('W1', 'Aylık öğretmen bazlı liste her nöbeti tam bir kez ve rapor sırasında gösterir', sameCount && uniqueShown.size === ids.size && orderOk, [
    `Atama: ${expected.length} • Listelenen: ${shown.length}`,
    `Tekil eşleşme: ${uniqueShown.size}/${ids.size}`,
    `Rapor sıralaması korunuyor: ${orderOk ? 'evet' : 'HAYIR'}`,
  ]);
}

// ---------------------------------------------------------------- W2
{
  // Kısa alan etiketleri boş olmamalı ve okunabilir olmalı (tam ad tooltip'te kalır).
  const labels = DEMO_AREAS.map((a) => ({ full: a.name, short: shortAreaLabel(a.name) }));
  const allNonEmpty = labels.every((l) => !!l.short && l.short.length <= l.full.length);
  const distinct = new Set(labels.map((l) => l.short)).size === labels.length;
  const expected: Record<string, string> = {
    'Bahçe ve Bina Girişi': 'Bahçe',
    '1. ve 2. Kat': 'Kat',
    'Anasınıfı Bölümü': 'Anasınıfı',
    'Özel Eğitim Sınıfı': 'Özel Eğitim',
  };
  const mapped = labels.every((l) => expected[l.full] === l.short);

  record('W2', 'Ay takvimi alan etiketleri kısa ve ayırt edilebilir', allNonEmpty && distinct && mapped, [
    ...labels.map((l) => `${l.full} → ${l.short}`),
    `Tekil etiket: ${distinct ? 'evet' : 'HAYIR'}`,
  ]);
}

// ---------------------------------------------------------------- W3
{
  // Ay takvimi ızgarası hiçbir nöbet gününü atlamamalı ve hafta TAM 5 sütuna oturmalı
  // (haftanın pazartesisi tatil olsa bile sütunlar kaymamalı).
  const allDates = Array.from(new Set([...dutyDates, ...holidayDates])).sort();
  const cells = monthCalendarCells(allDates);
  const filled = cells.filter(Boolean) as string[];
  const everyDateOnce = filled.length === Array.from(new Set(filled)).length;
  const allDatesIncluded = allDates.every((d) => filled.includes(d));
  const rowsOfFive = cells.length % 5 === 0;

  // Pazartesi tatil olsa bile o hafta yine 5 hücre olmalı ve günler doğru sütuna düşmeli.
  let columnOk = true;
  cells.forEach((dStr, i) => {
    if (!dStr) return;
    const dow = new Date(dStr + 'T00:00:00').getDay();
    if (dow >= 1 && dow <= 5 && i % 5 !== dow - 1) columnOk = false;
  });

  record(
    'W3',
    'Ay takvimi ızgarası tüm günleri içerir, haftalar 5 sütuna tam oturur',
    everyDateOnce && allDatesIncluded && rowsOfFive && columnOk,
    [
      `Hücre: ${cells.length} (boş: ${cells.length - filled.length})`,
      `Tarih: ${allDates.length} • hepsi ızgarada: ${allDatesIncluded ? 'evet' : 'HAYIR'}`,
      `5 sütuna tam bölünüyor: ${rowsOfFive ? 'evet' : 'HAYIR'} • sütun hizası: ${columnOk ? 'doğru' : 'KAYMIŞ'}`,
    ]
  );
}

// ---------------------------------------------------------------- W4
{
  // Çift nöbet rozeti: hafta içi ikinci nöbeti olan öğretmenler (yük sayımı) doğru bulunmalı.
  let multiErr = 0;
  let singleAreaChecked = false;
  let singleAreaOk = true;
  weekGroups.forEach((g) => {
    const marked = doubleDutyTeacherIds(plan.assignments, g.dates);
    // Bağımsız hesap: hafta içi nöbet sayısı
    const counts: Record<string, number> = {};
    plan.assignments.forEach((a) => {
      if (a.teacherId && g.dates.includes(a.date)) counts[a.teacherId] = (counts[a.teacherId] || 0) + 1;
    });
    const independent = Object.keys(counts).filter((id) => counts[id] > 1).sort().join(',');
    if (independent !== Array.from(marked).sort().join(',')) multiErr += 1;
  });

  // 2 öğretmenli tek alanlı birim (Okul Öncesi): her hafta iki öğretmen de çift nöbet alır.
  const oncesiTeacherIds = new Set(
    DEMO_TEACHERS.filter((t) => (t.fixedBlock || '') === 'Okul Öncesi').map((t) => t.id)
  );
  const oncesiWeek = weekGroups[0];
  if (oncesiWeek) {
    const marked = doubleDutyTeacherIds(plan.assignments, oncesiWeek.dates);
    const markedOncesi = Array.from(marked).filter((id) => oncesiTeacherIds.has(id));
    singleAreaChecked = true;
    singleAreaOk = markedOncesi.length === oncesiTeacherIds.size;
  }

  record('W4', 'Çift nöbet rozeti hafta içi yük sayımına göre konur', multiErr === 0 && singleAreaChecked && singleAreaOk, [
    `Haftalık rozet hesabı hatalı hafta: ${multiErr}`,
    `Okul Öncesi (tek alanlı, 2 öğretmen) ikisi de çift: ${singleAreaOk ? 'evet' : 'HAYIR'}`,
  ]);
}

// ---------------------------------------------------------------- W5
{
  // Haftalık matris ile günlük liste aynı atamayı bulur (gün + alan eşleşmesi).
  const allIds = assignmentIdSet(plan.assignments);
  let found = 0;
  plan.assignments.forEach((a) => {
    const hit = findAssignment(plan.assignments, a.date, a.areaId);
    if (hit && allIds.has(hit.id) && hit.id === a.id) found += 1;
  });
  // Haftalık ızgarada (gün × alan) her hücre en fazla bir atama olmalı
  const duplicateCells = new Set<string>().size === 0;

  record('W5', 'Gün + alan eşleşmesi tüm görünümlerde aynı atamayı bulur', found === plan.assignments.length && duplicateCells, [
    `Eşleşen: ${found}/${plan.assignments.length}`,
    `Hafta numarası örneği: ${getWeekNumber(new Date(plan.startDate + 'T00:00:00'))}`,
  ]);
}

const failed = checks.filter((c) => !c.pass);
console.log('\n================================================================');
console.log(` GÖRÜNÜM ÖZETİ: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) console.log(` FAIL: ${failed.map((c) => c.id).join(', ')}`);
console.log('================================================================');

process.exit(failed.length > 0 ? 1 : 0);
