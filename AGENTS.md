# AGENTS.md — NöbetAsistan (NÖBETPRO AI)

Bu dosya, bu depoda çalışan her yapay zeka ajanının **zorunlu** kurallarını tanımlar.
Talimatlar kullanıcı tarafından verilmiştir ve istisnasız uygulanır.

---

## 0. MUTLAK KURAL — KULLANICI VERİSİNE ASLA DOKUNMA

> **Bu kural diğer tüm kuralların üstündedir. İstisnası yoktur.**

Kullanıcının girdiği **öğretmen, nöbet alanı ve okul verisi kutsaldır.** Hiçbir güncelleme,
hiçbir otomatik kod yolu, hiçbir "iyileştirme" bu veriyi:

- **silemez**, **ekleyemez**, **değiştiremez**, **aktif/pasif yapamaz**,
- **sıfırlayamaz**, **yeniden adlandıramaz**, **üzerine yazamaz**,
- **gömülü/varsayılan/örnek veriyle değiştiremez.**

Kapsam (tamamı korunur):

| Veri | Korunan alanlar |
|---|---|
| **Öğretmen kadrosu** (`teachers`) | isim, branş, **sınıf/şube (`sinifSube`)**, rol, sabit blok, aktif/pasif, izinler, muafiyetler, e-posta, telefon, TC |
| **Nöbet alanları** (`areas`) | isim, blok, günler, zorunlu kişi sayısı, zorluk, ortak alan, sabit öğretmen |
| **Okul bilgisi** (`school`) | okul adı, il/ilçe, tür, öğretim şekli, müdür/yardımcı adı ve unvanı, **imza & mühür görselleri** |
| **Takvim** (`calendar`) | tatil/gün kayıtları |
| **Kurallar** (`rules`) | adalet ağırlıkları ve kısıtlar |

### Neye izin verilir?
- Nöbet **sayaçları** (`totalPastDuties`, `dutyDayHistory`, `dutyAreaHistory`, `lastDutyDate`…)
  adalet devri için işlenebilir — bu **veri değil**, moturun hesap durumudur.
- Gömülü varsayılan veri (`DEMO_TEACHERS` vb.) **yalnızca**:
  1. tarayıcıda **hiç kayıtlı veri yoksa**, veya
  2. kullanıcı **açıkça** bir sıfırlama düğmesine bastıysa devreye girer.

### Zorunlu ön kontrol (her değişiklikten önce)
Yeni bir özellik/düzeltme yazmadan önce şu soruları sor; **herhangi biri "evet" ise dur**:

1. Bu kod, kullanıcı bir düğmeye basmadan `teachers` / `areas` / `school` dizisine yazıyor mu?
2. Bir "varsayılan/yedek/gömülü" listeyi kullanıcının listesinin yerine koyuyor mu?
3. Bir formu `useState(ilkDeğer)` ile kurup, kaydın kimliği değişince eski veriyi kaydeder mi?
4. Kayıt hatasını sessizce yutuyor mu?

Bu dört tuzağın hepsi geçmişte **gerçek veri kaybına** yol açtı. Bekçi testleri:
`tests/features.test.ts` → **F10, F11, F12, F16, F19, F20, F23, F24a, F24b, F25, F26**.
**Bu testler kırmızıysa iş bitmemiştir.**

### Güncelleme (yeni sürüm) veri kaybettirmez
Yeni sürüm yayınlamak `teachers` / `areas` / `school` / **`savedPlans` + `currentPlan`**
verisini etkilemez; aynı adres kullanıldığı sürece tarayıcı deposu olduğu gibi kalır.
Bu davranış `F27` testiyle kilitlidir.

### Kayıt okunamazsa (bozuk JSON)
`getInitialState` **asla** doğrudan gömülü veriye düşmez:
1. Önce `normalizeState` ile eldeki alanlar kurtarılır (hoşgörülü),
2. olmazsa anlık yedek → kadro geçmişi sırasıyla denenir,
3. hiçbiri yoksa gömülü varsayılan yüklenir ama `pendingPreserveStoredRecord` bayrağıyla
   **ilk yazma atlanır** — bozuk da olsa kayıtlı veri asla üzerine yazılarak yok edilmez.

Ayrıca `saveState`, **boş kadroyu dolu kaydın üzerine yazmayı reddeder** (F26).

### Service worker önbelleği
`public/sw.js` **ağ öncelikli** olmalıdır. "Önce önbellek" stratejisi, F5/yenilemede eski
sürümü gösterip kullanıcıya "verilerim gitti" izlenimi veriyordu (geçmişte yaşandı).

### Bulut senkron yazma bekçileri (G18/G19) — bayat tarayıcı verisi SİLEMEZ
09/2026'da bayat bir tarayıcı (servis işçisi önbelleği) tam bir state gönderip sunucudaki
**onaylı Eylül çizelgesini ve tüm sınıf/şube bilgisini** sildi. Kök nedenler ve kalıcı
çözümler (`api/_guards.js`, bekçi testleri **G18/G19**):

1. **Damga yalanı yasak:** `pushCloudState` yerel damga yokken `new Date()` **göndermez**;
   EPÖK gönderir → sunucu 409 verir → cihaz buluttan **çeker**. (Eskiden damgasız cihaz
   her zaman "en yeni" sayılıp sunucuyu ezebiliyordu.)
2. **G18 — Yayınlanmış çizelge kaybı:** Sunucuda `status:'published'` bir çizelge gelen
   veride hiç yoksa yazma **409** ile reddedilir. İstisnalar yalnızca açık kullanıcı
   kararlarıdır: `deletedPlanIds` (kullanıcının bu cihazda sildiği planlar, localStorage
   `nobetpro_ai_cloud_deleted_plan_ids_v1`) veya yedek geri yükleme / GitHub geri
   yükleme'de set edilen tek-seferlik `acknowledgeDataLoss`. `force:true` bunu ATLAYAMAZ
   (force yalnızca zaman damgası denetimini atlar).
3. **G19 — Sınıf/şube toplu silmesi:** Sunucuda `sinifSube` dolu iken gelen veride hiç
   yoksa yazma reddedilir; kabul edilen tek hâl (ack) sonrası değerler kimlik bazında
   geri doldurulur. Kısmi/meşru değişiklikler serbesttir.
4. **currentPlan pointerı** sessizce düşürülemez: gelen veride null'sa ve plan listede
   duruyorsa sunucu pointerı geri kurar.
5. **Reddedilen cihaz kendini düzeltir:** 409'da `setCloudConflictHandler` üzerinden
   uygulama otomatik **buluttan çeker** (`performCloudCheck`), bayat veride ısrar etmez.
