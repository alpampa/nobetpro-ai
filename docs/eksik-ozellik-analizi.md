# NöbetPro Masaüstü Programı — Web Sürümü Boşluk Analizi

Bu rapor, satın alınan **NöbetPro masaüstü programının** (`docs/nobetpro-desktop-strings.txt`) ham arayüz etiketlerinden gürültü ayıklanarak çıkarılan gerçek kullanıcı özelliklerinin, mevcut **NöbetAsistan / NÖBETPRO AI** web kod tabanıyla karşılaştırılmasıyla üretilmiştir. Toplam **59 özellik** incelendi; bunlardan **38'i VAR**, **6'sı KISMEN VAR**, **15'i YOK** olarak sınıflandırıldı. Eksik/Kısmi 21 özelliğin 3'ü P1 (kritik), 9'u P2 (önemli), 9'u P3 (isteğe bağlı/kozmetik) olarak önceliklendirildi. Önceliklendirmede kullanıcının kesin kuralları (adalet 1. kural, "Atanmadı" yasağı, çift nöbet aralığı, Pazartesi→Cuma yasağı, dönerli rotasyon, çift nöbette her iki nöbete rozet) referans alındı; bu kuralların motor tarafı büyük ölçüde karşılanmış olup P1/P2 eksikler ağırlıklı olarak **resmî çizelgeyi dondurma, yıl devri ve manuel düzeltme** gibi işletim/yönetişim katmanındadır.

> **Doğrulama notu:** Özet tablodaki "VAR" satırlarından bazıları veri modeli düzeyinde mevcuttur ancak düzenleme arayüzü sınırlıdır. Örneğin `DutyArea.slotType`/`timeSlots`/`requiredTeachers`/`activeDays` alanları `src/types/index.ts`'te tanımlıdır; ancak `src/features/dutyAreas/DutyAreasView.tsx` modalında yalnızca blok, ad, renk, ortak alan, zorluk ve açıklama düzenlenebilmektedir (bu nedenle "nöbet saati/parçalı nöbet" P2'ye alındı). Ayrıca `ViewTab` tipinde `'month'` tanımlı olsa da (`src/features/dutyPlans/DutyPlansView.tsx` L77) render edilen sekme bulunmamaktadır; "ay görünümü" bilinen özellik listesinde sayıldığı için ayrıca eksik olarak önerilmemiştir.

## Özet Tablo

