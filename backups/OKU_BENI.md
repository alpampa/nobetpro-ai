# Yedekler (backups)

Bu klasör, uygulamanın **GitHub Yedekleme** özelliğiyle oluşturduğu yedek dosyalarını tutar.

## Nasıl çalışır?

Uygulamada **Ayarlar → GitHub Yedekleme** bölümünden:

1. Bir GitHub **fine-grained erişim belirteci (token)** oluşturulur ve girilir.
2. **"Şimdi GitHub'a Yedekle"** düğmesine basılır.

Yedek, bu klasöre şu biçimde yazılır:

```
nobetpro-yedek-YYYY-MM-DD_HHmm.json
```

Dosya içeriği: okul bilgisi (imza/mühür dahil), öğretmen kadrosu, nöbet alanları,
takvim, kurallar ve kayıtlı nöbet çizelgeleri — yani **Ayarlar → "Yedek Al (Zip)"**
ile inen yedeğin aynısı.

## Geri yükleme

- **Uygulamadan:** Ayarlar → GitHub Yedekleme → **Yedekleri Listele** → **Geri Yükle**
- **Elle:** Buradaki `.json` dosyasını indirip Ayarlar → **"Yedekten Geri Yükle"** ile seçin

## Güvenlik

- Erişim belirteci **hiçbir zaman** bu depoya yazılmaz; yalnızca kullanıcının tarayıcısında saklanır.
- Belirteç **fine-grained** olmalı, yalnızca bu depoya erişmeli ve tek izni
  **Contents: Read and write** olmalıdır.
- Yedek dosyaları kişisel veri içerir (ad, TC, telefon, imza). Bu nedenle bu depo
  **PRIVATE** kalmalıdır. Depoyu herkese açık hale getirmeyin.