6. Yıl devri (`onYearRollover`) ve plan silme (`onDeletePlan`/`onClearAllPlans`) silinen
   kimlikleri `markPlanDeletedForSync` ile bildirir; başarılı gönderimde liste temizlenir.

### Gömülü örnek kadro "kullanıcı verisi" DEĞİLDİR — bulut kazanır (CS5/CS6)
**Yaşanan olay (11/2026):** Yönetici panele girdiğinde kendi okulu yerine **gömülü örnek
kadroyu** gördü ("verilerim nerede?"). Sebep: tarayıcıda hiç kayıt yokken uygulama gömülü
örnek kadroyu yükler, ilk kayıt efekti onu localStorage'a yazar; bulut senkronu da bu kaydı
"kullanıcının verisi" sanıp `localStamp === 0` dalında **uyarı verip gerçek veriyi hiç
yüklemezdi**. Veri kaybı yoktu (bulut sağlamdı), ama ekran yanlış kadroyu gösteriyordu.

**Kesin kural:**
1. Açılış anındaki "gerçek kayıt var mı?" ölçümü **ilk render'da** yapılır
   (`hadStoredRecordAtBoot`); ilk `saveState` effect'i örnek veriyi yazdıktan sonra
   `hasLocalStoredState()` her zaman `true` döndüğü için sonradan ölçüm YANILTICIDIR.
2. Kayıt gömülü örnek ise (`isEmbeddedSampleState`: okul kimliği + kadro kimlikleri birebir
   örnekle aynı) **kullanıcı verisi sayılmaz** → bulut verisi damgadan bağımsız uygulanır.
3. Gömülü örnek kadro **buluta gönderilmez** (`pushCloudState` çağrılmaz).
4. Kullanıcıya ait **gerçek** kayıt varsa eski koruma aynen sürer: damga yokken otomatik
   üzerine yazılmaz, kullanıcıya "veriler farklı" bildirimi gösterilir (Kural 0).
   Bekçi testleri: **CS5, CS6** (`tests/cloud-sync.test.ts`).

### Yazılımı kilit (bayat veri tuzağı)
Bir modal formu, seçilen kaydı `useState(initial)` ile yalnızca **ilk render'da** kurarsa,
sonraki seçimlerde **bayat veri** kaydedilir ve seçilen kaydın alanları (ör. sınıf/şube) ezilir.
**Çözüm:** formu, kaydın `id`'si ile `key` verilen **ayrı bir iç bileşene** taşı
(bkz. `TeacherDetailModal`). Hook'ları koşullu `return`'den **önce** çağır.

### Kayıt (localStorage) güvenliği
Depo dolduğunda **sessizce başarısız olmak yasaktır**. Sıralama:

1. Normal yaz.
2. Kota hatası → kritik olmayanları buda (bildirim, eski çizelge, log, arşiv) ve tekrar yaz.
3. Hâlâ kota hatası → ağır görselleri (imza) çıkar, **önce metin verisini anlık yedeğe al**.
4. Hâlâ başarısızsa → kullanıcıya görünür uyarı göster (`getLastSaveError`).

Yeni eklenen görseller (imza vb.) **kaydedilmeden önce küçültülür**; tam çözünürlüklü
base64 depoyu doldurup tüm kayıtları bozar.

### GitHub yedekleme
Ayarlar → **GitHub Yedekleme** (`src/services/githubBackupService.ts`) yedeği depodaki
`backups/nobetpro-yedek-YYYY-MM-DD_HHmm.json` dosyasına yükler ve oradan geri yükler.
- Erişim belirteci (token) **yalnızca tarayıcıda** saklanır; koda, depoya veya yedeğe
  **asla** yazılmaz. `backups/*.json` dosyaları kişisel veri içerir → depo **PRIVATE** kalmalıdır.
- Belirteç fine-grained olmalı, tek izin `Contents: Read and write`.

### Kadro geçmişi (kalıcı güvence)
`saveState` her kayıtta kadro/alan/okul içeriğini `nobetpro_ai_roster_history_v1` geçmişine
alır (son 12 **farklı** sürüm, imza görselleri hariç → liste asla boş olmaz). Kullanıcı
Ayarlar → **Kadro Geçmişi** üzerinden tek tuşla geri döner (`getRosterHistory` /
`restoreRosterHistory`). Bir geri yükleme fonksiyonu **senkron** olmalı ve sonucu
**çağırana döndürmeli**dir; React `setState` updater'ı içinde çağrılırsa sonuç gecikmeli
okunur ve yanlış hata üretir (geçmişte bu hata yaşandı).

---

## 6. KVKK — KİŞİSEL VERİ KORUMA (ZORUNLU)

> Ayrıntılı envanter: **`docs/KVKK-VERI-ENVANTERI.md`**

Veri sorumlusu okuldur; uygulama hiçbir veriyi harici bir sunucuya göndermez (yalnızca okulun
KENDİ private deposunu yedek/paylaşım için kullanır).

| Kişisel veri | Nerede | Kural |
|---|---|---|
| Ad, branş, sınıf/şube | cihaz + PRIVATE depo | Paylaşımda **yalnızca gerekli alanlar** |
| Telefon, e-posta, TC | **yalnızca** cihaz + tam yedek | Paylaşılan çizelgede **ASLA** yok |
| İmza & mühür | cihaz + yedek + paylaşım kaydı | Resmî çıktı için gerekli; kimlik bilinmeden erişilemez |
| Takas talebi | `swap-requests/{id}.json` | Telefon/e-posta/TC **yok** |
| Kurum kodu | `config/approval.json` | Yalnızca **tuzlu SHA-256 özeti** |
| Erişim belirteci | tarayıcı / sunucu ortam değişkeni | Koda/depoya/URL'ye **asla** yazılmaz |

**Kesin kurallar:**
1. `alpampa/nobetpro-ai` deposu **PRIVATE** kalır; `backups/` ve `shares/` kişisel veri içerir.
2. Paylaşılan veride telefon/e-posta/TC bulunamaz (`slim*` + testler **G12**, **S2**).
3. Gömülü örnek veri **gerçek kişi/kurum bilgisi içermez**; `public/` altına eski build konmaz.
4. Yeni özellik yazmadan önce sorulur: *"Bu veri halka açık servis edilen bir yere yazılıyor mu?"*
   Cevap **evet** ise özellik o hâliyle yayınlanmaz.
5. Kişisel veri içeren bir dosya depodan kaldırılacaksa önce kullanıcıya bildirilir (kullanıcı
   verisi izinsiz silinmez).

---

## 7. Her değişiklikte: commit + GitHub'a push (+ gerekliyse yayın)

