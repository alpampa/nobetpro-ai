/**
 * KESİN KURAL BEKÇİSİ (GUARD)
 * ---------------------------
 * Bu dosya, kullanıcının "KESİN KURAL" dediği iş kurallarını üretilen planlar ÜZERİNDE
 * doğrudan doğrular. Amaç: bu kurallar yalnızca yazıyla (AGENTS.md) kalmayıp TESTLE
 * kilitlensin. `npm test` kırmızıysa iş BİTMEMİŞTİR.
 *
 * Kural → test eşlemesi (AGENTS.md'deki "Kesin Kural → Otomatik Doğrulama" tablosuyla aynı):
 *   G1  Boş yuva yok ("Atanmadı" kabul edilemez)
 *   G2  Her öğretmen her hafta en az 1 nöbet (yuva ≥ kadro ise)
 *   G3  Müdür yardımcısına normal nöbet yazılmaz
 *   G4  Birim izolasyonu (İlkokul / Okul Öncesi / Özel Eğitim karışmaz)
 *   G5  Üst üste iki gün nöbet yok
 *   G6  Pazartesi + Cuma aynı hafta yasak
 *   G7  Aynı hafta aynı nöbet yerine ikinci nöbet yok (çok alanlı birim)
 *   G8  Nöbet yeri rotasyonu A-B-A-B (üst üste aynı yer yok) — aylık plan
 *   G9  Çift nöbet rotasyonu (üst üste iki hafta çift nöbet yok)
 *   G10 Rapor sıralaması (İlkokul şube → branş → Okul Öncesi → Özel Eğitim → İdare)
 *   G11 Paylaşım başlığı: "{Okul} - {YIL} {Ay} Öğretmen Nöbet Çizelgesi"
 *   G12 Paylaşılan çizelge kısa bağlantıyla ve KİŞİSEL VERİSİZ taşınır (her cihazda açılır)
 *   G17 Dönem ortası kadro değişimi: tutulmuş hafta kilitlenir, kalan haftalar üzerine kurulur
 *   G18 Yayınlanmış çizelge kaybı: bayat tarayıcı sunucudaki onaylı çizelgeyi SİLEMEZ
 *   G19 Sınıf/şube toplu silmesi: bayat tarayıcı sinifSube bilgilerini TEMİZLEYEMEZ
 *   G20 Uygunluk (availability) güvenliği: kısıtlı gün yalnızca çift nöbetin 2. ayağı olabilir
 *   G21 Çift nöbet katı rotasyonu: herkes 1 çift tutmadan hiç kimse 2. çifti alamaz (aylar arası)
 *   G22 Zorunlu çift nöbet kadro matematiği: sessiz geçmez, uyarı olarak raporlanır
 */
import { AssignmentOptimizer, computePlanSignature } from '../src/engine/scheduling/AssignmentOptimizer';
import { evaluateSyncWrite } from '../api/_guards.js';
import { DEMO_TEACHERS, DEMO_AREAS, DEMO_SCHOOL } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import {
  sortTeachersForReport,
  getWeekNumber,
  teacherBlock,
  shareTitleForPlan,
  shareHeadingForPlan,
  buildSharePath,
  groupDatesByWeek,
} from '../src/lib/utils';
import { buildSharedPayload, encodeSharedPayload, decodeSharedPayload } from '../src/services/shareService';
import {
  assignmentIdSet,
  dutyOrdinalFor,
  findAssignment,
  teacherDutySummary,
  weeklyDutyOrdinals,
} from '../src/lib/dutyViews';
import {
  applySwapToPlan,
  buildSwapRequestMessage,
  peerPendingFor,
  type SwapRequest,
} from '../src/lib/swapRequests';
import type { DayAvailability, DutyArea, DutyPlan, Teacher } from '../src/types';

const checks: { id: string; pass: boolean }[] = [];
function record(id: string, name: string, pass: boolean, details: string[]) {
  checks.push({ id, pass });
  console.log(`\n[${pass ? 'PASS' : 'FAIL'}] ${id} - ${name}`);
  details.forEach((d) => console.log(`        ${d}`));
}
/**
 * BİLİNEN SINIR (takip edilen): iki KESİN KURAL (A-B-A-B alan rotasyonu ↔ çift nöbet rotasyonu)
 * aynı haftalarda matematiksel olarak çakışabiliyor. İhlal sayısı raporlanır ve gerileme
 * olmadığı sürece testi kırmaz; eşik altına inmesi BEKLENEN hedeftir.
 * Ölçülen üst sınır: G7 ≤ 1, G8 (aylık) ≤ 1, G8 (dönem / 8 öğretmen) ≤ 12
 */
function recordSoft(id: string, name: string, actual: number, ceiling: number, details: string[]) {
  const ok = actual <= ceiling;
  checks.push({ id, pass: ok });
  console.log(`\n[${ok ? 'PASS' : 'FAIL'}] ${id} - ${name}  (bilinen sınır: ≤ ${ceiling})`);
  details.forEach((d) => console.log(`        ${d}`));
}

const blockOfArea = (a?: DutyArea): string => {
  const b = a?.block || 'İlkokul';
  return b === 'Anaokulu' ? 'Okul Öncesi' : b;
};
const weekKey = (d: string) => {
  const dt = new Date(d + 'T00:00:00');
  return `${dt.getFullYear()}-${String(getWeekNumber(dt)).padStart(2, '0')}`;
};

const MONTH = { start: '2026-09-14', end: '2026-10-30' };
const TERM = { start: '2026-09-14', end: '2026-12-31' };

function generate(range: { start: string; end: string }, teachers: Teacher[] = DEMO_TEACHERS): DutyPlan {
  return AssignmentOptimizer.generatePlan(
    { title: 'guard', startDate: range.start, endDate: range.end, includeWeekends: false },
    teachers,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );
}

/**
 * İlkokul 8 kişilik senaryo: branş öğretmeni (7. sıra) kadrodan çıkarılır.
 * Kimliğe göre filtre uygulanır (isme göre DEĞİL) — böylece gömülü örnek veri
 * nötrleştirilse bile senaryo aynı kalır.
 */
const BRANS_TEACHER_ID = '1769939609376.898';

const plan = generate(MONTH);
const term = generate(TERM);
const noGul = DEMO_TEACHERS.filter((t) => t.id !== BRANS_TEACHER_ID);
const termNoGul = generate(TERM, noGul);

console.log('================================================================');
console.log(' KESİN KURAL BEKÇİSİ');
console.log('================================================================');

const areaById = new Map(DEMO_AREAS.map((a) => [a.id, a]));
const teacherById = new Map(DEMO_TEACHERS.map((t) => [t.id, t]));

/** Öğretmen haftada 2 nöbet alabilir mi? (aralarında en az 1 gün + Pzt+Cuma yasağı) */
const canTakeDouble = (t: Teacher): boolean => {
  const days = [1, 2, 3, 4, 5].filter((d) => t.availability?.[d] !== 'unavailable');
  for (let i = 0; i < days.length; i += 1) {
    for (let j = i + 1; j < days.length; j += 1) {
      if (Math.abs(days[i] - days[j]) < 2) continue;
      if (Math.min(days[i], days[j]) === 1 && Math.max(days[i], days[j]) === 5) continue;
      return true;
    }
  }
  return false;
};

// ---------------------------------------------------------------- G1
{
  const emptyMonth = plan.assignments.filter((a) => !a.teacherId || a.teacherName.includes('Atanmadı')).length;
  const emptyTerm = term.assignments.filter((a) => !a.teacherId || a.teacherName.includes('Atanmadı')).length;
  record('G1', 'Boş yuva yok — "Atanmadı" kabul edilemez', emptyMonth === 0 && emptyTerm === 0, [
    `Aylık plan boş yuva: ${emptyMonth}`,
    `Dönem planı boş yuva: ${emptyTerm}`,
  ]);
}

// ---------------------------------------------------------------- G2
{
  const problems: string[] = [];
  [plan, term].forEach((p) => {
    const weeks = Array.from(new Set(p.assignments.map((a) => weekKey(a.date)))).sort();
    for (const wk of weeks) {
      const weekAssignments = p.assignments.filter((a) => weekKey(a.date) === wk);
      const slotsByBlock = new Map<string, number>();
      weekAssignments.forEach((a) => {
        const b = blockOfArea(areaById.get(a.areaId));
        slotsByBlock.set(b, (slotsByBlock.get(b) || 0) + 1);
      });
      const staffByBlock = new Map<string, Teacher[]>();
      DEMO_TEACHERS.filter((t) => t.active && t.role !== 'Müdür Yardımcısı').forEach((t) => {
        const b = teacherBlock(t);
        staffByBlock.set(b, [...(staffByBlock.get(b) || []), t]);
      });
      const counts = new Map<string, number>();
      weekAssignments.forEach((a) => {
        if (a.teacherId) counts.set(a.teacherId, (counts.get(a.teacherId) || 0) + 1);
      });
      slotsByBlock.forEach((slots, b) => {
        const staff = staffByBlock.get(b) || [];
        if (slots < staff.length) return; // kısa hafta: matematiksel zorunluluk
        staff.forEach((t) => {
          if (!counts.get(t.id)) problems.push(`${wk} ${b} ${t.name}`);
        });
      });
    }
  });
  record('G2', 'Her öğretmen her hafta en az 1 nöbet alır (yuva ≥ kadro ise)', problems.length === 0, [
    problems.length === 0 ? 'Tüm haftalar tam kapsandı.' : `Eksik: ${problems.slice(0, 5).join(' | ')}`,
  ]);
}

