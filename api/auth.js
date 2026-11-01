/**
 * YÖNETİCİ GİRİŞİ — SUNUCU TARAFI DOĞRULAMA
 * ========================================
 * `POST /api/auth?action=verify` ile gelen Google ID belirteci (JWT) Google'ın açık
 * anahtarlarıyla (JWKS) **imza düzeyinde** doğrulanır. Böylece "ben Google ile girdim"
 * iddiası taklit edilemez; e-posta adresi gerçekten Google tarafından onaylanmış olur.
 *
 * Depo (`config/auth.json`) — PRIVATE depoda saklanır, kişisel veri içermez:
 *   { v, clientId, allowedEmails[], salt, codeHash, updatedAt }
 * - `clientId`  : herkese açık OAuth istemci kimliği (gizli değildir).
 * - `allowedEmails`: panele girebilecek Google hesapları. Boşsa kısıt uygulanmaz.
 * - `codeHash`  : yalnızca İdare Onay Kodu'nun tuzlu SHA-256 özeti (açık metin YOK).
 *
 * GÜVENLİK: Belirteç (GH_TOKEN) yalnızca sunucu ortamında durur. Depo PRIVATE kalmalıdır.
 */

import { createHash, createPublicKey, verify as verifySignature } from 'node:crypto';
import { readRepoJson, writeRepoJson, storeReady } from './_store.js';

const CONFIG_PATH = 'config/auth.json';
const APPROVAL_PATH = 'config/approval.json';
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
/**
 * Firebase ID belirteçleri, Google'ın "securetoken" sertifikalarıyla imzalanır.
 * Okulun kendi Firebase projesi kullanılır (istemci kimliği oluşturma zorunluluğu yoktur).
 */
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'okulnobetci';
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const MAX_EMAILS = 40;

let jwksCache = { fetchedAt: 0, keys: [] };
let certsCache = { fetchedAt: 0, map: {} };

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  try {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    return null;
  }
}

function cleanText(value, max) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function hashCode(code, salt) {
  return createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

function b64urlToBuffer(input) {
  const normalized = String(input || '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  return Buffer.from(normalized, 'base64');
}

/**
 * Belirtecin `iss` (kaynak) alanını okur.
 * DİKKAT: JWT gövdesi base64url ile kodludur; `iss` değeri belirteç metninde DÜZ olarak
 * geçmez. Bu yüzden tür ayrımı metin aramasıyla DEĞİL, alan çözülerek yapılır.
 */
function tokenIssuer(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return '';
  try {
    const payload = JSON.parse(b64urlToBuffer(parts[1]).toString('utf8'));
    return String(payload?.iss || '');
  } catch {
    return '';
  }
}

/** Google açık anahtarları (1 saat önbelleklenir). */
async function getGoogleKeys() {
  if (jwksCache.keys.length && Date.now() - jwksCache.fetchedAt < 3600_000) {
    return jwksCache.keys;
  }
  try {
    const res = await fetch(JWKS_URL);
    if (!res.ok) return jwksCache.keys;
    const body = await res.json();
    const keys = Array.isArray(body?.keys) ? body.keys : [];
    if (keys.length) jwksCache = { fetchedAt: Date.now(), keys };
    return jwksCache.keys;
  } catch {
    return jwksCache.keys;
  }
}

/**
 * Firebase ID belirtecini doğrular (Google "securetoken" sertifikalarıyla, RS256).
 * Beklenen alanlar: `iss = https://securetoken.google.com/{proje}`, `aud = {proje}`,
 * `sub` dolu, `firebase.sign_in_provider = google.com`.
 */
async function verifyFirebaseIdToken(idToken, projectId) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) return { ok: false, error: 'Geçersiz kimlik belirteci.' };
  const [headerPart, payloadPart, signaturePart] = parts;

  let header;
  let payload;
  try {
    header = JSON.parse(b64urlToBuffer(headerPart).toString('utf8'));
    payload = JSON.parse(b64urlToBuffer(payloadPart).toString('utf8'));
  } catch {
    return { ok: false, error: 'Kimlik belirteci okunamadı.' };
  }

  if (header?.alg !== 'RS256') return { ok: false, error: 'Beklenmeyen imza algoritması.' };
  if (String(payload?.iss || '') !== `https://securetoken.google.com/${projectId}`) {
    return { ok: false, error: 'Belirteç beklenen Firebase projesinden değil.' };
  }

  const pem = (await getFirebaseCerts())[header?.kid];
  if (!pem) return { ok: false, error: 'Firebase imza sertifikası bulunamadı.' };

  let signatureOk = false;
  try {
    await ensureWebCrypto();
    signatureOk = await verifyWithCrypto(
      pem,
      Buffer.from(`${headerPart}.${payloadPart}`, 'utf8'),
      b64urlToBuffer(signaturePart)
    );
  } catch {
    signatureOk = false;
  }
  if (!signatureOk) return { ok: false, error: 'Belirteç imzası doğrulanamadı.' };

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (!payload?.exp || payload.exp < nowSeconds) {
    return { ok: false, error: 'Oturumunuzun süresi dolmuş. Tekrar giriş yapın.' };
  }
  if (payload.iat && payload.iat > nowSeconds + 300) {
    return { ok: false, error: 'Belirteç zamanı geçersiz.' };
  }

  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(projectId)) {
    return { ok: false, error: 'Bu giriş bu uygulama için düzenlenmemiş.' };
  }
  if (!payload.sub) return { ok: false, error: 'Belirteçte kullanıcı kimliği yok.' };

  const provider = payload?.firebase?.sign_in_provider;
  if (provider && provider !== 'google.com') {
    return { ok: false, error: 'Giriş yalnızca Google hesabı ile yapılabilir.' };
  }

  const email = cleanText(payload.email, 200).toLowerCase();
  if (!email) return { ok: false, error: 'Belirteçte e-posta adresi bulunamadı.' };
  if (payload.email_verified === false) {
    return { ok: false, error: 'Google hesabınızın e-posta adresi doğrulanmamış.' };
  }

  return {
    ok: true,
    identity: {
      email,
      name: cleanText(payload.name, 120) || email,
      picture: typeof payload.picture === 'string' ? payload.picture : undefined,
    },
  };
}

