/**
 * NöbetAsistan — Paylaşılan çizelge testleri (sunucu deposu ile her cihazda açılır)
 * -------------------------------------------------------------------------------
 * Paylaşım bağlantısının KISA kalmasını, sıkıştırılmış verinin kayıpsız taşınmasını
 * ve öğretmenlerle paylaşılan veride kişisel bilgilerin BULUNMAMASINI doğrular.
 */
import { AssignmentOptimizer } from '../src/engine/scheduling/AssignmentOptimizer';
import {
  buildSharedPayload,
  encodeSharedPayload,
  decodeSharedPayload,
  MAX_SHARE_DATA_CHARS,
  ShareableSource,
} from '../src/services/shareService';
import { DEMO_TEACHERS, DEMO_AREAS, DEMO_SCHOOL } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';
import { buildSharePath, getShareUrl, shareTitleForPlan, shareHeadingForPlan } from '../src/lib/utils';
import type { DutyPlan } from '../src/types';

const checks: { id: string; pass: boolean }[] = [];
function record(id: string, name: string, pass: boolean, details: string[]) {
  checks.push({ id, pass });
  console.log(`\n[${pass ? 'PASS' : 'FAIL'}] ${id} - ${name}`);
  details.forEach((d) => console.log(`        ${d}`));
}

function generatePlan(): DutyPlan {
  return AssignmentOptimizer.generatePlan(
    { title: 'paylasim-testi', startDate: '2026-09-14', endDate: '2026-10-02', includeWeekends: false },
    DEMO_TEACHERS,
    DEMO_AREAS,
    MEB_2026_HOLIDAYS,
    DEFAULT_RULES
  );
}

// Kişisel veri içeren bir kadro (paylaşımda BULUNMAMALI)
const teachersWithPrivateData = DEMO_TEACHERS.map((t, i) =>
  i === 0
    ? {
        ...t,
        phone: '0555-000-00-01',
        email: 'gizli.ogretmen@example.com',
        nationalId: '12345678901',
      }
    : t
);

const source: ShareableSource = {
  school: DEMO_SCHOOL,
  teachers: teachersWithPrivateData,
  areas: DEMO_AREAS,
  calendar: MEB_2026_HOLIDAYS,
};

const plan = generatePlan();
const payload = buildSharedPayload(source, plan);
const encoded = encodeSharedPayload(payload);

console.log('================================================================');
console.log(' NöbetAsistan — Paylaşılan Çizelge Testleri');
console.log('================================================================');

// ---------------------------------------------------------------- S1
{
  const decoded = decodeSharedPayload(encoded);
  const ok =
    !!decoded &&
    decoded.okul === DEMO_SCHOOL.okulAdi &&
    decoded.plan.id === plan.id &&
    decoded.plan.assignments.length === plan.assignments.length &&
    decoded.teachers.length === DEMO_TEACHERS.length &&
    decoded.areas.length === DEMO_AREAS.length &&
    decoded.plan.startDate === plan.startDate &&
    decoded.plan.endDate === plan.endDate;

  record('S1', 'Paylaşılan çizelge gzip ile kayıpsız taşınıyor (kodla → çöz)', ok, [
    `Görev sayısı: ${decoded?.plan.assignments.length} / ${plan.assignments.length}`,
    `Öğretmen: ${decoded?.teachers.length} • Alan: ${decoded?.areas.length}`,
    `Dönem: ${decoded?.plan.startDate} — ${decoded?.plan.endDate}`,
  ]);
}