| # | Özellik | Masaüstü Etiketi/İpucu | Durum | Öncelik | Not |
|---|---|---|---|---|---|
| 1 | Okul kimliği & kurum bilgileri | Okul Adı, Okul Türü, Kurum Amiri, Kurum Kodu | VAR | — | `SettingsView.tsx` |
| 2 | Hazır okul modu profilleri | Klasik Okullar, Modern Okul, Örnek Okul Profilleri | YOK | P2 | Şablon yok |
| 3 | Çoklu okul profili | Yeni Okul / Profil Adı, Profil Silme, Aktif Okul, Demo Okullar | YOK | P3 | Tek `school` |
| 4 | Kullanıcı rolleri / yetki | Görev Rolü, Okul Müdürü, Müdür Yrd., Öğretmen | VAR | — | `Header.tsx`, `UserRole` |
| 5 | Öğretmen ekle/düzenle/sil | Öğretmen Ekle, Öğretmen Düzenle, Öğretmen Sil | VAR | — | `TeachersView.tsx` |
| 6 | Excel'den öğretmen içe aktarma | Excel'den içe aktar, Şablon | VAR | — | `handleExcelUpload` |
| 7 | Öğretmen listesini Excel'e aktarma | Öğretmen listesi Excel'e aktar | KISMEN | P2 | Sadece şablon/yedek CSV |
| 8 | İzin / rapor (gün bazlı) | İzin, Rapor, Görevlendirme | VAR | — | `TeacherDetailModal.tsx` |
| 9 | Muafiyet & çift nöbetten muaf | Çift Nöbetten TAMAMEN Muaf, Muafiyet | VAR | — | Gün bazlı muafiyet dahil |
| 10 | Haftalık nöbet limiti | Haftalık Nöbet Limiti (1/1) | VAR | — | `weeklyLimit` |
| 11 | Nöbet alanı tanımlama | Nöbet Yeri Ekle, Düzenle, Sil | VAR | — | `DutyAreasView.tsx` |
| 12 | Alan kapasitesi & aktif günler | Günlük Nöbetçi, Nöbet Günleri | VAR | — | Model var; UI kısıtlı |
| 13 | Ortak nöbet alanı | Ortak Nöbet Alanları, Ortak Alan | VAR | — | `isShared` |
| 14 | Sabit nöbet yeri (alan-öğretmen) | Nöbet Yeri Sabit mi? (TRUE/FALSE) | YOK | P2 | Sadece `fixedBlock` |
| 15 | Nöbet saati / parçalı nöbet | Nöbet Yeri (Haftalık), Zamanlama | KISMEN | P2 | Model var, UI yok |
| 16 | Özel alan / havuz & takviye | Özel Alan / Havuz, Eksik / Takviye Nöbet Alanı | YOK | P2 | `areaType:'ozel'` kullanılmıyor |
| 17 | Nöbet birleştir | Nöbet Birleştir | YOK | P3 | — |
| 18 | Alan rotasyonu & zorluk ayarları | Yer Rotasyonu Ayarları, Yorucu Alan | VAR | — | `RulesView.tsx` |
| 19 | Yorucu alan koruması | Yorucu Alan Koruması | KISMEN | P3 | Kural 6 zorluğu iptal ediyor |
| 20 | MEB resmî tatil takvimi | Resmî Tatilleri Yükle, Tatil Takvimi | VAR | — | `CalendarView.tsx` |
| 21 | Özel tatil / özel gün ekleme | Özel Tatil Ekle | VAR | — | `handleSave` |
| 22 | Tatil kaydı düzenleme | Resmi Tatilleri Düzenle | KISMEN | P2 | Sadece ekle/sil |
| 23 | Sene sonu devir sihirbazı | Sene Sonu Devir Sihirbazı, Sene Sonu Ayarları | YOK | **P1** | Yıl devri yok |
| 24 | Ders programı entegrasyonu | Okul ders programı | YOK | P3 | Etiket belirsiz / doğrulanamadı |
| 25 | Kural & kısıt yapılandırması | Kural & Kısıtlar, Ayarlar | VAR | — | `RulesView.tsx` |
| 26 | Adalet modu presetleri | Maksimum Adalet, Yüksek Adalet & Denge | YOK | P2 | Sadece slider |
| 27 | Planlama sihirbazı | Yeni Nöbet Oluştur, Adım / Onay | VAR | — | 3 adımlı |
| 28 | Raporlama modu (haftalık/çoklu gün) | Raporlama Modu, Çoklu Gün Seçimi | KISMEN | P2 | Sadece tarih aralığı |
| 29 | Kısıt tabanlı motor | Algoritma, Adalet | VAR | — | `ConstraintSolver.ts` |
| 30 | Joker nöbeti | Joker Görevi, Joker Görev / Destek Günleri, Yeni Joker Ekle | KISMEN | P2 | Manuel seçim yok |
| 31 | Çift nöbet modülü | Çift Nöbet Sayacı, Sayaç Sistemi, Muafiyet | VAR | — | Rozet/sayaç/puan |
| 32 | Çift nöbet manuel yönetimi | Sayaç Düzenle, Çift Nöbeti Sil (Sayaçtan Düş) | YOK | **P1** | Düzeltme yok |
| 33 | Çift nöbetleri çizelgeye aktarma | Çift nöbetler ana çizelgeye turuncu renkle aktar | VAR | — | Turuncu rozet |
| 34 | Çizelge görünümleri | Haftalık, Günlük, Alan, Öğretmen | VAR | — | `ViewTab` |
| 35 | Hücre kilidi & hücreyi temizle | Kilitli (Düzenlemeye Kapalı), Hücreyi Temizle | VAR | — | `handleToggleLock` |
| 36 | Nöbet tablosu kilidi | Nöbet tablosu kilitlendi / kilidi aç | YOK | **P1** | Sadece hücre bazlı |
| 37 | Sürükle-bırak değişim | Değişiklikleri Kaydet | VAR | — | `handleSwapTeachers` |
| 38 | Çakışma denetimi | Nöbet Yeri Çakışması, Çift Nöbet Çakışması | VAR | — | `ConflictDetector.ts` |
| 39 | Yapay zeka atama gerekçesi | Neden bu öğretmen atandı? | VAR | — | `ExplanationGenerator.ts` |
| 40 | Yedek nöbetçi & minimum müdahale | MİNUMUM MÜDAHALE, Yedek Nöbetçi | VAR | — | `MinimumDisruption.ts` |
| 41 | Acil nöbet değişikliği | Acil Nöbet Değişikliği | VAR | — | `SubstitutionsView.tsx` |
| 42 | İhlal & uyarı motoru | UYARI, İhlal | VAR | — | `ViolationEngine.ts` |
| 43 | Bildirim merkezi | Sistem Bildirimi, Bildirim | VAR | — | `Header.tsx` |
| 44 | Nöbet talimatnamesi | Nöbet Talimatnamesi, Talimatname & Excel | VAR | — | `DirectiveModal.tsx` |
| 45 | A4 resmî baskı / PDF | A4 dikey resmi Excel belgesi, Yazdır | VAR | — | `ExportHubView.tsx` |
| 46 | Excel çıktı (çizelge/istatistik) | Excel Raporu, Excel'e Aktar | VAR | — | `handleExportExcel` |
| 47 | Log Excel çıktısı | Log Excel | VAR | — | `exportAuditLogExcel` |
| 48 | Öğretmen izleme linki | Öğretmen özel izleme linki | VAR | — | `?cizelge=` |
| 49 | Toplu e-posta / duyuru | E-posta, Duyuru | VAR | — | BCC mailto |
| 50 | MEB ek ders puantajı | Ek Ders Puantajı, Kurum Kodu, TC | VAR | — | `ReportsView.tsx` |
| 51 | İstatistik & analiz raporu | İstatistikler & Raporlar, Nöbet Yeri analizi | VAR | — | `ReportsView.tsx` |
| 52 | Dijital imza | İmza Ekle, İmzala ve Kaydet | VAR | — | `SignatureCanvasModal.tsx` |
| 53 | Etiket ayarları | Etiket Ayarları | YOK | P3 | Yazdırma etiketi |
| 54 | Yedekleme & geri yükleme | Yedek Al, Yedekten Geri Yükle (Zip) | VAR | — | `storageService.ts` |
| 55 | Fabrika ayarları | Yedekleme & Geri Yükleme, Varsayılan | VAR | — | `saveAsFactoryDefaults` |
| 56 | Ayarlar rehberi (yardım) | Ayarlar Rehberi | YOK | P3 | Uygulama içi rehber yok |
| 57 | Yerel ayar (dil/bölge) | Yerel Ayar: | YOK | P3 | tr-TR sabit |
| 58 | Gizlilik bildirimi | Gizlilik Bildirimi: | YOK | P3 | — |
| 59 | Veri maskeleme | Maske Ayarla... | YOK | P3 | Etiket belirsiz / doğrulanamadı |

