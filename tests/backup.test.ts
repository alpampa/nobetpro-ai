/**
 * NöbetAsistan — Zip Yedek Al / Geri Yükle testi
 * ----------------------------------------------
 * storageService içindeki buildZipBackup / extractBackupJson saf fonksiyonlarını
 * (DOM gerektirmeyen kısımlarını) doğrular.
 */

import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { buildZipBackup, extractBackupJson, AppState } from '../src/services/storageService';
import { DEMO_SCHOOL, DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';

const checks: { id: string; pass: boolean }[] = [];
function record(id: string, name: string, pass: boolean, details: string[]) {
  checks.push({ id, pass });
  console.log(`\n[${pass ? 'PASS' : 'FAIL'}] ${id} - ${name}`);
  details.forEach((d) => console.log(`        ${d}`));
}

const state: AppState = {
  school: DEMO_SCHOOL,
  teachers: DEMO_TEACHERS,
  areas: DEMO_AREAS,
  calendar: MEB_2026_HOLIDAYS,
  rules: DEFAULT_RULES,
  currentPlan: null,
  savedPlans: [],
  auditLogs: [],
  notifications: [],
  acknowledgments: [],
  currentUserRole: 'principal',
};

console.log('================================================================');
console.log(' NöbetAsistan — Zip Yedek / Geri Yükleme Testi');
console.log('================================================================');
console.log(` Öğretmen: ${DEMO_TEACHERS.length} | Alan: ${DEMO_AREAS.length} | Takvim: ${MEB_2026_HOLIDAYS.length}`);

// ---------------------------------------------------------------- 1
{
  const bytes = buildZipBackup(state);
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  const entries = Object.keys(unzipSync(bytes));
  const expected = [
    'Alan_Listesi.csv',
    'NobetPro_AI_Yedek.json',
    'OKU_BENI.txt',
    'Personel_Listesi.csv',
    'Plan_Ozeti.csv',
    'Tatil_Takvimi.csv',
  ];
  const missing = expected.filter((e) => !entries.includes(e));
  record('Z1', 'Zip arşivi üretildi ve beklenen dosyaları içeriyor', isZip && missing.length === 0, [
    `Boyut: ${bytes.length} bayt | PK imzası: ${isZip}`,
    `Girdi sayısı: ${entries.length} -> ${entries.sort().join(', ')}`,
    `Eksik dosya: ${missing.length === 0 ? 'yok' : missing.join(', ')}`,
  ]);
}

// ---------------------------------------------------------------- 2
{
  const bytes = buildZipBackup(state);
  const restored = JSON.parse(extractBackupJson(new Uint8Array(bytes).buffer)) as AppState;
  const teacherNamesOk =
    restored.teachers.length === DEMO_TEACHERS.length &&
    restored.teachers.every((t, i) => t.name === DEMO_TEACHERS[i].name);
  const areasOk = restored.areas.length === DEMO_AREAS.length;
  const schoolOk = restored.school.okulAdi === DEMO_SCHOOL.okulAdi;
  record('Z2', 'Zip içeren JSON geri okunup veriler bozulmadan dönüyor', teacherNamesOk && areasOk && schoolOk, [
    `Okul: ${restored.school.okulAdi} | Öğretmen: ${restored.teachers.length} | Alan: ${restored.areas.length}`,
    `Öğretmen listesi sıralı ve eksiksiz: ${teacherNamesOk}`,
    `Alan listesi eksiksiz: ${areasOk} | Okul profili aynı: ${schoolOk}`,
  ]);
}

// ---------------------------------------------------------------- 3
{
  const json = JSON.stringify({ teachers: DEMO_TEACHERS, marker: 'DUZ_JSON' });
  const out = extractBackupJson(json);
  const ok = out === json;
  record('Z3', 'Düz JSON yedeği (zip olmayan) olduğu gibi geçiyor', ok, [
    `Girdi uzunluğu: ${json.length} | Çıktı uzunluğu: ${out.length} | Birebir aynı: ${ok}`,
  ]);
}

// ---------------------------------------------------------------- 4
{
  const bytes = buildZipBackup(state);
  const entries = unzipSync(bytes);
  const personnelBytes = entries['Personel_Listesi.csv'];
  const hasBom =
    personnelBytes[0] === 0xef && personnelBytes[1] === 0xbb && personnelBytes[2] === 0xbf;
  const personnel = strFromU8(personnelBytes);
  const lines = personnel.trim().split('\r\n');
  const sample = DEMO_TEACHERS[0].name;
  const hasSample = personnel.includes(sample);
  const headerOk = lines[0].includes('Adı Soyadı') && lines[0].includes('E-posta');
  const rowCount = lines.length - 1;
  const readme = strFromU8(entries['OKU_BENI.txt']);
  const ok = hasBom && hasSample && headerOk && rowCount === DEMO_TEACHERS.length && readme.includes(DEMO_SCHOOL.okulAdi);
  record('Z4', 'Okunabilir CSV/TXT içerikleri doğru üretiliyor (BOM + başlık + satır sayısı)', ok, [
    `Personel CSV ham baytları: ${[...personnelBytes.slice(0, 3)].map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ')} | Excel BOM: ${hasBom}`,
    `Personel CSV: başlık=${headerOk} | satır=${rowCount}/${DEMO_TEACHERS.length} | örnek kayıt "${sample}" var=${hasSample}`,
    `OKU_BENI.txt okul adını içeriyor: ${readme.includes(DEMO_SCHOOL.okulAdi)}`,
    `Personel başlığı: ${lines[0]}`,
  ]);
}

// ---------------------------------------------------------------- 5
{
  const onlyTxt = zipSync({ 'OKU_BENI.txt': strToU8('json yok') });
  let threw = false;
  let message = '';
  try {
    extractBackupJson(new Uint8Array(onlyTxt).buffer);
  } catch (e) {
    threw = true;
    message = e instanceof Error ? e.message : String(e);
  }
  record('Z5', 'JSON içermeyen zip için anlaşılır hata veriliyor', threw && message.length > 0, [
    `Hata fırlatıldı: ${threw}`,
    `Mesaj: ${message}`,
  ]);
}

const failed = checks.filter((c) => !c.pass);
console.log('\n================================================================');
console.log(` ÖZET: ${checks.length - failed.length}/${checks.length} PASS`);
if (failed.length) console.log(` FAIL: ${failed.map((c) => c.id).join(', ')}`);
console.log('================================================================');

process.exit(failed.length > 0 ? 1 : 0);