Her kod değişikliğinden sonra **her seferinde** şu zincir eksiksiz çalıştırılır:

```
npm run build
npm test
git add -A -- <değişen dosyalar>
git commit -m "<İngilizce, konvansiyonel, gövde 72 kolon>"
git push origin main
npx vercel --prod --yes          # yalnızca uygulama kodu değiştiyse
curl -s -o /dev/null -w "%{http_code}" https://nobetpro-ai.vercel.app
```

- Depo: `https://github.com/alpampa/nobetpro-ai` — **PRIVATE** kalmalıdır.
- `main` dalı her zaman `origin/main` ile senkron bırakılır; iş bitince
  `git rev-list --left-right --count HEAD...origin/main` → `0 0` olmalıdır.
- Commit mesajları **İngilizce** ve konvansiyonel; kullanıcıya **Türkçe** yanıt verilir.
- Kullanıcı onay istemez; işi tamamla.

## 8. İLETİŞİM — CAVE-MAN (KISA) YANIT STİLİ

Kullanıcı kısa yanıt ister. Dil **Türkçe kalır**; sadece dolgu atılır.

**Atılır:** giriş cümlesi ("Şimdi … yapacağım"), mazeret, tekrar, özetin özeti,
"belirtmek isterim", "tabii ki", "harika soru", yapılan her araç çağrısını tek tek anlatma.

**Yazılır:** sonuç → kanıt → (varsa) tek satır uyarı. Cümleler kısa, düz, madde işaretli.
Dosya yolu, komut, hash, sayı, test sayısı, commit ID **asla kısaltılmaz ve uydurulmaz**.

Son mesaj genelde **≤ 6 satır**; çok adımlı işte madde listesi veya kısa tablo.
Soruya önce cevap, sonra tek satır kanıt.

### İSTİSNA — güvenlik kısaltılmaz (KESİN)
Aşağıdakiler **tam ve açık cümleyle** yazılır; caveman stil buna bulaşamaz:

- veri kaybı / silme / geri yükleme riski, geri alınamayan işlem,
- `409` red, kural ihlali, yayın kilidi, KVKK sorunu,
- test **kırmızıysa** neden kırmızı olduğu,
- kullanıcıdan bir karar bekleniyorsa kararın ne olduğu ve sonucu.

Bir cümle "bunu yaparsam çizelge yine silinebilir" demek zorundaysa, kısalık uğruna
atılmaz. **Önce güvenlik, sonra kısalık.**

Not: Bu bir iletişim tercihidir; bölüm 5 anlamında "kesin kural" değildir, G-testi gerektirmez.
Kullanıcı "detaylı anlat" derse normal ayrıntıya dönülür. Commit mesajı stili değişmez (İngilizce, konvansiyonel).

## 2. Adres (URL) kuralı

