/**
 * YAZMA YETKİSİ (sunucu tarafı)
 * =============================
 * `/api/sync`, `/api/plan` ve idare işlemleri okulun verisini DEĞİŞTİRİR.
 *
 * DURUM: **ŞİFRESİZ MOD (varsayılan)** — kullanıcı isteğiyle giriş kapısı kaldırıldı,
 * panel doğrudan açılıyor. Bu modda yazma istekleri kimlik istemez (aşağıdaki G18/G19
 * bekçileri yine çalışır: yayınlanmış çizelge sessizce silinemez, sınıf/şube toplu
 * temizlenemez).
 *
 * İleride şifre istenirse: sunucu ortamına `NOBET_WRITE_AUTH` eklenir, KOD DEĞİŞMEZ:
 *   - `code`   → yalnızca İdare Onay Kodu (`x-nobet-idcode`)
 *   - `google` → yalnızca Google/Firebase ID belirteci (`Authorization: Bearer ...`)
 *   - `any`    → ikisinden biri
 *   - `off`    → kimlik istenmez (varsayılan)
 *
 * Kimlik kabul edildiğinde:
 *   - Google belirteci `/api/auth` ile aynı imza/süre/audience/yetkili-e-posta
 *     denetiminden geçer (`verifyServerIdentity`).
 *   - İdare Onay Kodu depoda açık durmaz; yalnızca tuzlu SHA-256 özeti karşılaştırılır.
 *
 * KAPSAM DIŞI (bilinçli): `POST /api/requests?action=create|peer` öğretmen cihazından
 * gelir; öğretmen girişi yoktur (G12). Bu iki işlem kimlik istemez.
 *
 * Bu dosya `_` ile başladığı için Vercel tarafından ayrı fonksiyon olarak yayınlanmaz.
 */

import { createHash } from 'node:crypto';
import { readRepoJson } from './_store.js';
import { verifyServerIdentity } from './auth.js';

const APPROVAL_PATH = 'config/approval.json';

/** 'off' | 'code' | 'google' | 'any' */
export function writeAuthMode() {
  const raw = String(process.env.NOBET_WRITE_AUTH || '').trim().toLowerCase();
  if (raw === 'code' || raw === 'google' || raw === 'any' || raw === 'off') return raw;
  return 'off';
}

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
  const mode = deps.mode || writeAuthMode();
  if (mode === 'off') return { ok: true, via: 'open' };

  const readApproval = deps.readApproval || (() => readRepoJson(APPROVAL_PATH));
  const verifyToken = deps.verifyToken || verifyServerIdentity;

  const { token, code } = writeCredentialFromRequest(req);
  const allowGoogle = mode === 'google' || mode === 'any';
  const allowCode = mode === 'code' || mode === 'any';

  if (token) {
    if (!allowGoogle) {
      return { ok: false, status: 403, authRequired: true, error: 'Bu işlem için İdare Onay Kodu gerekli.' };
    }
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
    if (!allowCode) {
      return { ok: false, status: 403, authRequired: true, error: 'Bu işlem için Google ile giriş gerekli.' };
    }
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
      mode === 'code'
        ? 'Bu işlem için İdare Onay Kodu gerekli (üst çubuk → Ayarlar → Onay Kodu).'
        : 'Bu işlem için yönetici girişi gerekli.',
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
