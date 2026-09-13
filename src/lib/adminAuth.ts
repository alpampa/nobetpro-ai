/**
 * YÖNETİCİ GİRİŞİ (Google hesabı) — saf mantık
 * ===========================================
 * KESİN KURAL: Yönetici paneli (`https://nobetpro-ai.vercel.app`) Google hesabı ile açılır;
 * girişten sonra karşılama ekranında **hangi idareci olduğu** sorulur ve seçilen kimlik
 * oturum boyunca üstte görünür.
 *
 * KORUMA (Bölüm 0): Bu modül kullanıcı verisine (öğretmen / alan / okul / takvim / çizelge)
 * **dokunmaz**. Oturum bilgisi uygulama durumundan (AppState) AYRI bir tarayıcı anahtarında
 * tutulur; "sıfırla" işlemleri ve yedek geri yükleme bu bilgiyi etkilemez.
 *
 * ÖĞRETMEN BAĞLANTISI MUAF: Paylaşılan çizelge linkleri (`/p/{planId}`, `#cizelge=...`) ve
 * takas onay linki (`#talep=...`) **giriş istemez** — öğretmen her cihazdan açabilmelidir (G12).
 */

import type { SchoolProfile, Teacher } from '../types';

const SESSION_KEY = 'nobetpro_ai_admin_session_v1';
const CLIENT_ID_KEY = 'nobetpro_ai_google_client_id_v1';
const FIREBASE_KEY = 'nobetpro_ai_firebase_config_v1';

/**
 * FIREBASE KİMLİK YAPILANDIRMASI
 * ------------------------------
 * Google ile giriş, okulun kendi Firebase projesi üzerinden yapılır. Bu değerler
 * **gizli değildir** (tarayıcıya açıkça gömülür); yalnızca projeyi tanımlar.
 *
 * Neden Firebase: Bu yolla Google, OAuth istemcisini **kendisi oluşturur** — okulun
 * istemci kimliği oluşturup kopyalaması gerekmez. Kimlik doğrulaması yine Google
 * tarafından yapılır ve sunucuda imza düzeyinde doğrulanır.
 */
export interface FirebaseWebConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
}

export const DEFAULT_FIREBASE_CONFIG: FirebaseWebConfig = {
  projectId: 'okulnobetci',
  appId: '1:574952328890:web:fd0b00deeb3f8077bafc83',
  apiKey: 'AIzaSyABc6CpHkMEItD1i6AasyN7cnNKaK4vHN0',
  authDomain: 'okulnobetci.firebaseapp.com',
};

/** Sunucunun da bildiği Firebase proje kimliği (belirteç doğrulaması için). */
export const FIREBASE_PROJECT_ID = DEFAULT_FIREBASE_CONFIG.projectId;

/** Firebase yapılandırması (tarayıcıda kayıtlı değer varsa o, yoksa gömülü varsayılan). */
export function getFirebaseConfig(): FirebaseWebConfig {
  if (typeof window === 'undefined') return DEFAULT_FIREBASE_CONFIG;
  try {
    const raw = window.localStorage.getItem(FIREBASE_KEY);
    if (!raw) return DEFAULT_FIREBASE_CONFIG;
    const parsed = JSON.parse(raw) as Partial<FirebaseWebConfig>;
    if (!parsed?.projectId || !parsed?.apiKey || !parsed?.authDomain) return DEFAULT_FIREBASE_CONFIG;
    return { ...DEFAULT_FIREBASE_CONFIG, ...parsed } as FirebaseWebConfig;
  } catch {
    return DEFAULT_FIREBASE_CONFIG;
  }
}

export function setFirebaseConfig(config: Partial<FirebaseWebConfig> | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!config) window.localStorage.removeItem(FIREBASE_KEY);
    else window.localStorage.setItem(FIREBASE_KEY, JSON.stringify(config));
  } catch {
    /* yoksay */
  }
}

/** Giriş ekranlarında kullanılan başlık. */
export const ADMIN_SESSION_TITLE = 'Okul Yönetim Paneli — Güvenli Giriş';

/**
 * Google Cloud Console kolaylık bağlantıları.
 * İstemci kimliği (Client ID) YALNIZCA okulun kendi Google hesabından oluşturulabilir;
 * bu bağlantılar doğru projeyi seçili açarak kurulumu tek tıklık hâle getirir.
 */
export const GOOGLE_PROJECT_ID = 'nobetasistan';
export const GOOGLE_OAUTH_SETUP_URL = `https://console.cloud.google.com/apis/credentials/oauthclient?project=${GOOGLE_PROJECT_ID}`;
export const GOOGLE_CONSENT_URL = `https://console.cloud.google.com/apis/credentials/consent?project=${GOOGLE_PROJECT_ID}`;
/** İstemcide yetkili kaynak (origin) olarak yazılması gereken adres. */
export const GOOGLE_SITE_ORIGIN = 'https://nobetpro-ai.vercel.app';