---

## P1 — Kritik Eksikler

### 1. Nöbet Tablosu Kilidi (Tüm Çizelgeyi Dondurma)

- **Masaüstü karşılığı:** "Nöbet tablosu kilitlendi. Hücrelerin yanlışlıkla değiştirilmesini engeller.", "Nöbet tablosunun kilidi aç", "Kilitli (Düzenlemeye Kapalı)", "Düzenlenebilir (Kilit Açık)", "Nöbet Çizelgesi Kaydı"
- **Şu an:** Yalnızca **hücre bazlı** kilit vardır: `src/features/dutyPlans/DutyPlansView.tsx` içindeki `handleToggleLock` (L204-216) tek bir `DutyAssignment.isLocked` değerini çevirir; kilitli hücre sayısı bir rozetle gösterilir (L734). Plan nesnesinde tablo düzeyinde bir kilit alanı yoktur (`src/types/index.ts` `DutyPlan`, L225-245).
- **Eksik olan:** Onaylanmış resmî çizelgenin tamamının tek işlemle kilitlenmesi; kilitliyken sürükle-bırak, manuel hücre değiştirme ve "Hücreyi Temizle" gibi düzenlemelerin engellenmesi/uyarı vermesi.
- **Önerilen uygulama:** `DutyPlan` tipine `isTableLocked?: boolean` ekleyin. `DutyPlansView` başlık çubuğuna "Çizelgeyi Kilitle / Kilidi Aç" düğmesi koyun; `handleSwapTeachers` (L272), `handleSaveManualAssignment` (L334), `handleClearAssignment` (L219) ve `handleToggleLock` başında `if (plan.isTableLocked) { alert(...); return; }` kontrolü yapın. Kilit durumunu `onUpdatePlan` ile kalıcılaştırın ve A4 baskı altbilgisine "Kilitli/Yayında" damgası ekleyin. Küçük bir denetim kaydı (`auditLogs`) ile birlikte.
- **Tahmini emek:** Küçük

### 2. Çift Nöbet Modu Manuel Yönetimi (Sayaç Düzenle / Çift Nöbeti Sil)

