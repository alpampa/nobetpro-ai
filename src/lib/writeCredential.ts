/**
 * YAZMA KİMLİĞİ (tarayıcı)
 * ========================
 * Okul verisini DEĞİŞTİREN uçlar (`POST /api/sync`, `POST /api/plan`, idare işlemleri)
 * sunucuda kimlik ister:
 *   - Google/Firebase ID belirteci  → `Authorization: Bearer <belirteç>`
 *   - İdare Onay Kodu              → `x-nobet-idcode: <kod>`
 *
 * Belirteç/kod **yalnızca sekme oturumu** boyunca `sessionStorage`'da tutulur; uygulama
 * verisinden (AppState) ayrıdır, sıfırlama/yedek geri yükleme bu bilgiye dokunmaz.
 * Google belirtecinin süresi dolarsa sunucu 401/403 döner; bu modül Firebase oturumundan
 * taze belirteç alıp isteği BİR KEZ tekrarlar (yönetici yeniden giriş yapmak zorunda kalmaz).
 */

const KEY = 'nobetpro_ai_admin_write_cred_v1';

export type WriteCredential = { t: 'google' | 'code'; v: string };

export function saveWriteCredential(cred: WriteCredential | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!cred?.v) {
      window.sessionStorage.removeItem(KEY);
      return;
    }
    window.sessionStorage.setItem(KEY, JSON.stringify({ t: cred.t, v: cred.v }));
  } catch {
    /* depo kapalı — yazma denemesi kimliksiz gider, sunucu reddeder */
  }
}

export function readWriteCredential(): WriteCredential | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WriteCredential>;
    const t = parsed?.t === 'code' ? 'code' : parsed?.t === 'google' ? 'google' : null;
    const v = typeof parsed?.v === 'string' ? parsed.v : '';
    if (!t || !v) return null;
    return { t, v };
  } catch {
    return null;
  }
}

export function clearWriteCredential(): void {
  saveWriteCredential(null);
}

/** Kimlik başlıkları (kimlik yoksa boş nesne). */
export function writeAuthHeaders(base: Record<string, string> = {}): Record<string, string> {
  const cred = readWriteCredential();
  if (!cred) return { ...base };
  if (cred.t === 'google') return { ...base, Authorization: `Bearer ${cred.v}` };
  return { ...base, 'x-nobet-idcode': cred.v };
}

/**
 * Yazma isteği: kimlik başlıklarını ekler; Google belirteci süresi dolmuşsa
 * (401/403) Firebase oturumundan taze belirteç alıp BİR kez tekrar dener.
 */
export async function writeAuthFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const base = (init.headers as Record<string, string> | undefined) || {};
  let res = await fetch(input, { ...init, headers: writeAuthHeaders(base) });

  if (res.status !== 401 && res.status !== 403) return res;

  const cred = readWriteCredential();
  if (cred?.t !== 'google') return res;

  const fresh = await refreshGoogleToken();
  if (!fresh || fresh === cred.v) return res;

  saveWriteCredential({ t: 'google', v: fresh });
  res = await fetch(input, { ...init, headers: writeAuthHeaders(base) });
  return res;
}

/** Firebase oturumundan taze ID belirteci (oturum yoksa null). */
async function refreshGoogleToken(): Promise<string | null> {
  try {
    const mod = await import('../services/firebaseAuth');
    return await mod.refreshFirebaseIdToken();
  } catch {
    return null;
  }
}