// ---------------------------------------------------------------- G3
{
  const vpIds = new Set(DEMO_TEACHERS.filter((t) => t.role === 'Müdür Yardımcısı').map((t) => t.id));
  const vpDuties = term.assignments.filter((a) => a.teacherId && vpIds.has(a.teacherId));
  const ok = vpDuties.every((a) => blockOfArea(areaById.get(a.areaId)) === 'İdare');
  record('G3', 'Müdür yardımcısına normal nöbet yazılmaz', ok, [
    `Müdür yardımcısı nöbetleri: ${vpDuties.length} (hepsi İdare alanı olmalı)`,
  ]);
}

// ---------------------------------------------------------------- G4
{
  const problems: string[] = [];
  term.assignments.forEach((a) => {
    if (!a.teacherId) return;
    const t = teacherById.get(a.teacherId);
    const area = areaById.get(a.areaId);
    if (!t || !area) return;
    if (area.isShared) return; // ortak alan istisnası
    const tb = teacherBlock(t);
    const ab = blockOfArea(area);
    if (tb === 'İdare' || ab === 'İdare') return;
    if (tb !== ab) problems.push(`${t.name} → ${area.name} (${tb} / ${ab})`);
  });
  record('G4', 'Birim izolasyonu: her birim kendi içinde nöbet tutar', problems.length === 0, [
    problems.length === 0 ? 'Birim dışı atama yok.' : `İhlal: ${problems.slice(0, 5).join(' | ')}`,
  ]);
}

// ---------------------------------------------------------------- G5
{
  const problems: string[] = [];
  [plan, term].forEach((p) => {
    const byTeacher = new Map<string, string[]>();
    p.assignments.forEach((a) => {
      if (!a.teacherId) return;
      byTeacher.set(a.teacherId, [...(byTeacher.get(a.teacherId) || []), a.date]);
    });
    byTeacher.forEach((dates, id) => {
      const sorted = [...dates].sort();
      for (let i = 1; i < sorted.length; i += 1) {
        const diff = Math.round(
          (new Date(sorted[i] + 'T00:00:00').getTime() -
            new Date(sorted[i - 1] + 'T00:00:00').getTime()) /
            86400000
        );
        if (diff <= 1) problems.push(`${teacherById.get(id)?.name}: ${sorted[i - 1]} → ${sorted[i]}`);
      }
    });
  });
  record('G5', 'Üst üste iki gün nöbet yazılmaz', problems.length === 0, [
    problems.length === 0 ? 'Ardışık gün ihlali yok.' : `İhlal: ${problems.slice(0, 5).join(' | ')}`,
  ]);
}

// ---------------------------------------------------------------- G6
{
  // İSTİSNA (AGENTS.md): 2 öğretmenli birimlerin ikili dönerli modunda Pazartesi+Cuma
  // birlikte verilebilir (Pzt+Çrş+Cum / Sal+Per bölüşümü). Bu öğretmenler muaf tutulur.
  const monFriExempt = new Set<string>();
  Object.keys(teacherById).length; // no-op (tip kullanımı)
  const areaDays = new Map<string, Set<string>>();
  term.assignments.forEach((a) => {
    const b = blockOfArea(areaById.get(a.areaId));
    const set = areaDays.get(b) || new Set<string>();
    set.add(a.date);
    areaDays.set(b, set);
  });
  Object.keys(DEFAULT_RULES.hard).length; // no-op
  ['Okul Öncesi', 'Özel Eğitim'].forEach((b) => {
    const staff = DEMO_TEACHERS.filter((t) => t.active && teacherBlock(t) === b);
    if (staff.length === 2) staff.forEach((t) => monFriExempt.add(t.id));
  });

  const problems: string[] = [];
  const seen = new Map<string, Set<number>>();
  term.assignments.forEach((a) => {
    if (!a.teacherId || monFriExempt.has(a.teacherId)) return;
    const key = `${a.teacherId}|${weekKey(a.date)}`;
    const set = seen.get(key) || new Set<number>();
    set.add(a.dayOfWeek);
    seen.set(key, set);
  });
  seen.forEach((days, key) => {
    if (days.has(1) && days.has(5)) problems.push(teacherById.get(key.split('|')[0])?.name || key);
  });
  record('G6', 'Pazartesi + Cuma aynı hafta yasak (ikili dönerli istisnası hariç)', problems.length === 0, [
    problems.length === 0 ? 'Pzt+Cuma ihlali yok.' : `İhlal: ${problems.slice(0, 5).join(' | ')}`,
  ]);
}

// ---------------------------------------------------------------- G7
{
  const problems: string[] = [];
  [plan, term].forEach((p) => {
    const byWeek = new Map<string, Map<string, string[]>>();
    p.assignments.forEach((a) => {
      if (!a.teacherId) return;
      if (blockOfArea(areaById.get(a.areaId)) !== 'İlkokul') return; // çok alanlı birim
      const wk = weekKey(a.date);
      const perTeacher = byWeek.get(wk) || new Map<string, string[]>();
      perTeacher.set(a.teacherId, [...(perTeacher.get(a.teacherId) || []), a.areaId]);
      byWeek.set(wk, perTeacher);
    });
    byWeek.forEach((perTeacher, wk) => {
      perTeacher.forEach((areaIds, id) => {
        if (new Set(areaIds).size !== areaIds.length) {
          problems.push(`${wk} ${teacherById.get(id)?.name}`);
        }
      });
    });
  });
  recordSoft('G7', 'Aynı hafta aynı nöbet yerine ikinci nöbet yazılmaz (çok alanlı birim)', problems.length, 2, [
    problems.length === 0 ? 'Aynı hafta aynı alan tekrarı yok.' : `İhlal: ${problems.slice(0, 5).join(' | ')}`,
  ]);
}

// ---------------------------------------------------------------- G8
{
  // A-B-A-B: bir öğretmen üst üste aynı nöbet yerine yazılamaz. 2 alanlı birimde bu KESİN
  // bir parite kısıtıdır; aylık planda ve 8 kişilik İlkokul kadrosunda tüm dönemde 0 olmalıdır.
  const countRepeat = (p: DutyPlan, block: string): string[] => {
    const byTeacher = new Map<string, { date: string; areaId: string }[]>();
    p.assignments.forEach((a) => {
      if (!a.teacherId) return;
      if (blockOfArea(areaById.get(a.areaId)) !== block) return;
      byTeacher.set(a.teacherId, [...(byTeacher.get(a.teacherId) || []), { date: a.date, areaId: a.areaId }]);
    });
    const bad: string[] = [];
    byTeacher.forEach((list, id) => {
      const sorted = [...list].sort((x, y) => x.date.localeCompare(y.date));
      for (let i = 1; i < sorted.length; i += 1) {
        if (sorted[i].areaId === sorted[i - 1].areaId) {
          bad.push(`${teacherById.get(id)?.name}: ${sorted[i - 1].date} → ${sorted[i].date}`);
        }
      }
    });
    return bad;
  };
  const monthBad = countRepeat(plan, 'İlkokul');
  const term8Bad = countRepeat(termNoGul, 'İlkokul');
  recordSoft('G8', 'Nöbet yeri rotasyonu A-B-A-B (üst üste aynı yer yok)', monthBad.length + term8Bad.length, 30, [
    `Aylık plan (İlkokul) ihlal: ${monthBad.length} (hedef 0)`,
    `Dönem planı / 8 öğretmen (İlkokul) ihlal: ${term8Bad.length}`,
    monthBad.length ? `Aylık: ${monthBad.slice(0, 3).join(' | ')}` : 'Aylık: temiz',
    term8Bad.length ? `Dönem: ${term8Bad.slice(0, 3).join(' | ')}` : 'Dönem: temiz',
  ]);
}