- **Masaüstü karşılığı:** "Sayaç Düzenle", "Çift Nöbeti Sil (Sayaçtan Düş)", "Çift Nöbet Olarak İşaretle", "Çift Nöbet Modu Seç", "Çift Nöbet Olarak / Normal Nöbet Olarak", "Çift Nöbet Kaydı"
- **Şu an:** Çift nöbet sayaç, puan ve rozetleri **tamamen otomatik** türetilir: `src/features/dutyPlans/DutyPlansView.tsx` L435-490, haftalık nöbet sayısı 2+ olan öğretmenleri çift nöbetli sayar (`getWeeklyTeacherDutyCounts`); çift nöbetten muafiyet yalnızca `TeacherDetailModal.tsx` içindeki `doubleDutyExempt` kutusuyla yönetilir. Elle işaretleme/kaldırma/düzeltme yoktur. Çift nöbet listesi Excel çıktısı vardır (`handleExportDoubleDutyExcel`, L493).
- **Eksik olan:** Bir hücreyi elle "çift nöbet" olarak işaretleme veya işareti kaldırma, sayaçtan düşme, öğretmen bazlı çift nöbet turunu düzeltme; böylece dönem ortasında kadro değişimi, elle takas veya hatalı otomatik eşleşme sonrası sayaç/puan ve rozetlerin düzeltilebilmesi.
- **Önerilen uygulama:** `DutyAssignment` tipine `manualDoubleDuty?: boolean` (ve isteğe bağlı `doubleDutyPairId?: string`) ekleyin. `DutyPlansView` hücre menüsüne "Çift Nöbet Olarak İşaretle / İşareti Kaldır" seçeneği koyun; `doubleDutyInfo`/`doubleStats` hesabını (L435-490) hem otomatik hem manuel işareti birleştirecek şekilde güncelleyin. `src/engine/scheduling/DoubleDutyQueueManager.ts` FIFO kuyruğu ile senkronize edin. Sayaç sıfırlama zaten `TeachersView.handleResetDutyScores` (L214) ile mevcuttur; buraya yalnızca tek öğretmen/tek tur düzeltmesi eklenmelidir.
- **Tahmini emek:** Orta

### 3. Sene Sonu Devir Sihirbazı (Yıl Kapanışı & Geçmiş Yük Devri)

- **Masaüstü karşılığı:** "Sene Sonu Devir Sihirbazı", "Sene Sonu Ayarları", "Yeni Eğitim-Öğretim Yılı", "Devir"
- **Şu an:** Geçmiş yükler öğretmen kaydında kümülatiftir (`Teacher.totalPastDuties`, `totalPastDoubleDuties`, `dutyDayHistory`, `dutyAreaHistory`), ancak yıl kapanışı yalnızca **tam sıfırlama** ile yapılır: `src/features/teachers/TeachersView.tsx` `handleResetDutyScores` (L214-228) tüm sayaçları 0'lar ve `src/services/storageService.ts` `resetToFactoryDefaults` (L223) fabrika ayarlarına döner. Arşivlenmiş planları koruyup yeni yıla devreden bir akış yoktur; `AppState` (L32-45) içinde yıl/dönem arşivi alanı yoktur.
- **Eksik olan:** Eğitim-öğretim yılı kapandığında geçmiş planların arşive alınması, isteğe bağlı olarak adalet sayacının (kısmen) devredilmesi veya notlanarak sıfırlanması, yeni yıl/dönem başlangıç raporu ve tek tuşla "Yeni Yıla Geç".
- **Önerilen uygulama:** Yeni bir `src/services/yearRolloverService.ts` modülü yazın: (a) seçili yılın planlarını `academicYearArchives` altında saklasın, (b) devir politikası seçtirsin ("Sayaçları koru / kısmen devret / sıfırla"), (c) devir özeti CSV/Excel üretsin. `SettingsView.tsx` "Veri Yönetimi" kartına (L312-397) "Sene Sonu Devir Sihirbazı" butonu ekleyin. Kayıt şemasına `AppState.academicYearArchives?: Record<string, unknown>` ekleyin ve `storageService` yedek/geri yükleme akışına (`buildZipBackup`, L403) dahil edin.
- **Tahmini emek:** Orta

---

## P2 — Önemli Eksikler

### 4. Joker Nöbeti Manuel Seçim & Destek Günleri

- **Masaüstü karşılığı:** "Joker Görevi", "Joker Görev / Destek Günleri:", "Joker Haftalık", "Yeni Joker Ekle", "Tüm Nöbet Yerleri Dolu (Joker Belirleyin)", "Joker Gün Kapsama Uyarısı"
- **Şu an:** Joker **otomatik** atanır: `src/engine/scheduling/ConstraintSolver.ts` L240-267 her hafta en az joker olan öğretmeni seçer; sihirbazda yalnızca `applyJoker` açma/kapama anahtarı vardır (`SchedulingWizardModal.tsx` L61, L313-326). Çizelge ekranı jokerleri ve haftaları gösterir (`DutyPlansView.tsx` L390-400) ve çift nöbet Excel'inde ayrı sayfa üretir (L528-543).
- **Eksik olan:** Hafta bazında yöneticinin jokeri elle seçmesi/değiştirmesi, "destek günleri" veya joker gün aralığı tanımı, joker adayı önerisi ve joker kapsama uyarısının ayrı bir diyalogda yönetilmesi.
- **Önerilen uygulama:** `DutyPlan.jokerByWeek` zaten mevcut; `DutyPlansView` hafta görünümüne "Bu haftanın jokerini seç/değiştir" kontrolü ekleyin. Seçim değiştiğinde `ViolationEngine` (joker bulgusu, L314-325) yeniden çalışsın ve `ConstraintSolver` sıradaki planlamada mevcut seçimi koruması için `PlanGenerationOptions`'a `preserveJokerByWeek?: Record<string,string>` ekleyin.
- **Tahmini emek:** Orta

