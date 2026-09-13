# AGENTS.md — NöbetAsistan (NÖBETPRO AI)

Bu dosya, bu depoda çalışan her yapay zeka ajanının **zorunlu** kurallarını tanımlar.
Talimatlar kullanıcı tarafından verilmiştir ve istisnasız uygulanır.

## 1. Her değişiklikte: commit + GitHub'a push (+ gerekliyse yayın)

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

## 2. Kullanıcı verisi ASLA otomatik değiştirilmez

Şu veriler **yalnızca kullanıcının açık eylemiyle** değişir; hiçbir otomatik kod yolu
bunları ekleyemez, silemez, aktif/pasif yapamaz veya üzerine yazamaz:

- **Okul bilgisi** (`school`) — imza/mühür dahil
- **Öğretmen kadrosu** (`teachers`) — sınıf/şube, branş, aktif/pasif, izinler
- **Nöbet alanları** (`areas`)
- **Takvim** (`calendar`) ve **kurallar** (`rules`)

Yani: kullanıcı bir öğretmeni sildiyse, pasife aldıysa veya şube adı yazdıysa bu veri
kalıcıdır. Varsayılan/gömülü kadro (DEMO_TEACHERS) yalnızca **hiç kayıtlı veri yoksa**
veya kullanıcı açıkça sıfırlama düğmesine bastıysa devreye girer.

### Kayıt (localStorage) güvenliği — kritik
Depo dolduğunda **sessizce başarısız olmak yasaktır**. Sıralama:

1. Normal yaz.
2. Kota hatası → kritik olmayanları buda (bildirim, eski çizelge, log, arşiv) ve tekrar yaz.
3. Hâlâ kota hatası → ağır görselleri (imza) çıkar, **önce metin verisini anlık yedeğe al**.
4. Hâlâ başarısızsa → kullanıcıya görünür uyarı göster (`getLastSaveError`).

Yeni eklenen görseller (imza vb.) **kaydedilmeden önce küçültülür**; tam çözünürlüklü
base64 depoyu doldurup tüm kayıtları bozar.

### Kadro geçmişi (kalıcı güvence)
`saveState` her yazmadan **önce** mevcut kaydı `nobetpro_ai_roster_history_v1` geçmişine alır
(son 12 sürüm, imza görselleri hariç). Kullanıcı Ayarlar → **Kadro Geçmişi** üzerinden tek
tuşla geri dönebilir (`getRosterHistory` / `restoreRosterHistory`). Öğretmen, alan veya okul
bilgisi yanlışlıkla değişirse veri **asla** geri dönüşsüz olmaz.

### Form/modallarda bayat veri tuzağı
Bir modal formu, seçilen kaydı `useState(initial)` ile **yalnızca ilk render'da** kurarsa,
sonraki seçimlerde **bayat veri** kaydedilir ve seçilen kaydın alanları (ör. sınıf/şube) ezilir.
Çözüm: formu, kaydın `id`'si ile `key` verilen **ayrı bir iç bileşene** taşı (bkz.
`TeacherDetailModal`). Ayrıca hook'ları koşullu `return`'den **önce** çağır.

## 3. Adres (URL) kuralı

Kullanıcıya **her zaman** `https://nobetpro-ai.vercel.app` (www'suz) adresi söylenir.
`nobetpro-XXXX.vercel.app` biçimindeki donmuş adresler **ayrı bir tarayıcı deposu**
kullanır; veri kaybı gibi görünen durumların kaynağıdır. Uygulama bu adreste kırmızı
uyarı bandı gösterir.

## 4. Değişmez iş kuralları (nöbet planlama)

- Her öğretmen **her hafta en az 1 nöbet** alır (Adalet 1. kural).
- **"Atanmadı" / boş yuva kabul edilemez** (0 boş yuva).
- **Müdür yardımcısına normal nöbet yazılmaz.**
- **Her birim kendi içinde** nöbet tutar (İlkokul / Okul Öncesi / Özel Eğitim ayrı).
- **Aynı hafta aynı alana ikinci nöbet yazılmaz** (dönerli rotasyon).
- **Üst üste iki gün nöbet yazılmaz** — dönerli, sona kadar.
- Pazartesi + Cuma yasağı (2 öğretmenli birimlerin ikili dönerli modu istisnadır).
- Çift nöbette **her iki nöbete de rozet** konur.
- Birden fazla müdür yardımcısı varsa **haftalık dönerli** nöbetçi (bkz. `selectVicePrincipalForDate`).
- Adalet devri: yalnızca **yayınlanmış** çizelgeler kadroya işlenir; sonraki dönemler
  kaldığı yerden devam eder ve yıl boyu adalet korunur.
- **Kısa hafta (tatil) kuralı:** Bir haftada bir birimin nöbet yuvası sayısı kadrosundan
  **azsa** (ör. 29 Ekim nedeniyle 4 iş günü × 2 alan = 8 yuva ama 9 öğretmen), o hafta
  en az `kadro - yuva` öğretmen nöbet alamaz. Bu bir hata değil, **matematiksel
  zorunluluktur**. Motor bunu haftalar arası dönerli telafi eder ve dönem toplamı birim
  içinde **en fazla 1 fark** olacak şekilde dengeler (bkz. `tests/features.test.ts` F21/F22).
  Yuva sayısı kadroya eşitse **herkese tam 1 nöbet** yazılır; çift nöbet yasaktır.
  Bu durum kullanıcıya kritik ihlal değil, açıklamalı **bilgi** olarak raporlanır.

## 5. Rapor sıralaması (özet/istatistik tabloları)

`sortTeachersForReport` kullanılır (uygulandığı yerler: Raporlar “Öğretmen Bazlı Görev
Dağılımı” ve “Ek Ders Puantajı”, Baskı & Çıktı ekranındaki “NÖBET İSTATİSTİK VE ÖZET
RAPORU” tablosu, Excel “İstatistikler” sayfası, Nöbet Çizelgesi öğretmen kartları):

1. İlkokul — sınıf/şube sırası (`1/A`, `2/B`, …)
2. İlkokul **branş** öğretmenleri — en altta
3. Okul Öncesi
4. Özel Eğitim
5. İdare / Müdür Yardımcıları — en sonda

## 6. Tuzaklar

- `toISOString()` **kullanma** → TR (UTC+3) tarihini 1 gün kaydırır; `toLocalDateISO()` kullan.
- React'te hook'ları **koşullu `return`'den önce** çağır (`DutyPlansView`, `ExportHubView`
  gibi plan guard'ı olan bileşenlerde bu hata geçmişte çökmeye yol açtı).
- Sabit/gömülü örnek veri veya sabit skor varsayımı (`?? 94` gibi) **ekleme**; değerler
  her zaman canlı motordan (`ViolationEngine`, `fairnessScore`) gelir.
- Eski demo kalıntısı isimler (`t-N` kimlikleri) kodda bulunmamalıdır.
- `npm test` çıktısı 49/49 PASS olmalıdır; testleri kırmadan ilerle.
