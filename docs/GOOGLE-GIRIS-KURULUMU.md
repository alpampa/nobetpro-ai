# Google ile Yönetici Girişi — Kurulum

Yönetim paneli (`https://nobetpro-ai.vercel.app`) Google hesabı ile açılır ve girişten sonra
**hangi idareci olduğu** sorulur. Öğretmenlere gönderilen çizelge bağlantıları bu kapıdan
**geçmez** (bkz. `AGENTS.md` Bölüm 4b / G16).

## Nasıl çalışıyor?

Google ile giriş, okulun **kendi Firebase projesi** üzerinden yapılır:

- Firebase projesi: **`okulnobetci`** (Auth zaten kurulu, **ücretsiz** — faturalandırma gerekmez)
- Giriş akışı: tarayıcı → `okulnobetci.firebaseapp.com` (Google'ın barındırdığı aracı) → Google
- Dönen **Firebase ID belirteci** sunucuda imza düzeyinde doğrulanır.

Bu yolun avantajı: **Google, OAuth istemcisini kendisi oluşturur.** Okulun istemci kimliği
(Client ID) oluşturup kopyalaması gerekmez.

## Tek yapılacak adım

Firebase Console'da **Google** sağlayıcısını bir kez etkinleştirmek:

<https://console.firebase.google.com/project/okulnobetci/authentication/providers>

1. **Sign-in method** (Oturum açma yöntemi) sekmesi
2. **Google** satırında **Enable** (Etkinleştir)
3. Destek e-postası olarak okul hesabını seçip **Save**

Bu kadar. OAuth istemcisi ve yetkili alan (`nobetpro-ai.vercel.app`) tarafımızdan hazırlandı —
istemci kimliği kopyalama veya faturalandırma **yoktur**.

> O zamana kadar: giriş ekranındaki **🔑 İdare Onay Kodu** ile panele girebilirsiniz.

## Nerede saklanır?

- Firebase yapılandırması (`projectId`, `appId`, `apiKey`, `authDomain`) uygulamaya gömülüdür.
  **Gizli değildir** — bu değerler her Firebase web uygulamasında tarayıcıya açıkça yazılır.
- **İstemci kimliği olmadan** çalışır; `config/auth.json` içinde istemci kimliği tutmak
  **zorunlu değildir** (isteğe bağlı ikinci yol için kullanılır).
- Yetkili hesap listesi (isteğe bağlı) PRIVATE depodaki `config/auth.json` içinde tutulur ve
  İdare Onay Kodu ile korunur.

## Güvenlik

- Firebase ID belirteci `/api/auth?action=verify` ile **sunucuda imza düzeyinde** doğrulanır:
  imza (RS256, Google `securetoken` sertifikaları), `iss`, `aud`, `exp`, `sub` ve
  `firebase.sign_in_provider = google.com`.
- Farklı Firebase projesinden gelen belirteç **reddedilir** (bekçi testi: A9).
- Parola ile üretilmiş belirteç **reddedilir** — yalnızca Google girişi kabul edilir (A9).
- Yetki listesi doluysa yalnızca yazılı hesaplar geçer.
- **Acil yol:** Google'a ulaşılamazsa yönetici **İdare Onay Kodu** ile girer; panelden asla
  kilitli kalmaz.
- Oturum bilgisi `nobetpro_ai_admin_session_v1` anahtarında, uygulama verisinden **ayrı**
  tutulur; sıfırlama/yedek geri yükleme bu bilgiyi etkilemez (bekçi testi: A8).

## İsteğe bağlı ikinci yol (Google Cloud istemci kimliği)

Google Cloud Console'dan bir **OAuth istemci kimliği** (Web uygulaması, yetkili kaynak
`https://nobetpro-ai.vercel.app`) oluşturup **Ayarlar → 🔐 Google ile Yönetici Girişi**
bölümüne kaydederseniz, giriş ekranında ayrıca klasik Google düğmesi de çıkar. Google'ın
kuralı gereği bu kimliği yalnızca okulun kendi Google hesabı oluşturabilir; **zorunlu değildir.**

## Doğrulama

```bash
npm run test:auth      # A1–A11
```
