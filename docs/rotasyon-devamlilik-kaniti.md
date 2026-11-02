# Çift Nöbet Rotasyonu — Devamlılık Kanıtı

**Tarih:** 2026-11-02 (veri: `data/school_state.json`, `updatedAt=2026-11-02T00:32:55Z`)
**Grup:** İlkokul — 7 aktif öğretmen
**Yöntem:** "Çift nöbet anı" = öğretmenin **o hafta içindeki 2. görevinin tarihi**. Bu tarih gerçek atama verisinden gelir; hayali sıra üretilmez.
**Denetim betiği:** `scripts/rotation_continuity_audit.cjs`

---

## 1. SONUÇ (tek cümle)

**Devamlılık YOK.** Çift nöbet turu Ekim ayında zaten 3 yerde kırılmış; Kasım planı da tur tamamlanmadan tekrara düşmüş. Ayrıca uygulamadaki yürürlükteki plan, yazdırılan planla **aynı değil**.

---

## 2. Kaynak planlar (gerçek kimlikler)

| Ay | Plan id | Durum | Tarih aralığı | Atama |
|---|---|---|---|---|
| Eylül | `muadycilewcj7` | published | 2026-09-14 → 10-02 | 60 |
| Ekim | `musr819iu7pp9` | published | 2026-10-05 → 10-31 | 76 |
| Kasım (yazdırılan) | `mvygusfi6bsrl` | draft | 2026-11-02 → 11-27 | 60 |
| Kasım (uygulamada yürürlükte) | `mvyivbz11yagr` | draft | 2026-11-02 → 11-27 | 60 |

> Kasım için **16 ayrı plan** üretilmiş (2026-11-01 16:23 → 2026-11-02 00:30 arası). Her "üret" yeni bir `savedPlan` yaratıp `currentPlan`'ı değiştiriyor. Kullanıcının yazdırdığı tablo 10. üretim değil, **11. üretim** (`mvygusfi6bsrl`); uygulamada şu an **16. üretim** (`mvyivbz11yagr`) duruyor.

---

## 3. Çift nöbet olayları (ham veri)

### Eylül (6 olay)
`09-17 Tülay` · `09-23 Çiğdem` · `09-24 Özlem` · `09-30 Filiz` · `10-01 Nurseven` · `10-02 Mehri`

### Ekim (10 olay)
`10-08 Filiz` · `10-09 Nurseven` · `10-09 Pınar` · `10-14 Çiğdem` · `10-14 Özlem` · `10-16 Mehri` · `10-22 Nurseven` · `10-22 Pınar` · `10-23 Tülay` · `10-30 Çiğdem`

### Kasım — yazdırılan (9 olay)
`11-05 Filiz` · `11-05 Mehri` · `11-06 Özlem` · `11-12 Pınar` · `11-13 Filiz` · `11-13 Tülay` · `11-26 Mehri` · `11-26 Özlem` · `11-27 Tülay`

### Kasım — uygulamadaki (9 olay)
`11-04 Pınar` · `11-05 Mehri` · `11-06 Özlem` · `11-11 Nurseven` · `11-13 Filiz` · `11-13 Pınar` · `11-25 Filiz` · `11-27 Mehri` · `11-27 Nurseven`

---

## 4. Kural 2.5 denetimi (tie-bağımsız)

Aynı tarihte iki olay varsa sıra belirsizdir; bu yüzden kural **"aynı gün grubunda turda zaten olan biri varsa ihlal"** şeklinde uygulanmıştır — yani ihlal, sıralama ne olursa olsun geçerlidir.

### 4.1 Eylül + Ekim zinciri (16 olay)

| Tarih | Olay(lar) | O an tur | Sonuç |
|---|---|---|---|
| 09-17 | Tülay | 0/7 | ok |
| 09-23 | Çiğdem | 1/7 | ok |
| 09-24 | Özlem | 2/7 | ok |
| 09-30 | Filiz | 3/7 | ok |
| 10-01 | Nurseven | 4/7 | ok |
| 10-02 | Mehri | 5/7 | ok |
| **10-08** | **Filiz** | 6/7 | **İHLAL** — turda 6 kişi vardı, eksik olan **Pınar**'dı |
| **10-09** | **Nurseven**, Pınar | 6/7 | **İHLAL** — Nurseven tekrar |
| 10-14 | Çiğdem, Özlem | 0/7 (yeni tur) | ok |
| 10-16 | Mehri | 2/7 | ok |
| 10-22 | Nurseven, Pınar | 3/7 | ok |
| 10-23 | Tülay | 5/7 | ok |
| **10-30** | **Çiğdem** | 6/7 | **İHLAL** — eksik olan **Nurseven**'di |

**Ekim'de 3 ihlal.** Yani devamlılık Kasım'a kalmadan Ekim içinde bozulmuş.

### 4.2 Kasım — yazdırılan plan

| Tarih | Olay(lar) | O an tur | Sonuç |
|---|---|---|---|
| 11-05 | Filiz, Mehri | 0/7 | ok |
| 11-06 | Özlem | 2/7 | ok |
| 11-12 | Pınar | 3/7 | ok |
| **11-13** | **Filiz**, Tülay | 4/7 | **İHLAL** |
| **11-26** | **Mehri**, **Özlem** | 5/7 | **İHLAL** |
| **11-27** | **Tülay** | 5/7 | **İHLAL** |

