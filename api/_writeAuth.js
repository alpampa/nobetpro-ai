/**
 * YAZMA YETKİSİ (sunucu tarafı)
 * =============================
 * `/api/sync`, `/api/plan` ve idare işlemleri okulun verisini DEĞİŞTİRİR. Bu uçlar
 * kimlik sormadan açık kalırsa, adresi bilen biri yayınlanmış çizelgenin İÇERİĞİNİ
 * değiştirebilir (G18/G19 yalnızca SİLMEYİ engeller).
 *
 * Kabul edilen iki kimlik:
 *   1. `Authorization: Bearer <Google/Firebase ID belirteci>` — giriş yapan yönetici.
 *      İmza, süre, audience ve yetkili e-posta listesi `/api/auth` ile aynı şekilde
 *      denetlenir (`verifyServerIdentity`).
 *   2. `x-nobet-idcode: <İdare Onay Kodu>` — Google'a ulaşılamayan acil yol.
 *      Kod depoda açık durmaz; yalnızca tuzlu SHA-256 özeti karşılaştırılır.
 *
 * KAPSAM DIŞI (bilinçli): `POST /api/requests?action=create|peer` öğretmen cihazından
 * gelir; öğretmen girişi yoktur (G12). Bu iki işlem kimlik istemez ama talep sayısı
 * sınırlıdır ve yalnızca `swap-requests/` altına yazar — okul verisine dokunamaz.
 *
 * Bu dosya `_` ile başladığı için Vercel tarafından ayrı fonksiyon olarak yayınlanmaz.
 */

import { createHash } from 'node:crypto';
import { readRepoJson } from './_store.js';
import { verifyServerIdentity } from './auth.js';

const APPROVAL_PATH = 'config/approval.json';

function headerValue(req, name) {
  const headers = req?.headers || {};
  const wanted = String(name).toLowerCase();
  for (const key of Object.keys(headers)) {
    if (String(key).toLowerCase() === wanted) {
      const raw = headers[key];
      return Array.isArray(raw) ? String(raw[0] || '') : String(raw || '');
    }
  }
  return '';
}

function hashCode(code, salt) {
  return createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

/** İstekteki kimlik bilgisini okur (hiçbiri yoksa boş). */
export function writeCredentialFromRequest(req) {
  const auth = headerValue(req, 'authorization').trim();
  const bearer = /^Bearer\s+(.+)$/i.exec(auth);
  const token = bearer ? bearer[1].trim() : '';
  const code = headerValue(req, 'x-nobet-idcode').trim();
  return { token, code };
}

/**
 * Yazma isteğini yetkilendirir.
 * Dönen: { ok: true, via } | { ok: false, status, error, authRequired }
 *
 * `deps` yalnızca testler için enjekte edilir (ağ/sertifika gerektirmesin).
 */
export async function authorizeWrite(req, deps = {}) {
  const readApproval = deps.readApproval || (() => readRepoJson(APPROVAL_PATH));
  const verifyToken = deps.verifyToken || verifyServerIdentity;

  const { token, code } = writeCredentialFromRequest(req);

  if (token) {
    const result = await verifyToken(token);
    if (!result?.ok) {
      return {
        ok: false,
        status: 403,
        authRequired: true,
        error: result?.error || 'Yönetici kimliği doğrulanamadı.',
      };
    }
    return { ok: true, via: 'google', identity: result.identity };
  }

  if (code) {
    const approval = await readApproval();
    if (!approval?.hash || !approval?.salt) {
      return {
        ok: false,
        status: 428,
        authRequired: true,
        error:
          'İdare onay kodu tanımlı değil. Yönetici Ayarlar → Nöbet Takas Onayı bölümünden tanımlamalı.',
      };
    }
    if (hashCode(code, approval.salt) !== approval.hash) {
      return { ok: false, status: 403, authRequired: true, error: 'İdare onay kodu hatalı.' };
    }
    return { ok: true, via: 'code' };
  }

  return {
    ok: false,
    status: 401,
    authRequired: true,
    error:
      'Bu işlem için yönetici oturumu gerekli. Panele Google hesabıyla (veya İdare Onay Kodu ile) giriş yapın.',
  };
}

/** Yetkisiz yazmayı reddederken kullanılan ortak yanıt. */
export function sendWriteAuthError(sendJson, res, verdict) {
  sendJson(res, verdict.status || 401, {
    ok: false,
    authRequired: true,
    error: verdict.error,
  });
}