### 5. Sabit Nöbet Yeri (Alan–Öğretmen Sabitleme)

- **Masaüstü karşılığı:** "Nöbet Yeri Sabit mi? (TRUE/FALSE)", "Sabit Nöbet Yeri (", "Tüm Nöbet Yerleri Dolu"
- **Şu an:** Yalnızca **öğretmen** düzeyinde sabit blok vardır: `Teacher.fixedBlock` (`src/types/index.ts` L53), `RulesView.tsx` "Sabit Blok Uyum Zorunluluğu" ve `ConstraintEvaluator.ts` L125-133. Bir **nöbet alanının** belirli bir öğretmene kalıcı olarak bağlanması (ör. "Nöbetçi Müdür Yrd." alanının hep aynı idareciye ait olması) desteklenmez.
- **Eksik olan:** Alan bazında sabit öğretmen ataması ve planlamada bu sabitin korunması.
- **Önerilen uygulama:** `DutyArea` tipine `fixedTeacherId?: string` ekleyin; `DutyAreasView.tsx` modalına öğretmen seçimi; `ConstraintSolver.solveWeekly` slot üretiminde sabit alanı doğrudan ilgili öğretmene atayıp diğer atamalardan dışlasın, `ViolationEngine` sabit ihlalini raporlasın.
- **Tahmini emek:** Orta

### 6. Nöbet Saati / Parçalı Nöbet Zaman Tanımları

- **Masaüstü karşılığı:** "Nöbet Yeri (Haftalık)", "VE ZAMANLAMA:", "Nöbet süresince...", "Normal Nöbet Günü:"
- **Şu an:** Model hazırdır (`DutyArea.slotType: 'full_day' | 'time_slots'`, `timeSlots: DutySlot[]` — `src/types/index.ts` L118-119, `DutySlot` L100-105) ve `DutyAssignment.slotId/slotName` taşınır (L167-168). Ancak `DutyAreasView.tsx` form/modalında bu alanları düzenleyen hiçbir girdi yoktur (modal L212-299); ekranda yalnızca salt-okunur "Zaman Modeli: Tam Gün Nöbet" gösterilir (L161-165). Öğretmen portalında saat sabit "08:30 - 15:30" yazılıdır (`TeacherPortalView.tsx` L120).
- **Eksik olan:** Alan bazında başlangıç/bitiş saati ve çoklu zaman dilimi tanımlama; öğretmen portalı ve çıktılarda gerçek saatlerin gösterimi.
- **Önerilen uygulama:** `DutyAreasView` modalına `slotType` seçici ve `timeSlots` ekle/sil tablosu ekleyin; `slotType==='time_slots'` iken `ConstraintSolver`'ın aynı gün/alan için birden fazla slot üretmesini doğrulayın; `TeacherPortalView` ve `ExportHubView` saatleri `DutySlot`'tan okuyacak şekilde güncellensin.
- **Tahmini emek:** Orta

### 7. Özel Alan / Havuz ve Takviye Nöbet Alanı

- **Masaüstü karşılığı:** "Özel Alan / Havuz D...", "Özel Alan N...", "Özel Alan (", "Eksik / Takviye Nöbet Alanı", "Nöbet için kadro fazlası"
- **Şu an:** `DutyArea.areaType` tipinde `'ozel'` değeri tanımlıdır (`src/types/index.ts` L111) fakat hiçbir bileşen veya motor kodu bu değeri kullanmaz (yalnızca `'bahce' | 'kat'` dolaylı geçer). "Havuz/takviye" kavramı yoktur.
- **Eksik olan:** Kadro fazlası öğretmenlerin toplandığı bir havuz alanı ve eksik/takviye nöbet alanlarının (birden çok öğretmenin dönüşümlü destek olduğu alanlar) tanımlanıp planlamada önceliklendirilmesi.
- **Önerilen uygulama:** `DutyArea` tipine `isPool?: boolean` / `priority?: number` ekleyin; `DutyAreasView` modalına "Havuz / Takviye Alanı" seçeneği; `ConstraintSolver` havuz alanlarını düşük öncelikli son çare atamalarda kullansın ve `FairnessCalculator` zorluk yerine tur sayısıyla dengelesin.
- **Tahmini emek:** Orta

### 8. Adalet Modu Presetleri (Maksimum Adalet / Yüksek Adalet & Denge)