/** Google ID belirtecinin kabul edilen kaynakları. */
export const GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];

export interface AdminOption {
  /** 'principal' | 'vp:<teacherId>' */
  key: string;
  name: string;
  title: string;
  kind: 'principal' | 'vice_principal';
  teacherId?: string;
}

export interface GoogleIdentity {
  email: string;
  name: string;
  picture?: string;
}

export interface AdminSession {
  v: 1;
  /** Google ile mi, idare onay koduyla mı girildi? */
  via: 'google' | 'code';
  google?: GoogleIdentity;
  adminKey: string;
  adminName: string;
  adminTitle: string;
  signedInAt: string;
}

/** Ad karşılaştırması: Türkçe büyük/küçük harf ve fazla boşluk farkını yok sayar. */
function normalizeName(value: string): string {
  return (value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLocaleLowerCase('tr-TR');
}

/**
 * Karşılama ekranında sorulacak idareci listesi.
 *
 * Kaynak: okul müdürü (`school.mudurAdi`) + **Müdür Yardımcısı rolündeki** öğretmenler.
 * Pasif işaretli müdür yardımcıları da listede kalır; aksi hâlde kişi kendini seçemez ve
 * panele giremez. Aynı isim iki kez gösterilmez.
 */
export function adminOptions(school: SchoolProfile, teachers: Teacher[]): AdminOption[] {
  const options: AdminOption[] = [];
  const seen = new Set<string>();

  const push = (option: AdminOption) => {
    const key = normalizeName(option.name);
    if (!key || seen.has(key)) return;
    seen.add(key);
    options.push(option);
  };

  push({
    key: 'principal',
    name: (school?.mudurAdi || '').trim() || 'Okul Müdürü',
    title: (school?.mudurUnvan || '').trim() || 'Okul Müdürü',
    kind: 'principal',
  });

  teachers
    .filter((t) => t.role === 'Müdür Yardımcısı')
    .forEach((t) =>
      push({
        key: `vp:${t.id}`,
        name: (t.name || '').trim(),
        title: 'Müdür Yardımcısı',
        kind: 'vice_principal',
        teacherId: t.id,
      })
    );

  // Okul profilindeki müdür yardımcısı alanı kadroda yoksa (eski kayıtlar) listeye eklenir.
  push({
    key: 'vp:profile',
    name: (school?.mudurYrdAdi || '').trim(),
    title: (school?.mudurYrdUnvan || '').trim() || 'Müdür Yardımcısı',
    kind: 'vice_principal',
  });

  return options;
}

/** Base64url → UTF-8 metin (imza doğrulaması sunucuda yapılır; burada yalnızca okuma). */
function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder('utf-8').decode(bytes);
}

export interface DecodeResult {
  ok: boolean;
  identity?: GoogleIdentity;
  error?: string;
}

/**
 * Google ID belirtecini (JWT) çözer ve TEMEL alanları doğrular.
 *
 * NOT: İmza doğrulaması burada YAPILMAZ; asıl doğrulama sunucuda (`/api/auth`) Google'ın
 * açık anahtarlarıyla (JWKS) yapılır. Bu fonksiyon yalnızca sunucuya ulaşılamadığında
 * kullanılan güvenli bir ön kontroldür (aud / iss / süre / e-posta doğrulanmış mı).
 */
export function decodeGoogleCredential(
  credential: string,
  clientId: string,
  now: number = Date.now()
): DecodeResult {
  const parts = String(credential || '').split('.');
  if (parts.length !== 3) return { ok: false, error: 'Geçersiz kimlik belirteci.' };

  let header: { alg?: string };
  let payload: {
    aud?: string | string[];
    iss?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };
  try {
    header = JSON.parse(decodeBase64Url(parts[0]));
    payload = JSON.parse(decodeBase64Url(parts[1]));
  } catch {
    return { ok: false, error: 'Kimlik belirteci okunamadı.' };
  }

  if (header?.alg !== 'RS256') return { ok: false, error: 'Beklenmeyen imza algoritması.' };
  if (!GOOGLE_ISSUERS.includes(String(payload?.iss || ''))) {
    return { ok: false, error: 'Belirteç Google kaynaklı değil.' };
  }

  const seconds = Math.floor(now / 1000);
  if (!payload?.exp || payload.exp < seconds) {
    return { ok: false, error: 'Google oturumunuzun süresi dolmuş. Tekrar giriş yapın.' };
  }
  if (payload.iat && payload.iat > seconds + 300) {
    return { ok: false, error: 'Belirteç zamanı geçersiz.' };
  }

  const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (clientId && !audience.includes(clientId)) {
    return { ok: false, error: 'Bu giriş bu uygulama için düzenlenmemiş.' };
  }

  if (payload.email_verified !== true) {
    return { ok: false, error: 'Google hesabınızın e-posta adresi doğrulanmamış.' };
  }

  // DİKKAT: E-posta adresleri ASCII'dir ve **Türkçe yerel ayarı ile** küçük harfe
  // çevrilmemelidir (`I` → `ı` olur ve adres bozulur). Bu yüzden düz `toLowerCase()`.
  const email = String(payload.email || '').trim().toLowerCase();
  if (!email) return { ok: false, error: 'Belirteçte e-posta adresi bulunamadı.' };

  return {
    ok: true,
    identity: {
      email,
      name: String(payload.name || '').trim() || email,
      picture: payload.picture ? String(payload.picture) : undefined,
    },
  };
}