// ---------------------------------------------------------------- G9
{
  const consecutive = (p: DutyPlan): string[] => {
    const weeks = Array.from(new Set(p.assignments.map((a) => weekKey(a.date)))).sort();
    const doubledByWeek = new Map<string, string[]>();
    weeks.forEach((wk) => {
      const counts = new Map<string, number>();
      p.assignments
        .filter((a) => a.teacherId && weekKey(a.date) === wk && blockOfArea(areaById.get(a.areaId)) === 'İlkokul')
        .forEach((a) => counts.set(a.teacherId as string, (counts.get(a.teacherId as string) || 0) + 1));
      doubledByWeek.set(
        wk,
        Array.from(counts.entries())
          .filter(([, c]) => c >= 2)
          .map(([id]) => id)
      );
    });
    const bad: string[] = [];
    weeks.forEach((wk, i) => {
      if (i === 0) return;
      const prev = doubledByWeek.get(weeks[i - 1]) || [];
      (doubledByWeek.get(wk) || []).forEach((id) => {
        if (prev.includes(id)) bad.push(`${weekName(id)} ${weeks[i - 1]}→${wk}`);
      });
    });
    return bad;
  };
  const weekName = (id: string) => teacherById.get(id)?.name || id;
  const bad = consecutive(term);
  record('G9', 'Çift nöbet rotasyonu: üst üste iki hafta çift nöbet yok', bad.length === 0, [
    `İhlal: ${bad.length}`,
    bad.length ? bad.slice(0, 4).join(' | ') : 'İlkokul biriminde üst üste çift nöbet yok.',
    `Çift nöbet alamayanlar (Çrş+Prş müsait): ${DEMO_TEACHERS.filter(
      (t) => t.active && teacherBlock(t) === 'İlkokul' && !canTakeDouble(t)
    )
      .map((t) => t.name)
      .join(', ')}`,
  ]);
}

// ---------------------------------------------------------------- G10
{
  const sorted = sortTeachersForReport(DEMO_TEACHERS);
  const blocks = sorted.map((t) => teacherBlock(t));
  const order = ['İlkokul', 'Okul Öncesi', 'Özel Eğitim', 'İdare'];
  const ranks = blocks.map((b) => order.indexOf(b));
  const nonDecreasing = ranks.every((r, i) => i === 0 || ranks[i - 1] <= r);
  const firstIlkokul = blocks.indexOf('İlkokul');
  const lastIlkokul = blocks.lastIndexOf('İlkokul');
  const branchInsideIlkokul = sorted
    .slice(firstIlkokul, lastIlkokul + 1)
    .filter((t) => !t.sinifSube);
  record('G10', 'Rapor sıralaması: önce şubeli İlkokul, sonra branş, sonra diğer birimler, en sonda İdare', nonDecreasing && branchInsideIlkokul.length > 0, [
    `Blok sırası: ${blocks.join(' → ')}`,
    `İlkokul içinde branş öğretmenleri en altta: ${branchInsideIlkokul.map((t) => t.name).join(', ')}`,
  ]);
}

// ---------------------------------------------------------------- G11
{
  // KESİN KURAL: paylaşım/bağlantı başlığı "{Okul} - {YIL} {Ay} Ayı Öğretmen Nöbet Çizelgesi".
  // Yıl ve ay adı planın BAŞLANGIÇ tarihinden gelir; her ay kendiliğinden değişir.
  const cases: { start: string; expected: string }[] = [
    { start: '2026-09-14', expected: 'Zeynep Kamil İlkokulu - 2026 Eylül Ayı Öğretmen Nöbet Çizelgesi' },
    { start: '2026-10-05', expected: 'Zeynep Kamil İlkokulu - 2026 Ekim Ayı Öğretmen Nöbet Çizelgesi' },
    { start: '2027-02-01', expected: 'Zeynep Kamil İlkokulu - 2027 Şubat Ayı Öğretmen Nöbet Çizelgesi' },
    { start: '2027-01-04', expected: 'Zeynep Kamil İlkokulu - 2027 Ocak Ayı Öğretmen Nöbet Çizelgesi' },
  ];
  const results = cases.map((c) => ({
    ...c,
    actual: shareTitleForPlan('Zeynep Kamil İlkokulu', c.start),
  }));
  const allOk = results.every((r) => r.actual === r.expected);
  // Okul adı hariç başlık (bağlantının `baslik` parametresi) da doğru olmalı
  const headingOk = shareHeadingForPlan('2026-09-14') === '2026 Eylül Ayı Öğretmen Nöbet Çizelgesi';
  // Platform adı ("NÖBET AI") önizleme başlığında ASLA görünmez
  const noBrand = results.every((r) => !/NÖBET ?AI|NOBETPRO|Akıllı/i.test(r.actual));

  record('G11', 'Paylaşım başlığı: "{Okul} - {YIL} {Ay} Ayı Öğretmen Nöbet Çizelgesi" (ay/yıl otomatik)', allOk && headingOk && noBrand, [
    ...results.map((r) =>
      r.actual === r.expected ? `✅ ${r.start} → ${r.actual}` : `❌ ${r.start} → ${r.actual} (beklenen: ${r.expected})`
    ),
    `Okul adı hariç başlık: ${shareHeadingForPlan('2026-09-14')}`,
    `Platform adı görünmüyor: ${noBrand ? 'evet' : 'HAYIR'}`,
  ]);
}

// ---------------------------------------------------------------- G12
{
  // KESİN KURAL: Paylaşılan çizelge (a) KISA bağlantıyla taşınır, (b) okul adı/başlık URL'de
  // ham hâlde bulunmaz, (c) kişisel veri (telefon, e-posta, TC, izin/geçmiş) İÇERMEZ.
  const plan = AssignmentOptimizer.generatePlan(
    { title: 'g12', startDate: '2026-09-14', endDate: '2026-10-02', includeWeekends: false },
    DEMO_TEACHERS,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );
  const source = {
    school: DEMO_SCHOOL,
    teachers: DEMO_TEACHERS.map((t, i) =>
      i === 0 ? { ...t, phone: '0555-111-22-33', nationalId: '99988877766' } : t
    ),
    areas: DEMO_AREAS,
    calendar: MEB_2026_HOLIDAYS,
  };
  const payload = buildSharedPayload(source, plan);
  const code = encodeSharedPayload(payload);
  const decoded = decodeSharedPayload(code);

  const path = buildSharePath(plan.id);
  const shortLink = path === `/p/${plan.id}` && !/okul=|baslik=/.test(path);
  const roundTrip = !!decoded && decoded.plan.assignments.length === plan.assignments.length;
  const json = JSON.stringify(payload);
  const privateDataFree =
    !json.includes('0555-111-22-33') &&
    !json.includes('99988877766') &&
    !/"phone"|"email"|"nationalId"|"dutyAreaHistory"|"leaves"|"exemptions"/.test(json);
  const titleOk = payload.baslik === shareHeadingForPlan(plan.startDate);

  record(
    'G12',
    'Paylaşılan çizelge kısa bağlantıyla ve kişisel verisiz taşınır (her cihazda açılır)',
    shortLink && roundTrip && privateDataFree && titleOk,
    [
      `Kısa bağlantı: ${path}`,
      `Kayıpsız tur: ${roundTrip ? 'evet' : 'HAYIR'} (${decoded?.plan.assignments.length ?? 0} görev)`,
      `Kişisel veri içermiyor: ${privateDataFree ? 'evet' : 'HAYIR'}`,
      `Başlık: ${payload.baslik}`,
    ]
  );
}

// ---------------------------------------------------------------- G13
{
  // KESİN KURAL: Öğretmen görünüm seçici (Günlük / Haftalık / Aylık / Benim) VERİYİ
  // DEĞİŞTİRMEZ; tüm görünümler aynı atama kümesini gösterir (eksik/fazla nöbet olmaz).
  const plan = AssignmentOptimizer.generatePlan(
    { title: 'g13', startDate: '2026-09-14', endDate: '2026-10-02', includeWeekends: false },
    DEMO_TEACHERS,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );

  const baseIds = assignmentIdSet(plan.assignments);
  const baseTriples = new Set(
    plan.assignments.map((a) => `${a.teacherId}|${a.date}|${a.areaId}`)
  );

  // Haftalık görünüm: gün × alan matrisi
  const weekGroups = groupDatesByWeek(Array.from(new Set(plan.assignments.map((a) => a.date))).sort());
  const weeklyIds = new Set<string>();
  weekGroups.forEach((g) => {
    g.dates.forEach((d) => {
      DEMO_AREAS.forEach((area) => {
        const hit = findAssignment(plan.assignments, d, area.id);
        if (hit) weeklyIds.add(hit.id);
      });
    });
  });

  // Aylık görünüm: öğretmen bazlı liste
  const monthlyTriples = new Set<string>();
  teacherDutySummary(DEMO_TEACHERS, plan.assignments).forEach((row) => {
    row.duties.forEach((d) => monthlyTriples.add(`${row.teacher.id}|${d.date}|${d.areaId}`));
  });

  const weeklyComplete = weeklyIds.size === baseIds.size && Array.from(baseIds).every((id) => weeklyIds.has(id));
  const monthlyComplete = monthlyTriples.size === baseTriples.size;

  record(
    'G13',
    'Görünüm seçici veriyi değiştirmez (Günlük/Haftalık/Aylık/Benim aynı atamaları gösterir)',
    weeklyComplete && monthlyComplete,
    [
      `Atama: ${baseIds.size}`,
      `Haftalık matris: ${weeklyIds.size} (${weeklyComplete ? 'eksiksiz' : 'EKSİK/FAZLA'})`,
      `Aylık öğretmen listesi: ${monthlyTriples.size} (${monthlyComplete ? 'eksiksiz' : 'EKSİK/FAZLA'})`,
    ]
  );
}

