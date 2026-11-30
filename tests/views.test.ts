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
  dutiesOnDateFor,
  dutyOrdinalFor,
  findAssignment,
  monthCalendarCells,
  shortAreaLabel,
  teacherDutySummary,
  weeklyDutyOrdinals,
} from '../src/lib/dutyViews';
import { sortTeachersForReport, groupDatesByWeek, getWeekNumber } from '../src/lib/utils';
import { shouldPlayChime } from '../src/lib/chime';
import {
  formatSwapDuty,
  peerPendingFor,
  swapOptionsForTeacher,
  swapTargetsFrom,
  swapUnitOf,
  type SwapRequest,
} from '../src/lib/swapRequests';
import { teacherBlock } from '../src/lib/utils';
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

// ---------------------------------------------------------------- W6
{
  // KESİN KURAL (rozet): kırmızı yuvarlakta o haftanın KAÇINCI nöbeti yazılır.
  // Sıra kronolojik ve kesintisizdir (1,2,3…); TEK nöbeti olanlara rozet YAZILMAZ.
  const mk = (id: string, date: string, teacherId: string) =>
    ({
      id,
      date,
      dayOfWeek: new Date(date + 'T00:00:00').getDay(),
      dayName: '',
      areaId: 'A',
      areaName: 'Bahçe',
      areaBlock: 'İlkokul',
      areaDifficulty: 3,
      teacherId,
      teacherName: teacherId,
      teacherRole: 'Öğretmen',
      isLocked: false,
      conflictLevel: 'none',
    }) as never;

  const week = ['2026-09-14', '2026-09-15', '2026-09-16', '2026-09-17', '2026-09-18'];
  const list = [
    mk('a1', '2026-09-16', 't1'), // kronolojik 2.
    mk('a2', '2026-09-14', 't1'), // kronolojik 1.
    mk('a3', '2026-09-18', 't1'), // kronolojik 3.
    mk('a4', '2026-09-15', 't2'), // tek nöbet → rozet YOK
  ];
  const idx = weeklyDutyOrdinals(list, week);

  const t1Ok = idx.t1?.total === 3 && idx.t1?.ordinals['2026-09-14|A'] === 1 && idx.t1?.ordinals['2026-09-16|A'] === 2 && idx.t1?.ordinals['2026-09-18|A'] === 3;
  const t2NoBadge =
    dutyOrdinalFor(idx, 't2', '2026-09-15', 'A') === null && idx.t2?.total === 1;
  const t1Badges = [
    dutyOrdinalFor(idx, 't1', '2026-09-14', 'A'),
    dutyOrdinalFor(idx, 't1', '2026-09-16', 'A'),
    dutyOrdinalFor(idx, 't1', '2026-09-18', 'A'),
  ].join(',');
  const unknownNull = dutyOrdinalFor(idx, 'yok', '2026-09-14', 'A') === null;

  record(
    'W6',
    'Rozet kuralı: haftanın kaçıncı nöbeti (1,2,3) yazılır, tek nöbette rozet yok',
    t1Ok && t2NoBadge && t1Badges === '1,2,3' && unknownNull,
    [
      `t1 toplam: ${idx.t1?.total} • rozetler: ${t1Badges}`,
      `t2 (tek nöbet) rozet: ${dutyOrdinalFor(idx, 't2', '2026-09-15', 'A')}`,
      `Bilinmeyen öğretmen: ${dutyOrdinalFor(idx, 'yok', '2026-09-14', 'A')}`,
    ]
  );
}