/**
 * Firebase ID belirtecini (JWT) çözer ve TEMEL alanları doğrular.
 *
 * Firebase belirteçleri Google tarafından imzalanır ve şu ayırt edici alanlara sahiptir:
 * `iss = https://securetoken.google.com/{projectId}`, `aud = {projectId}` ve
 * `firebase.sign_in_provider` (ör. `google.com`). İmza doğrulaması sunucuda yapılır;
 * burası yalnızca istemci tarafı ön kontroldür.
 */
export function decodeFirebaseIdToken(
  idToken: string,
  projectId: string,
  now: number = Date.now()
): DecodeResult {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) return { ok: false, error: 'Geçersiz kimlik belirteci.' };

  let header: { alg?: string };
  let payload: {
    aud?: string | string[];
    iss?: string;
    exp?: number;
    iat?: number;
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
    firebase?: { sign_in_provider?: string };
  };
  try {
    header = JSON.parse(decodeBase64Url(parts[0]));
    payload = JSON.parse(decodeBase64Url(parts[1]));
  } catch {
    return { ok: false, error: 'Kimlik belirteci okunamadı.' };
  }

  if (header?.alg !== 'RS256') return { ok: false, error: 'Beklenmeyen imza algoritması.' };
  if (String(payload?.iss || '') !== `https://securetoken.google.com/${projectId}`) {
    return { ok: false, error: 'Belirteç beklenen Firebase projesinden değil.' };
  }

  const seconds = Math.floor(now / 1000);
  if (!payload?.exp || payload.exp < seconds) {
    return { ok: false, error: 'Oturumunuzun süresi dolmuş. Tekrar giriş yapın.' };
  }
  if (payload.iat && payload.iat > seconds + 300) {
    return { ok: false, error: 'Belirteç zamanı geçersiz.' };
  }

  const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audience.includes(projectId)) {
    return { ok: false, error: 'Bu giriş bu uygulama için düzenlenmemiş.' };
  }

  if (!payload.sub) return { ok: false, error: 'Belirteçte kullanıcı kimliği yok.' };

  // Yalnızca Google ile giriş kabul edilir (başka bir yöntemle üretilen belirteç değil).
  const provider = payload.firebase?.sign_in_provider;
  if (provider && provider !== 'google.com') {
    return { ok: false, error: 'Giriş yalnızca Google hesabı ile yapılabilir.' };
  }

  const email = String(payload.email || '').trim().toLowerCase();
  if (!email) return { ok: false, error: 'Belirteçte e-posta adresi bulunamadı.' };
  if (payload.email_verified === false) {
    return { ok: false, error: 'Google hesabınızın e-posta adresi doğrulanmamış.' };
  }

  return {
    ok: true,
    identity: {
      email,
      name: String(payload.name || '').trim() || email,
      picture: payload.picture ? String(payload.picture) : undefined,
    },
  };
}

/** Kayıtlı yönetici oturumu (yoksa null). */
export function readAdminSession(): AdminSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AdminSession;
    if (!parsed || parsed.v !== 1 || !parsed.adminKey || !parsed.adminName) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeAdminSession(session: AdminSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    /* depo dolu/engelli — giriş yine de devam eder (kalıcı olmaz) */
  }
}

export function clearAdminSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    /* yoksay */
  }
}

/**
 * Google istemci kimliği (Client ID).
 * Sırası: derleme zamanı ortam değişkeni → tarayıcıda kayıtlı değer (Ayarlar).
 * Client ID **gizli değildir** (tarayıcıya açıkça gömülür); yalnızca istemci kimliğidir.
 */
export function getGoogleClientId(): string {
  const fromEnv =
    (typeof import.meta !== 'undefined' &&
      (import.meta as unknown as { env?: Record<string, string | undefined> }).env
        ?.VITE_GOOGLE_CLIENT_ID) ||
    '';
  const clean = String(fromEnv).trim();
  if (clean) return clean;
  if (typeof window === 'undefined') return '';
  try {
    return String(window.localStorage.getItem(CLIENT_ID_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function setGoogleClientId(clientId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const clean = String(clientId || '').trim();
    if (clean) window.localStorage.setItem(CLIENT_ID_KEY, clean);
    else window.localStorage.removeItem(CLIENT_ID_KEY);
  } catch {
    /* yoksay */
  }
}
