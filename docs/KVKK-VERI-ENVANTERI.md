# KVKK — KİŞİSEL VERİ ENVANTERİ VE KORUMA TEDBİRLERİ

Bu belge, **NÖBETPRO AI** (NöbetAsistan) uygulamasında işlenen kişisel verileri, bunların
nerede saklandığını ve hangi teknik tedbirlerle korunduğunu gösterir. Veri sorumlusu okuldur;
uygulama veriyi **okulun kendi cihazında ve kendi özel deposunda** tutar (harici sunucuya
gönderilmez).

## 1. Veri envanteri

| # | Veri | Nerede saklanır | Kim erişebilir | Koruma |
|---|---|---|---|---|
| 1 | Öğretmen adı, branş, sınıf/şube, rol | Tarayıcı `localStorage` + PRIVATE GitHub deposu (yedek + kadro geçmişi) | Cihaz sahibi; depo erişimi olan hesap | Depo PRIVATE; cihaz şifresi / oturum güvenliği |
| 2 | Telefon, e-posta, TC kimlik no | Yalnızca tarayıcı `localStorage` + PRIVATE depodaki **tam yedek** (`backups/*.json`) | Cihaz sahibi; depo erişimi olan hesap | **Paylaşılan çizelgede YOKTUR** (`slim*` süzgeci); depo PRIVATE |
| 3 | İmza & mühür görselleri | Tarayıcı + tam yedek + paylaşılan çizelge kaydı | Cihaz sahibi; **plan kimliğini bilen** kişi | Kaydedilmeden önce küçültülür; link kısa ve tahmin edilemez kimliklidir |
| 4 | Nöbet çizelgeleri (ad + tarih + nöbet yeri) | Tarayıcı + depo + `shares/{planId}.json` | Öğretmenler (kendi linkleriyle) | Öğretmen görünümü salt-okunur; yönetim araçları gizli |
| 5 | Takas talepleri (ad, tarih, nöbet yeri, mazeret) | Depo `swap-requests/{id}.json` | Talep sahibi öğretmenler + okul idaresi | **Telefon/e-posta/TC yoktur**; yalnızca aynı kademe içinde; onaysız çizelge değişmez; öğretmen yalnızca kendi taleplerini görür |
| 6 | İdare onay kodu (takas onayı) | Sunucuda **yalnızca tuzlu SHA-256 özeti** (`config/approval.json`) | Sunucu | Açık metin **hiçbir yerde** saklanmaz |
| 6b | Panele girebilecek Google hesapları (yetki listesi) | PRIVATE depo `config/auth.json` | Depo erişimi olan hesap; uygulama doğrulama sırasında | Yalnızca **yetkilendirme** için tutulur (pazarlama/izleme yok); **boş liste, yanlışlıkla paneli açmaz** — mevcut liste korunur |
| 7 | GitHub erişim belirteci | **Yalnızca tarayıcı** `localStorage` (kullanıcı) / Vercel ortam değişkeni (sunucu) | İlgili cihaz/ortam | Koda, depoya, yedeğe ve URL'ye **asla** yazılmaz |

## 2. Kişisel verinin BULUNMADIĞI yerler (kodla zorunlu)

- **Uygulama paketi (JS/HTML)**: `src/services/demoDataService.ts` içindeki gömülü örnek veri
  **nötrdür** (ör. "Örnek İlkokulu", "Banu AKSOY") — gerçek isim/kurum pakete yazılmaz.
  `public/` altına eski build çıktısı konmaz (geçmiş sürümlerin verisini sızdırırdı).
- **Paylaşılan çizelge kaydı**: telefon, e-posta, TC, izin/muafiyet, geçmiş sayaçlar ve sürüm
  geçmişi **çıkarılır** (`src/services/shareService.ts` → `slim*`; bekçi testi G12/S2).
- **Takas talebi kaydı**: yalnızca ad, tarih, nöbet yeri, mazeret ve zaman damgaları. Öğretmen,
  başka öğretmenlerin taleplerini/gerekçelerini **görmez** (sunucu tarafında süzülür).
- **Kurum kodu**: yalnızca geri döndürülemez özet.

## 3. Zorunlu kurallar (AGENTS.md ile kilitli)

1. **`alpampa/nobetpro-ai` deposu PRIVATE kalmalıdır.** `backups/*.json` ve `shares/*.json`
   kişisel veri içerir; depo herkese açılırsa KVKK ihlali olur.
2. Paylaşılan veride **telefon, e-posta, TC** bulunamaz (G12 + S2 testleri).
3. Gömülü örnek veri **gerçek kişi/kurum bilgisi içermez** (G12/S2 + AGENTS.md).
4. Belirteçler yalnızca tarayıcıda veya sunucu ortam değişkeninde durur.
5. Yeni bir özellik eklerken: *"Bu veri halka açık servis edilen bir yere yazılıyor mu?"* sorusu
   sorulur; cevap "evet" ise özellik bu hâliyle yayınlanmaz.

## 4. Doğrulama (istenildiğinde çalıştırılır)

```bash
# Depo gizliliği (PRIVATE olmalı)
gh repo view alpampa/nobetpro-ai --json visibility,isPrivate

# Pakette kişisel veri taraması (sonuç: 0 TC / 0 telefon / gerçek isim YOK)
npm run build
grep -rE "KIZILIRMAK|KARACA|DÜĞENCİOĞLU|ALOĞLU|YOKUŞ|Zeynep Kamil|Üsküdar" dist/ || echo "temiz"

# Paylaşımda kişisel veri yok (S2 + G12)
npm run test:share && npm run test:guard
```

## 5. Saklama ve silme

- Veri, kullanıcı silene kadar cihazda ve (yedek alındıysa) depoda kalır.
- **Silme talebi** geldiğinde: Ayarlar → öğretmen kaydı silinir; ilgili `backups/*.json`,
  `shares/*.json` ve kadro geçmişi kayıtları depodan kaldırılır.
- Saklama süresi okul yönetiminin kararıdır; öneri: yedeklerde **en çok 1 eğitim-öğretim yılı**.

## 6. Bilinen riskler ve isteğe bağlı iyileştirmeler

| Risk | Durum / öneri |
|---|---|
| Depoda gerçek personel listesi içeren yardımcı dosyalar (`Nobet_Personel_Listesi.csv`, `Nobet_Veri_Paketi.json`, `Nobet_Veri_Listesi.txt`, `NobetAsistan_Yedek_2026-02-01 (4).json`) | Depo PRIVATE olduğu için erişim sınırlı. İstenirse depodan kaldırılabilir (git geçmişinde kalır). |
| Paylaşılan çizelgede imza görseli bulunması | Resmî çıktı için gereklidir. Erişim, tahmin edilemez plan kimliği + linke sahip olmaya bağlıdır. İstenirse bağlantıya özel anahtar (token) eklenebilir. |
| Eski sürüm dosyası `index.legacy.html` | Kişisel veri içermiyor; halka servis edilmiyor. İstenirse kaldırılabilir. |
| Tarayıcı deposunun cihazdan silinmesi | Veri kaybı olur; düzenli **GitHub Yedekleme** alınması önerilir. |
