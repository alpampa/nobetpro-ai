/**
 * MERKEZİ BULUT SENKRONİZASYON SERVİSİ (Cloud State Sync)
 * --------------------------------------------------------
 * Uygulamanın farklı tarayıcılarda (Chrome, Safari, Edge) ve cihazlarda
 * (Telefon, Tablet, Bilgisayar) HER ZAMAN aynı ve en güncel veriyi
 * göstermesini sağlar.
 *
 * ÇALIŞMA PRENSİBİ:
 * 1. Açılışta: /api/sync uç noktasından en son okul verisi sorgulanır.
 *    Sunucudaki veri daha yeniyse yerel durum güncellenir.
 * 2. Değişiklikte: Kullanıcı herhangi bir veri güncellediğinde (e-posta, öğretmen,
 *    nöbet alanı, çizelge vb.) 1.5 saniye debounce ile /api/sync'e POST edilir.
 * 3. Kural 0: Boş veya bozuk veri dolu verinin üzerine ASLA yazılamaz.
 * 4. KVKK: Tüm veriler okulun kendi PRIVATE GitHub deposunda saklanır.
 */

import { AppState, normalizeState } from './storageService';

/**
 * Yerel senkron damgası: bu cihazın "en son neyi gördü/senktronladığını" kalıcı tutar.
 * localStorage'da saklanır; böylece yeniden yüklenince de aynı değer korunur.
 * Değer: ISO zaman damgası (ör. 2026-09-23T06:36:08.355Z).
 */
const SYNC_STAMP_KEY = 'nobetpro_ai_cloud_sync_stamp_v1';

/**
 * Kullanıcının AÇIKÇA sildiği çizelge kimlikleri (localStorage).
 * Bayat bir tarayıcının eski hafızasındaki "çizelgesiz" state ile sunucudaki
 * onaylı çizelgeyi silmesini engelleyen G18 bekçisinin yasal silme kanıtıdır:
 * silme işlemi hangi cihazda yapıldıysa o cihaz bu listeyi doldurur ve bir
 * sonraki başarılı gönderimde temizlenir.
 */
const DELETED_PLANS_KEY = 'nobetpro_ai_cloud_deleted_plan_ids_v1';

export function markPlanDeletedForSync(planId: string): void {
  if (!planId) return;
  try {
    const raw = localStorage.getItem(DELETED_PLANS_KEY);
    const ids: string[] = raw ? JSON.parse(raw) : [];
    if (!ids.includes(planId)) {
      ids.push(planId);
      localStorage.setItem(DELETED_PLANS_KEY, JSON.stringify(ids));
    }
  } catch {
    /* yoksay */
  }
}

export function markPlansDeletedForSync(planIds: string[]): void {
  planIds.forEach(markPlanDeletedForSync);
}

function peekDeletedPlanIds(): string[] {
  try {
    const raw = localStorage.getItem(DELETED_PLANS_KEY);
    const ids = raw ? JSON.parse(raw) : [];
    return Array.isArray(ids) ? ids.map(String) : [];
  } catch {
    return [];
  }
}

function clearDeletedPlanIds(sentIds?: string[]): void {
  try {
    if (!sentIds) {
      localStorage.removeItem(DELETED_PLANS_KEY);
      return;
    }
    const sentSet = new Set(sentIds.map(String));
    const remaining = peekDeletedPlanIds().filter((id) => !sentSet.has(id));
    if (remaining.length === 0) {
      localStorage.removeItem(DELETED_PLANS_KEY);
    } else {
      localStorage.setItem(DELETED_PLANS_KEY, JSON.stringify(remaining));
    }
  } catch {
    /* yoksay */
  }
}

/**
 * Yedek geri yükleme / yıl devri gibi AÇIK kullanıcılı işlemlerde bir sonraki
 * gönderim için tek seferlik "veri kaybını kabul ediyorum" bayrağı.
 * Normal düzenlemeler bu bayrağı ASLA set etmez → bayat tarayıcı bekçileri
 * tarafından durdurulmaya devam eder.
 */
