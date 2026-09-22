/**
 * OKUL VERİLERİ MERKEZİ SENKRONİZASYON API'Sİ
 * --------------------------------------------
 * GET  /api/sync  →  Okulun private GitHub deposundaki güncel okul verilerini (öğretmenler,
 *                    alanlar, okul bilgisi, çizelgeler, ayarlar) getirir.
 * POST /api/sync  →  Herhangi bir tarayıcıda veya telefonda yapılan değişiklikleri (öğretmen,
 *                    posta/telefon, alan, kural vb.) alıp private depoya güvenle yazar.
 *
 * GÜVENLİK VE KURAL 0:
 * - Boş kadro, dolu kadronun üzerine YAZILAMAZ (Rule 0 koruması).
 * - Veriler okulun kendi PRIVATE GitHub deposunda (`data/school_state.json`) saklanır (KVKK Kural 6).
 * - GH_TOKEN yalnızca sunucu ortamında bulunur; tarayıcıya asla sızdırılmaz.
 */

import { readRepoJson, writeRepoJson, storeReady } from './_store.js';

const STATE_PATH = 'data/school_state.json';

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
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-nobet-auth');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method === 'GET') {
    if (!storeReady()) {
      sendJson(res, 503, {
        ok: false,
        error: 'Sunucu deposu yapılandırılmamış (GH_TOKEN tanımlı değil).',
      });
      return;
    }

    try {
      const record = await readRepoJson(STATE_PATH);
      if (!record || !record.state) {
        sendJson(res, 200, {
          ok: true,
          exists: false,
          state: null,
          updatedAt: null,
        });
        return;
      }

      sendJson(res, 200, {
        ok: true,
        exists: true,
        state: record.state,
        updatedAt: record.updatedAt || record.savedAt || null,
      });
    } catch (e) {
      sendJson(res, 500, {
        ok: false,
        error: `Veri okunamadı: ${e?.message || e}`,
      });
    }
    return;
  }

  if (req.method === 'POST') {
    if (!storeReady()) {
      sendJson(res, 503, {
        ok: false,
        error: 'Sunucu deposu yapılandırılmamış (GH_TOKEN tanımlı değil).',
      });
      return;
    }

    const body = await readJsonBody(req);
    if (!body || typeof body !== 'object' || !body.state) {
      sendJson(res, 400, {
        ok: false,
        error: 'Geçersiz istek gövdesi. state nesnesi zorunludur.',
      });
      return;
    }

    const incomingState = body.state;
    const incomingTeachers = Array.isArray(incomingState.teachers) ? incomingState.teachers : [];
    const clientUpdatedAt = body.updatedAt || new Date().toISOString();

    // KURAL 0: Boş kadro, dolu kaydın üzerine asla yazılamaz!
    let existingRecord = null;
    try {
      existingRecord = await readRepoJson(STATE_PATH);
    } catch {
      /* yoksay */
    }

    if (incomingTeachers.length === 0 && existingRecord?.state?.teachers?.length > 0) {
      sendJson(res, 400, {
        ok: false,
        error: 'Boş kadro verisi mevcut dolu kadronun üzerine yazılamaz (Kural 0 Koruması).',
      });
      return;
    }

    // ÇAKIŞMA KONTROLÜ: Sunucudaki kayıt çok daha yeniyse ve istemci zorlamadıysa bildir
    if (existingRecord?.updatedAt && !body.force) {
      const serverTime = new Date(existingRecord.updatedAt).getTime();
      const clientTime = new Date(clientUpdatedAt).getTime();
      // Sunucu istemciden 5 saniyeden daha yeniyse çakışma bildir (saat kaymaları payı)
      if (serverTime > clientTime + 5000) {
        sendJson(res, 409, {
          ok: false,
          conflict: true,
          serverUpdatedAt: existingRecord.updatedAt,
          error: 'Sunucudaki veriler bu cihazdaki verilerden daha güncel.',
        });
        return;
      }
    }

    const now = new Date().toISOString();
    const payload = {
      v: 1,
      updatedAt: clientUpdatedAt,
      savedAt: now,
      school: incomingState.school?.okulAdi || '',
      state: incomingState,
    };

    const schoolName = incomingState.school?.okulAdi || 'Okul';
    const writeRes = await writeRepoJson(
      STATE_PATH,
      payload,
      `sync: update state for ${schoolName} (${now})`
    );

    if (!writeRes.ok) {
      sendJson(res, 500, {
        ok: false,
        error: writeRes.error || 'Veri sunucu deposuna kaydedilemedi.',
      });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      updatedAt: clientUpdatedAt,
      savedAt: now,
    });
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Yalnızca GET ve POST yöntemleri desteklenir.' });
}