/**
 * İmza doğrulama: önce Node `crypto`, olmazsa Web Crypto (Edge runtime uyumluluğu).
 * Sertifika PEM biçimindedir; Web Crypto PEM'i doğrudan kabul etmez, bu yüzden DER'e çevrilir.
 */
let webCryptoReady = null;

async function ensureWebCrypto() {
  if (webCryptoReady) return webCryptoReady;
  const subtle =
    typeof globalThis.crypto?.subtle !== 'undefined' ? globalThis.crypto.subtle : null;
  webCryptoReady = subtle ? { subtle } : null;
  return webCryptoReady;
}

async function verifyWithCrypto(pem, data, signature) {
  if (typeof verifySignature === 'function') {
    try {
      const key = createPublicKey(pem);
      return verifySignature('RSA-SHA256', data, key, signature);
    } catch {
      /* Web Crypto'ya düş */
    }
  }
  const wc = await ensureWebCrypto();
  if (!wc) return false;
  const der = pemToDer(pem);
  const key = await wc.subtle.importKey(
    'spki',
    der,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  return wc.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, data);
}

/** PEM gövdesini DER baytlarına çevirir. */
function pemToDer(pem) {
  const body = String(pem)
    .replace(/-----BEGIN CERTIFICATE-----/, '')
    .replace(/-----END CERTIFICATE-----/, '')
    .replace(/\s+/g, '');
  return Buffer.from(body, 'base64');
}

/** Firebase imza sertifikaları (1 saat önbelleklenir). */
async function getFirebaseCerts() {
  if (Object.keys(certsCache.map).length && Date.now() - certsCache.fetchedAt < 3600_000) {
    return certsCache.map;
  }
  try {
    const res = await fetch(FIREBASE_CERTS_URL);
    if (!res.ok) return certsCache.map;
    const body = await res.json();
    if (body && typeof body === 'object') {
      certsCache = { fetchedAt: Date.now(), map: body };
    }
    return certsCache.map;
  } catch {
    return certsCache.map;
  }
}

/**
 * Google ID belirtecini doğrular.
 * Dönen: { ok: true, identity } | { ok: false, error }
 */
