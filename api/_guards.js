/**
 * SENKRON YAZMA BEKÇİLERİ (Sunucu tarafı, Kural 0'ın uzantısı)
 * -------------------------------------------------------------
 * Bu dosya `api/sync.js` tarafından import edilir; `_` ile başladığı için Vercel
 * tarafından ayrı bir fonksiyon olarak yayınlanmaz.
 *
 * NEDEN GEREKLİ? (09/2026 veri kaybı kök nedeni)
 * Bayat bir tarayıcı (servis işçisi önbelleği veya damgasız cihaz) tam bir AppState
 * gönderip sunucudaki YAYINLANMIŞ çizelgeyi ve sınıf/şube bilgisini SİLEBİLİYORDU.
 * Eski Kural 0 yalnızca BOŞ kadroyu engelliyordu; dolu ama "çizelgesiz/bilgisiz" bir
 * state geçebiliyordu. Bu modül, sunucudaki değerli veriyi silen yazmaları reddeder.
 *
 * KESİN KURALLAR (bekçi testleri: G18, G19):
 *  G18 — Sunucuda YAYINLANMIŞ bir çizelge, gelen veride yoksa yazma REDDEDİLİR.
 *        İstisna (açık silme): body.deletedPlanIds içinde kimlik bildirilmişse veya
 *        body.acknowledgeDataLoss === true ise izin verilir.
 *  G19 — Sunucuda sınıf/şube (`sinifSube`) bilgisi varken gelen veride HİÇ yoksa
 *        (toplu silme imzası) yazma REDDEDİLİR; istisna acknowledgeDataLoss.
 *        Kabul edilen toplu silmede sınıf/şube alanları kimlik bazında GERİ DOLDURULUR.
 *
 * Ayrıca: gelen veride `currentPlan` boşsa ve sunucudaki aktif çizelge gelen listenin
 * içinde hâlâ duruyorsa, pointer geri kurulur (sessiz "çizelgesiz" state'i engeller).
 *
 * DOKUNULMAZLIK: Bu modül öğretmen/alan/okul verisini ASLA silmez veya değiştirmez;
 * yalnızca ya yazmayı reddeder ya da sunucudaki değeri geri yazar (koruyucu birleştirme).
 */

/** Kayıtlı (state) içinden tüm çizelgeleri (savedPlans + currentPlan) benzersiz döner. */
function collectPlans(state) {
  const list = [];
  if (!state || typeof state !== 'object') return list;
  if (Array.isArray(state.savedPlans)) {
    for (const p of state.savedPlans) if (p && p.id) list.push(p);
  }
  if (state.currentPlan && state.currentPlan.id && !list.some((p) => p.id === state.currentPlan.id)) {
    list.push(state.currentPlan);
  }
  return list;
}

function publishedPlans(state) {
  return collectPlans(state).filter((p) => p.status === 'published');
}

function hasSinifSube(state) {
  return (
    Array.isArray(state?.teachers) &&
    state.teachers.some((t) => typeof t?.sinifSube === 'string' && t.sinifSube.trim() !== '')
  );
}

function toIdSet(value) {
  return new Set(Array.isArray(value) ? value.map((x) => String(x)) : []);
}

/**
 * Sunucudaki kayıt ile gelen gövdeyi karşılaştırır.
 *
 * @param {object|null} existingRecord depodaki mevcut kayıt ({ state, updatedAt, ... }) veya null
 * @param {object} body                POST gövdesi: { state, updatedAt?, force?, deletedPlanIds?, acknowledgeDataLoss? }
 * @param {number} [clockSkewMs=5000]  saat kayması toleransı
 * @returns {{
 *   allowed: boolean,
 *   status?: number,
 *   reason?: string,
 *   conflict?: boolean,
 *   planLoss?: boolean,
 *   sinifSubeWipe?: boolean,
 *   lostPlanIds?: string[],
 *   state?: object,          // yazılacak (gerekirse onarılmış) state
 *   repaired?: string[],     // uygulanan koruyucu onarımların insan-okunur listesi
 * }}
 */