Kullanıcıya **her zaman** `https://nobetpro-ai.vercel.app` (www'suz) adresi söylenir.
`nobetpro-XXXX.vercel.app` biçimindeki donmuş adresler **ayrı bir tarayıcı deposu**
kullanır; veri kaybı gibi görünen durumların kaynağıdır. Uygulama bu adreste kırmızı
uyarı bandı gösterir.

## 3. Değişmez iş kuralları (nöbet planlama)

- Her öğretmen **her hafta en az 1 nöbet** alır (Adalet 1. kural). **KESİN:** Bir haftada bir
  birimde yuva sayısı kadroya eşit/fazlaysa **herkese 1 nöbet verilmeden kimseye çift nöbet
  yazılamaz**.`RotationRepair.repairWeeklyCoverage` bunu zincirleme (augmenting path) devirle
  garanti eder: fazla nöbet, nöbetsiz öğretmene aktarılır (gerekirse ara öğretmen üzerinden).
  Kısa haftalarda (bayram/tatil) çift nöbetler sonraki haftalara kaydırılır. Bekçi testleri: F29.
- **"Atanmadı" / boş yuva kabul edilemez** (0 boş yuva).
- **NÖBET YERİ (ALAN) ROTASYONU — KESİN KURAL:** Bir öğretmen **üst üste aynı nöbet yerine**
  yazılamaz; nöbet yerleri dönerli olmalıdır (Bahçe → Kat → Bahçe → Kat …). Bu, 2 alanlı
  birimlerde **kesin A-B-A-B** demektir. Uygulama üç katmanda garantiler:
  1. `ConstraintSolver` — kontrol **KRONOLOJİKTİR** (atama sırasına göre DEĞİL): yeni nöbet, dizide
     **hem önceki hem sonraki** komşusuyla karşılaştırılır (`areaRotationOk`). Aksi hâlde hafta
     içinde sıra dışı işlenen yuvalar yüzünden üst üste aynı alan kaçakları oluşuyordu.
  2. `RotationRepair` — dönüşümlü üç faz: yük-nötr ikili takas → üçlü döndürme (3-cycle) →
     parite-uygunluk kontrollü çift nöbet devri. Takaslar yalnızca **aynı hafta** içindedir;
     böylece herkesin haftalık nöbet sayısı (Adalet 1. kural) birebir korunur.
  3. `realignTwoAreaBlocks` — 2 alanlı birimlerde **alanları yeniden yerleştirir**
     (`p(t) XOR k` paritesi). Öğretmen↔tarih atamalarına DOKUNMAZ. Yerleşim matematiksel
     olarak kilitliyse `parityAnalysis` (XOR/DSU) çelişkiyi bulur ve çelişkiyi azaltan devir
     araması (deterministik tohumlu yeniden başlatmalarla) çalışır.
  Not: 2 alanlı birimde kesin rotasyon **parite kısıtıdır**; bazı kadro/uygunluk kombinasyonlarında
  (ör. 9 İlkokul öğretmeni) uzun dönemde matematiksel olarak kilitlenebilir. 8 öğretmenli
  İlkokul kadrosunda tüm dönemlerde **0 ihlal** doğrulanmıştır (`npm run test:alan2`, `test:alan`).
- **Müdür yardımcısına normal nöbet yazılmaz.**
- **Her birim kendi içinde** nöbet tutar (İlkokul / Okul Öncesi / Özel Eğitim ayrı).
- **Aynı hafta aynı alana ikinci nöbet yazılmaz** (dönerli rotasyon). Çok alanlı birimlerde
  bu **yük-nötr takas onarımı** ile garanti edilir (`RotationRepair.repairPlanRotations`,
  `AssignmentOptimizer.generatePlan` sonunda çağrılır): iki öğretmen birer nöbetini
  değiştirir, nöbet SAYILARI değişmez (adalet bozulmaz), ihlal kalkar. Tek alanlı
  birimlerde (2 öğretmenli Okul Öncesi / Özel Eğitim) tekrar kaçınılmazdır → dokunulmaz.
- **Üst üste iki gün nöbet yazılmaz** — dönerli, sona kadar. Öğretmenin müsait günü
  2 veya daha azsa (ör. yalnızca Çar+Per) ve haftada 2 nöbet alıyorsa üst üste olması
  **veri kaynaklı zorunluluktur**; çözüm: o öğretmene uygun gün eklemek veya haftalık
  limitini 1 yapmak. Bekçi testi: F28.
- Pazartesi + Cuma yasağı (2 öğretmenli birimlerin ikili dönerli modu istisnadır).
- Çift nöbette **her iki nöbete de rozet** konur.
- Birden fazla müdür yardımcısı varsa **haftalık dönerli** nöbetçi (bkz. `selectVicePrincipalForDate`).
- **Adalet devri: yalnızca **yayınlanmış** çizelgeler kadroya işlenir; sonraki dönemler
  kaldığı yerden devam eder ve yıl boyu adalet korunur.
- **DÖNEM ORTASI KADRO DEĞİŞİMİ — KESİN KURAL:** Tutulmuş haftalar (ör. 14–18 Eylül) kilitlenir
  ve motorun **başında** esas alınır; kalan haftalar (ör. 21 Eylül–2 Ekim) aynı adalet,
  alan rotasyonu ve çift nöbet sırası ile o geçmişin üzerine kurulur. Çizelge bölünmez
  (14 Eylül–2 Ekim tek parça). **Yalnızca öğretmen çıkan birim** (ör. İlkokul 8→7) yeniden
  yazılır; Okul Öncesi / Özel Eğitim kadrosu ve çizelgesi aynı kalır. Yeni öğretmen yoksa
  kalan yük o birimin aktif kadrosuna yayılır. Kilitli hücreler onarımda “0 nöbet” sayılmaz.
  Sonraki aylar yayınlanmış bu bütünden biriktirir. Bekçi: **G17**, F32.
- **ÇİFT NÖBET ROTASYONU — KESİN KURAL:** Çift nöbetler **dönerli** ve **hiyerarşik** dağıtılır.
  1. **Aynı öğretmene üst üste iki hafta çift nöbet yazılmaz** (`ConstraintSolver`,
     `consecutiveDoublePenalty` → `doubleDutyRank`).
  2. **Herkes sırayla çift nöbet tutmadan (kendi biriminde kuyruk turunu tamamlamadan), aynı öğretmene İKİNCİ TUR çift nöbet sırası gelemez.** Bu kesin kuraldır (`DoubleDutyQueueManager` FIFO kuyruğunu yönetir).
  3. **İlkokul Çift Nöbet Hiyerarşisi:** İlkokulda çift nöbetler her zaman **4. sınıflardan başlayıp 1. sınıflara doğru (4 -> 3 -> 2 -> 1)** dağıtılır. 4. sınıflar en yüksek önceliğe sahiptir, 1. sınıflar tüm kadro tamamlanana kadar (en son) çift nöbet alır.
  4. Çift nöbet alabilecek öğretmen, fazla nöbeti **yük dengesi** içinde alır — dönem toplamı
     az olan öne alınır (F21: birim içi fark ≤ 1). Bu yüzden `periodCount` her zaman
     `doubleDutyRank`'ten ÖNCE gelir; aksi hâlde kısa hafta adaleti bozulur.
  5. `RotationRepair` son katmanda çift nöbetleri yeniden dengeler (üst üste ve aşırı yığılma).
  Not: Yalnızca **Çrş+Prş** gibi ardışık iki güne müsait öğretmen **çift nöbet alamaz**
  (ardışık gün yasağı) — 0 çift nöbet alması matematiksel zorunluluktur, ihlal değildir.
  Tek alanlı 2 kişilik birimlerde her hafta iki öğretmen de çift nöbet alır (zorunlu).
  Doğrulama: `npm run test:cift` (İlkokul'da üst üste çift nöbet 0 olmalı).
- **TEK DOĞRULUK KAYNAĞI (Geçmiş Nöbetler) — KESİN KURAL:** Öğretmen nesnelerinin içindeki `totalPastDuties` veya `totalPastDoubleDuties` alanlarına **ASLA güvenilmez** (çünkü kullanıcı planı sildiğinde bu sayılar eski plandan kalıp şişebilir). Motor ve raporlamalar **HER ZAMAN** arşivdeki onaylanmış çizelgelerden (`savedPlans` içinde `status: 'published'` olanlardan) tarih bazlı filtreleme ile *dinamik* hesaplama yapar. Öğretmen nesnesindeki kalıcı rakamlar sadece taslak/ilk yüklemede 0 kabul edilir.
- **Kısa hafta (tatil) kuralı:** Bir haftada bir birimin nöbet yuvası sayısı kadrosundan
  **azsa** (ör. 29 Ekim nedeniyle 4 iş günü × 2 alan = 8 yuva ama 9 öğretmen), o hafta
  en az `kadro - yuva` öğretmen nöbet alamaz. Bu bir hata değil, **matematiksel
  zorunluluktur**. Motor bunu haftalar arası dönerli telafi eder ve dönem toplamı birim
  içinde **en fazla 1 fark** olacak şekilde dengeler (bkz. `tests/features.test.ts` F21/F22).
  Yuva sayısı kadroya eşitse **herkese tam 1 nöbet** yazılır; çift nöbet yasaktır.
  Bu durum kullanıcıya kritik ihlal değil, açıklamalı **bilgi** olarak raporlanır.

## 4. Rapor sıralaması (özet/istatistik tabloları)

`sortTeachersForReport` kullanılır (uygulandığı yerler: Raporlar “Öğretmen Bazlı Görev
Dağılımı” ve “Ek Ders Puantajı”, Baskı & Çıktı ekranındaki “NÖBET İSTATİSTİK VE ÖZET
RAPORU” tablosu, Excel “İstatistikler” sayfası, Nöbet Çizelgesi öğretmen kartları):

1. İlkokul — sınıf/şube sırası (`1/A`, `2/B`, …)
2. İlkokul **branş** öğretmenleri — en altta
3. Okul Öncesi
4. Özel Eğitim
5. İdare / Müdür Yardımcıları — en sonda

## 4b. YÖNETİCİ PANELİ — ŞİFRESİZ (G16)

> **Panel giriş istemez.** `https://nobetpro-ai.vercel.app` adresini açan yönetici doğrudan
> panele girer. Google girişi, giriş kapısı ve idareci seçimi kaldırılmıştır (kullanıcı
> isteği). Üst çubukta okul profilindeki `mudurAdi` / `mudurUnvan` bilgisi gösterilir;
> denetim kayıtlarındaki `user` alanı da bu değerden gelir. Oturum anahtarı
> (`nobetpro_ai_admin_session_v1`) artık **kullanılmaz**.

**YAZMA KORUMASI — isteğe bağlı (varsayılan: KAPALI):** `/api/sync`, `/api/plan` ve idare
yazmaları şu anda kimliksiz kabul edilir. İleride şifre istenirse **sunucu ortam
değişkeni** yeterlidir, kod değişmez:

| `NOBET_WRITE_AUTH` | Davranış |
|---|---|
| `off` (varsayılan) | Kimlik istenmez (bugünkü durum) |
| `code` | Yalnızca **İdare Onay Kodu** (`x-nobet-idcode`, tuzlu SHA-256) |
| `google` | Yalnızca Google/Firebase ID belirteci (`Authorization: Bearer …`) |
| `any` | İkisinden biri |

- `code`/`any` modunda kod, Ayarlar → *Nöbet Takas Onayı* bölümünden tanımlanır; depoda
  **açık metin saklanmaz**. İlk kurulum (`setcode`) kimlik ister (kodu yabancı belirlemesin).
- `google`/`any` modunda belirteç `/api/auth?action=verify` ile aynı imza/süre/audience/
  yetkili-e-posta denetiminden geçer (`verifyServerIdentity`).
- **Her modda çalışan bekçiler:** G18 (yayınlanmış çizelge sessizce silinemez) ve G19
  (sınıf/şube toplu temizlenemez). Korumasız mod bunları **kaldırmaz**.
- Okuma (`GET /api/sync`, `GET /api/plan`) ve öğretmen takas talebi (`create`/`peer`)
  hiçbir modda kimlik istemez (G12).
- Bekçi testleri: **WA1–WA9** (`tests/write-auth.test.ts`, `npm run test:write-auth`).

**KABUL EDİLEN RİSK (kayıtlı):** Şifresiz modda panel ve yazma uçları halka açıktır;
adresi bilen biri çizelge içeriğini değiştirebilir (G18/G19 yalnızca silmeyi engeller).
Kullanıcı bu riski bilinçli kabul etti; gerçek şifre sonraki sürüme bırakıldı.

**İSTİSNA — ÖĞRETMEN LİNKİ GİRİŞ İSTEMEZ (G12):** Paylaşılan çizelge bağlantıları
(`/p/{planId}`, `#cizelge=…`) ve takas onay bağlantısı (`#talep=…`) her cihazdan açılır.

**VERİ DOKUNULMAZLIĞI:** Giriş modülü kaldırılmış olsa da `teachers` / `areas` / `school`
verisi bu değişiklikten **etkilenmez**; okul profilindeki ad yalnızca okunur.

---

## 5. KESİN KURAL → OTOMATİK DOĞRULAMA (ZORUNLU)

> **Kural yazıyla kalmaz, TESTLE kilitlenir.** Yeni bir "kesin kural" yazıldığında o kuralı
> doğrulayan bir bekçi testi **aynı değişiklikte** eklenir. Test yoksa kural yoktur.

Bekçi dosyası: `tests/rules-guard.test.ts` → `npm run test:guard` (npm test'in parçasını).
Konsolide denetim: **`npm run rules`**. CI: `.github/workflows/guard.yml` (her push/PR).

**Uygulama içi denetim (tek doğruluk kaynağı):** `ViolationEngine` aynı kuralları canlı planlar
üzerinde çalıştırır. Kesin karar:
- **Çizelge ekranında** üstteki "KURAL DENETİMİ: TEMİZ / N KRİTİK İHLAL" bandı,
- **Panelde** "Canlı Kural Denetimi" kartındaki TEMİZ/İHLAL rozeti,
- **Yayın kilidi**: `confirmPublishIfClean()` — kritik ihlal varsa yayın/onay öncesi ihlaller
  tek tek listelenir ve yalnızca açık onayla yayınlanır (yanlışlıkla hatalı çizelge yayınlanmaz).

| ID | Kesin kural | Doğrulayan kontrol |
|---|---|---|
| G1 | Boş yuva yok — "Atanmadı" kabul edilemez | `test:guard` (G1) |
| G2 | Her öğretmen her hafta en az 1 nöbet (yuva ≥ kadro ise) | `test:guard` (G2), F29 |
| G3 | Müdür yardımcısına normal nöbet yazılmaz | `test:guard` (G3) |
| G4 | Birim izolasyonu (her birim kendi içinde) | `test:guard` (G4) |
| G5 | Üst üste iki gün nöbet yok | `test:guard` (G5), F28 |
| G6 | Pazartesi + Cuma aynı hafta yasak (ikili dönerli istisnası) | `test:guard` (G6) |
| G7 | Aynı hafta aynı nöbet yerine ikinci nöbet yok | `test:guard` (G7), `test:alan` |
| G8 | Nöbet yeri rotasyonu A-B-A-B | `test:guard` (G8), `test:alan2` |
| G9 | Çift nöbet rotasyonu: üst üste iki hafta çift nöbet yok | `test:guard` (G9), `test:cift` |
| G10 | Rapor sıralaması (şubeli İlkokul → branş → diğerleri → İdare) | `test:guard` (G10) |
| G11 | Paylaşım başlığı `"{Okul} - {YIL} {Ay} Öğretmen Nöbet Çizelgesi"` | `test:guard` (G11) |
| G12 | Paylaşılan çizelge kısa link + kişisel verisiz (her cihazda açılır) | `test:guard` (G12), `test:share` |
| G13 | Görünüm seçici (Günlük/Haftalık/Aylık/Benim) veriyi değiştirmez | `test:guard` (G13), `test:views` |
| G14 | Çift nöbet rozeti: haftanın kaçıncı nöbeti (tek nöbette rozet yok) | `test:guard` (G14), `test:views` (W6–W7) |
| G15 | İdare onaylı takas: motor çalışmaz, sayılar değişmez, hücreler kilitlenir | `test:guard` (G15), `test:views` (W10) |
| G16 | Yönetici paneli **şifresiz** açılır; yazma koruması `NOBET_WRITE_AUTH` ile isteğe bağlı; öğretmen linki giriş istemez | `test:write-auth` (WA1–WA9), G12 |
| G17 | Dönem ortası kadro değişimi: tutulmuş hafta kilitlenir, kalan haftalar üzerine kurulur | `test:guard` (G17), F32 |
| G18 | Bayat tarayıcı sunucudaki **yayınlanmış çizelgeyi silemez** (silme kanıtı olmadan) | `test:guard` (G18) — `api/_guards.js` |
| G19 | Bayat tarayıcı **sınıf/şube bilgilerini topluca temizleyemez** | `test:guard` (G19) — `api/_guards.js` |
| V1 | Kullanıcı verisine dokunulmaz | `test:features` F10–F27 |

### Bilinen sınır (takip ediliyor)
G7 ve G8, 2 alanlı birimde **parite kısıtı** olduğu için bazı 9 kişilik kadro/hafta
kombinasyonlarında aynı haftalarda **birbiriyle çakışabilir**. Bekçi bu iki kural için
"sınır" (ceiling) tutar: gerileme olursa test kırmızı olur, iyileşme beklenir.
Ölçülen üst sınırlar: G7 ≤ 2, G8 (aylık ≤ 1 ve dönem/8 öğretmen ≤ 11) → toplam ≤ 13.
Hedef: ikisini de 0'a indirmek (parite çözücü + çift nöbet rotasyonu birlikte çözülecek).

### Yeni kural eklerken izlenecek yol (zorunlu)
1. Kuralı **AGENTS.md'ye** yaz (neden + istisnası).
2. Kuralı **`tests/rules-guard.test.ts`** içinde bir G-kodu ile doğrula.
3. Kuralı ihlal eden bir **kasıtlı bozma (mutation)** ile testin kırmızı olduğunu doğrula.
4. `npm run rules` yeşil olmadan commit etme.

---

## 5b. Tuzaklar

- **E-POSTA YEREL AYARI TUZAĞI:** E-posta adresleri **asla** `toLocaleLowerCase('tr-TR')` ile
  küçük harfe çevrilmez — Türkçe yerel ayarında `I` harfi `ı` olur ve adres bozulur
  (`KIZILIRMAK@…` → `kızılırmak@…`). E-posta için **düz `toLowerCase()`** kullanılır. Ad/unvan
  gibi görünen metinlerde ise Türkçe yerel ayarı doğrudur. Bekçi testi: **A2**.

- `toISOString()` **kullanma** → TR (UTC+3) tarihini 1 gün kaydırır; `toLocalDateISO()` kullan.
- React'te hook'ları **koşullu `return`'den önce** çağır (`DutyPlansView`, `ExportHubView`,
  `TeacherDetailModal` gibi plan/kayıt guard'ı olan bileşenlerde bu hata geçmişte çökmeye
  ve veri kaybına yol açtı).
- Sabit/gömülü örnek veri veya sabit skor varsayımı (`?? 94` gibi) **ekleme**; değerler
  her zaman canlı motordan (`ViolationEngine`, `fairnessScore`) gelir.
- Eski demo kalıntısı isimler (`t-N` kimlikleri) kodda bulunmamalıdır.
- `npm test` çıktısında **tüm takımlar PASS** olmalıdır (engine 11, units 6, violations 7,
  features 31, backup 5, share 5, views 10; ayrıca `test:donerli`, `test:rotasyon`,
  `test:guard` (G1–G19), `test:write-auth` (WA1–WA9), `test:cloud-sync` (CS1–CS6) ve
  `test:chaos` (C1–C4) teşhis takımları hatasız bitmelidir);
  testleri kırmadan ilerle.
- Resmî evrak başlığı **ilgili aya göre** üretilir: `planTitleForMonth()` →
  `"EYLÜL ÖĞRETMEN NÖBET ÇİZELGESİ"`. Ay, planın **başlangıç** tarihinden alınır. Bekçi testi: F30.
- **PAYLAŞIM / BAĞLANTI BAŞLIĞI — KESİN KURAL:** Paylaşılan öğretmen linkinde (WhatsApp,
  Telegram vb.) başlık **tam olarak** şu biçimde olur:
  `"{Okul Adı} - {YIL} {Ay} Öğretmen Nöbet Çizelgesi"`
  → ör. `"Zeynep Kamil İlkokulu - 2026 Eylül Öğretmen Nöbet Çizelgesi"`.
  Yıl ve ay adı planın **başlangıç** tarihinden hesaplanır; **her ay kendiliğinden değişir**.
  Üretim: `shareTitleForPlan()` (tam başlık) + `shareHeadingForPlan()` (okul adı hariç kısım,
  bağlantının `baslik` parametresi). Sunucu önizleme fonksiyonu `api/share.js`,
  `okul` + `baslik` parametrelerini birleştirip `og:title`/`<title>` olarak yazar.
  Platform adı ("NÖBET AI" vb.) önizlemede **görünmez**. Bekçi testi: **G11**.
- **PAYLAŞILAN ÇİZELGE HER CİHAZDA AÇILIR — KESİN KURAL (G12):** Öğretmenlere gönderilen
  bağlantı **kısa** olur: `https://nobetpro-ai.vercel.app/p/{planId}` (+ kişisel:
  `?t={teacherId}`). Okul adı/başlık URL'de **taşınmaz**.
  - Yönetici "Öğretmen İzleme Linki"ne bastığında çizelgenin SLIM kopyası gzip'lenip
    sunucuya (`POST /api/plan`) yüklenir ve `shares/{planId}.json` olarak **PRIVATE** depoda
    saklanır. Aynı plan tekrar paylaşılırsa aynı dosya güncellenir (link sabit kalır).
  - Öğretmen bağlantıyı açtığında veri yerelde yoksa `GET /api/plan?id={planId}` ile çekilir.
    Böylece "bu çizelge bu cihazda kayıtlı değil" ekranı **ortadan kalkar**.
  - Önizleme başlığını `api/share.js`, depodaki kaydın `okul` + `baslik` alanlarından üretir.
  - **Gizlilik:** paylaşılan veride telefon, e-posta, TC kimlik, izin/muafiyet, geçmiş
    sayaçlar ve sürüm geçmişi **yoktur** (`src/services/shareService.ts` → `slim*`).
  - `GH_TOKEN` yalnızca **sunucu ortam değişkeninde** durur; koda/depoya/URL'ye **asla**
    yazılmaz. Yükleme başarısız olursa uygulama eski (cihaza bağlı) bağlantıya düşer ve
    kullanıcıya durumu **açıkça** bildirir. Bekçi testi: **G12**, `npm run test:share`.
- **ÖĞRETMEN GÖRÜNÜM MODLARI — KESİN KURAL (G13):** Paylaşılan bağlantıyı açan öğretmen
  çizelgeyi **🗓️ Haftalık**, **📅 Aylık**, **📋 Günlük**, **👤 Benim** ve **📄 Resmî A4**
  olarak görebilir (varsayılan: telefonda Haftalık, bilgisayarda Aylık).
  - Görünümler **yalnızca düzeni değiştirir**; atama kümesi aynıdır (eksik/fazla nöbet olamaz).
    Bekçi testi: **G13**, `npm run test:views` (W1–W5).
  - "Ben kimim?" seçicisi genel bağlantıda da kişisel nöbetleri vurgular; seçim cihazda
    **kalıcıdır** (`localStorage`) ve öğretmen istediği an değiştirir/temizler. Kişisel
    bağlantıdaki `t=` parametresi esastır.
  - **KİŞİSEL ÖZET YALNIZCA "👤 BENİM" SEKMESİNDEDİR:** Haftalık/Aylık/Günlük sekmelerinde
    araya büyük kişisel kart GİRMEZ (girerse sekme değişimi fark edilmiyordu); bu
    sekmeler **normal listeyi** gösterir ve seçili öğretmenin satırları "SİZ" olarak işaretlenir.
  - **"BUGÜN NÖBET GÖREVİNİZ VAR" UYARISI + SES:** öğretmen kendini seçtiğinde (veya kişisel
    linkte) bugün nöbeti varsa sayfanın üstünde belirgin uyarı çıkar (nöbet yeri + gün +
    "İyi nöbetler") ve **günde BİR KEZ** kısa, tatlı bir çan sesi çalar (`src/lib/chime.ts`,
    dosyasız Web Audio). Ses `🔕` ile kapatılır (cihazda saklanır); tarayıcı sesi engellerse
    ilk dokunuşta bir kez denenir. **Nöbeti yoksa sessiz kalır**; `no-print` olduğu için
    yazdırma/PDF'e yansımaz. Üretim: `dutiesOnDateFor()` + `playChimeOncePerDay()`. Test: W8–W9.
- **YAYINLAMA = LİNK HAZIR — KESİN KURAL:** Bir çizelge "Yayınla" ile onaylandığında
  (1) o ayın nöbetleri kadroya işlenir (adalet devri) ve (2) paylaşım bağlantısı **otomatik**
  olarak sunucuya yüklenir (`publishSharedPlan`). Böylece öğretmen linki her cihazda açılır;
  ayrıca link düğmesine basmak gerekmez. Yeni çizelge hesaplanmadan önce **yayınlanmamış
  taslak varsa uyarı** çıkar (`openSchedulerWithPublishCheck`) — adalet devri için yayın şarttır.
- **AY ARŞİVİ:** Nöbet Çizelgesi → "Plan Arşivi & Geçmiş" ekranı ayları (en yeni üstte)
  listeler; her ay için **📄 Yazdır/PDF** ve **🔗 Linki Kopyala** düğmeleri vardır. Her ayın
  A4 başlığı ve paylaşım linki AYRI kalır (`planTitleForMonth`, `/p/{planId}`).
- **NÖBET TAKAS TALEBİ — KESİN KURAL (G15):** Öğretmen, özel bir durumda kendi ekranından
  **gün/nöbet değişimi** talep edebilir. Akış **iki aşamalı karşılıklı onay** ve **okul idaresi
  onayı** ile biter:
  - **KADEME KURALI:** Nöbet değişimi **yalnızca öğretmenin kendi kademesi içinde**
    (İlkokul / Okul Öncesi / Özel Eğitim) yapılabilir. Karşı nöbet listesinde **başka
    kademenin nöbetleri GÖRÜNMEZ**; sunucu da farklı kademeler arası talebi reddeder.
  1. **1. öğretmen** kendi nöbetini + (aynı kademeden) karşı nöbeti seçip **geçerli mazeretini**
     yazar → talep `pending_peer`.
  2. **2. öğretmen** kendi linkinde/"Ben kimim?" ile talebi görüp **karşılıklı olarak onaylar**
     → `pending_admin`.
  3. Sistem **resmî talep mesajını** üretir: `T.C. / {İLÇE} KAYMAKAMLIĞI / {Okul} Müdürlüğüne` anteti,
     `Konu` satırında **çizelge tarih aralığı** ve talep no, numaralı bölümler
     (**1) DEĞİŞİM BİLGİLERİ** — “Talep Sahibi / Karşı Öğretmen” etiketleriyle, **2) MAZERET**
     (sonunda “…nöbet değişiminin yapılmasını arz ederim.”), **3) ONAYLAR**, **4) OKUL İDARESİ
     ONAYI** + onay linki) ve **“Gereğini bilgilerinize arz ederiz.”** kapanışı. Mesajı **sistem
     oluşturur**; gönderim öğretmenin telefonundaki paylaşım (WhatsApp) kanalıyla yapılır,
     her iki öğretmen de mesajı ve onay linkini görür.
  4. **Okul idaresi**, mesajdaki linki açıp **aynı ekranda onay kodunu** girerek onaylar → `approved`.
     Onay kodu Ayarlar → *Nöbet Takas Onayı* bölümünden tanımlanır; depoda **açık saklanmaz**,
     yalnızca tuzlu SHA-256 özeti tutulur (`config/approval.json`).
  5. Yönetici panelindeki **"🔄 Nöbet Takas Talepleri"** kartından onaylı talep **tek tuşla
     çizelgeye işlenir** ve paylaşım linki yenilenir.
  - **DEĞİŞİM İŞARETİ (🔄):** Takas edilen iki hücre `swapApproved` + `isLocked` olarak
    işaretlenir ve **tüm görünümlerde** (günlük/haftalık/aylık/benim + Excel) **🔄** ile
    gösterilir; **resmî A4 çizelgede de** (adın yanında) yer alır ve dipnotta
    *"🔄 işareti idare onaylı nöbet değişimi yapılan hücreleri gösterir"* diye açıklanır.
    Böylece değişim **tüm öğretmenler** tarafından görülür.
  - **MOTOR KURALI:** İşlem sırasında **hesaplama algoritması ÇALIŞMAZ**, adalet sayaçları
    yeniden işlenmez (nöbet sayıları eşit kalır). `fairnessScore` nesnesi bile değişmez —
    bekçi testi bunu doğrular.
  - **ROTASYON KORUMASI:** Takas edilen iki hücre `isLocked` + `swapApproved` ile işaretlenir;
    rotasyon onarımı bu hücrelere **dokunamaz** (yeniden hesaplamada korunur).
  - **TEKNİK MESAJ BİÇİMİ (G15):** antet + Konu (tarih aralığı) + Talep No + numaralı bölümler
    (değişim bilgileri, mazeret, onaylar, okul idaresi onayı) + onay linki + “Gereğini bilgilerinize
    arz ederiz.” — bekçi testi bu bölümlerin **hepsini** arar; biri kaybolursa test kırmızı olur.
  - **ESNENEN KURALLAR (yalnız bu talep için):** “üst üste aynı nöbet yeri” ve “üst üste görev”.
    Diğer kurallar (izin/müsaitlik, aynı gün iki nöbet, haftalık limit) **uyarı** olarak
    gösterilir; idare onayı bunları da kapsar.
  - **DENETİM İZİ:** Talep, iki onay ve okul idaresi onayı zaman damgasıyla kaydedilir; çizelgeye
    işleme `auditLogs`'a yazılır. Talep kaydında **telefon/e-posta/TC yoktur**.
  - **KVKK/VERİ MİNİMİZASYONU:** Talep listesi öğretmene **yalnızca kendi taleplerini**
    döndürür (`teacherId` süzgeci); tam liste yönetici panosundadır (`admin=1`).
  - **ONAYSIZ DEĞİŞİKLİK YOK:** Talep yalnızca *talep* olarak durur; kurum kodu ile idare
    onayı olmadan çizelge **hiçbir şekilde** değişmez. Bekçi testi: **G15**, W10.
  - **TELEFON YERLEŞİMİ (sığma kuralı):** telefonda (≤640px) görünüm düğmeleri **5 eşit kutu,
    tek satır** (kaydırmasız), "Ben kimim?" **ayrı satırda tam genişlik**; haftalık görünüm
    **yana kaydırmasız** alt alta liste (gün başlığı + 4 nöbet yeri) verir; eylemler
    (PDF / Yazdır / Paylaş) **alt sabit çubukta** durur (`pb-24` ile içerik gizlenmez,
    `print:pb-0` ile baskıya boş sayfa eklenmez). Masaüstü görünümü değişmez.
  - **A4'E SIĞDIRMA (telefon) — KESİN KURAL:** telefonda resmî A4, ekrana **sığdırılmış**
    (zoom) gösterilir; "↔️ Tam boyut" düğmesiyle kaydırmalı tam boyuta geçilir. Eklenen
    satır içi `zoom` **yazdırmaya/PDF'e ASLA yansımaz**: `@media print { .a4-fit-scale
    { zoom: 1 !important } }` ve `pdfExport` yakalama sırasında zoom'u sıfırlar. Böylece
    resmî çıktı her zaman gerçek A4 ölçüsünde kalır.
  - **Yazdırma yalnızca resmî A4'ü basar**: tüm görünümler `no-print`'tir; A4 bloğu
    (`print-page`) yazdırma medyasında daima görünür.
- **ÖĞRETMEN EKRANINDA YÖNETİCİ KAPISI YOK — KESİN KURAL:** Paylaşılan öğretmen görünümünde
  yönetim paneli bağlantısı/düğmesi **bulunmaz** ("Yönetici girişi" kaldırıldı). Çizelge
  bulunamazsa çıkan ekranda da yöneticiye giden bağlantı yerine "🔄 Tekrar dene" vardır.
  Yönetici panele doğrudan `https://nobetpro-ai.vercel.app` adresinden girer.
  (Uygulamada hesap/şifre sistemi yoktur; bunun gerekip gerekmediği kullanıcı kararıdır.)
