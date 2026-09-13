# Google ile Yönetici Girişi — Kurulum

Yönetim paneli (`https://nobetpro-ai.vercel.app`) Google hesabı ile açılır ve girişten sonra
**hangi idareci olduğu** sorulur. Öğretmenlere gönderilen çizelge bağlantıları bu kapıdan
**geçmez** (bkz. `AGENTS.md` Bölüm 4b / G16).

## Neden bir adımı siz yapmak zorundasınız?

Google, "bu uygulama benim adıma Google hesabıyla giriş yapabilir" iznini **yalnızca ilgili
Google hesabının sahibinden** alır. Bu yüzden istemci kimliği (Client ID) hiçbir uygulama
tarafından sizin adınıza oluşturulamaz — Google Cloud Console'da sizin oluşturmanız gerekir.
Bunun dışındaki her şey (doğrulama, yetki listesi, giriş ekranı) hazırdır.

## Adımlar (yaklaşık 2 dakika)

Aşağıdaki bağlantılar projeyi (`nobetasistan`) seçili açar.

1. **İzin ekranı** (ilk kez yapıyorsanız — gerekirse):
   <https://console.cloud.google.com/apis/credentials/consent?project=nobetasistan>
   - Uygulama adı + destek e-postası girin.
   - Yayın durumu **In production** olsun. "Testing" bırakırsanız panele girecek Google
     hesaplarını **Test users** listesine eklemelisiniz; yoksa giriş reddedilir.

2. **OAuth istemci kimliği oluşturun**:
   <https://console.cloud.google.com/apis/credentials/oauthclient?project=nobetasistan>
   - Uygulama türü: **Web uygulaması**
   - **Yetkili JavaScript kaynağı** (Authorized JavaScript origin):
     `https://nobetpro-ai.vercel.app`
   - Kaydedin; çıkan kimliği kopyalayın (`…apps.googleusercontent.com`).

3. **Kimliği uygulamaya kaydedin** — iki yoldan biri:
   - Giriş ekranı → **⚙️ Google girişini kur**, veya
   - Panele girip **Ayarlar → 🔐 Google ile Yönetici Girişi**

   İstemci kimliğini yapıştırın. İsterseniz **yetkili Google hesapları** listesini de yazın
   (boş bırakırsanız okulun her Google hesabı girebilir). Değişiklik, **İdare Onay Kodu** ile
   korunur.

## Nerede saklanır?

- `config/auth.json` (okulun **PRIVATE** deposu): `clientId`, `allowedEmails`, kurulum kilidi.
  Kişisel veri içermez; yalnızca yetki listesi için e-posta adresleri bulunur.
- İstemci kimliği ayrıca giriş yapan tarayıcıda saklanır; sunucu deposuna ulaşılamazsa giriş
  yine çalışır.

## Güvenlik

- Google'dan dönen ID belirteci (JWT) `/api/auth?action=verify` ile **sunucuda imza düzeyinde**
  doğrulanır: imza (RS256, Google JWKS), `aud`, `iss`, `exp`, `email_verified`.
- Yetki listesi doluysa yalnızca yazılı hesaplar geçer.
- **Acil yol:** Google'a ulaşılamazsa yönetici **İdare Onay Kodu** ile girer; panelden asla
  kilitli kalmaz.
- Oturum bilgisi `nobetpro_ai_admin_session_v1` anahtarında, uygulama verisinden **ayrı**
  tutulur; sıfırlama/yedek geri yükleme bu bilgiyi etkilemez (bekçi testi: A8).

## Doğrulama

```bash
npm run test:auth      # A1–A8
```