export function evaluateSyncWrite(existingRecord, body, clockSkewMs = 5000) {
  const incomingState = body?.state;
  if (!incomingState || typeof incomingState !== 'object') {
    return { allowed: false, status: 400, reason: 'Geçersiz istek gövdesi. state nesnesi zorunludur.' };
  }

  const serverState = existingRecord?.state || null;

  // ── Kural 0 (mevcut): boş kadro, dolu kadronun üzerine yazılamaz ─────────────
  const incomingTeachers = Array.isArray(incomingState.teachers) ? incomingState.teachers : [];
  if (incomingTeachers.length === 0 && serverState?.teachers?.length > 0) {
    return {
      allowed: false,
      status: 400,
      reason: 'Boş kadro verisi mevcut dolu kadronun üzerine yazılamaz (Kural 0 Koruması).',
    };
  }

  // ── Kural 0b: GÖMÜLÜ ÖRNEK (demo) VERİ, gerçek okul verisinin üzerine yazılamaz ──
  // NEDEN: Taze bir tarayıcıda uygulama gömülü örnek kadroyu yükler. Bu örnek kadro
  // (14 sanal öğretmen) gerçek kadroyla aynı büyüklükte olduğu için eski bekçiler
  // onu "dolu veri" sayıp geçiriyordu ve gerçek okul verisi demo veriyle eziliyordu.
  // Örnek veri yalnızca depo BOŞKEN tohum olarak yazılabilir.
  const isSampleState = (st) =>
    st?.school?.okulAdi === 'Örnek İlkokulu' ||
    st?.school?.id === 'school-sample-1' ||
    st?.school?.mudurAdi === 'Ahmet YILMAZ';

  if (isSampleState(incomingState) && serverState && !isSampleState(serverState)) {
    return {
      allowed: false,
      status: 409,
      conflict: true,
      sampleData: true,
      reason:
        'Gömülü örnek (demo) veri, gerçek okul verisinin üzerine yazılamaz. ' +
        'Lütfen "Buluttan Getir" ile gerçek veriyi yükleyin.',
    };
  }

  // ── Çakışma: sunucu kaydı istemciden belirgin şekilde yeniyse reddet ─────────
  // (force:true yalnızca ZAMAN damgası denetimini atlar; veri-kaybı bekçileri her
  //  koşulda çalışır — bayat cihazın "zorla gönder"i kutsal veriyi silemez.)
  if (serverState && existingRecord?.updatedAt && !body.force) {
    const serverTime = new Date(existingRecord.updatedAt).getTime();
    const clientTime = new Date(body.updatedAt || 0).getTime();
    if (Number.isFinite(serverTime) && serverTime > clientTime + clockSkewMs) {
      return {
        allowed: false,
        status: 409,
        conflict: true,
        reason: 'Sunucudaki veriler bu cihazdaki verilerden daha güncel.',
        serverUpdatedAt: existingRecord.updatedAt,
      };
    }
  }

  if (!serverState) {
    return { allowed: true, state: incomingState, repaired: [] };
  }

  const acknowledgeDataLoss = body.acknowledgeDataLoss === true;
  const declaredDeleted = toIdSet(body.deletedPlanIds);
  const repaired = [];

  // ── G18: Yayınlanmış çizelge kaybı ──────────────────────────────────────────
  const incomingIds = new Set(collectPlans(incomingState).map((p) => String(p.id)));
  const lostPublished = publishedPlans(serverState).filter((p) => !incomingIds.has(String(p.id)));

  if (lostPublished.length > 0) {
    const undeclared = lostPublished.filter((p) => !declaredDeleted.has(String(p.id)));
    if (undeclared.length > 0 && !acknowledgeDataLoss) {
      return {
        allowed: false,
        status: 409,
        conflict: true,
        planLoss: true,
        lostPlanIds: undeclared.map((p) => String(p.id)),
        reason:
          'Bu cihazdaki veri, sunucudaki ONAYLI nöbet çizelgesini içermiyor. ' +
          'Onaylı çizelge silinemez. Lütfen önce "Buluttan Getir" ile en güncel veriyi alın.',
      };
    }
  }

  // ── G19: Sınıf/şube toplu silme ─────────────────────────────────────────────
  const wipeSinifSube = hasSinifSube(serverState) && !hasSinifSube(incomingState);
  if (wipeSinifSube && !acknowledgeDataLoss) {
    return {
      allowed: false,
      status: 409,
      conflict: true,
      sinifSubeWipe: true,
      reason:
        'Bu cihazdaki veride sınıf/şube bilgileri tamamen boş. Sunucudaki sınıf/şube ' +
        'bilgileri silinemez. Lütfen önce "Buluttan Getir" ile en güncel veriyi alın.',
    };
  }

  // ── Koruyucu birleştirme (yalnızca ekleyici; hiçbir kullanıcı verisini silmez) ─
  let merged = incomingState;

  if (wipeSinifSube) {
    // Kabul edilen (açıkça onaylanmış) toplu silmede sınıf/şubeyi kimlik bazında geri koy.
    const byId = new Map(
      (serverState.teachers || []).filter((t) => t?.id).map((t) => [String(t.id), t])
    );
    merged = {
      ...merged,
      teachers: merged.teachers.map((t) => {
        const prev = byId.get(String(t?.id));
        const keep = typeof t?.sinifSube === 'string' && t.sinifSube.trim() !== '';
        const back = prev && typeof prev.sinifSube === 'string' && prev.sinifSube.trim() !== '' ? prev.sinifSube : '';
        return keep || !back ? t : { ...t, sinifSube: back };
      }),
    };
    repaired.push('sinifSube toplu silmesi engellendi (kimlik bazında geri dolduruldu)');
  }

  // currentPlan pointer'ı: gelen veride yoksa ve sunucunun aktif çizelgesi gelen listede
  // duruyorsa pointer'ı geri kur (sessiz "çizelgesiz" state'i olmaz).
  if (!merged.currentPlan && serverState.currentPlan?.id) {
    const target = collectPlans(merged).find((p) => String(p.id) === String(serverState.currentPlan.id));
    if (target && !declaredDeleted.has(String(target.id))) {
      merged = { ...merged, currentPlan: target };
      repaired.push('currentPlan pointerı geri kuruldu');
    }
  }

  return { allowed: true, state: merged, repaired };
}

/** GET yanıtlarında kullanılabilecek hafif özet (teşhis/panel için). */
export function summarizeState(state) {
  return {
    teachers: Array.isArray(state?.teachers) ? state.teachers.length : 0,
    publishedPlans: publishedPlans(state).map((p) => ({
      id: p.id,
      title: p.title,
      startDate: p.startDate,
      endDate: p.endDate,
    })),
    currentPlanId: state?.currentPlan?.id || null,
    hasSinifSube: hasSinifSube(state),
  };
}