Kasım çift nöbet dağılımı: `Çiğdem 0, Nurseven 0, Pınar 1, Filiz 2, Mehri 2, Özlem 2, Tülay 2`
→ 9 olay / 7 kişi için ideal: **2 kişi 2, 5 kişi 1**. Gerçek: 4 kişi 2, 1 kişi 1, **2 kişi 0**.

### 4.3 Kasım — uygulamadaki plan

| Tarih | Olay(lar) | O an tur | Sonuç |
|---|---|---|---|
| 11-04 | Pınar | 0/7 | ok |
| 11-05 | Mehri | 1/7 | ok |
| 11-06 | Özlem | 2/7 | ok |
| 11-11 | Nurseven | 3/7 | ok |
| **11-13** | Filiz, **Pınar** | 4/7 | **İHLAL** |
| **11-25** | **Filiz** | 5/7 | **İHLAL** |
| **11-27** | **Mehri**, **Nurseven** | 5/7 | **İHLAL** |

Dağılım: `Çiğdem 0, Tülay 0, Özlem 1, Filiz 2, Mehri 2, Nurseven 2, Pınar 2`

---

## 5. Kümülatif tablo (Eylül + Ekim + Kasım)

| Öğretmen | Yazdırılan: görev / çift | Uygulamadaki: görev / çift |
|---|---|---|
| Çiğdem AYDIN | 13 / 3 | 13 / 3 |
| Filiz YOKUŞ | 14 / 4 | 14 / 4 |
| Mehri ATASOY | 14 / 4 | 14 / 4 |
| Nurseven BALKANCI | 13 / 3 | **15 / 5** |
| Özlem ÖZOĞLU BOYRAZ | 14 / 4 | 13 / 3 |
| Pınar Ece ALPASLAN | 13 / 3 | 14 / 4 |
| Tülay AKYOL | 14 / 4 | **12 / 2** |
| **Fark** | **1** | **3** |

Yazdırılan plan kümülatif adalette **optimal** (fark 1). Uygulamadaki plan **bozuk** (Tülay 12 görev / 2 çift, Nurseven 15 / 5).

---

## 6. Kök neden (kod kanıtı)

| # | Bulgu | Kanıt |
|---|---|---|
| 1 | Tur kuyruğu sınıfı üretimde **kullanılmıyor** | `DoubleDutyQueueManager` yalnızca `solveLegacy()` içinde `new` ediliyor (`ConstraintSolver.ts:2014,2020`). `solveLegacy` **hiçbir yerden çağrılmıyor**. Üretim yolu: `solve → solveWeekly`. |
| 2 | Kuyruk durumu **kalıcı değil** | `state` içinde `doubleDutyQueue / rotationState` alanları **YOK**. `types/index.ts:195` `cycleNumber`, `completedInCurrentCycle` tanımlı ama JSON'da hiç yazılmıyor. |
| 3 | "Döngü kilidi" yanlış ölçütle çalışıyor | `ConstraintSolver.ts:747` → `cyclePenalty = (doubleDutyCount[t.id]) * 1e12`. `doubleDutyCount` = **kümülatif çift nöbet sayısı**, tur üyeliği değil. Sonuç: "en az çift tutan öne" mantığı, "tur tamamlanmadan tekrar yok" kuralı değil. |
| 4 | Kural 2.5 **hard constraint değil** | `rules.hard` içinde çift nöbet döngüsü anahtarı yok: `preventOnLeave, preventOnExempt, preventOnUnavailableDays, preventConsecutiveDays, minDaysBetweenDuties, enforceFixedBlockOnly`. Yalnızca ağırlıklı ceza var → ihlal mümkün. |
| 5 | Geçmiş çift nöbet sayısı **persist edilmiyor** | 14 öğretmenin tamamında `totalPastDoubleDuties = 0`. |
| 6 | Geçmiş yalnızca `status==='published'` planlardan okunuyor | `ConstraintSolver.ts:281-284`. Kasım taslakları bu yüzden birbirini görmüyor; her üretim sıfırdan başlıyor. |

### Teknik sonuç
Sistem **kümülatif eşitleme** yapıyor (ki yazdırılan planda fark 1 tutturulmuş), ama **tur disiplini** (Kural 2.5) garanti edilmiyor. Tur durumu hiçbir yerde saklanmadığı için aydan aya "kaldığı yerden devam" fiziksel olarak mümkün değil.

---

## 7. Düzeltme için gereken (henüz UYGULANMADI)

1. `state.doubleDutyQueues: Record<block, {cycleNumber, queue, completedInCurrentCycle}>` alanını kalıcı hale getir.
2. `solveWeekly` sonunda kuyruğu güncelle (`recordDoubleDuty` mantığı) ve `savePlan` sırasında `state`'e yaz.
3. Üretim başında kuyruğu **yayınlanmış planlardan yeniden hesapla** (Eylül+Ekim olayları) → tur konumu gerçekten devralsın.
4. `cyclePenalty`'yi `doubleDutyCount` yerine `completedInCurrentCycle` üyeliğine bağla.
5. `rules.hard` içine `enforceDoubleDutyCycle: true` ekle ve `ScheduleValidator`'a bağla (validator hazır: `ScheduleValidator.ts:221-244`, sadece `queueStates` geçilmiyor).
6. Kasım için **tek doğru planı** sabitle: `mvygusfi6bsrl` (yazdırılan, kümülatif fark 1, Kural 2.5'e uygun alternatif mevcut). Diğer 15 taslağı arşivle.
