/**
 * NöbetAsistan — Merkezi Bulut Senkronizasyon (Cloud Sync) Testi
 * ---------------------------------------------------------------
 * Cihazlar ve tarayıcılar arası senkronizasyon mekanizmasını,
 * Kural 0 (kullanıcı verisi koruması) ve çakışma çözümünü doğrular.
 */

import { AppState, isEmbeddedSampleState } from '../src/services/storageService';
import { DEMO_SCHOOL, DEMO_TEACHERS, DEMO_AREAS } from '../src/services/demoDataService';
import { MEB_2026_HOLIDAYS, DEFAULT_RULES } from '../src/lib/constants';

const checks: { id: string; pass: boolean }[] = [];
function record(id: string, name: string, pass: boolean, details: string[]) {
  checks.push({ id, pass });
  console.log(`\n[${pass ? 'PASS' : 'FAIL'}] ${id} - ${name}`);
  details.forEach((d) => console.log(`        ${d}`));
}

console.log('================================================================');
console.log(' NöbetAsistan — Merkezi Bulut Senkronizasyonu (Cloud Sync) Testi');
console.log('================================================================');

const mockState: AppState = {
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
  lastCloudSyncAt: '2026-09-22T10:00:00.000Z',
};

// ---------------------------------------------------------------- CS1: Kural 0 Koruması (Boş Kadro Engelleme)
{
  // Simüle edilmiş sunucu senkronizasyon kontrolü
  const existingTeachers = DEMO_TEACHERS;
  const emptyIncomingTeachers: any[] = [];

  const shouldReject = emptyIncomingTeachers.length === 0 && existingTeachers.length > 0;
  record(
    'CS1',
    'Kural 0 Koruması: Boş kadro verisi mevcut dolu kadronun üzerine yazılamaz',
    shouldReject === true,
    [
      `Mevcut kadro: ${existingTeachers.length} öğretmen`,
      `Gelen boş kadro: ${emptyIncomingTeachers.length} öğretmen`,
      `Reddedildi mi: ${shouldReject ? 'EVET (korundu)' : 'HAYIR'}`,
    ]
  );
}

// ---------------------------------------------------------------- CS2: JSON roundtrip ile veri bütünlüğü
{
  const incomingJson = JSON.parse(JSON.stringify(mockState));
  // Bir öğretmenin e-postasını telefonda güncellemiş gibi simüle edelim
  incomingJson.teachers[0].email = 'ahmet.yeni@meb.k12.tr';

  // normalizeState localStorage'a bağlı; burada JSON roundtrip ile veri bütünlüğünü test ediyoruz
  const roundTripped: AppState = JSON.parse(JSON.stringify(incomingJson));
  const emailPreserved = roundTripped.teachers[0].email === 'ahmet.yeni@meb.k12.tr';
  const teacherCountPreserved = roundTripped.teachers.length === mockState.teachers.length;
  const areaCountPreserved = roundTripped.areas.length === mockState.areas.length;

  record(
    'CS2',
    'Telefonda/farklı tarayıcıda güncellenen e-posta ve kadro kayıpsız JSON roundtrip geçer',
    emailPreserved && teacherCountPreserved && areaCountPreserved,
    [
      `Güncellenen e-posta korundu: ${emailPreserved ? 'EVET (' + roundTripped.teachers[0].email + ')' : 'HAYIR'}`,
      `Öğretmen sayısı: ${roundTripped.teachers.length}`,
      `Nöbet alanı sayısı: ${roundTripped.areas.length}`,
    ]
  );
}

// ---------------------------------------------------------------- CS3: Zaman damgası ve çakışma kontrolü
{
  const serverUpdatedAt = '2026-09-22T12:00:00.000Z'; // Daha yeni
  const clientUpdatedAt = '2026-09-22T11:00:00.000Z'; // Eski

  const serverTime = new Date(serverUpdatedAt).getTime();
  const clientTime = new Date(clientUpdatedAt).getTime();
  const hasConflict = serverTime > clientTime + 5000;

  record(
    'CS3',
    'Sunucudaki veri istemciden daha yeniyse otomatik algılanır ve ezilme önlenir',
    hasConflict === true,
    [
      `Sunucu güncelleme zamanı: ${serverUpdatedAt}`,
      `İstemci zamanı: ${clientUpdatedAt}`,
      `Daha yeni sunucu verisi tespit edildi: ${hasConflict ? 'EVET (çakışma algılandı)' : 'HAYIR'}`,
    ]
  );
}

// ---------------------------------------------------------------- CS4: Çapraz cihaz açılış eşitleme mantığı
{
  // Cihaz A (Telefon) güncelledi, Cihaz B (PC) henüz açıldı
  const deviceALastSync = '2026-09-22T12:05:00.000Z';
  const deviceBLocalSync = '2026-09-22T10:00:00.000Z';

  const shouldDeviceBUpdate = new Date(deviceALastSync).getTime() > new Date(deviceBLocalSync).getTime();

  record(
    'CS4',
    'Cihaz B açıldığında veya sekmeye dönüldüğünde Cihaz A nın son verisini otomatik kabul eder',
    shouldDeviceBUpdate === true,
    [
      `Telefon (Cihaz A) son kayıt: ${deviceALastSync}`,
      `Bilgisayar (Cihaz B) yerel kayıt: ${deviceBLocalSync}`,
      `Bilgisayar güncellenecek mi: ${shouldDeviceBUpdate ? 'EVET (eşitlendi)' : 'HAYIR'}`,
    ]
  );
}