let oneShotAcknowledgeDataLoss = false;

export function acknowledgeNextDataLoss(): void {
  oneShotAcknowledgeDataLoss = true;
}

/**
 * Sunucu bekçisi yazmayı reddettiğinde (409 planLoss / sinifSubeWipe / zaman
 * çakışması) çağrılacak işleyici. Uygulama bunu "buluttan çek" ile bağlar;
 * böylece bayat tarayıcı kendi bayat verisini göndermekte ısrar etmez.
 */
let conflictHandler: (() => void) | null = null;

export function setCloudConflictHandler(fn: (() => void) | null): void {
  conflictHandler = fn;
}

export function getLocalSyncStamp(): number {
  try {
    const raw = localStorage.getItem(SYNC_STAMP_KEY);
    if (!raw) return 0;
    const ms = new Date(raw).getTime();
    return Number.isFinite(ms) ? ms : 0;
  } catch {
    return 0;
  }
}

export function setLocalSyncStamp(isoOrMs: string | number): void {
  try {
    const ms = typeof isoOrMs === 'number' ? isoOrMs : new Date(isoOrMs).getTime();
    if (Number.isFinite(ms)) {
      localStorage.setItem(SYNC_STAMP_KEY, new Date(ms).toISOString());
    }
  } catch {
    /* yoksay */
  }
}

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'error' | 'offline';

export interface CloudSyncResult {
  ok: boolean;
  exists?: boolean;
  state?: AppState | null;
  updatedAt?: string | null;
  error?: string | null;
  conflict?: boolean;
  planLoss?: boolean;
  sinifSubeWipe?: boolean;
  repaired?: string[];
}

let currentStatus: SyncStatus = 'idle';
let lastSyncTime: string | null = null;
let lastSyncError: string | null = null;
const listeners = new Set<(status: SyncStatus, lastTime: string | null, error: string | null) => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn(currentStatus, lastSyncTime, lastSyncError));
}

export function subscribeCloudSync(
  fn: (status: SyncStatus, lastTime: string | null, error: string | null) => void
): () => void {
  listeners.add(fn);
  fn(currentStatus, lastSyncTime, lastSyncError);
  return () => listeners.delete(fn);
}

export function getCloudSyncStatus(): { status: SyncStatus; lastTime: string | null; error: string | null } {
  return { status: currentStatus, lastTime: lastSyncTime, error: lastSyncError };
}