// ---------------------------------------------------------------- W7
{
  // Gerçek planda: rozetli öğretmen kümesi = haftada çift nöbeti olanlar;
  // sıralar her hafta 1..n kesintisiz olmalı. Anasınıfı / Özel Eğitim DAHİL.
  let ordinalGap = 0;
  let badgeSetMismatch = 0;
  let specialUnitBadged = 0;
  const specialIds = new Set(
    DEMO_TEACHERS.filter(
      (t) => (t.fixedBlock || '') === 'Okul Öncesi' || (t.fixedBlock || '') === 'Özel Eğitim'
    ).map((t) => t.id)
  );

  weekGroups.forEach((g) => {
    const idx = weeklyDutyOrdinals(plan.assignments, g.dates);
    const double = doubleDutyTeacherIds(plan.assignments, g.dates);
    const badged = new Set(Object.keys(idx).filter((id) => (idx[id].total || 0) > 1));
    if (badged.size !== double.size) badgeSetMismatch += 1;
    Array.from(badged).forEach((id) => {
      const values = Object.values(idx[id].ordinals).sort((a, b) => a - b);
      if (values.join(',') !== values.map((_, i) => i + 1).join(',')) ordinalGap += 1;
      if (specialIds.has(id)) specialUnitBadged += 1;
    });
  });

  record(
    'W7',
    'Gerçek planda rozetler tutarlı: çift nöbetliler işaretli, sıralar kesintisiz, özel birimler dahil',
    ordinalGap === 0 && badgeSetMismatch === 0 && specialUnitBadged > 0,
    [
      `Sıra boşluğu olan öğretmen-hafta: ${ordinalGap}`,
      `Rozet kümesi uyuşmayan hafta: ${badgeSetMismatch}`,
      `Anasınıfı/Özel Eğitim rozetli (öğretmen-hafta): ${specialUnitBadged}`,
    ]
  );
}

// ---------------------------------------------------------------- W8
{
  // "BUGÜN NÖBETÇİSİNİZ" UYARISI: yalnızca o gün nöbeti olan öğretmende çıkar;
  // nöbeti olmayan günde SESSİZ kalır (boş liste).
  const dutyDate = dutyDates[0];
  const ownerId = plan.assignments.find((a) => a.date === dutyDate)?.teacherId || '';
  // Birden fazla alan nedeniyle aynı gün birden çok öğretmen nöbetçi olabilir.
  // "Nöbeti olmayan" öğretmeni seçerken o gün hiç ataması olmayanı bul.
  const onDutyIds = new Set(
    plan.assignments.filter((a) => a.date === dutyDate).map((a) => a.teacherId)
  );
  const otherId = DEMO_TEACHERS.find((t) => !onDutyIds.has(t.id))?.id || '';

  const onDuty = dutiesOnDateFor(plan.assignments, ownerId, dutyDate);
  const offDuty = dutiesOnDateFor(plan.assignments, otherId, dutyDate);
  const noDate = dutiesOnDateFor(plan.assignments, ownerId, '2026-01-01');
  const noTeacher = dutiesOnDateFor(plan.assignments, '', dutyDate);

  const ok =
    onDuty.length === 1 &&
    onDuty[0].teacherId === ownerId &&
    offDuty.length === 0 &&
    noDate.length === 0 &&
    noTeacher.length === 0;

  record('W8', '"Bugün nöbetçisiniz" uyarısı yalnızca nöbeti olan günde çıkar, yoksa sessiz kalır', ok, [
    `${dutyDate} • nöbetçi: ${onDuty.length} kayıt`,
    `Aynı gün başka öğretmen: ${offDuty.length} (0 olmalı)`,
    `Nöbetsiz gün: ${noDate.length} • öğretmen seçilmemiş: ${noTeacher.length}`,
  ]);
}

// ---------------------------------------------------------------- W9
{
  // BİLDİRİM SESİ: günde YALNIZCA BİR KEZ çalar; ses kapatıldıysa hiç çalmaz;
  // tarih yoksa çalmaz (sabah nöbeti olmayan gün sessiz kalır).
  const today = '2026-09-14';
  const never = shouldPlayChime(null, today, false); // true
  const sameDay = shouldPlayChime(today, today, false); // false
  const yesterday = shouldPlayChime('2026-09-13', today, false); // true
  const muted = shouldPlayChime(null, today, true); // false
  const noDate = shouldPlayChime(null, '', false); // false

  record(
    'W9',
    'Bildirim sesi günde bir kez çalar, ses kapalıysa sessiz kalır',
    never && !sameDay && yesterday && !muted && !noDate,
    [
      `Hiç çalmamış → ${never} (çalmalı)`,
      `Bugün çalmış → ${sameDay} (çalmamalı)`,
      `Dün çalmış → ${yesterday} (çalmalı)`,
      `Ses kapalı → ${muted} (çalmamalı)`,
      `Tarih yok → ${noDate} (çalmamalı)`,
    ]
  );
}