// ---------------------------------------------------------------- S2
{
  // KESİN KURAL: öğretmenlerle paylaşılan veride telefon/e-posta/TC BULUNMAZ.
  const json = JSON.stringify(payload);
  const hasPhone = json.includes('0555-000-00-01');
  const hasEmail = json.includes('gizli.ogretmen@example.com');
  const hasTc = json.includes('12345678901');
  const hasKeys = /"phone"|"email"|"nationalId"|"leaves"|"exemptions"|"dutyAreaHistory"/.test(json);
  const noVersions = payload.plan.versions.length === 0;

  record(
    'S2',
    'Paylaşılan veride kişisel bilgi yok (telefon, e-posta, TC, izin/geçmiş)',
    !hasPhone && !hasEmail && !hasTc && !hasKeys && noVersions,
    [
      `Telefon sızdı: ${hasPhone ? 'EVET' : 'hayır'}`,
      `E-posta sızdı: ${hasEmail ? 'EVET' : 'hayır'}`,
      `TC sızdı: ${hasTc ? 'EVET' : 'hayır'}`,
      `Yasaklı alanlar: ${hasKeys ? 'VAR' : 'yok'} • Sürüm geçmişi temiz: ${noVersions ? 'evet' : 'hayır'}`,
    ]
  );
}

// ---------------------------------------------------------------- S3
{
  // Kısa bağlantı: okul adı/başlık URL'de TAŞINMAZ, yalnızca planId bulunur.
  const path = buildSharePath('mtzrlzfc9pdf9');
  const personal = buildSharePath('mtzrlzfc9pdf9', 't-123');
  const url = getShareUrl('mtzrlzfc9pdf9');
  const ok =
    path === '/p/mtzrlzfc9pdf9' &&
    personal === '/p/mtzrlzfc9pdf9?t=t-123' &&
    !/okul=|baslik=|%C4%B1/i.test(path) &&
    path.length < 40;

  record('S3', 'Paylaşım bağlantısı kısa: /p/{planId} (okul adı URL’de taşınmaz)', ok, [
    `Genel: ${path}`,
    `Kişisel: ${personal}`,
    `Tam adres: ${url}`,
    `Uzunluk: ${path.length} karakter`,
  ]);
}

// ---------------------------------------------------------------- S4
{
  // KESİN KURAL: başlık "{Okul} - {YIL} {Ay} Ayı Öğretmen Nöbet Çizelgesi"
  const expected = 'Zeynep Kamil İlkokulu - 2026 Eylül Ayı Öğretmen Nöbet Çizelgesi';
  const actual = shareTitleForPlan('Zeynep Kamil İlkokulu', '2026-09-14');
  const payloadBaslik = payload.baslik === shareHeadingForPlan(plan.startDate);
  const noBrand = !/NÖBET ?AI|NOBETPRO|Akıllı/i.test(actual + payload.baslik);

  record('S4', 'Paylaşım başlığı okul adı + ilgili ay/yıl ile üretiliyor', actual === expected && payloadBaslik && noBrand, [
    `Beklenen: ${expected}`,
    `Üretilen: ${actual}`,
    `Yük başlığı: ${payload.baslik}`,
    `Platform adı görünmüyor: ${noBrand ? 'evet' : 'HAYIR'}`,
  ]);
}

// ---------------------------------------------------------------- S5
{
  // Sıkıştırma hem ağı hem depoyu rahatlatmalı ve sunucu sınırının altında kalmalı.
  const rawLen = JSON.stringify(payload).length;
  const ratio = rawLen > 0 ? Math.round((1 - encoded.length / rawLen) * 100) : 0;
  const ok = encoded.length < rawLen && encoded.length < MAX_SHARE_DATA_CHARS;

  record('S5', 'Sıkıştırılmış paylaşım verisi sunucu sınırının altında', ok, [
    `Ham: ${rawLen} karakter → sıkıştırılmış: ${encoded.length} karakter (%${ratio} kazanç)`,
    `Sunucu sınırı: ${MAX_SHARE_DATA_CHARS} karakter`,
  ]);
}

const failed = checks.filter((c) => !c.pass);
console.log('\n================================================================');
console.log(` PAYLAŞIM ÖZETİ: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) console.log(` FAIL: ${failed.map((c) => c.id).join(', ')}`);
console.log('================================================================');

process.exit(failed.length > 0 ? 1 : 0);