/** Sunucudaki en son merkezi veriyi çeker. */
export async function fetchCloudState(): Promise<CloudSyncResult> {
  if (typeof window !== 'undefined' && !navigator.onLine) {
    currentStatus = 'offline';
    notifyListeners();
    return { ok: false, error: 'İnternet bağlantısı yok (çevrimdışı).' };
  }

  try {
    const res = await fetch('/api/sync', {
      method: 'GET',
      headers: {
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { ok: false, error: errData?.error || `Sunucu hatası (${res.status})` };
    }

    const data = await res.json();
    if (!data.ok) {
      return { ok: false, error: data.error || 'Veri çekilemedi.' };
    }

    if (data.exists && data.state) {
      const clean = normalizeState(data.state);
      return {
        ok: true,
        exists: true,
        state: clean,
        updatedAt: data.updatedAt,
      };
    }

    return {
      ok: true,
      exists: false,
      state: null,
      updatedAt: null,
    };
  } catch (e: any) {
    return { ok: false, error: `Ağ hatası: ${e?.message || e}` };
  }
}

const MAX_CLOUD_PAYLOAD_BYTES = 3_200_000; // Vercel 4.5MB serverless gövde sınırının altında kal

/**
 * Buluta gönderilecek state'i Vercel 4.5MB limitinin altında tutar.
 * KESİN KURAL (G18 & AGENTS.md §0): Onaylı ('published') planlar, currentPlan,
 * öğretmenler, alanlar ve okul bilgisi ASLA silinmez; yalnızca eski taslak
 * denemeler (draft) ve eski bildirim/denetim kayıtları budanır.
 */
function compactStateForCloud(state: AppState): AppState {
  const buildBody = (s: AppState) =>
    JSON.stringify({
      state: s,
      updatedAt: '',
      force: false,
      deletedPlanIds: [],
      acknowledgeDataLoss: false,
    });

  if (buildBody(state).length <= MAX_CLOUD_PAYLOAD_BYTES) return state;

  let next: AppState = {
    ...state,
    notifications: (state.notifications || []).slice(0, 30),
    auditLogs: (state.auditLogs || []).slice(0, 60),
  };
  if (buildBody(next).length <= MAX_CLOUD_PAYLOAD_BYTES) return next;

  const currentId = state.currentPlan?.id;
  const saved = [...(state.savedPlans || [])];
  // Taslakları (published olmayan ve currentPlan olmayanları) createdAt'e göre sıralayıp
  // en eski olanları buda; en güncel 3 taslağı yine de koru.
  const draftIndices: number[] = [];
  saved.forEach((p, idx) => {
    if (p.status !== 'published' && p.id !== currentId) {
      draftIndices.push(idx);
    }
  });
  draftIndices.sort((ia, ib) => {
    const ta = String(saved[ia]?.createdAt || saved[ia]?.startDate || '');
    const tb = String(saved[ib]?.createdAt || saved[ib]?.startDate || '');
    return tb.localeCompare(ta);
  });
  // İlk 3 taslak en yenilerdir; 3'ten sonrasını sondan (index büyükten küçüğe) sil.
  const toDrop = draftIndices.slice(3).sort((a, b) => b - a);
  for (const idx of toDrop) {
    saved.splice(idx, 1);
    next = { ...next, savedPlans: saved };
    if (buildBody(next).length <= MAX_CLOUD_PAYLOAD_BYTES) return next;
  }

  return next;
}

/** Yerel veriyi sunucudaki merkezi depoya gönderir. */
export async function pushCloudState(state: AppState, force = false): Promise<CloudSyncResult> {
  if (typeof window !== 'undefined' && !navigator.onLine) {
    currentStatus = 'offline';
    notifyListeners();
    return { ok: false, error: 'Çevrimdışı: Değişiklikler yerelde saklandı.' };
  }

  // Kural 0 kontrolü: Boş kadroyu sunucuya gönderme
  if (!state.teachers || state.teachers.length === 0) {
    return { ok: false, error: 'Kural 0: Boş kadro buluta gönderilemez.' };
  }

  currentStatus = 'syncing';
  notifyListeners();

  // ZAMAN DAMGASI: Yalnızca bu cihazın GERÇEKTEN gördüğü en son eşitleme kullanılır.
  // Damga yoksa EPÖK (1970) gönderilir → sunucu "benden yenisi yok" diyemez → 409
  // çakışma döner ve cihaz buluttan çeker. ESKİ yanlış davranış: damga yokken
  // `new Date()` göndermekti → bayat cihaz HER ZAMAN "en yeni" sayılıp sunucuyu
  // (onaylı çizelge dahil) ezebiliyordu. 09/2026 veri kaybının kök nedenlerinden biri.
  const stampMs = getLocalSyncStamp();
  const legacyMs = state.lastCloudSyncAt ? new Date(state.lastCloudSyncAt).getTime() : 0;
  const clientMs = stampMs > 0 ? stampMs : Number.isFinite(legacyMs) && legacyMs > 0 ? legacyMs : 0;
  const clientUpdatedAt = new Date(clientMs).toISOString();

  // Kullanıcının bu cihazda AÇIKÇA sildiği çizelge kimlikleri (G18 bekçisine kanıt).
  const deletedPlanIds = peekDeletedPlanIds();
  const acknowledgeDataLoss = oneShotAcknowledgeDataLoss;

  try {
    const payloadState = compactStateForCloud(state);
    const res = await fetch('/api/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        state: payloadState,
        updatedAt: clientUpdatedAt,
        force,
        deletedPlanIds,
        acknowledgeDataLoss,
      }),
    });

    const data = await res.json().catch(() => ({}));

    if (res.status === 409) {
      currentStatus = 'error';
      lastSyncError =
        data?.error ||
        (data?.planLoss
          ? 'Sunucudaki onaylı çizelge korunadı; lütfen "Buluttan Getir" ile en güncel veriyi alın.'
          : 'Sunucuda daha yeni bir güncelleme var.');
      notifyListeners();
      // Bayat cihazın verisi reddedildi → uygulamanın buluttan taze veriyi çekmesini sağla.
      if (conflictHandler) {
        try {
          conflictHandler();
        } catch {
          /* yoksay */
        }
      }
      return {
        ok: false,
        conflict: true,
        planLoss: !!data?.planLoss,
        sinifSubeWipe: !!data?.sinifSubeWipe,
        error: lastSyncError,
      };
    }

    if (!res.ok || !data.ok) {
      currentStatus = 'error';
      lastSyncError = data?.error || `Kayıt başarısız (${res.status})`;
      notifyListeners();
      return { ok: false, error: lastSyncError };
    }

    currentStatus = 'synced';
    lastSyncTime = new Date().toISOString();
    lastSyncError = null;
    notifyListeners();
    // Yazma başarılı: silme kanıtları ve tek seferlik onay tüketildi; damga SUNUCUNUN
    // yazdığı değerle kurulur (epoch gönderildiyse sunucu kayıt zamanını kullanmış olabilir).
    if (acknowledgeDataLoss) oneShotAcknowledgeDataLoss = false;
    clearDeletedPlanIds(deletedPlanIds);
    setLocalSyncStamp(data.updatedAt || clientUpdatedAt);

    return {
      ok: true,
      updatedAt: data.updatedAt,
    };
  } catch (e: any) {
    currentStatus = 'error';
    lastSyncError = `Ağ hatası: ${e?.message || e}`;
    notifyListeners();
    return { ok: false, error: lastSyncError };
  }
}