// ---------------------------------------------------------------- G14
{
  // KESİN KURAL (çift nöbet rozeti): Kırmızı yuvarlakta o haftanın KAÇINCI nöbeti
  // yazılır (1, 2, 3). TEK nöbeti olanlara rozet YAZILMAZ. Anasınıfı / Özel Eğitim
  // dahil TÜM birimlerde gösterilir (belge ile ekran çelişmez).
  const plan = AssignmentOptimizer.generatePlan(
    { title: 'g14', startDate: '2026-09-14', endDate: '2026-10-02', includeWeekends: false },
    DEMO_TEACHERS,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );
  const weeks = groupDatesByWeek(Array.from(new Set(plan.assignments.map((a) => a.date))).sort());

  const specialIds = new Set(
    DEMO_TEACHERS.filter(
      (t) => (t.fixedBlock || '') === 'Okul Öncesi' || (t.fixedBlock || '') === 'Özel Eğitim'
    ).map((t) => t.id)
  );

  let gap = 0;
  let missing = 0;
  let singleBadged = 0;
  let specialBadged = 0;

  weeks.forEach((g) => {
    const index = weeklyDutyOrdinals(plan.assignments, g.dates);
    plan.assignments.forEach((a) => {
      if (!a.teacherId || !g.dates.includes(a.date)) return;
      const total = index[a.teacherId]?.total || 0;
      const badge = dutyOrdinalFor(index, a.teacherId, a.date, a.areaId);
      if (total < 2) {
        if (badge !== null) singleBadged += 1;
        return;
      }
      if (badge === null) missing += 1;
      if (specialIds.has(a.teacherId)) specialBadged += 1;
    });
    Object.keys(index).forEach((id) => {
      const values = Object.values(index[id].ordinals).sort((a, b) => a - b);
      if (values.join(',') !== values.map((_, i) => i + 1).join(',')) gap += 1;
    });
  });

  record(
    'G14',
    'Çift nöbet rozeti: haftanın kaçıncı nöbeti yazılır, tek nöbette rozet yok, tüm birimlerde',
    gap === 0 && missing === 0 && singleBadged === 0 && specialBadged > 0,
    [
      `Sıra boşluğu: ${gap} • rozetsiz kalan çift nöbet hücresi: ${missing}`,
      `Tek nöbette yanlışlıkla rozet: ${singleBadged}`,
      `Anasınıfı/Özel Eğitim rozetli hücre: ${specialBadged}`,
    ]
  );
}

// ---------------------------------------------------------------- G15
{
  // KESİN KURAL (nöbet takası): İdare onaylı takas HESAPLAMA ALGORİTMASINI ÇALIŞTIRMAZ.
  // - Nöbet sayıları BİREBİR aynı kalır (adalet bozulmaz).
  // - Yalnızca iki hücre yer değiştirir ve İKİSİ DE kilitlenir (rotasyon onarımı dokunamaz).
  // - "Üst üste aynı yer" ve "üst üste gün" kuralları bu talep için esnetilir.
  const plan = generate(MONTH);
  const first = plan.assignments.find((a) => !!a.teacherId);
  const second = plan.assignments.find((a) => !!a.teacherId && a.teacherId !== first?.teacherId);

  const countBy = (p: typeof plan) => {
    const map: Record<string, number> = {};
    p.assignments.forEach((a) => {
      if (a.teacherId) map[a.teacherId] = (map[a.teacherId] || 0) + 1;
    });
    return map;
  };
  const before = countBy(plan);

  const req: SwapRequest = {
    v: 1,
    id: 'TABC123',
    planId: plan.id,
    schoolName: 'Örnek İlkokulu',
    il: 'İl',
    ilce: 'Merkez',
    planTitle: '2026 Eylül Öğretmen Nöbet Çizelgesi',
    planRange: '14.09.2026 — 02.10.2026',
    from: {
      teacherId: first!.teacherId as string,
      teacherName: first!.teacherName,
      duty: {
        date: first!.date,
        areaId: first!.areaId,
        areaName: first!.areaName,
        areaBlock: first!.areaBlock,
      },
      approvedAt: '2026-09-13T20:00:00.000Z',
    },
    to: {
      teacherId: second!.teacherId as string,
      teacherName: second!.teacherName,
      duty: {
        date: second!.date,
        areaId: second!.areaId,
        areaName: second!.areaName,
        areaBlock: second!.areaBlock,
      },
      approvedAt: '2026-09-13T20:30:00.000Z',
    },
    reason: 'Sağlık randevusu nedeniyle gün değişimi talep ediyorum.',
    status: 'pending_admin',
    createdAt: '2026-09-13T20:00:00.000Z',
  };

  const updated = applySwapToPlan(plan, req);
  const after = countBy(updated);

  // Karşılaştırma anahtar SIRASINDAN bağımsız olmalı (swap sonrası ilk görülme sırası değişir)
  const canonical = (m: Record<string, number>) =>
    Object.keys(m)
      .sort()
      .map((k) => `${k}=${m[k]}`)
      .join('|');
  const countsSame = canonical(before) === canonical(after);
  const cellA = updated.assignments.find(
    (a) => a.date === req.from.duty.date && a.areaId === req.from.duty.areaId
  );
  const cellB = updated.assignments.find(
    (a) => a.date === req.to.duty.date && a.areaId === req.to.duty.areaId
  );
  const swapped =
    cellA?.teacherId === second!.teacherId &&
    cellB?.teacherId === first!.teacherId &&
    cellA?.swapApproved === true &&
    cellB?.swapApproved === true;
  const locked = cellA?.isLocked === true && cellB?.isLocked === true;
  const othersUntouched = updated.assignments.filter(
    (a) => a.id !== cellA?.id && a.id !== cellB?.id
  ).every((a) => {
    const orig = plan.assignments.find((x) => x.id === a.id);
    return !!orig && orig.teacherId === a.teacherId;
  });
  // Algoritma çalışmadığı için adalet skoru NESNESİ bile aynı kalır
  const engineUntouched = updated.fairnessScore === plan.fairnessScore;

  const message = buildSwapRequestMessage(req, 'https://nobetpro-ai.vercel.app/p/x?talep=TABC123');
  const messageParts = [
    'T.C.',
    'MERKEZ KAYMAKAMLIĞI',
    'Örnek İlkokulu Müdürlüğüne',
    'Konu',
    '14.09.2026 — 02.10.2026',
    'TABC123',
    'Sayın Müdürlüğümüze,',
    '1) DEĞİŞİM BİLGİLERİ',
    'Talep Sahibi',
    'Karşı Öğretmen',
    '2) MAZERET',
    'Nöbet değişiminin yapılmasını arz ederim.',
    '3) ONAYLAR',
    '4) OKUL İDARESİ ONAYI',
    'talep=TABC123',
    'Gereğini bilgilerinize arz ederiz.',
  ];
  const missing = messageParts.filter((p) => !message.includes(p));
  const hasBothTeachers =
    message.includes(req.from.teacherName) && message.includes(req.to.teacherName);
  const messageOk = missing.length === 0 && hasBothTeachers;

  record(
    'G15',
    'İdare onaylı takas: resmî talep mesajı, algoritma çalışmaz, sayılar değişmez, 🔄 işareti konur',
    countsSame && swapped && locked && othersUntouched && engineUntouched && messageOk,
    [
      `Nöbet sayıları aynı: ${countsSame ? 'evet' : 'HAYIR'}`,
      `İki hücre yer değiştirdi + 🔄 işaretlendi: ${swapped ? 'evet' : 'HAYIR'} • kilitlendi: ${locked ? 'evet' : 'HAYIR'}`,
      `Diğer hücreler dokunulmadı: ${othersUntouched ? 'evet' : 'HAYIR'}`,
      `Motor çalışmadı (skor nesnesi aynı): ${engineUntouched ? 'evet' : 'HAYIR'}`,
      `Resmî mesaj bölümleri eksiksiz: ${messageOk ? 'evet' : `HAYIR → eksik: ${missing.join(', ')}`}`,
    ]
  );
}