- **Masaüstü karşılığı:** "Maksimum Adalet", "Yüksek Adalet & Denge", "Kadro Tam Dengeli (Çift Nöbete Gerek Yok)", "Adalet ve Yük"
- **Şu an:** Adalet yalnızca 1-10 arası **slider** ağırlıklarıyla ayarlanır (`src/features/rules/RulesView.tsx` L170-263: toplam nöbet, zorluk, alan rotasyonu, Cuma adaleti ağırlıkları). Tek tıkla mod seçimi yoktur; sihirbaz adım 3'te yalnızca tanıtım metni geçer ("Nöbet sayısı, dönerli alan rotasyonu ve Cuma adaleti tam dengelenecek" — `SchedulingWizardModal.tsx` L407).
- **Eksik olan:** Yöneticinin uzman olmayan kullanıcı için tek tıkla "Maksimum Adalet", "Dengeli", "Kadro Tam Dengeli" gibi ön tanımlı ağırlık profillerini seçebilmesi.
- **Önerilen uygulama:** `src/lib/constants.ts` içinde `FAIRNESS_PRESETS` sabiti tanımlayın (her biri `SoftConstraints` döndürür) ve `RulesView` başlığına mod seçici ekleyin. Aynı preset'ler `SchedulingWizardModal` optimizasyon adımında da seçilebilsin.
- **Tahmini emek:** Küçük

### 9. Raporlama Modu (Haftalık / Çoklu Gün Seçimi)

- **Masaüstü karşılığı:** "Raporlama Modu:", "Raporlama modunda birden fazla gün seçebilirsiniz (Haftalar arası)", "Haftalık", "Çoklu Gün Seçimi", "Gün Kaydı", "Tek Okul T..."
- **Şu an:** Planlama dönemi yalnızca **tarih aralığı** + hazır ay presetleri ile seçilir (`SchedulingWizardModal.tsx` L58-94: "Bu Ay", "Gelecek Ay", "Gelecek 2 Ay"). Raporlar da plandaki aylara göre filtrelenir (`ReportsView.tsx` L53-57). Hafta bazlı veya elle çoklu gün seçimiyle çizelge üretme modu yoktur.
- **Eksik olan:** "Yalnız bu hafta", "şu günleri seç" gibi modlarla kısmi dönem planlama ve raporlama.
- **Önerilen uygulama:** `SchedulingWizardModal` adım 1'e mod seçici (Tarih Aralığı / Haftalık / Çoklu Gün) ve çoklu gün takvimi ekleyin; seçilen günleri `PlanGenerationOptions`'a `includedDates?: string[]` olarak geçirin; `ConstraintSolver` slot üretimini bu listeyle sınırlandırın.
- **Tahmini emek:** Orta

### 10. Tatil Kaydı Düzenleme

- **Masaüstü karşılığı:** "Resmi Tatilleri Düzenle", "Tatil Günü Kaydet", "Tatil Adı"
- **Şu an:** Takvim kayıtları yalnızca eklenir ve silinir (`src/features/calendar/CalendarView.tsx` `handleSave` L45-53, `handleDelete` L55-57); mevcut bir kaydı düzenleme akışı yoktur. MEB tatilleri otomatik yüklenir (`handleLoadMebHolidays` L59-79).
- **Eksik olan:** Mevcut tatil/etkinlik kaydının (ad, tarih aralığı, "nöbet yok"/"özel gün", yarım gün) düzenlenmesi.
- **Önerilen uygulama:** `CalendarView` satırına "Düzenle" düğmesi ve `editingEvent` state'i ekleyin; `handleSave`'i id varsa güncelleyecek şekilde genişletin. `CalendarEvent.halfDay` alanı zaten modelde var (L131), modalda yarım gün anahtarı da eklenebilir.
- **Tahmini emek:** Küçük

### 11. Hazır Okul Modu / Profil Şablonları

- **Masaüstü karşılığı:** "Klasik Okullar", "Modern Okul N...", "Örnek Okul Profilleri", "Okul modu profil oluş...", "Tek Okul Tipi", "Çoklu Kademe (1. Kademe + 2. Kademe + Ortak Alanlar)"
- **Şu an:** Okul türü yalnızca serbest seçimdir (`SettingsView.tsx` L186-199: İlkokul/Ortaokul/Lise/Anaokulu/Kampüs). Bloklar serbest metin olarak girilir (`DutyAreasView.tsx` L215-223). Tek bir demo/gerçek veri seti hazırdır (`src/services/demoDataService.ts`), ancak seçilebilir "okul modu" (tek kademe / çoklu kademe + ortak alanlar, klasik/modern) şablonları yoktur.
- **Eksik olan:** Yeni kurulumda tek tıkla uygun blok/alan iskeletini ve ortak alan yapısını kuran hazır profiller.
- **Önerilen uygulama:** `src/lib/schoolTemplates.ts` içinde profil tanımları (bloklar + örnek alanlar + ortak alan bayrakları); `SettingsView` veya ilk kurulum ekranında seçim; seçimde `areas` ve `school.okulTuru` tohumlanır.
- **Tahmini emek:** Orta