let syncTimeout: any = null;

/**
 * İki durumun içerik bakımından AYNI olup olmadığını denetlemek için hafif bir imza üretir.
 * Yalnızca kullanıcının verdiği (kutsal) veriler karşılaştırmaya girer: okul adı, nöbet
 * alanları (kimlik/ad/aktiflik), öğretmenler (kimlik/ad/sınıf-şube/aktiflik/e-posta/telefon).
 * Sayaçlar, çizelgeler, bildirimler ve geçmiş DIŞARIDADIR — imza asla veri kopyası değildir,
 * yalnızca senkron kararında ("zaman damgası yokken fark var mı?") kullanılır.
 */
export function stateSignature(s: AppState): string {
  const schoolName = s.school?.okulAdi || '';
  const areas = (s.areas || [])
    .map((a: any) => `${a.id}|${a.name}|${a.active ? '1' : '0'}`)
    .sort()
    .join(';');
  const teachers = (s.teachers || [])
    .map((t: any) =>
      `${t.id}|${t.name}|${t.sinifSube || ''}|${t.active ? '1' : '0'}|${t.email || ''}|${t.phone || ''}`
    )
    .sort()
    .join(';');
  return `${schoolName}::${areas}::${teachers}`;
}

/**
 * Otomatik senkronizasyonu tetikler (Debounce ile).
 * Kullanıcı yazı yazarken her tuş vuruşunda istek atmaz; yazmayı bıraktıktan 1.5 sn sonra gönderir.
 */
export function scheduleCloudSync(state: AppState, delayMs = 1500): void {
  if (syncTimeout) {
    clearTimeout(syncTimeout);
  }

  syncTimeout = setTimeout(() => {
    pushCloudState(state).catch((err) => {
      console.warn('Cloud sync auto-push failed:', err);
    });
  }, delayMs);
}