async function verifyGoogleIdToken(token, clientId) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return { ok: false, error: 'Geçersiz kimlik belirteci.' };

  const [headerPart, payloadPart, signaturePart] = parts;

  let header;
  let payload;
  try {
    header = JSON.parse(b64urlToBuffer(headerPart).toString('utf8'));
    payload = JSON.parse(b64urlToBuffer(payloadPart).toString('utf8'));
  } catch {
    return { ok: false, error: 'Kimlik belirteci okunamadı.' };
  }

  if (header?.alg !== 'RS256') return { ok: false, error: 'Beklenmeyen imza algoritması.' };

  const keys = await getGoogleKeys();
  const jwk = keys.find((k) => k?.kid === header?.kid);
  if (!jwk) return { ok: false, error: 'Google imza anahtarı bulunamadı.' };

  let signatureOk = false;
  try {
    const key = createPublicKey({ key: jwk, format: 'jwk' });
    signatureOk = verifySignature(
      'RSA-SHA256',
      Buffer.from(`${headerPart}.${payloadPart}`, 'utf8'),
      key,
      b64urlToBuffer(signaturePart)
    );
  } catch {
    signatureOk = false;
  }
  if (!signatureOk) return { ok: false, error: 'Belirteç imzası doğrulanamadı.' };

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (!payload?.exp || payload.exp < nowSeconds) {
    return { ok: false, error: 'Google oturumunuzun süresi dolmuş. Tekrar giriş yapın.' };
  }
  if (payload.iat && payload.iat > nowSeconds + 300) {
    return { ok: false, error: 'Belirteç zamanı geçersiz.' };
  }
  if (!ISSUERS.includes(String(payload.iss || ''))) {
    return { ok: false, error: 'Belirteç Google kaynaklı değil.' };
  }

  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (clientId && !audiences.includes(clientId)) {
    return { ok: false, error: 'Bu giriş bu uygulama için düzenlenmemiş.' };
  }

  if (payload.email_verified !== true) {
    return { ok: false, error: 'Google hesabınızın e-posta adresi doğrulanmamış.' };
  }

  // DİKKAT: E-posta adresleri ASCII'dir; Türkçe yerel ayarı ile küçük harfe çevrilirse
  // `I` harfi `ı` olur ve adres bozulur. Bu yüzden düz `toLowerCase()` kullanılır.
  const email = cleanText(payload.email, 200).toLowerCase();
  if (!email) return { ok: false, error: 'Belirteçte e-posta adresi bulunamadı.' };

  return {
    ok: true,
    identity: {
      email,
      name: cleanText(payload.name, 120) || email,
      picture: typeof payload.picture === 'string' ? payload.picture : undefined,
    },
  };
}

/**
 * Bir kimlik belirtecini sunucuda doğrular ve yetki listesini uygular.
 * Hem `/api/auth?action=verify` hem de yazma uçları (`/api/sync`, `/api/plan`, ...) kullanır.
 * Dönen: { ok: true, identity } | { ok: false, error }
 */