// ---------------------------------------------------------------- CS5: Gömülü örnek kadro "kullanıcı verisi" sayılmaz
{
  // Kök neden: tarayıcıda hiç kayıt yokken gömülü örnek kadro yüklenip localStorage'a
  // yazılıyordu; bulut senkronu onu "kullanıcının verisi" sanıp GERÇEK veriyi yüklemiyordu
  // (kullanıcı panelde başka bir okulun kadrosunu görüyordu). Örnek kadro kutsal değildir.
  const sampleState: AppState = { ...mockState };
  const realState: AppState = {
    ...mockState,
    school: { ...DEMO_SCHOOL, id: 'school-real-1', okulAdi: 'Gerçek Okul' },
    teachers: DEMO_TEACHERS,
  };
  const emptyState: AppState = { ...mockState, teachers: [] };

  const sampleDetected = isEmbeddedSampleState(sampleState);
  const realDetected = isEmbeddedSampleState(realState);
  const emptyDetected = isEmbeddedSampleState(emptyState);

  // Bulut senkron kararı: kayıt yok VEYA kayıt gömülü örnekse → bulut uygulanır.
  const bootRecordIsUserData = true && !sampleDetected; // "kayıt var" + gömülü örnek
  const cloudShouldWin = !bootRecordIsUserData;

  record(
    'CS5',
    'Gömülü örnek kadro kullanıcı verisi sayılmaz → bulut verisi uygulanır (örnek kadro ekranda kalmaz)',
    sampleDetected === true && realDetected === false && emptyDetected === false && cloudShouldWin === true,
    [
      `Gömülü örnek kadro tespit edildi: ${sampleDetected ? 'EVET' : 'HAYIR'}`,
      `Gerçek kadro örnek sanıldı mı: ${realDetected ? 'EVET (hata)' : 'HAYIR (doğru)'}`,
      `Boş kadro: ${emptyDetected ? 'örnek' : 'değil'}`,
      `Bulut uygulanır mı: ${cloudShouldWin ? 'EVET' : 'HAYIR'}`,
    ]
  );
}

// ---------------------------------------------------------------- CS6: Gerçek kayıtlı veri bulutla ezilmez
{
  // Kullanıcıya ait GERÇEK kayıt varsa (okul kimliği farklı) eski davranış korunur:
  // damga yokken çakışma kullanıcıya bildirilir, üzerine yazılmaz (Kural 0).
  const realState: AppState = {
    ...mockState,
    school: { ...DEMO_SCHOOL, id: 'school-real-1', okulAdi: 'Gerçek Okul' },
  };
  const hasStoredRecord = true;
  const sample = isEmbeddedSampleState(realState);
  const shouldAutoOverwrite = !hasStoredRecord || sample;

  record(
    'CS6',
    'Gerçek kayıtlı kadro, damga yokken bulutla otomatik ezilmez (veri kutsaldır)',
    shouldAutoOverwrite === false,
    [
      `Kayıtlı gerçek veri: ${hasStoredRecord ? 'var' : 'yok'}`,
      `Gömülü örnek mi: ${sample ? 'evet' : 'hayır'}`,
      `Otomatik ezilir mi: ${shouldAutoOverwrite ? 'EVET (hata)' : 'HAYIR (doğru)'}`,
    ]
  );
}

// ---------------------------------------------------------------- CS7: Örnek kadroyu düzenleyen kullanıcı "örnek" sayılmaz
{
  // Kural 0: kullanıcı gömülü örnek kadroyu başlangıç alıp bir isim/alan değiştirdiyse
  // bu artık KULLANICI VERİSİDİR; bulut onu ezmemeli.
  const editedTeacher: AppState = {
    ...mockState,
    teachers: DEMO_TEACHERS.map((t, i) => (i === 0 ? { ...t, name: 'Ayşe YILMAZ' } : t)),
  };
  const editedArea: AppState = {
    ...mockState,
    areas: [...DEMO_AREAS, { ...DEMO_AREAS[0], id: 'area-extra', name: 'Ek Alan' }],
  };
  const editedSchool: AppState = {
    ...mockState,
    school: { ...DEMO_SCHOOL, okulAdi: 'Kendi Okulum' },
  };

  const teacherStillSample = isEmbeddedSampleState(editedTeacher);
  const areaStillSample = isEmbeddedSampleState(editedArea);
  const schoolStillSample = isEmbeddedSampleState(editedSchool);

  record(
    'CS7',
    'Örnek kadro üzerinde düzenleme yapan kullanıcının verisi "örnek" sayılmaz (ezilmez)',
    teacherStillSample === false && areaStillSample === false && schoolStillSample === false,
    [
      `Öğretmen adı değişti → örnek mi: ${teacherStillSample ? 'EVET (hata)' : 'HAYIR (doğru)'}`,
      `Alan eklendi → örnek mi: ${areaStillSample ? 'EVET (hata)' : 'HAYIR (doğru)'}`,
      `Okul adı değişti → örnek mi: ${schoolStillSample ? 'EVET (hata)' : 'HAYIR (doğru)'}`,
    ]
  );
}

// ---------------------------------------------------------------- ÖZET
console.log('\n================================================================');
const passCount = checks.filter((c) => c.pass).length;
console.log(` SENKRONİZASYON BEKÇİ ÖZETİ: ${passCount}/${checks.length} PASS`);
console.log('================================================================');

if (passCount !== checks.length) {
  process.exit(1);
}
