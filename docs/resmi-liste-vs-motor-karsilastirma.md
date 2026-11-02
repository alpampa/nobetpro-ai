# Resmî Kasım Listesi vs Motor — Karşılaştırma Raporu

Tarih: 2026-11-02 · Kaynak: `data/school_state.json` (canlı) · Betik: `scripts/audit_nobet_reference.cjs`

Bu rapordaki her sayı betik çıktısındandır. Elle hesap yok, tahmin yok.

---

## 1) Resmî listenin denetimi (İlkokul, 7 öğretmen × 15 gün × 2 alan = 30 slot)

| Kural | Sonuç | Kanıt |
|---|---|---|
| Görev sayısı adaleti (fark ≤ 1) | **GEÇTİ** | en az 4, en çok 5 → fark 1 |
| Çift nöbet adaleti (fark ≤ 1) | **GEÇTİ** | Mehri 2, Özlem 2, diğer 5 kişi 1 → fark 1 |
| Hiç kimse 0 çift nöbetle kalmıyor | **GEÇTİ** | 0 çift nöbetli öğretmen: YOK |
| Çift nöbet tur kilidi (herkes 1 kez almadan 2. yok) | **1 İHLAL** | 2026-11-26'da Mehri ve Özlem 2. çift nöbeti aldı; o an tur 6/7, Çiğdem henüz 1. sini almamıştı (27.11) |
| Aynı hafta aynı alan tekrarı | **GEÇTİ** | YOK |
| Ardışık gün nöbet | **GEÇTİ** | YOK |
| En kısa görev arası | **GEÇTİ** | en az 2 gün (Filiz, Özlem, Nurseven), diğerleri 3 gün |
| Ekim → Kasım dinlenme | **GEÇTİ** | en kısa 3 gün (Çiğdem, Mehri), diğerleri 8–9 gün |

**Sonuç:** Liste teknik olarak doğru. Tek sapma 26.11'deki tur örtüşmesi: Mehri ve Özlem'in 2. çift nöbeti, Çiğdem'in ilk çift nöbetinden bir gün önce. Bu, listenin kendi istatistik tablosunu **bozmuyor** (farklar yine 1), sadece tur kuralını bir olay kadar esnetiyor.

Tur sırası: `11-05 Filiz · 11-05 Mehri · 11-06 Özlem · 11-12 Pınar · 11-13 Nurseven · 11-13 Tülay · 11-26 Mehri · 11-26 Özlem · 11-27 Çiğdem`

---

## 2) Sezon devamlılığı (Eylül + Ekim + Kasım, 25 çift nöbet olayı)

| Dönem | Olay | Sonuç |
|---|---|---|
| Eylül + Ekim (yayınlanmış, değiştirilemez) | 16 | 3 ihlal: 10-08 Filiz, 10-22 Nurseven, 10-30 Çiğdem |
| Kasım (bu liste) | 9 | 1 ihlal: 11-26 Mehri + Özlem |
| Toplam | 25 | 2 tam tur tamamlandı, 4 ihlal |

Devamlılık **var** ama kusursuz değil: sıra kopmadan ilerliyor, tam tur 2 kez tamamlandı; buna karşılık 4 noktada bir sonraki tura erken geçilmiş. Bunun 3'ü Eylül/Ekim'de zaten yayınlanmış planlardan geliyor.

---

## 3) Motorun ürettiği 19 Kasım planı

| Plan | Oluşturma | Görev | Görev farkı | Çift farkı | Çift = 0 olanlar |
|---|---|---|---|---|---|
| mvyj96qe9byp1 | 00:40 | 4..5 | **1** | **1** | – |
| mvyj6ycfaeoxv | 00:39 | 3..6 | 3 | 3 | Çiğdem |
| mvyiwx2hu5d0j | 00:31 | 3..6 | 3 | 3 | Çiğdem, Nurseven |
| mvyivbz11yagr | 00:30 | 3..5 | 2 | 2 | Çiğdem, Tülay |
| mvyieppkgzet3 | 00:17 | 3..5 | 2 | 2 | Çiğdem, Nurseven |
| mvyicfkrbf3ox | 00:15 | 3..5 | 2 | 2 | Çiğdem, Nurseven |
| mvyi7kgxb8ckq | 00:11 | 3..5 | 2 | 2 | Çiğdem |
| mvyhvbhdz4qhs | 00:02 | 3..5 | 2 | 2 | Çiğdem |
| mvygusfi6bsrl | 23:33 | 3..5 | 2 | 2 | Çiğdem, Nurseven |
| mvyaxknen1svx | 20:47 | 4..5 | 1 | 1 | – |
| mvyatqjsswxsj | 20:44 | 4..5 | 1 | 1 | – |
| mvy7cd8m4t9sk | 19:07 | 4..5 | 1 | 1 | – |
| mvy4arrln38i2 | 17:42 | 4..5 | 1 | 1 | – |
| mvy2yhbvmerjm | 17:04 | 4..5 | 1 | 1 | – |
| mvy2seq0j3ksc | 16:59 | 4..5 | 1 | 1 | – |
| mvy2q5x6sokz4 | 16:58 | 4..5 | 1 | 1 | – |
| mvy2p29rjb8pn | 16:57 | 4..5 | 1 | 1 | – |
| mvy2oop2bmm73 | 16:57 | 4..5 | 1 | 1 | – |
| mvy1hxilaqhk7 | 16:23 | 4..5 | 1 | 1 | – |

