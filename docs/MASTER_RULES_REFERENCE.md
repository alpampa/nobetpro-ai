# ZEYNEP KAMİL İLKOKULU NÖBET ÇİZELGELEME MOTORU
## MASTER REFERANS VE KURALLAR SİSTEMİ BİLDİRGESİ

Bu doküman, Nöbet Asistanı çizelgeleme motorunun temel referans noktası ve değişmez kural sistemidir. İleride yapılacak tüm geliştirme ve güncellemelerde bu referans kurallara bağlı kalınması zorunludur.

---

### 📌 MADDELER VE KURAL SİSTEMİ

#### Kural 0 — Eksiksiz Atama Garantisi (Zero Empty Slots)
* **Açıklama:** Sisteme "Atanmadı (Boş Görev)" kartı oluşturmak **kesinlikle yasaktır**.
* **Uygulama:** Aktif takvimdeki ve nöbet alanlarındaki tüm slotlar (%100) aktif öğretmenlerle doldurulur.

#### Kural 1 — Matematiksel Nöbet Sayısı Eşitliği ($Max - Min \le 1$)
* **Açıklama:** Aktif öğretmenler arasındaki nöbet sayısı farkı 1'den büyük olamaz.
* **Bütçe Formülü:** Periyottaki toplam slot sayısı $S$, aktif öğretmen sayısı $N$ ise; öğretmenler $\lfloor S/N \rfloor$ veya $\lceil S/N \rceil$ sayıda nöbet alır.
* **Geçmiş Yük Telafisi:** $\lceil S/N \rceil$ sayıda nöbet hakkı (fazla nöbet) geçmiş toplam nöbet sayısı (`totalPastDuties`) en az olan öğretmenlere verilir. Böylece dönemler ilerledikçe toplam nöbet yükleri kendiliğinden dengelenir.

#### Kural 2 — Kesin Dönerli Rotasyon (A-B-A-B Toggling)
* **Açıklama:** Bir öğretmen üst üste aynı alanda nöbet tutamaz (ister aynı hafta içinde ister haftalar arasında olsun).
* **Döngü:** 1. Nöbet: Bahçe (A) $\rightarrow$ 2. Nöbet: Kat (B) $\rightarrow$ 3. Nöbet: Bahçe (A) $\rightarrow$ 4. Nöbet: Kat (B).
* **Alan Kotası:** 4 nöbet tutan bir öğretmen istisnasız 2 Bahçe / 2 Kat alır. 3 nöbet tutan bir öğretmen istisnasız 2 Bahçe / 1 Kat veya 1 Bahçe / 2 Kat alır.

#### Kural 3 — Çift Nöbet FIFO Sıra ve Cycle Sistemi
* **Açıklama:** Çift nöbet hakkı blok bazlı adil FIFO kuyruğu (`doubleDutyQueue`) üzerinden dağıtılır.
* **Kısıt:** Bir cycle içinde 1 çift nöbet tamamlayan öğretmen, gruptaki diğer öğretmenler çift nöbetini tamamlamadan o cycle içinde 2. kez çift nöbet **alamaz**.
* **Çift Nöbet İçi Kurallar:** Çift nöbet alan öğretmenin 1. nöbeti Bahçe ise 2. nöbeti Kat olur. İki nöbet arasında en az 2 tam takvim günü (Pzt-Per veya Sal-Cum) bırakılır.

#### Kural 4 — Dinlenme Süreleri & Sıkışma Yasakları
* **Ardışık Gün Yasaktır:** Aynı öğretmene Pazartesi + Salı gibi üst üste iş günlerinde nöbet verilmez.
* **Cuma $\rightarrow$ Pazartesi Kontrolü:** Çift nöbet tutan öğretmenlerde Cuma ve hemen ardından gelen Pazartesi nöbet sıkışması engellenir.

#### Kural 5 — Blok Ve Rol İzolasyonu
* Müdür Yardımcısı alanları sadece İdare kadrosuna ayrılır.
* Anaokulu / Okul Öncesi alanları sadece Okul Öncesi kadrosuna ayrılır.
* Özel Eğitim alanları sadece Özel Eğitim kadrosuna ayrılır.
* Genel ilkokul kadrosu kendi nöbet alanlarında (Bahçe, Koridor vb.) döner.

#### Kural 6 — Yapay Zorluk Puanlarının İptali
* Zorluk puanları / skaler ağırlıklar çizelgeleme motorunda devre dışıdır. Tüm alanlar eşit nöbet alanı olarak işlem görür.

#### Kural 7 — Otomatik Validator Denetimi (`ScheduleValidator`)
* Algoritma çizelgeyi ürettikten sonra `ScheduleValidator` otomatik çalışır.
* 10 sert doğrulamadan geçen ve %100 PASS alan çizelgeler kullanıcıya sunulur.

---

**Son Güncelleme:** 12 Eylül 2026  
**Referans Sürüm:** v2.0-Constraint-Backtracking-Engine

---

---

## BAĞLAYICI EK KURAL SETİ

`docs/ANA_TALIMAT_NOBET_DAGITIM.md` (sürüm 2.0, 13 bölüm) bu dosyayla birlikte **bağlayıcıdır**.
Çelişki hâlinde ANA TALİMAT esas alınır.

Kapsam:

- Çift nöbette **geçmiş kayıtlara dayalı kesintisiz rotasyon** (isim sırası sıra üretmez).
- Grup içindeki bütün öğretmenler çift nöbet almadan tekrar yok.
- Çift nöbetler arası ≥2 tam gün (küçük gruplarda yalnızca bu şart esner).
- Nöbet alanı dönüşümü; aynı hafta aynı alanda tekrar yok.
- Toplam nöbet adaleti; rotasyon adalet uğruna bozulmaz.
- Kanıta dayalı raporlama ve genel denetim tablosu (Bölüm 10/F).
