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

  const clientUpdatedAt =
    getLocalSyncStamp() > 0
      ? new Date(getLocalSyncStamp()).toISOString()
      : state.lastCloudSyncAt || new Date().toISOString();

  try {
    const res = await fetch('/api/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        state,
        updatedAt: clientUpdatedAt,
        force,
      }),
    });

    const data = await res.json().catch(() => ({}));

    if (res.status === 409) {
      currentStatus = 'error';
      lastSyncError = 'Sunucuda daha yeni bir güncelleme var.';
      notifyListeners();
      return { ok: false, conflict: true, error: lastSyncError };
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
    setLocalSyncStamp(clientUpdatedAt);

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
