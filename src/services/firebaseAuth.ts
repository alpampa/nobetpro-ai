/**
 * GOOGLE İLE GİRİŞ — Firebase üzerinden (tarayıcı)
 * ================================================
 * Neden Firebase: Google, OAuth istemcisini **kendisi oluşturur**; okulun istemci kimliği
 * oluşturup kopyalaması gerekmez. Kimlik doğrulamayı yine Google yapar; dönen **Firebase ID
 * belirteci** sunucuda imza düzeyinde doğrulanır (`/api/auth`).
 *
 * PAKET BOYUTU: `firebase` kütüphanesi tembel (dynamic import) yüklenir; giriş ekranı
 * açılmadan indirilmez, ana paket büyümez.
 */

import { DEFAULT_FIREBASE_CONFIG, getFirebaseConfig, type FirebaseWebConfig } from '../lib/adminAuth';

export interface FirebaseSignInResult {
  ok: boolean;
  /** Sunucuya gönderilecek Firebase ID belirteci. */
  idToken?: string;
  error?: string;
  /** Kullanıcı popup'ı kapattı — hata göstermeye gerek yok. */
  cancelled?: boolean;
}

type FirebaseAuthModule = typeof import('firebase/auth');
type FirebaseAppModule = typeof import('firebase/app');

let cachedAuth: unknown = null;

/** Firebase uygulamasını (tek sefer) oluşturur ve Auth örneğini döndürür. */
async function getFirebaseAuth(config: FirebaseWebConfig) {
  const appMod: FirebaseAppModule = await import('firebase/app');
  const authMod: FirebaseAuthModule = await import('firebase/auth');

  const storageKey = `nobetpro-ai-${config.projectId}`;
  const existing = appMod.getApps().find((a) => a.name === storageKey);
  const app = existing || appMod.initializeApp(config, storageKey);
  if (!cachedAuth) cachedAuth = authMod.getAuth(app);
  return { auth: cachedAuth as ReturnType<FirebaseAuthModule['getAuth']>, authMod };
}

/** Firebase hata kodunu Türkçe ve anlaşılır bir mesaja çevirir. */
function describeError(code: string, fallback: string): string {
  switch (code) {
    case 'auth/popup-blocked':
      return 'Tarayıcı giriş penceresini engelledi. Lütfen açılır pencerelere izin verip tekrar deneyin.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Giriş penceresi kapatıldı.';
    case 'auth/unauthorized-domain':
      return 'Bu alan adı Firebase yetkili alanlar listesinde değil. Yöneticiye bildirin.';
    case 'auth/operation-not-allowed':
      return 'Google ile giriş henüz etkinleştirilmemiş. Yöneticiye bildirin.';
    case 'auth/network-request-failed':
      return 'Ağ hatası: Google servisine ulaşılamadı. İnternet bağlantınızı kontrol edin.';
    case 'auth/internal-error':
      return 'Google girişinde beklenmeyen bir hata oluştu. Tekrar deneyin.';
    default:
      return fallback;
  }
}

/**
 * Google ile giriş yapar (önce açılır pencere, engellenirse yönlendirme).
 * Başarılıysa sunucuya gönderilecek ID belirtecini döndürür.
 */
export async function signInWithGooglePopup(): Promise<FirebaseSignInResult> {
  const config = getFirebaseConfig() || DEFAULT_FIREBASE_CONFIG;
  try {
    const { auth, authMod } = await getFirebaseAuth(config);
    const provider = new authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    try {
      const result = await authMod.signInWithPopup(auth, provider);
      const idToken = await result.user.getIdToken();
      return { ok: true, idToken };
    } catch (popupError) {
      const code = (popupError as { code?: string })?.code || '';
      // Popup engellendiyse yönlendirme akışına düş (özellikle mobil Safari).
      if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
        await authMod.signInWithRedirect(auth, provider);
        return { ok: false, error: 'Giriş için Google sayfasına yönlendiriliyorsunuz…' };
      }
      const cancelled = code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request';
      return { ok: false, cancelled, error: describeError(code, (popupError as Error)?.message || 'Giriş yapılamadı.') };
    }
  } catch (e) {
    return { ok: false, error: `Google girişi başlatılamadı: ${(e as Error)?.message || e}` };
  }
}

/**
 * Sayfa yönlendirmeden döndüyse sonucu okur (popup engellenen tarayıcılar için).
 * Dönüş: ID belirteci ya da null.
 */
export async function readGoogleRedirectResult(): Promise<FirebaseSignInResult | null> {
  const config = getFirebaseConfig() || DEFAULT_FIREBASE_CONFIG;
  try {
    const { auth, authMod } = await getFirebaseAuth(config);
    const result = await authMod.getRedirectResult(auth);
    if (!result?.user) return null;
    const idToken = await result.user.getIdToken();
    return { ok: true, idToken };
  } catch (e) {
    const code = (e as { code?: string })?.code || '';
    return { ok: false, error: describeError(code, (e as Error)?.message || 'Giriş tamamlanamadı.') };
  }
}

/**
 * Firebase oturumundan TAZE ID belirteci alır (yazma uçları için).
 * Tarayıcıda oturum yoksa `null` döner.
 */
export async function refreshFirebaseIdToken(): Promise<string | null> {
  const config = getFirebaseConfig() || DEFAULT_FIREBASE_CONFIG;
  try {
    const { auth } = await getFirebaseAuth(config);
    const user = auth.currentUser;
    if (!user) return null;
    const token = await user.getIdToken(true);
    return token || null;
  } catch {
    return null;
  }
}

/** Oturumu kapatır (Firebase tarafı). */
export async function signOutFromGoogle(): Promise<void> {
  try {
    const { auth, authMod } = await getFirebaseAuth(getFirebaseConfig() || DEFAULT_FIREBASE_CONFIG);
    await authMod.signOut(auth);
  } catch {
    /* yoksay */
  }
}