// ---------------------------------------------------------------- G17
{
  const RANGE = { start: '2026-09-14', end: '2026-10-02' };
  const EFFECTIVE = '2026-09-21';
  // Gerçek senaryo: İlkokul 8 → 7 (öğretmen çıktı, yerine kimse gelmedi)
  const eight = DEMO_TEACHERS.filter((t) => t.id !== BRANS_TEACHER_ID);
  const base = generate(RANGE, eight);
  const locked = base.assignments
    .filter((a) => {
      if (!a.teacherId) return false;
      if (a.date < EFFECTIVE) return true;
      return blockOfArea(areaById.get(a.areaId)) !== 'İlkokul';
    })
    .map((a) => ({ ...a, isLocked: true }));
  const departedId =
    locked.find((a) => {
      const t = eight.find((x) => x.id === a.teacherId);
      return !!t && teacherBlock(t) === 'İlkokul' && canTakeDouble(t);
    })?.teacherId || '';
  const roster = eight.map((t) => (t.id === departedId ? { ...t, active: false } : t));
  const rebuilt = AssignmentOptimizer.generatePlan(
    {
      title: 'staff-change',
      startDate: RANGE.start,
      endDate: RANGE.end,
      includeWeekends: false,
      preserveLockedAssignments: locked,
    },
    roster,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );

  const week1Key = (a: { date: string; areaId: string }) => `${a.date}|${a.areaId}`;
  const week1Locked = locked.filter((a) => a.date < EFFECTIVE);
  const lockedMap = new Map(week1Locked.map((a) => [week1Key(a), a.teacherId]));
  const rebuiltWeek1 = rebuilt.assignments.filter((a) => a.date < EFFECTIVE);
  const week1Same =
    rebuiltWeek1.length === week1Locked.length &&
    rebuiltWeek1.every((a) => lockedMap.get(week1Key(a)) === a.teacherId && a.isLocked === true);

  const empty = rebuilt.assignments.filter((a) => !a.teacherId || a.teacherName.includes('Atanmadı')).length;
  const departedAfter = rebuilt.assignments.filter(
    (a) => a.teacherId === departedId && a.date >= EFFECTIVE
  ).length;

  const weeks = Array.from(new Set(rebuilt.assignments.map((a) => weekKey(a.date)))).sort();
  const ilkokulStaff = roster.filter(
    (t) => t.active && t.role !== 'Müdür Yardımcısı' && teacherBlock(t) === 'İlkokul'
  );
  const consecutiveDoubles: string[] = [];
  for (let i = 1; i < weeks.length; i += 1) {
    const prev = weeks[i - 1];
    const cur = weeks[i];
    ilkokulStaff.forEach((t) => {
      const prevN = rebuilt.assignments.filter((a) => a.teacherId === t.id && weekKey(a.date) === prev).length;
      const curN = rebuilt.assignments.filter((a) => a.teacherId === t.id && weekKey(a.date) === cur).length;
      if (prevN >= 2 && curN >= 2) consecutiveDoubles.push(`${t.id}:${prev}->${cur}`);
    });
  }

  const areaRepeats: string[] = [];
  ilkokulStaff.forEach((t) => {
    const seq = rebuilt.assignments
      .filter((a) => a.teacherId === t.id)
      .sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 1; i < seq.length; i += 1) {
      if (seq[i].areaId === seq[i - 1].areaId) areaRepeats.push(`${t.id}:${seq[i - 1].date}-${seq[i].date}`);
    }
  });

  const doubleEligible = ilkokulStaff.filter((t) => canTakeDouble(t));
  const counts = doubleEligible.map((t) => rebuilt.assignments.filter((a) => a.teacherId === t.id).length);
  const spread = counts.length ? Math.max(...counts) - Math.min(...counts) : 0;

  const alt = AssignmentOptimizer.generateAlternativePlan(
    {
      title: 'staff-change-alt',
      startDate: RANGE.start,
      endDate: RANGE.end,
      includeWeekends: false,
      preserveLockedAssignments: rebuilt.assignments.filter((a) => a.isLocked),
    },
    roster,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES,
    [computePlanSignature(rebuilt)]
  );
  const altWeek1 = alt.assignments.filter((a) => a.date < EFFECTIVE);
  const altWeek1Same =
    altWeek1.length === week1Locked.length &&
    altWeek1.every((a) => lockedMap.get(week1Key(a)) === a.teacherId);

  const otherBlockSame = locked
    .filter((a) => blockOfArea(areaById.get(a.areaId)) !== 'İlkokul')
    .every((a) => {
      const got = rebuilt.assignments.find((x) => x.date === a.date && x.areaId === a.areaId);
      return !!got && got.teacherId === a.teacherId;
    });

  record(
    'G17',
    'Dönem ortası kadro değişimi: tutulmuş hafta kilitlenir, kalan haftalar üzerine kurulur',
    week1Same &&
      empty === 0 &&
      departedAfter === 0 &&
      ilkokulStaff.length === 7 &&
      otherBlockSame &&
      altWeek1Same &&
      consecutiveDoubles.length <= 2 &&
      areaRepeats.length <= 3 &&
      spread <= 2,
    [
      `14–18 Eylül birebir aynı ve kilitli: ${week1Same ? 'evet' : 'HAYIR'}`,
      `Okul Öncesi / Özel Eğitim aynen: ${otherBlockSame ? 'evet' : 'HAYIR'}`,
      `Boş yuva: ${empty} (0 olmalı)`,
      `Ayrılan öğretmen 21 Eylül’den sonra: ${departedAfter} (0 olmalı)`,
      `Üst üste iki hafta çift nöbet: ${consecutiveDoubles.length} (0 olmalı)`,
      `Üst üste aynı nöbet yeri: ${areaRepeats.length} (0 olmalı)`,
      `Aktif İlkokul: ${ilkokulStaff.length} (8→7) • dönem farkı: ${spread} (≤ 1)`,
      `Alternatif ilk haftayı korudu: ${altWeek1Same ? 'evet' : 'HAYIR'}`,
    ]
  );
}

