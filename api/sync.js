/**
 * OKUL VERİLERİ MERKEZİ SENKRONİZASYON API'Sİ
 * --------------------------------------------
 * GET  /api/sync  →  Okulun private GitHub deposundaki güncel okul verilerini (öğretmenler,
 *                    alanlar, okul bilgisi, çizelgeler, ayarlar) getirir.
 * POST /api/sync  →  Herhangi bir tarayıcıda veya telefonda yapılan değişiklikleri (öğretmen,
 *                    posta/telefon, alan, kural vb.) alıp private depoya güvenle yazar.
 *
 * GÜVENLİK VE KURAL 0 (+ G18/G19 bekçileri, bkz. `api/_guards.js`):
 * - Boş kadro, dolu kadronun üzerine YAZILAMAZ (Rule 0 koruması).
 * - Sunucudaki YAYINLANMIŞ çizelgeyi sessizce silen yazma REDDEDİLİR (G18).
 * - Sınıf/şube bilgilerini topluca silen yazma REDDEDİLİR (G19).
 * - Veriler okulun kendi PRIVATE GitHub deposunda (`data/school_state.json`) saklanır (KVKK Kural 6).
 * - GH_TOKEN yalnızca sunucu ortamında bulunur; tarayıcıya asla sızdırılmaz.
 */

import { readRepoJsonStrict, writeRepoJson, storeReady } from './_store.js';
import { evaluateSyncWrite } from './_guards.js';
import { authorizeWrite } from './_writeAuth.js';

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
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-nobet-idcode');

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
      const { data: record, notFound } = await readRepoJsonStrict(STATE_PATH);
      if (notFound || !record || !record.state) {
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
    // YAZMA YETKİSİ: okul verisini değiştiren istek yönetici kimliği taşımalı
    // (Google ID belirteci veya İdare Onay Kodu). Aksi hâlde adresi bilen biri
    // yayınlanmış çizelgenin içeriğini değiştirebilirdi.
    const authVerdict = await authorizeWrite(req);
    if (!authVerdict.ok) {
      sendJson(res, authVerdict.status || 401, {
        ok: false,
        authRequired: true,
        error: authVerdict.error,
      });
      return;
    }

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

    // Sunucudaki mevcut kaydı oku (Kural 0 + G18/G19 bekçileri bunu temel alır).
    // Geçici okuma hatasında (5xx/ağ) yazmayı durdur; aksi hâlde existingRecord=null sanılıp bekçiler atlanırdı.
    let existingRecord = null;
    let existingSha = null;
    try {
      const existingMeta = await readRepoJsonStrict(STATE_PATH);
      existingRecord = existingMeta.data;
      existingSha = existingMeta.sha;
    } catch (e) {
      sendJson(res, 503, {
        ok: false,
        error: `Sunucu deposu şu anda okunamıyor; veri güvenliği için yazma durduruldu (${e?.message || e}).`,
      });
      return;
    }

    // Yazma bekçileri: boş kadro, bayat zaman damgası, yayınlanmış çizelge kaybı (G18),
    // sınıf/şube toplu silmesi (G19). Kabul edilirse onarılmış (korunmuş) state döner.
    const verdict = evaluateSyncWrite(existingRecord, body);
    if (!verdict.allowed) {
      sendJson(res, verdict.status || 400, {
        ok: false,
        conflict: !!verdict.conflict,
        planLoss: !!verdict.planLoss,
        sinifSubeWipe: !!verdict.sinifSubeWipe,
        lostPlanIds: verdict.lostPlanIds || undefined,
        serverUpdatedAt: verdict.serverUpdatedAt || existingRecord?.updatedAt || null,
        error: verdict.reason,
      });
      return;
    }

    // Eski davranışla uyum: updatedAt verilmezse kayıt zamanı kullanılır.
    const clientUpdatedAt = body.updatedAt || new Date().toISOString();
    const incomingState = verdict.state;

    const now = new Date().toISOString();
    // Bayat/eksik damga savunması: istemci damga göndermediyse (epoch) sunucu kaydı
    // asla 1970 damgasıyla yazılmaz; kayıt zamanı kullanılır.
    const clientMs = Date.parse(clientUpdatedAt);
    const writeStamp = Number.isFinite(clientMs) && clientMs > Date.UTC(2000, 0, 1) ? clientUpdatedAt : now;
    const payload = {
      v: 1,
      updatedAt: writeStamp,
      savedAt: now,
      school: incomingState.school?.okulAdi || '',
      state: incomingState,
    };

    const schoolName = incomingState.school?.okulAdi || 'Okul';
    const writeRes = await writeRepoJson(
      STATE_PATH,
      payload,
      `sync: update state for ${schoolName} (${now})`,
      existingSha
    );

    if (!writeRes.ok) {
      if (writeRes.status === 409) {
        sendJson(res, 409, {
          ok: false,
          conflict: true,
          error: 'Eşzamanlı bir güncelleme algılandı; lütfen "Buluttan Getir" ile en güncel veriyi alın.',
        });
        return;
      }
      sendJson(res, 500, {
        ok: false,
        error: writeRes.error || 'Veri sunucu deposuna kaydedilemedi.',
      });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      updatedAt: writeStamp,
      savedAt: now,
      repaired: verdict.repaired?.length ? verdict.repaired : undefined,
    });
    return;
  }

  sendJson(res, 405, { ok: false, error: 'Yalnızca GET ve POST yöntemleri desteklenir.' });
}
