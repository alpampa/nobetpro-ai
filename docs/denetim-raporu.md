# NÖBET PLANI DENETİM RAPORU — Kasım 2026

**Denetlenen plan:** `mvyaxknen1svx` · 2026-11-02 → 2026-11-27 · 60 atama · 11 öğretmen
**Dayanak:** `docs/ANA_TALIMAT_NOBET_DAGITIM.md` (13 bölüm) — denetim anında v1.0, bugün yürürlükte v2.0
**Denetim tarihi:** 2026-11-02
**Yöntem:** `data/school_state.json` üzerinden salt-okunur betik. Hiçbir veri değiştirilmedi.

> ÖNEMLİ TANIM DÜZELTMESİ: Planda "aynı gün 2 görev" YOK (her gün 4 alan / 4 farklı öğretmen).
> Senin tablondaki "çift nöbet" = **aynı hafta içinde 2 görev**. Denetim bu tanıma göre yapıldı.


> **REVİZYON NOTU (talimat v2.0):** Bu rapor, ANA TALİMAT'ın **1.0** sürümüne (alfabetik sıra şartı) göre yazıldı.
> 02.11.2026 itibarıyla yürürlükteki **2.0** sürümü, Bölüm 2.9-2.10 ile alfabetik/isim sırasını **kaldırmış**,
> yerine **geçmiş aylarda fiilen uygulanmış gerçek rotasyonun** korunmasını getirmiştir.
> Bu nedenle aşağıdaki **Bölüm 5 (çift nöbet alfabetik sırası)** bulgusu v2.0 kapsamında **geçersizdir**;
> yeni ölçüt "Ekim planındaki gerçek çift nöbet sırası nerede kaldı" olmalıdır ve ayrıca denetlenmelidir.
> Raporun diğer bütün bulguları (Bölüm 2, 3, 4, 6 ve 7) v2.0 ile de değişmeden geçerlidir.

---

## 0. DÜZELTME: Yapıştırdığın tablo bu plan değil

Yapıştırdığın tabloda: Mehri 5, Filiz 5, Özlem 5, Tülay 5, Pınar 4, Çiğdem 3, Nurseven 3 → **fark 2**.
Uygulamadaki gerçek plan: Filiz 5, Nurseven 5, Çiğdem 4, Mehri 4, Pınar 4, Tülay 4, Özlem 4 → **fark 1**.

30 İlkokul slotu / 7 öğretmen = 4,28 → **iki kişi 5 almak zorunda**. Gerçek plan bunu doğru yapmış.
Yani "Nurseven neden 3" sorusunun cevabı: **gerçek planda Nurseven 3 değil, 5.** Adalet optimum.

---

## 1. SONUÇ ÖZETİ

| # | Kontrol | Sonuç |
|---|---|---|
| 1 | Slot doluluğu (15 gün × 4 alan) | ✅ PASS |
| 2 | Blok izolasyonu (fixedBlock) | ✅ PASS |
| 3 | Aynı hafta aynı alan tekrarı | ✅ PASS |
| 4 | Art arda aynı alan | ✅ PASS |
| 5 | Art arda günlerde nöbet | ✅ PASS |
| 6 | Ekim → Kasım dinlenme | ✅ PASS |
| 7 | İlkokul toplam adalet | ✅ PASS (fark 1, optimum) |
| 8 | Özel Eğitim adalet | ❌ **FAIL** (9/6, 8/7 mümkündü) |
| 9 | Anasınıfı adalet | ⚠️ ZORUNLU (weeklyLimit kaynaklı) |
| 10 | Haftalık limit (weeklyLimit) | ❌ **FAIL** (Nurseven 2 > 1, 2 hafta) |
| 11 | Çift nöbet: tam tur tamamlanmadan tekrar | ✅ PASS |
| 12 | Çift nöbet: alfabetik sıra | ⚠️ **KISMİ** (sıra atlaması var) |
| 13 | Geçmiş yük verisi (totalPastDuties) | ❌ **FAIL** (11 öğretmenin hepsi 0) |

---

## 2. FAIL #1 — Özel Eğitim'de dönüşüm kaybolmuş (düzeltilebilir)

| | Hafta 1 | Hafta 2 | Hafta 4 | Toplam |
|---|---|---|---|---|
| Esengül PİŞİREN | 3 | 3 | 3 | **9** |
| Büşra KARACA | 2 | 2 | 2 | **6** |

Özel Eğitim Sınıfı = haftada 5 slot, 2 öğretmen. **İkisinin de weeklyLimit = 3.**
Yani 5 = 3+2 dağıtılabilir ve **3'ü kimin alacağı haftalar arasında dönüşmeliydi**:

- Doğru dağıtım: Esengül 3,2,3 = **8** · Büşra 2,3,2 = **7** → fark **1**
- Üretilen: 9 / 6 → fark **3**

