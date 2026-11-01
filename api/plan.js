/**
 * PAYLAŞILAN ÇİZELGE API'Sİ
 * -------------------------
 * POST /api/plan  →  Çizelgeyi okulun deposuna yükler (öğretmen bağlantısı için).
 *                    Gövde: { id, okul, baslik, updatedAt, data }
 * GET  /api/plan?id={planId}  →  Kayıtlı çizelgeyi döndürür (her cihazdan erişilir).
 *
 * Bu uç sayesinde paylaşılan bağlantı KISA kalır (/p/{planId}) ve öğretmenin
 * telefonunda/tarayıcısında, çizelgeyi oluşturan cihazda kayıt olmasa bile açılır.
 */

import { readShare, writeShare, storeReady, validShareId } from './_store.js';
import { authorizeWrite } from './_writeAuth.js';

/** Vercel gövde sınırı ~4.5 MB; güvenli tavan. */
const MAX_DATA_CHARS = 3_500_000;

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

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.end(JSON.stringify(payload));
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-nobet-share, Authorization, x-nobet-idcode');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  const url = new URL(req.url, `https://${req.headers.host || 'nobetpro-ai.vercel.app'}`);

  if (req.method === 'GET') {
    const id = (url.searchParams.get('id') || '').trim();
    if (!validShareId(id)) {
      sendJson(res, 400, { ok: false, error: 'Geçersiz çizelge kimliği.' });
      return;
    }
    const record = await readShare(id);
    if (!record) {
      sendJson(res, 404, { ok: false, error: 'Çizelge bulunamadı.' });
      return;
    }
    sendJson(res, 200, {
      ok: true,
      id,
      okul: record.okul || '',
      baslik: record.baslik || '',
      updatedAt: record.updatedAt || '',
      data: record.data || '',
    });
    return;
  }

  if (req.method === 'POST') {
    // YAZMA YETKİSİ: paylaşılan çizelge verisini yalnızca giriş yapmış yönetici
    // yükleyebilir (Google ID belirteci veya İdare Onay Kodu).
    const verdict = await authorizeWrite(req);
    if (!verdict.ok) {
      sendJson(res, verdict.status || 401, {
        ok: false,
        authRequired: true,
        error: verdict.error,
      });
      return;
    }

    if (!storeReady()) {
      sendJson(res, 503, {
        ok: false,
        error: 'Paylaşım deposu yapılandırılmamış. Yöneticiye bildirin (GH_TOKEN eksik).',
      });
      return;
    }

    const body = await readJsonBody(req);
    if (!body || typeof body !== 'object') {
      sendJson(res, 400, { ok: false, error: 'Geçersiz istek gövdesi.' });
      return;
    }

    const id = String(body.id || '').trim();
    const data = String(body.data || '');
    const okul = String(body.okul || '').slice(0, 160);
    const baslik = String(body.baslik || '').slice(0, 160);
    const updatedAt = String(body.updatedAt || '').slice(0, 40);

    if (!validShareId(id)) {
      sendJson(res, 400, { ok: false, error: 'Geçersiz çizelge kimliği.' });
      return;
    }
    if (!data) {
      sendJson(res, 400, { ok: false, error: 'Çizelge verisi boş.' });
      return;
    }
    if (data.length > MAX_DATA_CHARS) {
      sendJson(res, 413, {
        ok: false,
        error:
          'Çizelge verisi çok büyük (imza görselleri). İmzayı küçültüp tekrar deneyin veya PDF olarak paylaşın.',
      });
      return;
    }

    const result = await writeShare(id, {
      v: 1,
      okul,
      baslik,
      updatedAt,
      savedAt: new Date().toISOString(),
      data,
    });

    if (!result.ok) {
      sendJson(res, 502, { ok: false, error: result.error });
      return;
    }
    sendJson(res, 200, { ok: true, id, okul, baslik, updatedAt });
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Yalnızca GET ve POST desteklenir.' });
}