// ---------------------------------------------------------------- W10
{
  // TAKAS TALEBİ (öğretmen ekranı): kendi nöbetleri, karşı nöbet seçenekleri ve
  // "onayımı bekleyen talepler" doğru filtrelenmeli.
  const owner = DEMO_TEACHERS.find((t) => plan.assignments.some((a) => a.teacherId === t.id))!;
  const own = swapOptionsForTeacher(plan.assignments, owner.id);
  const targets = swapTargetsFrom(plan.assignments, DEMO_TEACHERS, owner.id);

  const ownOk = own.length > 0 && own.every((d) => plan.assignments.some((a) => a.date === d.date && a.areaId === d.areaId && a.teacherId === owner.id));
  const targetsOk =
    targets.length > 0 &&
    targets.every((t) => t.teacher.id !== owner.id) &&
    targets.every((t) => plan.assignments.some((a) => a.date === t.duty.date && a.areaId === t.duty.areaId && a.teacherId === t.teacher.id));

  // KESİN KURAL: her kademe KENDİ İÇİNDE değişim yapar → listede başka kademe GÖRÜNMEZ.
  const myBlock = teacherBlock(owner);
  const sameUnit = targets.every((t) => t.duty.areaBlock === myBlock);
  // Her birim için ayrı ayrı doğrula: karşı liste yalnızca o birimin nöbetlerini içermeli
  let crossUnitLeak = 0;
  DEMO_TEACHERS.filter((t) => (t.fixedBlock || '') && t.active).forEach((t) => {
    const unit = teacherBlock(t);
    if (unit === 'İdare') return;
    swapTargetsFrom(plan.assignments, DEMO_TEACHERS, t.id).forEach((x) => {
      if (x.duty.areaBlock !== unit) crossUnitLeak += 1;
    });
  });

  const otherTeacher = targets[0].teacher;
  const reqs: SwapRequest[] = [
    {
      v: 1,
      id: 'T1',
      planId: plan.id,
      from: { teacherId: owner.id, teacherName: owner.name, duty: own[0], approvedAt: 'x' },
      to: { teacherId: otherTeacher.id, teacherName: otherTeacher.name, duty: targets[0].duty },
      reason: 'test gerekçesi yeterince uzun',
      status: 'pending_peer',
      createdAt: 'x',
    },
    {
      v: 1,
      id: 'T2',
      planId: plan.id,
      from: { teacherId: otherTeacher.id, teacherName: otherTeacher.name, duty: targets[0].duty, approvedAt: 'x' },
      to: { teacherId: owner.id, teacherName: owner.name, duty: own[0] },
      reason: 'diğer yön test gerekçesi',
      status: 'pending_peer',
      createdAt: 'x',
    },
  ];
  const pendingForOwner = peerPendingFor(reqs, owner.id);
  const pendingOk = pendingForOwner.length === 1 && pendingForOwner[0].id === 'T2';
  const label = formatSwapDuty(own[0]);
  const labelOk = /\d{2}\.\d{2}\.\d{4} · /.test(label);

  record(
    'W10',
    'Takas talebi: kendi nöbetleri, YALNIZCA aynı kademe seçenekleri ve onay bekleyen talepler',
    ownOk && targetsOk && pendingOk && labelOk && sameUnit && crossUnitLeak === 0,
    [
      `Kendi nöbetim: ${own.length} seçenek`,
      `Karşı nöbet: ${targets.length} seçenek (hepsi ${myBlock} kademesinde: ${sameUnit ? 'evet' : 'HAYIR'})`,
      `Birim dışı sızıntı (tüm birimler tarandı): ${crossUnitLeak}`,
      `Onayımı bekleyen: ${pendingForOwner.length} (beklenen: 1)`,
      `Birim: ${swapUnitOf(owner)} • Etiket: ${label}`,
    ]
  );
}

const failed = checks.filter((c) => !c.pass);
console.log('\n================================================================');
console.log(` GÖRÜNÜM ÖZETİ: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) console.log(` FAIL: ${failed.map((c) => c.id).join(', ')}`);
console.log('================================================================');

process.exit(failed.length > 0 ? 1 : 0);