**Kanıt — Ekim planı bunu doğru yapmış** (`musr819iu7pp9`):

| Ekim haftası | Esengül | Büşra |
|---|---|---|
| 05-09 Eki | 3 | 2 |
| 12-16 Eki | 2 | 3 |
| 19-23 Eki | 3 | 2 |
| 26-30 Eki | 2 | 2 |
| **Toplam** | **10** | **9** |

→ Ekim fark 1. Kasım'da motor bu dönüşümü uygulamamış. **Talimat Bölüm 4 ve 5 ihlali.**
**Düzeltilebilir mi:** Evet, kesin kuralları bozmadan. Yeniden üretim gerekli.

---

## 3. FAIL #2 — Nurseven'in haftalık limiti 2 kez aşılmış

| Hafta | Nurseven görev sayısı | weeklyLimit | Durum |
|---|---|---|---|
| 1 (02-06 Kas) | 2 | 1 | ❌ |
| 2 (09-13 Kas) | 1 | 1 | ✅ |
| 4 (23-27 Kas) | 2 | 1 | ❌ |

10 slot/hafta, 7 öğretmen → 6 öğretmen limit 2 (kapasite 12) + Nurseven 1 (kapasite 1) = 13 ≥ 10.
**Yani Nurseven'i haftada 1'de tutmak matematiksel olarak mümkündü.** Kural ihlal edilmiş.

**Ama bir bedeli var (talimat Bölüm 7 — kesin kural > optimizasyon):**

| Senaryo | Nurseven | Diğer 6 kişi | İlkokul farkı |
|---|---|---|---|
| Şimdiki (limit ihlali) | 5 | 5,4,4,4,4,4 | **1** ✨ |
| Limite saygılı | 3 | 27/6 → 5,5,5,4,4,4 | **2** |

→ Talimat "kesin kural, optimizasyon uğruna ihlal edilemez" diyor ⇒ **limite saygılı olan doğru**, kabul edilen fark 2 olur ve gerekçesiyle raporlanır.

**Önce veriyi doğrula:** Nurseven'in `weeklyLimit = 1` değeri gerçek mi, yoksa Ekim'de 6 nöbet aldığı için motorun otomatik koyduğu bir değer mi? Bu tek alan doğruysa tasarım kararı, yanlışsa veri hatası.

---

## 4. ZORUNLU (düzeltilemez) — Anasınıfı 9/6

| | Hafta 1 | Hafta 2 | Hafta 4 | Toplam |
|---|---|---|---|---|
| Refref DÜĞENCİOĞLU | 3 | 3 | 3 | **9** |
| Gamze YUMAK | 2 | 2 | 2 | **6** |

Anasınıfı = haftada 5 slot. Refref limit **3**, Gamze limit **2** → 3+2 **her hafta zorunlu**.
Gamze limit 2 olduğu için 3'ü asla alamaz ⇒ 9/6 kaçınılmaz.

**Talimat Bölüm 13/D uyarınca gerekçesiyle raporlanması gereken zorunlu farklılık.**

> Not: Ekim'de Gamze bir hafta 3 almış (10/9, fark 1) — yani limit esnetilmiş.
> Kasım limiti katı uygulamış. **Karar sende:** limit mi, adalet mi? İkisi birden imkânsız.

---

## 5. KISMİ — Çift nöbet alfabetik sırası

İlkokul alfabetik: **Çiğdem > Filiz > Mehri > Nurseven > Özlem > Pınar > Tülay**

| Hafta | Çift nöbet alanlar | Alfabetik sıradaki konumları |
|---|---|---|
| 1 (02-06) | Filiz, Nurseven, Tülay | 2, 4, 7 |
| 2 (09-13) | Çiğdem, Pınar, Mehri | 1, 6, 3 |
| 4 (23-27) | Özlem, Filiz, Nurseven | 5, 2, 4 |

**PASS olan kısım (Bölüm 2.3):** Tam tur tamamlanmadan tekrar yok.
H1+H2 sonunda 6 kişi 1'er çift aldı, Özlem 0'da kaldı → H4'te Özlem'e verildi ✅. Doğru.

**Notr olmayan kısım (Bölüm 2.1-2.2):** Sıra kesintisiz değil.
`Özlem(5)` den sonra alfabetik olarak `Pınar(6)` gelir; plan `Filiz(2)` ve `Nurseven(4)` vermiş.
Katı alfabetik döngü olsaydı tekrarlar **Filiz + Mehri** olurdu; planda **Filiz + Nurseven**.

**Sayısal olarak adil** (9 çift / 7 kişi → 2 kişi 2 almak zorunda, fark 1 = optimum).
**Ama talimatın harf sırası şartına uymuyor.** Diğer kısıtlar (alan dönüşümü, ardışık gün yasağı,
weeklyLimit) serbest seçimi engelliyor olabilir; motor bunu raporlamıyor.