- **GÖMÜLÜ ÖRNEK VERİ NÖTRDÜR — KESİN KURAL:** `src/services/demoDataService.ts` içindeki
  gömülü okul/kadro/alan verisi **hiçbir gerçek kişi veya okul bilgisi içermez** (örnek
  adlar kullanılır). Nedeni: uygulama paketi (JS/HTML) **halka açık** servis edilir; gerçek
  isimler pakete yazılırsa gizlilik ihlali olur. Yalnızca **yapı** (kadro sayısı, branş,
  sınıf/şube, blok, müsaitlik) gerçekçi tutulur. Testler bu yüzden **isme göre değil
  kimliğe (`id`) göre** filtrelemelidir (`BRANS_TEACHER_ID = '1769939609376.898'`).
  Kullanıcının kendi kadrosu `localStorage` + kadro geçmişi + GitHub yedekleme ile korunur;
  gömülü veri yalnızca "hiç kayıt yokken" ve açık sıfırlama düğmelerinde devreye girer.
  Ayrıca `public/` altına **eski build çıktısı (assets/*.js|css) konmaz** — bunlar halka açık
  servis edildiği için geçmiş sürümlerin verisini sızdırır (09/2026'da temizlendi).
- **ÇİFT NÖBET ROZETİ — KESİN KURAL (G14):** Bir öğretmenin o hafta **2 ve daha fazla** nöbeti
  varsa, her nöbet hücresinde öğretmen adının **sağ üst köşesinde küçük kırmızı üst simge
  sayı** yazılır (karesi/küpü gibi: `Ad²`, `Ad³`). Sayı, o haftanın **kaçıncı nöbeti**
  olduğunu gösterir (2 = çift nöbet).
  - **Tek nöbeti olanlara rozet YAZILMAZ** (1 gösterilmez).
  - **Anasınıfı / Özel Eğitim dahil tüm birimlerde** gösterilir; belge (A4) ile ekran
    çelişmez (eskiden A4 bu birimlerde rozeti gizliyordu — düzeltildi).
  - Sıra **kronolojiktir** ve kesintisizdir (1..n). Aynı rozet hem A4 resmî çizelgede, hem
    haftalık/aylık/günlük/kişisel görünümlerde, hem Excel çıktısında ("(2. nöbet)") kullanılır.
  - Üretim: `weeklyDutyOrdinals()` + `dutyOrdinalFor()` (`src/lib/dutyViews.ts`),
    görsel: `DutyOrdinalBadge` (`ExportHubView`). Bekçi testi: **G14**, W6–W7.
  - Rozet renkli baskıda kırmızı okunur; sade sayı olduğu için siyah-beyaz fotokopide de
    kaybolmaz (emoji/kutu DEĞİL — emoji eski yazıcılarda leke oluyordu).
    Rozet **oldukça küçük tutulur** (ekranda 9–10 px, A4'te 6 pt üst simge) — göze batmamalı.
- **TEK DOKUNUŞLA PDF İNDİRME — KESİN KURAL:** Öğretmen ekranındaki "📄 PDF İndir" düğmesi
  yazdırma penceresine yönlendirmez; `src/lib/pdfExport.ts` ile resmî A4 sayfalarını
  (`print-page`) doğrudan `.pdf` dosyası olarak indirir. `jspdf` + `html2canvas` **tembel
  (dynamic import)** yüklenir → ana paket büyümez. Başarısız olursa kullanıcıya hata
  gösterilir ve yazdırma penceresine düşülür. "🖨️ Yazdır" ıslak imzalı çıktı içindir.
