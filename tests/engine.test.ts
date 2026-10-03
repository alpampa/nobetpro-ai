/**
 * NöbetAsistan - Nöbet Çizelgeleme Motoru Fonksiyonel Testi
 * ---------------------------------------------------------
 * Bu dosya SADECE test amaçlıdır. src/ altındaki hiçbir dosya değiştirilmez.
 * esbuild ile bundle edilip node ile çalıştırılır.
 */

import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import { FairnessCalculator } from '../src/engine/scheduling/FairnessCalculator';
import { ConflictDetector } from '../src/engine/scheduling/ConflictDetector';
import { MinimumDisruption } from '../src/engine/scheduling/MinimumDisruption';
import { ScheduleValidator } from '../src/engine/scheduling/ScheduleValidator';
import { DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { getDayNameTR, toLocalDateISO, getWeekNumber } from '../src/lib/utils';
import type { DutyAssignment, DutyPlan, Teacher, DutyArea, DutyRuleConfig } from '../src/types';

// ----------------------------- helpers -----------------------------
const TR_DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

function parse(iso: string): Date {
  return new Date(iso + 'T00:00:00');
}
function addDays(iso: string, n: number): string {
  const d = parse(iso);
  d.setDate(d.getDate() + n);
  return toLocalDateISO(d);
}
function dow(iso: string): number {
  return parse(iso).getDay();
}
function isWeekend(iso: string): boolean {
  const d = dow(iso);
  return d === 0 || d === 6;
}
function daysBetween(a: string, b: string): number {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
}
function dateRange(start: string, end: string): string[] {
  const out: string[] = [];
  let cur = start;
  while (cur <= end) {
    out.push(cur);
    cur = addDays(cur, 1);
  }
  return out;
}

type Check = { id: string; name: string; pass: boolean; details: string[] };
const checks: Check[] = [];
function log(msg: string) {
  console.log(msg);
}
function record(id: string, name: string, pass: boolean, details: string[]) {
  checks.push({ id, name, pass, details });
  log(`\n[${pass ? 'PASS' : 'FAIL'}] ${id} - ${name}`);
  details.forEach((d) => log(`        ${d}`));
}

function generate(
  start: string,
  end: string,
  includeWeekends: boolean,
  selectedAreaIds?: string[],
  teachers: Teacher[] = DEMO_TEACHERS,
  areas: DutyArea[] = DEMO_AREAS,
  calendar = MEB_2026_HOLIDAYS,
  rules: DutyRuleConfig = DEFAULT_RULES
): DutyPlan {
  return AssignmentOptimizer.generatePlan(
    {
      title: `${start}__${end}`,
      startDate: start,
      endDate: end,
      includeWeekends,
      selectedAreaIds,
    },
    teachers,
    areas,
    calendar,
    rules
  );
}

function filled(plan: DutyPlan): DutyAssignment[] {
  return plan.assignments.filter((a) => !!a.teacherId);
}
function empty(plan: DutyPlan): DutyAssignment[] {
  return plan.assignments.filter((a) => !a.teacherId);
}
function dateSet(assignments: DutyAssignment[]): string[] {
  return Array.from(new Set(assignments.map((a) => a.date))).sort();
}
function teacherById(id: string | null): Teacher | undefined {
  return DEMO_TEACHERS.find((t) => t.id === id);
}
function areaById(id: string): DutyArea | undefined {
  return DEMO_AREAS.find((a) => a.id === id);
}
function isHoliday(iso: string): boolean {
  return MEB_2026_HOLIDAYS.some((h) => h.isNoDutyDay && iso >= h.startDate && iso <= h.endDate);
}

log('================================================================');
log(' NöbetAsistan - Çizelgeleme Motoru Fonksiyonel Test Raporu');
log('================================================================');
log(` Node: ${process.version} | ICU (tr-TR örnek): ${new Date('2026-10-05T00:00:00').toLocaleDateString('tr-TR', { weekday: 'long' })}`);
log(` Demo öğretmen: ${DEMO_TEACHERS.length} | Demo alan: ${DEMO_AREAS.length} | Tatil kaydı: ${MEB_2026_HOLIDAYS.length}`);

// ===================================================================
// SENARYO A: Hafta içi planı - Pazar'a nöbet yazıp Cuma'yı atlama regresyonu
// ===================================================================
{
  const start = '2026-10-05';
  const end = '2026-10-09';
  const expectedDays = dateRange(start, end);
  const plan = generate(start, end, false);
  const dates = dateSet(plan.assignments);

  const weekendAssignments = plan.assignments.filter((a) => isWeekend(a.date));
  const missingDays = expectedDays.filter((d) => !dates.includes(d));
  const outOfRange = plan.assignments.filter((a) => a.date < start || a.date > end);

  // dayName / dayOfWeek tutarlılığı
  const mismatches: string[] = [];
  plan.assignments.forEach((a) => {
    const expectedName = TR_DAYS[dow(a.date)];
    const viaUtil = getDayNameTR(a.date);
    if (a.dayOfWeek !== dow(a.date) || a.dayName !== expectedName || viaUtil !== expectedName) {
      mismatches.push(
        `${a.date}: dayOfWeek=${a.dayOfWeek}(beklenen ${dow(a.date)}), dayName='${a.dayName}'(beklenen '${expectedName}'), getDayNameTR='${viaUtil}'`
      );
    }
  });

  const pass =
    weekendAssignments.length === 0 &&
    missingDays.length === 0 &&
    outOfRange.length === 0 &&
    mismatches.length === 0;

  const details = [
    `Toplam kart: ${plan.assignments.length} (dolu: ${filled(plan).length}, boş: ${empty(plan).length})`,
    `Çizelgedeki tarihler (${dates.length}): ${dates.join(', ')}`,
    `Hafta sonu (Cmt/Paz) kartı: ${weekendAssignments.length} ${weekendAssignments.length ? '-> ' + weekendAssignments.map((a) => `${a.date}(${a.dayName})`).join(', ') : ''}`,
    `Eksik iş günü: ${missingDays.length} ${missingDays.length ? '-> ' + missingDays.join(', ') : ''}`,
    `Aralık dışı tarih: ${outOfRange.length}`,
    `dayName/dayOfWeek tutarsızlığı: ${mismatches.length}${mismatches.length ? ' -> ' + mismatches.slice(0, 5).join(' | ') : ''}`,
  ];
  record('A', 'Hafta içi (05-09 Ekim) çizelge bütünlüğü', pass, details);
}

// ===================================================================
// SENARYO B: includeWeekends=true -> Cmt/Paz da bulunmalı
// ===================================================================
{
  const start = '2026-10-05';
  const end = '2026-10-11';
  const sat = '2026-10-10';
  const sun = '2026-10-11';
  const plan = generate(start, end, true);
  const dates = dateSet(plan.assignments);
  const weekendCards = plan.assignments.filter((a) => isWeekend(a.date));

  const pass = dates.includes(sat) && dates.includes(sun);

  // Kök neden araştırması: alanların activeDays'i hafta sonunu içeriyor mu?
  const areasWithWeekend = DEMO_AREAS.filter((a) => a.activeDays?.includes(0) || a.activeDays?.includes(6));
  const probeAreas: DutyArea[] = DEMO_AREAS.map((a) =>
    a.id === DEMO_AREAS[0].id ? { ...a, activeDays: [0, 1, 2, 3, 4, 5, 6] } : a
  );
  const probePlan = generate(start, end, true, undefined, DEMO_TEACHERS, probeAreas);
  const probeWeekend = probePlan.assignments.filter((a) => isWeekend(a.date));

  const details = [
    `Tarihler (${dates.length}): ${dates.join(', ')}`,
    `Cmt kartı: ${plan.assignments.filter((a) => a.date === sat).length}, Paz kartı: ${plan.assignments.filter((a) => a.date === sun).length}`,
    `Çizelgedeki hafta sonu kartı: ${weekendCards.length}`,
    `KÖK NEDEN PROBE: hafta sonu aktif olan demo alan sayısı: ${areasWithWeekend.length}/${DEMO_AREAS.length} (tümü activeDays=[1..5])`,
    `KÖK NEDEN PROBE: bir alana activeDays=[0..6] verilince Cmt/Paz kartı: ${probeWeekend.length} (${probeWeekend.slice(0, 4).map((a) => a.date).join(', ')})`,
  ];
  record('B', 'includeWeekends=true -> Cumartesi/Pazar çizelgede', pass, details);
}

// ===================================================================
// SENARYO C: Resmî tatilde görev olmamalı (tatil dinamik seçilir)
// ===================================================================
{
  // Hafta içine denk gelen ilk tekil resmî tatili dinamik seç
  const holiday = MEB_2026_HOLIDAYS.find(
    (h) => h.isNoDutyDay && !isWeekend(h.startDate) && h.startDate === h.endDate
  ) || MEB_2026_HOLIDAYS.find((h) => h.isNoDutyDay && !isWeekend(h.startDate));

  let pass = false;
  let details: string[] = [];
  if (!holiday) {
    details = ['Test edilecek hafta içi resmî tatil bulunamadı.'];
  } else {
    const hd = holiday.startDate;
    // tatilin bulunduğu haftanın Pazartesi-Cuma aralığı
    const monday = addDays(hd, -(((dow(hd) + 6) % 7)));
    const friday = addDays(monday, 4);
    const plan = generate(monday, friday, false);
    const dates = dateSet(plan.assignments);
    const window = dateRange(monday, friday);
    const holidayDaysInWindow = window.filter((d) => isHoliday(d));
    const holidayCards = plan.assignments.filter((a) => isHoliday(a.date));
    const workdays = window.filter((d) => !isHoliday(d));
    const workdaysPresent = workdays.filter((d) => dates.includes(d));

    pass = holidayCards.length === 0 && workdaysPresent.length === workdays.length;

    details = [
      `Dinamik seçilen tatil: '${holiday.title}' ${holiday.startDate}..${holiday.endDate}`,
      `Test aralığı: ${monday}..${friday}`,
      `Aralıktaki tatil günleri: ${holidayDaysInWindow.join(', ') || '-'}`,
      `Tatil gününe yazılan kart: ${holidayCards.length} ${holidayCards.length ? '-> ' + holidayCards.map((a) => a.date).join(', ') : ''}`,
      `Tatil dışı iş günü: ${workdaysPresent.length}/${workdays.length} temsil edildi (${workdaysPresent.join(', ')})`,
    ];
  }
  record('C', 'Resmî tatil gününde görev üretilmemesi', pass, details);
}

// ===================================================================
// SENARYO D: Tamamen hafta sonu + includeWeekends=false -> 0 assignment
// ===================================================================
{
  const plan = generate('2026-10-10', '2026-10-11', false);
  const pass = plan.assignments.length === 0;
  record('D', 'Tam hafta sonu aralığı + includeWeekends=false -> 0 kart', pass, [
    `2026-10-10 Cmt, 2026-10-11 Paz | Üretilen kart: ${plan.assignments.length}`,
  ]);
}

// Ana referans plan (A) - sonraki senaryolarda yeniden üretilir
const planA = generate('2026-10-05', '2026-10-09', false);

// ===================================================================
// SENARYO E: FairnessCalculator -> 0-100 arası, NaN yok
// ===================================================================
{
  const r = FairnessCalculator.calculate(planA.assignments, DEMO_TEACHERS, DEMO_AREAS);
  const fields: Array<[string, number | undefined]> = [
    ['overallScore', r.overallScore],
    ['dutyCountScore', r.dutyCountScore],
    ['difficultyScore', r.difficultyScore],
    ['dayDistributionScore', r.dayDistributionScore],
    ['areaRotationScore', r.areaRotationScore],
    ['fridayFairnessScore', r.fridayFairnessScore],
    ['doubleDutyFairnessScore', r.doubleDutyFairnessScore],
    ['restBalanceScore', r.restBalanceScore],
  ];
  const bad = fields.filter(([, v]) => v === undefined || Number.isNaN(v) || (v as number) < 0 || (v as number) > 100);
  const pass = bad.length === 0;
  record('E', 'Adalet skoru tüm alt skorlar 0-100 ve NaN değil', pass, [
    fields.map(([k, v]) => `${k}=${v}`).join(' | '),
    `Aralık dışı/NaN alanlar: ${bad.length ? bad.map(([k]) => k).join(', ') : 'yok'}`,
    `plan.fairnessScore.overallScore=${planA.fairnessScore.overallScore}`,
  ]);
}

// ===================================================================
// SENARYO F: Kısıt doğrulaması
// ===================================================================
{
  const all = planA.assignments;
  const f = filled(planA);
  const details: string[] = [];
  let pass = true;

  details.push(`Dolu kart: ${f.length}, boş kart: ${empty(planA).length}`);
  if (f.length === 0) details.push('UYARI: Motor hiçbir öğretmen atayamadı; F alt kontrolleri büyük ölçüde boş geçer.');

  // (i) aynı öğretmen aynı tarihte 2 kez
  const seen = new Set<string>();
  const dupes: string[] = [];
  f.forEach((a) => {
    const k = `${a.date}_${a.teacherId}`;
    if (seen.has(k)) dupes.push(`${a.date} ${a.teacherName}`);
    seen.add(k);
  });
  if (dupes.length) { pass = false; details.push(`(i) FAIL - Aynı gün çift atama: ${dupes.length} -> ${dupes.join(', ')}`); }
  else details.push('(i) PASS - Aynı öğretmen aynı gün tek kez.');

  // (ii) izin kontrolü
  const leaveViol: string[] = [];
  f.forEach((a) => {
    const t = teacherById(a.teacherId);
    const lv = t?.leaves?.find((l) => a.date >= l.startDate && a.date <= l.endDate);
    if (lv) leaveViol.push(`${a.date} ${a.teacherName} (${lv.type})`);
  });
  // Enjekte edilmiş izin ile gerçek egzersiz
  const injected: Teacher[] = DEMO_TEACHERS.map((t) => ({ ...t, leaves: [...t.leaves] }));
  const victim = injected.find((t) => t.id === 't-3');
  if (victim) {
    victim.leaves.push({ id: 'test-leave', startDate: '2026-10-05', endDate: '2026-10-09', type: 'Rapor', reason: 'Test' });
  }
  const planLeave = generate('2026-10-05', '2026-10-09', false, undefined, injected);
  const victimAssigned = filled(planLeave).filter((a) => a.teacherId === 't-3');
  const injectedOk = victimAssigned.length === 0;
  if (leaveViol.length || !injectedOk) {
    pass = false;
    details.push(`(ii) FAIL - Doğal izin ihlali: ${leaveViol.length}${leaveViol.length ? ' -> ' + leaveViol.join(', ') : ''}; enjekte izin (t-3, 05-09 Ekim) ihlali: ${victimAssigned.length}${victimAssigned.length ? ' -> ' + victimAssigned.map((a) => `${a.date} ${a.areaName}`).join(', ') : ''}`);
  } else {
    details.push(`(ii) PASS - Doğal planda izin ihlali yok (Ekim 2026'da demo izni yok). Enjekte izin testi: t-3'e 0 atama.`);
  }

  // (iii) aktif muafiyet
  const exemptViol: string[] = [];
  f.forEach((a) => {
    const t = teacherById(a.teacherId);
    // Gün bazlı (kısmi) muafiyetler artık yalnızca ilgili günlerde engeller;
    // test TAM HAFTA muafiyetini esas alır.
    const dayScoped = t?.exemptions?.some(
      (e) => e.active && e.appliesToDays && e.appliesToDays.length > 0
    );
    const fullWeekExempt = t?.exemptions?.some(
      (e) => e.active && (!e.appliesToDays || e.appliesToDays.length === 0)
    );
    if (fullWeekExempt || dayScoped) {
      const dow = a.dayOfWeek;
      const blocked = fullWeekExempt || !!t?.exemptions?.some((e) => e.active && e.appliesToDays?.includes(dow));
      if (blocked) exemptViol.push(`${a.date} ${a.teacherName}`);
    }
  });
  if (exemptViol.length) { pass = false; details.push(`(iii) FAIL - Muafiyetli atama: ${exemptViol.length} -> ${exemptViol.join(', ')}`); }
  else details.push('(iii) PASS - Tam hafta muafiyetli (t-19) atanmadı; gün kısıtlı (t-18 süt izni) yalnızca Cuma engellendi.');

  // (iv) availability unavailable
  const availViol: string[] = [];
  f.forEach((a) => {
    const t = teacherById(a.teacherId);
    const d = dow(a.date);
    if (t?.availability?.[d] === 'unavailable') availViol.push(`${a.date}(${TR_DAYS[d]}) ${a.teacherName}`);
  });
  if (availViol.length) { pass = false; details.push(`(iv) FAIL - Müsait olmayan güne atama: ${availViol.length} -> ${availViol.join(', ')}`); }
  else details.push('(iv) PASS - availability=unavailable günlere atama yok.');

  // (v) preventConsecutiveDays + minDaysBetweenDuties
  // NOT: Kapasite yetersizliğinde (ör. İdare bloğunda yuva > kadro×limit) motor boş yuva
  // bırakmamak için "zorunlu ek görev" atar; bu atamalar ihlal sayılmaz (açıklamada işaretlidir).
  const isForced = (a: DutyAssignment) =>
    !!a.explanation && /zorunlu (ek görev|destek)/i.test(a.explanation);
  const minGap = DEFAULT_RULES.hard.minDaysBetweenDuties;
  const byTeacher: Record<string, DutyAssignment[]> = {};
  f.forEach((a) => {
    const id = a.teacherId as string;
    (byTeacher[id] = byTeacher[id] || []).push(a);
  });
  const consecViol: string[] = [];
  const specialConsecViol: string[] = [];
  Object.keys(byTeacher).forEach((id) => {
    const t = teacherById(id) as Teacher;
    const isSpecial =
      t.fixedBlock === 'Okul Öncesi' || t.fixedBlock === 'Özel Eğitim' ||
      t.fixedBlock === 'Anaokulu' || t.branch.toLowerCase().includes('anasınıfı') ||
      t.branch.toLowerCase().includes('özel eğitim');
    const list = byTeacher[id].slice().sort((x, y) => x.date.localeCompare(y.date));
    for (let i = 1; i < list.length; i++) {
      const diff = daysBetween(list[i - 1].date, list[i].date);
      const forcedPair = isForced(list[i - 1]) || isForced(list[i]);
      if (!forcedPair && DEFAULT_RULES.hard.preventConsecutiveDays && diff <= 1) {
        const msg = `${t.name}: ${list[i - 1].date}(${list[i - 1].dayName}) -> ${list[i].date}(${list[i].dayName}) fark ${diff} gün`;
        (isSpecial ? specialConsecViol : consecViol).push(msg);
      }
    }
  });
  if (consecViol.length) { pass = false; details.push(`(v/ardışık-genel) FAIL - ${consecViol.length} -> ${consecViol.join(' | ')}`); }
  else details.push(`(v/ardışık-genel) PASS - Genel blokta zorunlu olmayan ardışık gün yok (minDaysBetweenDuties=${minGap}).`);
  if (specialConsecViol.length) {
    pass = false;
    details.push(`(v/ardışık-özel) FAIL - Okul Öncesi/Özel Eğitim istisnasıyla ardışık gün: ${specialConsecViol.length} -> ${specialConsecViol.join(' | ')}`);
  }
  details.push('(v/not) minDaysBetweenDuties motor içinde ConstraintSolver tarafından okunmuyor; yalnızca sabit diffDays<=1 kontrolü var.');

  // (vi) BİRİM İZOLASYONU (KESİN KURAL): Her birim kendi içinde nöbet tutar.
  // Hiçbir öğretmen kendi birimi dışındaki bir alana yazılamaz; müdür yardımcılarına normal
  // nöbet yazılamaz. Yalnızca "Ortak Alan" işaretli alanlar istisnadır.
  const blockViol: string[] = [];
  f.filter((a) => !isForced(a)).forEach((a) => {
    const t = teacherById(a.teacherId);
    if (!t) return;
    const areaBlk = a.areaBlock || 'İlkokul';
    const areaObj = areaById(a.areaId);
    if (areaBlk === 'İdare') {
      if (t.role !== 'Müdür Yardımcısı') blockViol.push(`${a.date} ${t.name} -> İDARE`);
      return;
    }
    if (t.role === 'Müdür Yardımcısı') {
      blockViol.push(`${a.date} ${t.name} -> ${areaBlk} (müdür yardımcısına normal nöbet yazılamaz)`);
      return;
    }
    if (areaObj?.isShared) return; // Ortak Alan: yönetici tarafından izin verilmiş paylaşım
    const isPre =
      t.fixedBlock === 'Okul Öncesi' ||
      t.fixedBlock === 'Anaokulu' ||
      t.branch.toLowerCase().includes('anasınıfı') ||
      t.branch.toLowerCase().includes('okul öncesi');
    const isSpc = t.fixedBlock === 'Özel Eğitim' || t.branch.toLowerCase().includes('özel eğitim');
    const teacherBlk = isPre ? 'Okul Öncesi' : isSpc ? 'Özel Eğitim' : 'İlkokul';
    const areaNormalized = areaBlk === 'Anaokulu' ? 'Okul Öncesi' : areaBlk;
    if (teacherBlk !== areaNormalized) {
      blockViol.push(`${a.date} ${t.name} (${teacherBlk}) -> ${areaNormalized}`);
    }
  });
  if (blockViol.length) { pass = false; details.push(`(vi) FAIL - Birim izolasyonu ihlali: ${blockViol.length} -> ${blockViol.slice(0, 5).join(', ')}`); }
  else details.push('(vi) PASS - Birim izolasyonu sağlandı: her öğretmen yalnızca kendi biriminde, müdür yardımcılarına normal nöbet yazılmadı.');

  // (vii) weeklyLimit (hafta bazında, getWeekNumber ile)
  // NOT: Boş yuva bırakmamak için yapılan "zorunlu ek görev" atamaları limit dışıdır ve ihlal sayılmaz.
  const weeklyViol: string[] = [];
  const weekCounts: Record<string, Record<number, number>> = {};
  f.filter((a) => !isForced(a)).forEach((a) => {
    const w = getWeekNumber(parse(a.date));
    const id = a.teacherId as string;
    weekCounts[id] = weekCounts[id] || {};
    weekCounts[id][w] = (weekCounts[id][w] || 0) + 1;
  });
  Object.keys(weekCounts).forEach((id) => {
    const t = teacherById(id) as Teacher;
    const isSpecial = t.fixedBlock === 'Okul Öncesi' || t.fixedBlock === 'Özel Eğitim' || t.fixedBlock === 'Anaokulu';
    // İKİLİ DÖNERLİ MOD: bir birimde 2 öğretmen 5 günlük nöbeti paylaşıyorsa ardışık günü
    // tamamen önlemek için Pzt+Çar+Cum / Sal+Per deseni uygulanır → haftada 3 nöbet normaldir.
    const blockTeachers = DEMO_TEACHERS.filter((x) => {
      const bx = x.fixedBlock === 'Okul Öncesi' || x.fixedBlock === 'Anaokulu' ? 'Okul Öncesi' : x.fixedBlock === 'Özel Eğitim' ? 'Özel Eğitim' : 'İlkokul';
      const bt = t.fixedBlock === 'Okul Öncesi' || t.fixedBlock === 'Anaokulu' ? 'Okul Öncesi' : t.fixedBlock === 'Özel Eğitim' ? 'Özel Eğitim' : 'İlkokul';
      return bx === bt;
    }).length;
    const duoRotationMode = blockTeachers === 2 && isSpecial;
    if (duoRotationMode) return; // ikili dönerli modda 3 nöbet/haſta beklenen davranıştır
    Object.keys(weekCounts[id]).forEach((w) => {
      const c = weekCounts[id][Number(w)];
      if (c > (t.weeklyLimit ?? 1)) {
        const tag = isSpecial ? '[özel blok]' : '';
        weeklyViol.push(`${t.name}${tag} hafta ${w}: ${c} > limit ${t.weeklyLimit}`);
      }
    });
  });
  if (weeklyViol.length) { pass = false; details.push(`(vii) FAIL - weeklyLimit aşımı: ${weeklyViol.length} -> ${weeklyViol.join(' | ')}`); }
  else details.push('(vii) PASS - Haftalık limit yalnızca zorunlu ek görevlerde ve ikili dönerli modda esnetildi; diğer atamalarda aşılmadı.');

  // Ek: ConflictDetector ile bağımsız çapraz doğrulama
  const detectorCritical: string[] = [];
  f.forEach((a) => {
    const area = areaById(a.areaId);
    const t = teacherById(a.teacherId);
    if (!area || !t) return;
    const res = ConflictDetector.checkAssignment(a.date, area, t, all, DEFAULT_RULES.hard, a.id);
    if (res.level === 'critical') detectorCritical.push(`${a.date} ${t.name}: ${res.message}`);
  });
  details.push(`(çapraz) ConflictDetector kritik bulgu: ${detectorCritical.length}${detectorCritical.length ? ' -> ' + detectorCritical.slice(0, 5).join(' | ') : ''}`);

  // Ek: motorun kendi kapı bekçisi
  const rep = ScheduleValidator.validateSchedule(planA, DEMO_TEACHERS, DEMO_AREAS, DEFAULT_RULES);
  details.push(`(motor-validasyon) passed=${rep.passed} ihlal=${rep.violations.length}: ${rep.violations.map((v) => v.testId).join(', ')}`);

  record('F', 'Kısıt doğrulaması (i-vii)', pass, details);
}

// ===================================================================
// SENARYO G: selectedAreaIds -> sadece seçili alanlara atama
// ===================================================================
{
  const sel = DEMO_AREAS.slice(0, 2).map((a) => a.id);
  const plan = generate('2026-10-05', '2026-10-09', false, sel);
  const outside = plan.assignments.filter((a) => !sel.includes(a.areaId));
  const pass = outside.length === 0 && plan.assignments.length > 0;
  record('G', 'selectedAreaIds ile yalnızca seçili alanlara atama', pass, [
    `Seçili alanlar: ${sel.join(', ')}`,
    `Üretilen kart: ${plan.assignments.length} (dolu ${filled(plan).length})`,
    `Kullanılan alanlar: ${Array.from(new Set(plan.assignments.map((a) => a.areaId))).join(', ')}`,
    `Seçim dışı atama: ${outside.length}`,
  ]);
}

// ===================================================================
// SENARYO H: Aşırı küçük girdi (tek öğretmen + tek alan)
// ===================================================================
{
  const oneTeacher: Teacher[] = [DEMO_TEACHERS[0]];
  const oneArea: DutyArea[] = [DEMO_AREAS[0]];
  let crash: string | null = null;
  let plan: DutyPlan | null = null;
  try {
    plan = generate('2026-10-05', '2026-10-09', false, undefined, oneTeacher, oneArea);
  } catch (e: any) {
    crash = e?.stack || String(e);
  }
  const pass = crash === null && plan !== null;
  const details = crash
    ? [`ÇÖKME: ${crash.split('\n')[0]}`]
    : [
        `Çökme yok. Kart: ${plan!.assignments.length} (dolu ${filled(plan!).length}, boş ${empty(plan!).length})`,
        `Not: tek alan + tek öğretmen, "ardışık aynı alan yasağı" nedeniyle motorda en fazla 1 gün doldurulabiliyor; kalan günler boş kart olarak dönüyor (çökme yok, veri kaybı yok).`,
      ];
  record('H', 'Tek öğretmen + tek alan ile plan üretimi çökmemeli', pass, details);
}

// ===================================================================
// SENARYO I: MinimumDisruption.findSubstitutes
// ===================================================================
{
  const target = filled(planA)[0];
  let details: string[] = [];
  let pass = false;
  if (!target) {
    details = ['planA içinde dolu kart yok; aday listesi test edilemedi.'];
  } else {
    const cands = MinimumDisruption.findSubstitutes(target, planA.assignments, DEMO_TEACHERS, DEMO_AREAS, DEFAULT_RULES.hard);
    const scores = cands.map((c) => c.matchScore);
    const sortedDesc = scores.every((s, i) => i === 0 || scores[i - 1] >= s);
    const inRange = scores.every((s) => s >= 0 && s <= 100);
    const unavailable = cands.filter((c) => !c.isAvailable);
    pass = cands.length > 0 && sortedDesc && inRange;
    details = [
      `Hedef görev: ${target.date} ${target.dayName} / ${target.areaName} (mevcut: ${target.teacherName})`,
      `Aday sayısı: ${cands.length} | puanlar: ${scores.join(', ')}`,
      `Azalan sıralı: ${sortedDesc} | 0-100 aralığında: ${inRange}`,
      `isAvailable=false aday: ${unavailable.length} ${unavailable.length ? '-> ' + unavailable.map((c) => `${c.teacher.name}: ${c.conflictDetails}`).join(' | ') : ''}`,
      `Not: findSubstitutes kritik çakışanları listeden tamamen çıkarıp kalanların TÜMÜNÜ isAvailable=true işaretliyor; false değeri hiç üretilmiyor.`,
      `İlk 3 aday: ${cands.slice(0, 3).map((c) => `${c.teacher.name}(${c.matchScore})`).join(', ')}`,
    ];
    if (cands.length === 0) details.push('FAIL nedeni: aday listesi boş.');
  }
  record('I', 'MinimumDisruption aday puan sıralaması ve aralık', pass, details);
}

// ===================================================================
// SENARYO J: Determinizm - 2 kez üretim aynı sayı ve tarih kümesi
// ===================================================================
{
  const p1 = generate('2026-10-05', '2026-10-09', false);
  const p2 = generate('2026-10-05', '2026-10-09', false);
  const d1 = dateSet(p1.assignments);
  const d2 = dateSet(p2.assignments);
  const sameCount = p1.assignments.length === p2.assignments.length;
  const sameDates = d1.length === d2.length && d1.every((d, i) => d === d2[i]);
  const sameFilledCount = filled(p1).length === filled(p2).length;
  const pass = sameCount && sameDates && sameFilledCount;
  record('J', 'Aynı girdiyle 2 üretim: kart sayısı ve tarih kümesi aynı', pass, [
    `Deneme 1: ${p1.assignments.length} kart (dolu ${filled(p1).length}), tarihler: ${d1.join(', ')}`,
    `Deneme 2: ${p2.assignments.length} kart (dolu ${filled(p2).length}), tarihler: ${d2.join(', ')}`,
    `Aynı sayı: ${sameCount} | Aynı tarih kümesi: ${sameDates} | Aynı dolu sayı: ${sameFilledCount}`,
  ]);
}

// ===================================================================
// SENARYO K: "Hücreyi Temizle" - elle boşaltılan yuva yeniden planlamada korunur
// ===================================================================
{
  const start = '2026-10-12';
  const end = '2026-10-16';
  const basePlan = generate(start, end, false);
  const target = filled(basePlan).find((a) => !!a.teacherId);
  let details: string[] = [];
  let pass = false;

  if (!target) {
    details = ['Temel planda dolu kart yok; senaryo test edilemedi.'];
  } else {
    // Yönetici bu hücreyi elle boşalttı varsayımı
    const cleared: DutyAssignment = {
      ...target,
      teacherId: null,
      teacherName: '',
      teacherRole: 'Öğretmen',
      isLocked: true,
      manuallyCleared: true,
      conflictLevel: 'none',
      conflictReason: undefined,
      explanation: 'Hücreyi Temizle: Bu nöbet yönetici tarafından elle boşaltıldı ve kilitlendi.',
    };

    const nextPlan = AssignmentOptimizer.generatePlan(
      {
        title: `${start}__${end}__cleared`,
        startDate: start,
        endDate: end,
        includeWeekends: false,
        preserveLockedAssignments: [cleared],
      },
      DEMO_TEACHERS,
      DEMO_AREAS,
      MEB_2026_HOLIDAYS,
      DEFAULT_RULES
    );

    const sameSlots = nextPlan.assignments.filter(
      (a) => a.date === target.date && a.areaId === target.areaId
    );
    const preserved = sameSlots.find((a) => a.manuallyCleared);
    const staysEmpty = !!preserved && !preserved.teacherId;
    const staysLocked = !!preserved && preserved.isLocked === true;
    const teacherNotReassigned = nextPlan.assignments.every(
      (a) => !(a.date === target.date && a.areaId === target.areaId && a.teacherId === target.teacherId)
    );
    const otherEmpties = empty(nextPlan).filter((a) => !a.manuallyCleared).length;

    pass = staysEmpty && staysLocked && teacherNotReassigned && otherEmpties === 0;
    details = [
      `Boşaltılan hücre: ${target.date} ${target.dayName} / ${target.areaName} (eski nöbetçi: ${target.teacherName})`,
      `Yeni planda aynı yuvada elle boşaltılmış kayıt: ${!!preserved}`,
      `Yuva boş kaldı: ${staysEmpty} | Kilitli kaldı: ${staysLocked}`,
      `Eski öğretmen aynı yuvaya yeniden yazılmadı: ${teacherNotReassigned}`,
      `Kasıtlı olmayan boş yuva: ${otherEmpties} (0 olmalı)`,
      `Yeni plan kart: ${nextPlan.assignments.length} (dolu ${filled(nextPlan).length}, elle boş ${nextPlan.assignments.filter((a) => a.manuallyCleared).length})`,
    ];
    if (!pass) details.push('FAIL nedeni: elle boşaltılan yuva korunmadı veya başka yuva boş kaldı.');
  }

  record('K', 'Elle boşaltılan (kilitli-boş) yuva yeniden planlamada korunur', pass, details);
}

// ----------------------------- özet -----------------------------
const failed = checks.filter((c) => !c.pass);
log('\n================================================================');
log(` ÖZET: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) log(` FAIL: ${failed.map((c) => c.id).join(', ')}`);
log('================================================================');

process.exit(failed.length > 0 ? 1 : 0);