---

## 6. FAIL #3 — Geçmiş yük verisi boş

11 aktif öğretmenin **tamamında** `totalPastDuties = 0` ve `totalPastDoubleDuties = 0`.
Ayrıca `teacher.lastDutyDate` alanı **bayat**: Eylül/01-Ekim tarihleri gösteriyor, oysa Ekim planı 30 Ekim'e kadar 76 atama içeriyor.

**Etki:** Talimat Bölüm 5 (önceki aylardan devreden yük) ve Bölüm 8 (geçmiş kayıt) maddeleri
hesaplanamıyor. Plan yalnızca "bu ay" verisiyle kurulmuş gibi görünüyor — nitekim Ekim'deki
dönüşümün Kasım'da kaybolması da bununla tutarlı (FAIL #1).

---

## 7. Geçen kontroller (kanıtlı)

- **Slot:** 15 gün × 4 alan = 60 atama, eksik/fazla yok. 16-20 Kasım tatil, atama yok ✅
- **Blok:** 60 atamanın tamamında öğretmenin `fixedBlock` değeri = alanın `block` değeri ✅
- **Aynı hafta aynı alan:** İlkokul bloğunda tekrar yok. (12 tekrar var ama hepsi tek alanlı bloklarda — Anasınıfı/Özel Eğitim — zorunlu) ✅
- **Art arda aynı alan:** İlkokulda yok ✅
- **Art arda gün:** Hiçbir öğretmen ardışık günlerde nöbet tutmuyor. (Refref Pzt-Çar-Cum, Gamze Salı-Perşembe, Esengül Pzt-Çar-Cum, Büşra Salı-Perşembe) ✅
- **Ekim→Kasım dinlenme:** Ekim son görev (30-31 Eki) ile Kasım ilk görev (02 Kas) arası ≥2 tam gün ✅

---

## 8. Gün dağılımı (Pzt-Sal-Çar-Per-Cum)

| Öğretmen | Dağılım | Değerlendirme |
|---|---|---|
| Çiğdem AYDIN | 2-0-1-1-0 | dengeli |
| Mehri ATASOY | 1-0-1-1-1 | dengeli |
| Pınar Ece ALPASLAN | 0-3-0-1-0 | Salı yoğun (3/4) |
| Filiz YOKUŞ | 1-2-0-1-1 | dengeli |
| Nurseven BALKANCI | 0-0-3-0-2 | **Çarşamba 3, Cuma 2 — en yoğun** |
| Tülay AKYOL | 1-0-1-0-2 | Cuma yoğun |
| Özlem ÖZOĞLU BOYRAZ | 1-1-0-2-0 | dengeli |
| Refref DÜĞENCİOĞLU | 3-0-3-0-3 | limit kaynaklı |
| Gamze YUMAK | 0-3-0-3-0 | limit kaynaklı |
| Esengül PİŞİREN | 3-0-3-0-3 | limit kaynaklı |
| Büşra KARACA | 0-3-0-3-0 | limit kaynaklı |

Küçük bloklarda (Anasınıfı/Özel Eğitim) gün dağılımı "hep aynı gün" — tek alan + limit zorunluluğu.
İlkokulda Pınar (Salı 3) ve Nurseven (Çarşamba 3) belirgin şekilde tek güne yığılmış.

---

## 9. Düzeltme planı (onay verirsen)

| Öncelik | İş | Etki | Risk |
|---|---|---|---|
| 1 | Özel Eğitim dönüşümünü zorla (3-2 dönüşümlü) | 9/6 → 8/7 | Düşük |
| 2 | Nurseven weeklyLimit verisini doğrula | Karar netleşir | Yok |
| 3 | Nurseven limitine uy → İlkokul fark 1→2 (gerekçeli) | Kural uyumu | Kabul edilen kalite kaybı |
| 4 | `totalPastDuties` / `lastDutyDate` Ekim planından hesaplanıp doldurulsun | Bölüm 5/8 çalışır | Düşük |
| 5 | Çift nöbet alfabetik kuyruğu (`DoubleDutyQueueManager`) gerçekten kullanılsın + raporlansın | Bölüm 2 uyumu | Orta (motor değişikliği) |

**Not:** 1 ve 3 çelişebilir. Özel Eğitim düzeltmesi bağımsız ve güvenli; 3 ise bir veri kararına bağlı.

---

## 10. Talimat dosyası durumu

`docs/ANA_TALIMAT_NOBET_DAGITIM.md` — **352 satır, yerleşti** ✅
`docs/MASTER_RULES_REFERENCE.md` (Kural 0-7) ile birlikte geçerli; çelişkide ANA TALİMAT esas.

---

*Bu rapordaki her sayı `data/school_state.json` dosyasından betikle üretilmiştir. Tahmin yok.*