### 12. Öğretmen Listesini Excel'e Aktarma

- **Masaüstü karşılığı:** "Öğretmen listesi Excel'e aktar", "Öğretmen listesini Excel dosyası..."
- **Şu an:** Yalnızca **boş şablon** indirilir (`src/features/teachers/TeachersView.tsx` `downloadExcelTemplate` L143-154) ve yedek ZIP içinde `Personel_Listesi.csv` üretilir (`src/services/storageService.ts` `teachersToCsv` L313-330, `buildZipBackup` L403-415). Mevcut kadroyu doğrudan `.xlsx` olarak dışa aktaran bir buton yoktur.
- **Eksik olan:** Filtrelenmiş/tüm öğretmen listesinin (ad, branş, TC, e-posta, roller, limitler, muafiyet/izin özeti) Excel çıktısı.
- **Önerilen uygulama:** `TeachersView` başlık çubuğuna "Listeyi Excel'e Aktar" düğmesi; `XLSX.utils.json_to_sheet` ile mevcut `filteredTeachers`'ı yazın. `ExportHubView`'daki `XLSX.writeFile` deseni yeniden kullanılabilir.
- **Tahmini emek:** Küçük

---

## P3 — İsteğe Bağlı / Kozmetik

### 13. Çoklu Okul Profili (Yeni Okul / Profil Sil / Aktif Okul / Demo Okullar)
- **Masaüstü karşılığı:** "Yeni Okul / Profil Adı", "Yeni Okul Profili Oluştur", "Profil Silme", "Aktif Okul:", "Demo Okullar", "+ Yeni Okul"
- **Şu an:** Tek okul vardır (`AppState.school`, `storageService.ts` L32-45); demo veri `demoDataService.ts` ile yüklenebilir. Çoklu profil listesi/aktif okul kavramı yoktur.
- **Eksik:** Birden fazla okul profilini sakla/yükle/sil. Okul müdürü tek okul kullandığı için öncelik düşüktür.
- **Önerilen:** `AppState.schools: SchoolProfile[]` + `activeSchoolId`; `SettingsView`'a profil yöneticisi.
- **Tahmini emek:** Orta

### 14. Nöbet Birleştir
- **Masaüstü karşılığı:** "Nöbet Birleştir"
- **Şu an:** Yok. Komşu alan/gün nöbetlerini tek nöbette birleştirme kavramı bulunmamaktadır.
- **Önerilen:** `DutyAssignment` gruplama alanı (`mergedGroupId`) ve çizelge görünümünde gruplu gösterim.
- **Tahmini emek:** Orta

### 15. Etiket Ayarları
- **Masaüstü karşılığı:** "Etiket Ayarları"
- **Şu an:** Yok. Baskı etiketi/alan etiketi şablon ayarı bulunmamaktadır (`ExportHubView.tsx` sabit A4 düzeni kullanır).
- **Önerilen:** Baskı başlığı/etiket metni şablonları `AppState.settings` altında saklanabilir.
- **Tahmini emek:** Küçük

### 16. Ayarlar Rehberi (Uygulama İçi Yardım)
- **Masaüstü karşılığı:** "Ayarlar Rehberi", "Ayarlar Rehberi"
- **Şu an:** Yok (uygulama içi kılavuz/ipucu paneli bulunmamaktadır).
- **Önerilen:** `SettingsView` içine katlanır yardım kartı veya ayrı "Rehber" sekmesi.
- **Tahmini emek:** Küçük

### 17. Yerel Ayar (Dil / Bölge)
- **Masaüstü karşılığı:** "Yerel Ayar:"
- **Şu an:** Yok; tüm tarih/sayı biçimleri `tr-TR` sabittir (`Header.tsx` L53-58, `ReportsView.tsx`).
- **Önerilen:** Tek okul/tr-TR kullanımı nedeniyle gerekli değildir.
- **Tahmini emek:** Küçük

### 18. Gizlilik Bildirimi
- **Masaüstü karşılığı:** "Gizlilik Bildirimi:"
- **Şu an:** Yok. Veriler yalnızca localStorage'da tutulduğu için KVKK/gizlilik metni gösterilmemektedir.
- **Önerilen:** `SettingsView` altına statik bilgilendirme metni.
- **Tahmini emek:** Küçük

### 19. Veri Maskeleme (Maske Ayarla)
- **Masaüstü karşılığı:** "Maske Ayarla..."
- **Şu an:** Bu etiketin tam bağlamı doğrulanamadı (WinForms giriş maskesi veya TC/veri maskeleme olabilir); kod tabanında karşılığı bulunmadı. TC kimlik gösterimleri `ReportsView.tsx` L564'te açık yazılmaktadır.
- **Önerilen:** İhtiyaç doğrulanırsa TC/e-posta için maskeli gösterim seçeneği eklenebilir.
- **Tahmini emek:** Küçük