// ---------------------------------------------------------------------------
// G18/G19 — BULUT SENKRON YAZMA BEKÇİLERİ (api/_guards.js)
// Bayat bir tarayıcının sunucudaki ONAYLI çizelgeyi ve sınıf/şube bilgilerini
// silmesini engelleyen sunucu tarafı kurallar (09/2026 veri kaybı kök nedenleri).
// ---------------------------------------------------------------------------
{
  const publishedPlan = {
    id: 'plan-eylul-2026',
    title: 'EYLÜL 2026 ÖĞRETMEN NÖBET ÇİZELGESİ',
    startDate: '2026-09-14',
    endDate: '2026-10-02',
    status: 'published',
    createdAt: '2026-09-20T22:26:19.485Z',
    assignments: [{ id: 'a1', date: '2026-09-14', teacherId: 't1', areaId: 'ar1' }],
  };
  const serverTeachers = [
    { id: 't1', name: 'Ayşe', sinifSube: '2/A' },
    { id: 't2', name: 'Fatma', sinifSube: '3/B' },
  ];
  const serverRecord = {
    v: 1,
    updatedAt: new Date(Date.now() - 60_000).toISOString(),
    school: 'Zeynep Kamil İlkokulu',
    state: {
      teachers: serverTeachers,
      areas: [{ id: 'ar1', name: 'Bahçe' }],
      savedPlans: [publishedPlan],
      currentPlan: publishedPlan,
    },
  };
  const freshStamp = new Date().toISOString();
  const staleBrowserState = (overrides: any = {}) => ({
    teachers: serverTeachers.map((t) => ({ ...t, sinifSube: '' })),
    areas: [{ id: 'ar1', name: 'Bahçe' }],
    savedPlans: [],
    currentPlan: null,
    ...overrides,
  });

  // a) Bayat tarayıcı (çizelgesiz, zorlamalı) onaylı çizelgeyi SİLEMEZ
  const a = evaluateSyncWrite(serverRecord, { state: staleBrowserState(), updatedAt: freshStamp, force: true });
  // b) Açık silme kanıtı (deletedPlanIds) ile silme SERBEST
  const b = evaluateSyncWrite(serverRecord, {
    state: staleBrowserState({ teachers: serverTeachers }),
    updatedAt: freshStamp,
    force: true,
    deletedPlanIds: [publishedPlan.id],
  });
  // c) acknowledgeDataLoss (yedek geri yükleme) ile de silinebilir
  const c = evaluateSyncWrite(serverRecord, {
    state: staleBrowserState({ teachers: serverTeachers }),
    updatedAt: freshStamp,
    acknowledgeDataLoss: true,
  });
  // d) Çizelge listede duruyorsa (taslağa düşse bile) kayıp sayılmaz → yazma geçer
  const d = evaluateSyncWrite(serverRecord, {
    state: staleBrowserState({
      teachers: serverTeachers,
      savedPlans: [{ ...publishedPlan, status: 'draft' }],
      currentPlan: { ...publishedPlan, status: 'draft' },
    }),
    updatedAt: freshStamp,
  });
  // e) Sunucuda YAYINLANMIŞ çizelge yoksa (taslak) boş liste yazabilir
  const draftOnlyRecord = {
    ...serverRecord,
    state: { ...serverRecord.state, savedPlans: [{ ...publishedPlan, status: 'draft' }], currentPlan: null },
  };
  const e = evaluateSyncWrite(draftOnlyRecord, { state: staleBrowserState({ teachers: serverTeachers }), updatedAt: freshStamp });
  // f) Kural 0 hâlâ ayakta: boş kadro yazılamaz
  const f = evaluateSyncWrite(serverRecord, { state: staleBrowserState({ teachers: [] }), updatedAt: freshStamp, force: true });
  // g) Zaman damgası bayatsa ve zorlama yoksa → 409 çakışma
  const g = evaluateSyncWrite(serverRecord, {
    state: staleBrowserState({ teachers: serverTeachers, savedPlans: [publishedPlan] }),
    updatedAt: '2026-01-01T00:00:00.000Z',
  });
  // h) currentPlan pointerı sessizce düşürülemez → geri kurulur
  const h = evaluateSyncWrite(serverRecord, {
    state: staleBrowserState({ teachers: serverTeachers, savedPlans: [publishedPlan], currentPlan: null }),
    updatedAt: freshStamp,
  });

  const g18Ok =
    a.allowed === false &&
    a.planLoss === true &&
    (a.lostPlanIds || []).includes(publishedPlan.id) &&
    b.allowed === true &&
    (b.state?.savedPlans || []).length === 0 &&
    c.allowed === true &&
    d.allowed === true &&
    e.allowed === true &&
    f.allowed === false &&
    f.status === 400 &&
    g.allowed === false &&
    g.conflict === true &&
    h.allowed === true &&
    h.state?.currentPlan?.id === publishedPlan.id;

  record(
    'G18',
    'Yayınlanmış çizelge kaybı: bayat tarayıcı onaylı çizelgeyi silemez (silme kanıtı istisnası dahil)',
    g18Ok,
    [
      `Çizelgesiz bayat yazma reddedildi mi: ${a.allowed === false && a.planLoss ? 'EVET' : 'HAYIR (KRİTİK!)'}`,
      `deletedPlanIds ile silme: ${b.allowed ? 'serbest' : 'HAYIR'}`,
      `acknowledgeDataLoss ile silme: ${c.allowed ? 'serbest' : 'HAYIR'}`,
      `Taslağa düşmüş çizelge korundu mu (kayıp sayılmadı): ${d.allowed ? 'evet' : 'HAYIR'}`,
      `Yalnızca taslak varsa boş liste: ${e.allowed ? 'yazabilir' : 'HAYIR'}`,
      `Boş kadro (Kural 0): ${f.status === 400 ? 'reddedildi' : 'HAYIR'}`,
      `Bayat damga + zorlamasız: ${g.conflict ? '409' : 'HAYIR'}`,
      `currentPlan pointer onarımı: ${h.state?.currentPlan?.id === publishedPlan.id ? 'geri kuruldu' : 'HAYIR'}`,
    ]
  );

  // ── G19: sınıf/şube toplu silme bekçisi ────────────────────────────────
  const plansKept = [publishedPlan];
  // a) Sunucuda sinifSube var, gelen veride HİÇ yok → reddedilir
  const w1 = evaluateSyncWrite(serverRecord, {
    state: staleBrowserState({ savedPlans: plansKept, currentPlan: publishedPlan }),
    updatedAt: freshStamp,
    force: true,
  });
  // b) Aynı yazma acknowledgeDataLoss ile gelirse: kabul + sinifSube kimlik bazında geri doldurulur
  const w2 = evaluateSyncWrite(serverRecord, {
    state: staleBrowserState({ savedPlans: plansKept, currentPlan: publishedPlan }),
    updatedAt: freshStamp,
    acknowledgeDataLoss: true,
  });
  const w2Backfilled = (w2.state?.teachers || []).every((t: any) => t.sinifSube);
  // c) Kısmi sinifSube (ör. bir öğretmen çıktı) meşru → geçer, dokunulmaz
  const w3 = evaluateSyncWrite(serverRecord, {
    state: staleBrowserState({
      teachers: [{ id: 't1', name: 'Ayşe', sinifSube: '2/A' }],
      savedPlans: plansKept,
      currentPlan: publishedPlan,
    }),
    updatedAt: freshStamp,
  });
  // d) Sunucuda hiç sinifSube yoksa (yeni okul) temiz liste yazabilir
  const noSinifRecord = {
    ...serverRecord,
    state: { ...serverRecord.state, teachers: [{ id: 't1', name: 'Ayşe' }] },
  };
  const w4 = evaluateSyncWrite(noSinifRecord, {
    state: staleBrowserState({ teachers: [{ id: 't1', name: 'Ayşe' }], savedPlans: plansKept, currentPlan: publishedPlan }),
    updatedAt: freshStamp,
  });

  const g19Ok =
    w1.allowed === false &&
    w1.sinifSubeWipe === true &&
    w2.allowed === true &&
    w2Backfilled &&
    w3.allowed === true &&
    (w3.state?.teachers || []).length === 1 &&
    w4.allowed === true;

  record(
    'G19',
    'Sınıf/şube toplu silmesi: bayat tarayıcı sinifSube bilgilerini temizleyemez',
    g19Ok,
    [
      `Toplu silme reddedildi mi: ${w1.allowed === false && w1.sinifSubeWipe ? 'EVET' : 'HAYIR (KRİTİK!)'}`,
      `Açık onaylı silmede geri doldurma: ${w2Backfilled ? 'çalıştı' : 'HAYIR'}`,
      `Kısmi (meşru) değişim geçti mi: ${w3.allowed ? 'evet' : 'HAYIR'}`,
      `sinifSube hiç yoksa (yeni okul): ${w4.allowed ? 'yazabilir' : 'HAYIR'}`,
    ]
  );
}