export async function verifyServerIdentity(credential) {
  const cfg = await readRepoJson(CONFIG_PATH);
  const clientId = cleanText(cfg?.clientId, 200);

  // Belirteç hangi kaynaktan? Firebase (`securetoken`) mi, yoksa doğrudan Google mı?
  // Ayrim `iss` alanı okunarak yapılır — istemcinin `mode` ipucuna GÜVENİLMEZ.
  const issuer = tokenIssuer(credential);
  const isFirebase = issuer.startsWith('https://securetoken.google.com/');
  const projectId = cleanText(cfg?.firebaseProjectId, 80) || FIREBASE_PROJECT_ID;
  const result = isFirebase
    ? await verifyFirebaseIdToken(credential, projectId)
    : await verifyGoogleIdToken(credential, clientId);

  if (!result.ok) return result;

  const allowed = (Array.isArray(cfg?.allowedEmails) ? cfg.allowedEmails : [])
    .map((e) => cleanText(e, 200).toLowerCase())
    .filter(Boolean);
  if (allowed.length && !allowed.includes(result.identity.email)) {
    return {
      ok: false,
      error:
        'Bu Google hesabı okul yönetimi için yetkili değil. Yöneticiye bildirin; ' +
        'yetkili hesaplar Ayarlar → Google Girişi bölümünden tanımlanır.',
    };
  }
  return result;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const url = new URL(req.url || '/', 'https://nobetpro-ai.vercel.app');
  const action = cleanText(url.searchParams.get('action'), 20) || 'config';

  // Depo yapılandırılmamışsa (GH_TOKEN yok) istemci yerel doğrulamaya düşer.
  if (!storeReady()) {
    sendJson(res, 503, {
      ok: false,
      fallback: true,
      error: 'Sunucu deposu yapılandırılmamış (GH_TOKEN eksik).',
    });
    return;
  }

  if (req.method === 'GET') {
    if (action === 'config') {
      const cfg = await readRepoJson(CONFIG_PATH);
      const allowed = Array.isArray(cfg?.allowedEmails) ? cfg.allowedEmails : [];
      sendJson(res, 200, {
        ok: true,
        clientId: cleanText(cfg?.clientId, 200),
        allowedCount: allowed.length,
        configured: !!cleanText(cfg?.clientId, 200),
      });
      return;
    }
    sendJson(res, 400, { ok: false, error: 'Geçersiz işlem.' });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Yalnızca GET ve POST desteklenir.' });
    return;
  }

  const body = await readJsonBody(req);
  if (!body || typeof body !== 'object') {
    sendJson(res, 400, { ok: false, error: 'Geçersiz istek gövdesi.' });
    return;
  }

  // --- Google / Firebase ID belirtecini doğrula ---------------------------
  if (action === 'verify') {
    const credential = String(body.credential || '');
    const result = await verifyServerIdentity(credential);
    if (!result.ok) {
      sendJson(res, 403, { ok: false, error: result.error });
      return;
    }
    sendJson(res, 200, { ok: true, identity: result.identity });
    return;
  }

  // --- İdare onay kodunu doğrula (acil giriş yolu) -----------------------
  if (action === 'idcode') {
    const saved = await readRepoJson(APPROVAL_PATH);
    if (!saved?.hash || !saved?.salt) {
      sendJson(res, 400, { ok: false, error: 'İdare onay kodu henüz tanımlanmamış.' });
      return;
    }
    const code = cleanText(body.code, 32);
    if (!code || hashCode(code, saved.salt) !== saved.hash) {
      sendJson(res, 403, { ok: false, error: 'İdare onay kodu hatalı.' });
      return;
    }
    sendJson(res, 200, { ok: true });
    return;
  }

  // --- Yapılandırmayı kaydet (Client ID + yetkili hesaplar) --------------
  if (action === 'setup') {
    const clientId = cleanText(body.clientId, 200);
    if (!/^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
      sendJson(res, 400, {
        ok: false,
        error: 'Google istemci kimliği "...apps.googleusercontent.com" ile bitmelidir.',
      });
      return;
    }

    const existing = await readRepoJson(CONFIG_PATH);
    const approval = await readRepoJson(APPROVAL_PATH);
    const code = cleanText(body.code, 32);

    // Kilit kaynağı: daha önce kurulmuşsa auth kaydındaki özet, yoksa İdare Onay Kodu.
    const lock = existing?.codeHash
      ? { hash: existing.codeHash, salt: existing.salt }
      : approval?.hash
        ? { hash: approval.hash, salt: approval.salt }
        : null;

    if (lock) {
      if (!code || hashCode(code, lock.salt) !== lock.hash) {
        sendJson(res, 403, {
          ok: false,
          error: 'Kurulum/değişiklik için mevcut İdare Onay Kodu gerekli.',
        });
        return;
      }
    }

    const rawEmails = Array.isArray(body.allowedEmails) ? body.allowedEmails : [];
    const cleaned = Array.from(
      new Set(
        rawEmails
          .map((e) => cleanText(e, 200).toLowerCase())
          .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
      )
    ).slice(0, MAX_EMAILS);
    if (rawEmails.length && !cleaned.length) {
      sendJson(res, 400, { ok: false, error: 'Geçerli bir e-posta adresi girin.' });
      return;
    }

    // GÜVENLİK: Boş liste, paneli "herkese açık" yapmamalıdır. Yetki listesi yalnızca
    // AÇIKÇA temizlenmek istendiğinde boşaltılır; aksi hâlde (alan boş bırakıldıysa)
    // mevcut liste KORUNUR. Böylece yanlışlıkla tek tuşla panel açılmaz.
    const existingAllowed = (Array.isArray(existing?.allowedEmails) ? existing.allowedEmails : [])
      .map((e) => cleanText(e, 200).toLowerCase())
      .filter(Boolean);
    const allowedEmails =
      body.clearAllowedEmails === true
        ? []
        : cleaned.length
          ? cleaned
          : existingAllowed;

    const salt =
      existing?.salt ||
      createHash('sha256').update(`${Date.now()}-nobetpro`).digest('hex').slice(0, 16);
    const saved = await writeRepoJson(
      CONFIG_PATH,
      {
        v: 1,
        clientId,
        allowedEmails,
        salt,
        // Kurulum anındaki İdare Onay Kodu ile kilitlenir; böylece sonradan onay kodu
        // değişse bile bu bölümün anahtarı sabit kalır (kilit kaybı olmaz).
        codeHash: lock?.hash || '',
        updatedAt: new Date().toISOString(),
      },
      'config: update google sign-in'
    );
    sendJson(
      res,
      saved.ok ? 200 : 502,
      saved.ok
        ? { ok: true, allowedCount: allowedEmails.length, keptExisting: !cleaned.length && !body.clearAllowedEmails }
        : { ok: false, error: saved.error }
    );
    return;
  }

  sendJson(res, 400, { ok: false, error: 'Geçersiz işlem.' });
}