**11 plan iyi, 8 plan kötü.** Kötü olanların 8'inde de ortak özellik: **Çiğdem 0 çift nöbet** (3'ünde ayrıca Nurseven 0). Kullanıcının "Nurseven 3, diğerleri 5" diye gördüğü adaletsizlik tam olarak bu gruptan geliyor.

**Kritik bulgu:** `mvyj96qe9byp1` (00:40, 60 atama) resmî listeyle **30/30 slotta birebir aynı** — tek imzalı plan. Ve şu an **aktif plan** (`currentPlan`) bu. Yani uygulama şu anda doğru listeyi gösteriyor.

---

## 4) Motor neden her seferinde aynı kaliteyi tutturamıyor — kök nedenler

| # | Neden | Kanıt (dosya:satır) |
|---|---|---|
| 1 | Tur kuyruğu **ölü kod**: `DoubleDutyQueueManager` yalnızca `solveLegacy` içinde oluşturuluyor; `solveLegacy` hiçbir yerden çağrılmıyor | `ConstraintSolver.ts:2008` (tek tanım), `:2020` (`new DoubleDutyQueueManager`), üretim yolu `solve`→`solveWeekly` `:55,:62,:167` |
| 2 | Tur durumu **kalıcı değil**: state'te `rotationState` / `doubleDutyQueues` yok; `cycleNumber`/`completedInCurrentCycle` sadece tip tanımı ve ölü sınıfta geçiyor | `types/index.ts:195,197`; state anahtarlarında bu alanlar **yok** (0 eşleşme) |
| 3 | "Tur kilidi" cezası **kümülatif çift sayısına** bağlı, tur üyeliğine değil: geçmişte çok çift nöbet tutan öğretmen sonsuza kadar geriye atılıyor | `ConstraintSolver.ts:747` → `cyclePenalty = doubleDutyCount * 1e12`; `:622` → `doubleDutyCount = totalPastDoubleDuties`; `:315` → geçmiş haftalarda ≥2 görev sayısı |
| 4 | Geçmiş yalnızca `published` planlardan okunuyor; Kasım taslakları birbirini görmüyor | `ConstraintSolver.ts:282` |
| 5 | "Herkes ay içinde en az 1 çift nöbet alsın" **sert kural değil** | `rules.hard` = `preventOnLeave, preventOnExempt, preventOnUnavailableDays, preventConsecutiveDays, minDaysBetweenDuties, enforceFixedBlockOnly` — tur/çift asgarisi yok |
| 6 | Doğrulayıcı bu kuralı hiç aramıyor: `ViolationEngine` yalnızca *art arda hafta* çift nöbetini kontrol ediyor, tur tamamlanmasını değil | `ViolationEngine.ts:513-540` |
| 7 | Hazır tur kilidi denetimi var ama **hiç beslenmiyor**: `queueStates` parametresi hiçbir çağrıda geçilmiyor | `ScheduleValidator.ts:39,231,401`; `queueStates` yalnızca validator içinde geçiyor |
| 8 | Plan seçimi ceza puanına dayalı; "0 çift nöbetli öğretmen" puanı düşürmüyor | `ConstraintSolver.ts:104` → `score = 1000 − critical*250 − warning*5 + fairness` |

**Mekanizma tek cümlede:** sıralama, geçmişte en az çift nöbet tutanı öne alır. Ayın son günlerine gelindiğinde sıra en çok çift nöbet tutmuş kişiye gelir — ama slot kalmadığı için o kişi 0'da kalır. Plan iyi çıktıysa bu, arama varyasyonunun şansıdır; kural gereği değil. Bu yüzden "üret" tuşuna 19 kez basıldı.

---

## 5) Motorun resmî listeyi her zaman üretmesi için gereken değişiklik

1. `state.doubleDutyQueues: Record<block, { cycleNumber, queue, completedInCurrentCycle }>` kalıcı alan + storage şeması.
2. Üretim başında kuyruğu geçmiş planlardan **yeniden hesapla** (Eylül+Ekim olay sırası) → tur konumu devralsın.
3. `cyclePenalty`'yi tur üyeliğine bağla; ay bazında "herkes ≥ 1 çift nöbet" ve "aylık çift farkı ≤ 1" hedeflerini ağır ceza (pratikte sert kural) yap.
4. `ViolationEngine`'e tur tamamlanma ihlalini ekle ve `score`'a "0 çift nöbetli öğretmen varsa büyük ceza" koy.
5. Hazır `ScheduleValidator` tur kilidini çağrıda `queueStates` ile besle.

Tahmini iş: 4 dosya, ~200 satır. Mevcut planı bozmadan yapılabilir.

---

## 6) Şu andaki durum

- Aktif plan = resmî liste (birebir). Yazdırma/teslim için uygulama hazır.
- Kayıtlı 18 eski Kasım taslağı arşivde duruyor; hiçbiri silinmedi.
- Kaynak veriye dokunulmadı.