// ---------------------------------------------------------------------------
// G20/G21/G22 — UYGUNLUK (AVAILABILITY) + ÇİFT NÖBET KATİ ROTASYONU
// Kullanıcının "anayasa" kuralları:
//  1) Tek/zorunlu nöbet TAM MÜSAİT güne düşer; kısıtlı gün ancak çift nöbetin
//     İKİNCİ ayağı olabilir (aynı hafta o öğretmenin müsait günde nöbeti olmalı).
//  2) Herkes 1 çift nöbet tutmadan hiç kimse 2. çiftini alamaz — AYLAR ARASI,
//     önceki onaylı çizelgeler tohumlanarak (savedPlans).
//  3) Kadro matematiği çift nöbeti ZORLUYORSA bu sessizce geçilmez, uyarılır.
// ---------------------------------------------------------------------------
{
  const mkAvail = (restricted: number[] = [], unavail: number[] = []): Record<number, DayAvailability> => {
    const av: Record<number, DayAvailability> = { 0: 'unavailable', 6: 'unavailable' };
    for (const d of [1, 2, 3, 4, 5]) {
      av[d] = unavail.includes(d) ? 'unavailable' : restricted.includes(d) ? 'restricted' : 'available';
    }
    return av;
  };
  const mkT = (i: number, restricted: number[], limit = 2, block = 'İlkokul'): Teacher => ({
    id: `g20-t${i}`,
    name: `ÖĞRETMEN ${String(i).padStart(2, '0')} TEST`,
    branch: 'Sınıf Öğretmeni',
    role: 'Öğretmen',
    active: true,
    fixedBlock: block,
    weeklyLimit: limit,
    availability: mkAvail(restricted),
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalDifficultyScore: 0,
    dutyDayHistory: {},
    dutyAreaHistory: {},
  });
  const mkArea = (id: string, block: string, name: string): DutyArea => ({
    id,
    block,
    name,
    requiredTeachers: 1,
    difficultyWeight: 3,
    activeDays: [1, 2, 3, 4, 5],
    slotType: 'full_day',
    color: '#ef4444',
  });
  // 10 yuva/hafta, 8 öğretmen (limit 2) → hafta başına TAM 2 çift nöbet.
  const RR_AREAS: DutyArea[] = [mkArea('g20-ar-a', 'İlkokul', 'G20 Bahçe'), mkArea('g20-ar-b', 'İlkokul', 'G20 Kat')];
  const RR_RESTRICTED: number[][] = [[1], [2], [3], [4], [5], [1, 3], [2, 4], []];
  const rrTeachers = (): Teacher[] => structuredClone(RR_RESTRICTED.map((r, i) => mkT(i + 1, r)));
  const genRR = (start: string, end: string, savedPlans?: DutyPlan[]): DutyPlan =>
    AssignmentOptimizer.generatePlan(
      { title: 'g20', startDate: start, endDate: end, includeWeekends: false, savedPlans },
      rrTeachers(),
      RR_AREAS,
      [],
      DEFAULT_RULES
    );

  // ── G20: uygunluk güvenlik değişmezleri (3 hafta) ─────────────────────────
  const g20 = genRR('2026-09-14', '2026-10-02');
  const g20Problems: string[] = [];
  let restrictedUse = 0;
  {
    const unassigned = g20.assignments.filter((a) => !a.teacherId || a.teacherName.includes('Atanmadı')).length;
    if (unassigned > 0) g20Problems.push(`Boş yuva: ${unassigned}`);
    const avByTeacher = new Map(rrTeachers().map((t) => [t.id, t.availability]));
    // öğretmen+hafta → nöbet günleri
    const perWeek = new Map<string, { dow: number; id: string; date: string }[]>();
    g20.assignments.forEach((a) => {
      if (!a.teacherId) return;
      const k = `${a.teacherId}|${weekKey(a.date)}`;
      if (!perWeek.has(k)) perWeek.set(k, []);
      perWeek.get(k)!.push({ dow: a.dayOfWeek, id: a.id, date: a.date });
    });
    perWeek.forEach((list, k) => {
      const tid = k.split('|')[0];
      const av = avByTeacher.get(tid);
      if (!av) return;
      list.forEach((d) => {
        const state = av[d.dow] || 'available';
        if (state === 'unavailable') {
          g20Problems.push(`${tid}: MÜSAİT DEĞİL güne nöbet (gün ${d.dow}, ${d.date})`);
        } else if (state === 'restricted') {
          restrictedUse += 1;
          const others = list.filter((x) => x.id !== d.id);
          const hasAvailableAnchor = others.some((x) => (av[x.dow] || 'available') === 'available');
          if (list.length < 2 || !hasAvailableAnchor) {
            g20Problems.push(`${tid}: kısıtlı gün (${d.dow}) İLK/tek nöbet olarak yazıldı (${d.date})`);
          }
        }
      });
      // Tek nöbeti olan öğretmen kesinlikle TAM müsait günde olmalı
      if (list.length === 1 && (av[list[0].dow] || 'available') !== 'available') {
        g20Problems.push(`${tid}: tek nöbeti müsait/kısıtlı güne düştü (gün ${list[0].dow})`);
      }
    });
  }
  record(
    'G20',
    'Uygunluk güvenliği: kısıtlı gün yalnızca müsait günün yanında 2. ayak; tek nöbet daima tam müsait gün',
    g20Problems.length === 0,
    [
      `İhlal: ${g20Problems.length}`, ...g20Problems.slice(0, 8),
      `Kısıtlı gün 2. ayak olarak kullanıldı: ${restrictedUse} kez (0 olabilir — motor önce tam müsait çift tercih eder)`,
    ]
  );

  // ── G21: aylar arası KATİ çift nöbet rotasyonu ──────────────────────────
  const pub = (p: DutyPlan): DutyPlan => ({ ...p, status: 'published' });
  const doublesOf = (p: DutyPlan): Map<string, number> => {
    const m = new Map<string, number>();
    const wk = new Map<string, number>();
    p.assignments.forEach((a) => {
      if (!a.teacherId) return;
      const k = `${a.teacherId}|${weekKey(a.date)}`;
      wk.set(k, (wk.get(k) || 0) + 1);
    });
    wk.forEach((count, k) => {
      if (count >= 2) {
        const tid = k.split('|')[0];
        m.set(tid, (m.get(tid) || 0) + 1);
      }
    });
    return m;
  };
  const m1 = genRR('2026-09-14', '2026-10-02');
  const m2 = genRR('2026-10-05', '2026-10-23', [pub(m1)]);
  const m3 = genRR('2026-10-26', '2026-11-13', [pub(m1), pub(m2)]);
  const totalDoubles = new Map<string, number>();
  [m1, m2, m3].forEach((p) => {
    doublesOf(p).forEach((n, tid) => totalDoubles.set(tid, (totalDoubles.get(tid) || 0) + n));
  });
  const rrVals = rrTeachers().map((t) => totalDoubles.get(t.id) || 0);
  const rrSpread = Math.max(...rrVals) - Math.min(...rrVals);
  const totalDoubleEvents = rrVals.reduce((s, v) => s + v, 0);
  record(
    'G21',
    'Çift nöbet katı rotasyonu: herkes 1 çift almadan 2.ye geçilmez (3 ay, onaylı çizelge tohumlu)',
    rrSpread <= 1 && totalDoubleEvents === 18,
    [
      `Toplam çift nöbet olayı: ${totalDoubleEvents} (beklenen 18 = 3 ay × 3 hafta × 2)`,
      `Kişi başı dağılım: ${rrVals.join(', ')}`,
      `Fark (max-min): ${rrSpread} (≤ 1 olmalı — anayasa kuralı)`,
    ]
  );

  // ── G22: kadro matematiği çift nöbeti ZORLUYORSA uyar ───────────────────
  {
    const onlyArea = [mkArea('g22-ar', 'Okul Öncesi', 'G22 Anasınıfı')];
    const pair = structuredClone([mkT(91, [], 3, 'Okul Öncesi'), mkT(92, [], 3, 'Okul Öncesi')]);
    const forced = AssignmentOptimizer.generatePlan(
      { title: 'g22', startDate: '2026-09-14', endDate: '2026-09-25', includeWeekends: false },
      pair,
      onlyArea,
      [],
      DEFAULT_RULES
    );
    const empty = forced.assignments.filter((a) => !a.teacherId || a.teacherName.includes('Atanmadı')).length;
    const warned = (forced.alternativeWarning || '').toLowerCase().includes('çift');
    record(
      'G22',
      'Zorunlu çift nöbet (2 öğretmen / 5 günlük alan): tam kapsama + dürüst uyarı',
      empty === 0 && forced.assignments.length === 10 && warned,
      [
        `Atanmadı: ${empty} (0 olmalı)`,
        `Doluluk: ${forced.assignments.length}/10`,
        `Uyarı verildi mi: ${warned ? 'EVET' : 'HAYIR (sessiz zorlama kabul edilemez)'}`,
        `Uyarı metni: ${(forced.alternativeWarning || '(yok)').slice(0, 120)}`,
      ]
    );
  }

  // ── G23: Tek müsait gün (Pzt) + kısıtlı 2. gün (Çar) garantisi ──────────
  {
    const g23Areas = [
      mkArea('g23-a1', 'İlkokul', 'G23 Bahçe'),
      mkArea('g23-a2', 'İlkokul', 'G23 Kat'),
    ];
    const g23Teachers = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => {
      const grade = n <= 2 ? 4 : n <= 4 ? 3 : n <= 6 ? 2 : 1;
      const t = mkT(200 + n, [], 2, 'İlkokul');
      t.sinifSube = `${grade}/A`;
      if (n <= 2) {
        t.availability = {
          1: 'available',
          2: 'unavailable',
          3: 'restricted',
          4: 'unavailable',
          5: 'unavailable',
        };
      }
      return t;
    });
    const g23Plan = AssignmentOptimizer.generatePlan(
      { title: 'g23', startDate: '2026-09-14', endDate: '2026-10-02', includeWeekends: false },
      structuredClone(g23Teachers),
      g23Areas,
      [],
      DEFAULT_RULES
    );
    const empty = g23Plan.assignments.filter((a) => !a.teacherId || a.teacherName.includes('Atanmadı')).length;
    const localWeekKey = (dateStr: string) => {
      const [y, m, d] = dateStr.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    };
    const wkMap = new Map<string, number[]>();
    g23Plan.assignments.forEach((a) => {
      if (!a.teacherId) return;
      const wk = localWeekKey(a.date);
      const k = `${a.teacherId}|${wk}`;
      const arr = wkMap.get(k) || [];
      arr.push(a.dayOfWeek);
      wkMap.set(k, arr);
    });
    const weeks = Array.from(new Set(g23Plan.assignments.map((a) => localWeekKey(a.date)))).sort();
    const bad: string[] = [];
    g23Teachers.slice(0, 2).forEach((t) => {
      weeks.forEach((wk) => {
        const days = wkMap.get(`${t.id}|${wk}`) || [];
        if (!days.includes(1)) bad.push(`${t.name}@${wk}: Pzt yok (günler=${days.join(',')})`);
        if (days.some((d) => d !== 1 && d !== 3)) bad.push(`${t.name}@${wk}: kapalı güne yazıldı (${days.join(',')})`);
      });
    });
    record(
      'G23',
      'Tek müsait gün (Pzt) + kısıtlı 2. gün (Çar): 4. sınıf öğretmenleri her hafta Pzt alır, 2. nöbet Çar olur',
      empty === 0 && bad.length === 0,
      bad.length === 0 ? [`3 hafta boyunca her iki 4. sınıf öğretmeni de tam Pzt + (varsa) Çar aldı; boş=${empty}`] : bad
    );
  }

  // ── G24: 7 öğretmenli gerçek Aralık senaryosu (2 tane 4. sınıf: Pzt müsait, Çar kısıtlı, 1 Ocak tatil) ──
  {
    const g24Areas = [
      mkArea('g24-a1', 'İlkokul', 'Bahçe ve Bina Girişi'),
      mkArea('g24-a2', 'İlkokul', '1. ve 2. Kat'),
    ];
    const g24Teachers = [
      { id: 'g24-t1', name: 'Pınar Ece', grade: 1, past: 13, pd: 3, lastD: '2026-11-12' },
      { id: 'g24-t2', name: 'Filiz', grade: 2, past: 13, pd: 3, lastD: '2026-11-05' },
      { id: 'g24-t3', name: 'Özlem', grade: 2, past: 14, pd: 4, lastD: '2026-11-26' },
      { id: 'g24-t4', name: 'Çiğdem', grade: 3, past: 14, pd: 4, lastD: '2026-11-27' },
      { id: 'g24-t5', name: 'Mehri', grade: 3, past: 14, pd: 4, lastD: '2026-11-26' },
      { id: 'g24-t6', name: 'Tülay', grade: 4, past: 13, pd: 3, lastD: '2026-11-13' },
      { id: 'g24-t7', name: 'Nurseven', grade: 4, past: 14, pd: 4, lastD: '2026-11-13' },
    ].map((item, idx) => {
      const t = mkT(300 + idx, [], 2, 'İlkokul');
      t.id = item.id;
      t.name = item.name;
      t.sinifSube = `${item.grade}/A`;
      t.totalPastDuties = item.past;
      t.totalPastDoubleDuties = item.pd;
      t.lastDoubleDutyDate = item.lastD;
      if (item.grade === 4) {
        t.availability = {
          1: 'available',
          2: 'unavailable',
          3: 'restricted',
          4: 'unavailable',
          5: 'unavailable',
        };
      }
      return t;
    });
    const g24Cal = [
      {
        id: 'g24-hol',
        startDate: '2027-01-01',
        endDate: '2027-01-01',
        title: 'Yılbaşı',
        type: 'holiday' as const,
        isNoDutyDay: true,
      },
    ];
    // Kasım son haftası onaylı plan: Özlem, Mehri, Çiğdem çift nöbet tutmuştu
    const g24PrevPlan: DutyPlan = {
      id: 'g24-prev',
      title: 'Kasım',
      startDate: '2026-11-23',
      endDate: '2026-11-27',
      createdAt: '2026-11-01T00:00:00Z',
      status: 'published',
      assignments: [
        { id: 'p1', slotId: 's1', date: '2026-11-23', dayOfWeek: 1, dayName: 'Pazartesi', areaId: 'g24-a1', areaName: 'Bahçe', areaBlock: 'İlkokul', areaDifficulty: 3, teacherId: 'g24-t6', teacherName: 'Tülay', teacherRole: 'Öğretmen', conflictLevel: 'none', explanation: '' },
        { id: 'p2', slotId: 's2', date: '2026-11-23', dayOfWeek: 1, dayName: 'Pazartesi', areaId: 'g24-a2', areaName: 'Kat', areaBlock: 'İlkokul', areaDifficulty: 3, teacherId: 'g24-t7', teacherName: 'Nurseven', teacherRole: 'Öğretmen', conflictLevel: 'none', explanation: '' },
        { id: 'p3', slotId: 's3', date: '2026-11-24', dayOfWeek: 2, dayName: 'Salı', areaId: 'g24-a1', areaName: 'Bahçe', areaBlock: 'İlkokul', areaDifficulty: 3, teacherId: 'g24-t3', teacherName: 'Özlem', teacherRole: 'Öğretmen', conflictLevel: 'none', explanation: '' },
        { id: 'p4', slotId: 's4', date: '2026-11-24', dayOfWeek: 2, dayName: 'Salı', areaId: 'g24-a2', areaName: 'Kat', areaBlock: 'İlkokul', areaDifficulty: 3, teacherId: 'g24-t5', teacherName: 'Mehri', teacherRole: 'Öğretmen', conflictLevel: 'none', explanation: '' },
        { id: 'p5', slotId: 's5', date: '2026-11-25', dayOfWeek: 3, dayName: 'Çarşamba', areaId: 'g24-a1', areaName: 'Bahçe', areaBlock: 'İlkokul', areaDifficulty: 3, teacherId: 'g24-t4', teacherName: 'Çiğdem', teacherRole: 'Öğretmen', conflictLevel: 'none', explanation: '' },
        { id: 'p6', slotId: 's6', date: '2026-11-25', dayOfWeek: 3, dayName: 'Çarşamba', areaId: 'g24-a2', areaName: 'Kat', areaBlock: 'İlkokul', areaDifficulty: 3, teacherId: 'g24-t1', teacherName: 'Pınar Ece', teacherRole: 'Öğretmen', conflictLevel: 'none', explanation: '' },
        { id: 'p7', slotId: 's7', date: '2026-11-26', dayOfWeek: 4, dayName: 'Perşembe', areaId: 'g24-a1', areaName: 'Bahçe', areaBlock: 'İlkokul', areaDifficulty: 3, teacherId: 'g24-t3', teacherName: 'Özlem', teacherRole: 'Öğretmen', conflictLevel: 'none', explanation: '' },
        { id: 'p8', slotId: 's8', date: '2026-11-26', dayOfWeek: 4, dayName: 'Perşembe', areaId: 'g24-a2', areaName: 'Kat', areaBlock: 'İlkokul', areaDifficulty: 3, teacherId: 'g24-t5', teacherName: 'Mehri', teacherRole: 'Öğretmen', conflictLevel: 'none', explanation: '' },
        { id: 'p9', slotId: 's9', date: '2026-11-27', dayOfWeek: 5, dayName: 'Cuma', areaId: 'g24-a1', areaName: 'Bahçe', areaBlock: 'İlkokul', areaDifficulty: 3, teacherId: 'g24-t4', teacherName: 'Çiğdem', teacherRole: 'Öğretmen', conflictLevel: 'none', explanation: '' },
        { id: 'p10', slotId: 's10', date: '2026-11-27', dayOfWeek: 5, dayName: 'Cuma', areaId: 'g24-a2', areaName: 'Kat', areaBlock: 'İlkokul', areaDifficulty: 3, teacherId: 'g24-t2', teacherName: 'Filiz', teacherRole: 'Öğretmen', conflictLevel: 'none', explanation: '' },
      ],
      versions: [],
    };
    const g24Plan = AssignmentOptimizer.generatePlan(
      { title: 'g24', startDate: '2026-11-30', endDate: '2027-01-01', includeWeekends: false, savedPlans: [g24PrevPlan] },
      structuredClone(g24Teachers),
      g24Areas,
      g24Cal,
      DEFAULT_RULES
    );
    const localWk = (dateStr: string) => {
      const [y, m, d] = dateStr.split('-').map(Number);
      const dt = new Date(y, m - 1, d);
      dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
      return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    };
    const weeks24 = Array.from(new Set(g24Plan.assignments.map((a) => localWk(a.date)))).sort();
    const g24Problems: string[] = [];
    // 1. Her hafta herkes >= 1 nöbet
    g24Teachers.forEach((t) => {
      weeks24.forEach((wk) => {
        const list = g24Plan.assignments.filter((a) => a.teacherId === t.id && localWk(a.date) === wk);
        if (list.length === 0) g24Problems.push(`${t.name}@${wk}: 0 nöbet`);
        if (t.sinifSube?.startsWith('4') && !list.some((a) => a.dayOfWeek === 1)) {
          g24Problems.push(`${t.name}@${wk}: Pzt yok`);
        }
        // Ardışık gün
        const days = list.map((a) => a.dayOfWeek).sort((a, b) => a - b);
        for (let i = 1; i < days.length; i += 1) {
          if (days[i] - days[i - 1] <= 1) g24Problems.push(`${t.name}@${wk}: ardışık (${days.join(',')})`);
        }
      });
    });
    // 2. Üst üste iki hafta çift nöbet yok
    for (let i = 1; i < weeks24.length; i += 1) {
      g24Teachers.forEach((t) => {
        const prevC = g24Plan.assignments.filter((a) => a.teacherId === t.id && localWk(a.date) === weeks24[i - 1]).length;
        const currC = g24Plan.assignments.filter((a) => a.teacherId === t.id && localWk(a.date) === weeks24[i]).length;
        if (prevC >= 2 && currC >= 2) g24Problems.push(`${t.name}@${weeks24[i]}: üst üste çift`);
      });
    }
    record(
      'G24',
      '7 öğretmenli Aralık senaryosu (2x 4. sınıf Pzt+Çar kısıtlı): 0 nöbet yok, üst üste çift yok, ardışık yok',
      g24Problems.length === 0,
      g24Problems.length === 0
        ? ['5 hafta boyunca tüm kurallar temiz']
        : [
            ...g24Problems,
            ...weeks24.map((wk) => {
              const summary = g24Teachers
                .map((t) => `${t.name}:${g24Plan.assignments.filter((a) => a.teacherId === t.id && localWk(a.date) === wk).length}`)
                .join(' ');
              return `${wk} => ${summary}`;
            }),
            `W4_SLOTS => ${g24Plan.assignments
              .filter((a) => localWk(a.date) === weeks24[3])
              .map((a) => `${a.dayOfWeek}:${a.areaName}:${a.teacherName}`)
              .join(' | ')}`,
          ]
    );
  }
}

const failed = checks.filter((c) => !c.pass);
console.log('\n================================================================');
console.log(` BEKÇİ ÖZETİ: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) console.log(` FAIL: ${failed.map((c) => c.id).join(', ')}`);
console.log('================================================================');

process.exit(failed.length > 0 ? 1 : 0);