### 20. Ders Programı Entegrasyonu
- **Masaüstü karşılığı:** "Okul ders program..." (kısmi etiket)
- **Şu an:** Doğrulanamadı; `src/` içinde ders programı içe aktarma/çakışma kontrolü bulunmamaktadır. Masaüstü etiketi tam okunamadığı için özellik kapsamı belirsizdir.
- **Önerilen:** Önce masaüstü programda bu ekranın ne yaptığı netleştirilmeli; ardından `Teacher`'a ders programı ve nöbet çakışma kontrolü eklenebilir.
- **Tahmini emek:** Belirsiz

### 21. Yorucu Alan Koruması (Zorluk Tabanlı Koruma)
- **Masaüstü karşılığı:** "Yorucu Alan Koruması"
- **Şu an:** Zorluk ağırlığı (`DutyArea.difficultyWeight`) ve yumuşak denge ağırlığı (`RulesView.tsx` L204-221) mevcuttur; ancak `docs/MASTER_RULES_REFERENCE.md` Kural 6 zorluk puanlarını motor genelinde iptal etmektedir. Ayrı bir "yorucu alan koruması" bayrağı yoktur.
- **Önerilen:** `DutyArea`'ya `isHeavy?: boolean` eklenip öğretmen bazlı üst üste ağır alan yasağı opsiyonel kural olarak `RulesView`'a bağlanabilir (Kural 6 ile çelişmeyecek şekilde varsayılan kapalı).
- **Tahmini emek:** Küçük

---

## Ayıklanan Gürültü

Aşağıdaki etiket türleri gerçek kullanıcı özelliği sayılmayıp analiz dışı bırakılmıştır:

- **Yazı tipi / Unicode blok adları:** `Segoe UI`, `Simplified Arabic`, `Plantagenet Cherokee`, `Arabic Presentation Forms-A/B`, `Imperial Aramaic`, `Old South Arabian`, `Arabic (Algeria)` vb. kod sayfası ve alfabe listeleri.
- **Kütüphane iç sembolleri:** `ClosedXML.Excel.*` (tüm sınıf/arayüz üyeleri), `DocumentFormat.OpenXml.*` (Excel/Pivot/ThreadedComments paket adları), `XLParser.Resources.ExcelBuiltinFunctionList.txt`, `ExcelFormulaGrammar`.
- **OR-Tools / CP-SAT protobuf parçaları:** `CapacityPlanningInstance`, `LinearObjective`, `MPModelProto`, `sat.LinearBoolean`, `MPSosConstraint` gibi derlenmiş sembol adları ve base64 benzeri ikili parçalar (`aW5kZXgYAyADKAUS...`).
- **WinForms / .NET altyapı dizeleri:** `LocalizedControlTypeDataGrid`, `Target="Arial..."`, `FarPlaneDistance`, `nPlanes`, `AnchorEditorRightAccName`, `ToolStrip... Ekle`, `TableLayoutPanel &Sil`, dil kaynak dizeleri (İngilizce/İspanyolca/Çekçe: `Ayuda`, `Velikost`, `Silenciar volumen`, `Guardar`), `Microsoft Excel` hata metinleri, `JIT Hata Ayıklama`, `GuardedDevirtualization` gibi JIT/CRL ayarları.
- **Yerelleştirme artıkları ve tek karakter/parçalı satırlar:** `Aragonese`, `Aymara`, `Bahçe (parçalı)`, `FarPlane`, `Ö×ØÙÚÛÜ`, `ÇÇÇÇÇÇ`, `Nöbet için kadro fazlası tur.` gibi kesilmiş/bağlamı olmayan parçalar.
- **Masaüstüne özgü, web'de karşılığı olmayan platform kalıntıları:** `Tepsi Simgelerini Otomatik Ayarla` (sistem tepsisi), `Tepsi` menüleri, `ToolStripStatusLabel`, yerel dosya boyutu iletişim kutuları — ürün özelliği değil, çalışma zamanı/WinForms altyapısıdır.
- **Genel hata/onay diyalogu metinleri:** `Silindi`, `Kaydedildi`, `Yedek Hatası`, `Geri yükleme hatası`, `Lütfen geçerli bir tarih aralığı girin.` gibi standard durum mesajları (bunlar özellik değil geri bildirimdir).

> Not: `Etiket Ayarları`, `Maske Ayarla...`, `Okul ders program...` gibi kısa/kesik etiketler gürültüye atılmadan ayrıca değerlendirilmiş; bağlamları tam doğrulanamadığı için ilgili maddelerde "doğrulanamadı" olarak işaretlenmiştir.
