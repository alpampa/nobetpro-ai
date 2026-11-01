/**
 * NÖBET TAKAS TALEPLERİ (2 aşamalı onay + idare onayı)
 * ----------------------------------------------------
 * Akış:
 *   1) Öğretmen A talep oluşturur (kendi nöbeti ⇄ karşı nöbet + gerekçe)  → pending_peer
 *   2) Öğretmen B onaylar/reddeder                                        → pending_admin
 *   3) Sistem teknik mesajı üretir; WhatsApp ile idareye gönderilir.
 *   4) İdare, mesajdaki linki açıp ONAY KODU ile onaylar                  → approved
 *
 * Uçlar (tek fonksiyon):
 *   GET  /api/requests?id={id}            → tek talep
 *   GET  /api/requests?planId={planId}    → plana ait talepler (teacherId/admin ile sınırlı)
 *   GET  /api/requests?action=config      → { configured } (idare onay kodu tanımlı mı)
 *   POST /api/requests?action=create      → yeni talep (yalnızca AYNI kademe içinde)
 *   POST /api/requests?action=peer        → 2. öğretmen onayı/reddi
 *   POST /api/requests?action=admin       → idare onayı (onay kodu ile)
 *   POST /api/requests?action=setcode     → onay kodunu (hash) tanımla/değiştir
 *   POST /api/requests?action=applied     → çizelgeye işlendi işareti
 *
 * GÜVENLİK: Onay kodu depoda ASLA açık yazılmaz; yalnızca tuzlu SHA-256 özeti
 * (`config/approval.json`) saklanır. Belirteç yalnızca sunucu ortamında durur.
 */

import { createHash, randomBytes } from 'node:crypto';
import { readRepoJson, writeRepoJson, listRepoDir, storeReady } from './_store.js';
import { authorizeWrite } from './_writeAuth.js';

const REQUEST_DIR = 'swap-requests';
const CONFIG_PATH = 'config/approval.json';
/** Aynı gerekçeyle sınırsız talep açılmasın diye talep başına üst sınır. */
const MAX_PLAN_REQUESTS = 60;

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

function validId(id) {
  return /^[A-Za-z0-9_-]{4,64}$/.test(String(id || ''));
}

/** Kısa, okunabilir talep numarası: #A1B2C3 */
function newRequestId() {
  const raw = randomBytes(6).toString('hex').toUpperCase().slice(0, 6);
  return `T${raw}`;
}

function hashCode(code, salt) {
  return createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

function cleanText(value, max) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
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

  if (!storeReady()) {
    sendJson(res, 503, {
      ok: false,
      error: 'Sunucu deposu yapılandırılmamış (GH_TOKEN eksik). Yöneticiye bildirin.',
    });
    return;
  }

  const url = new URL(req.url, `https://${req.headers.host || 'nobetpro-ai.vercel.app'}`);
  const action = (url.searchParams.get('action') || '').trim();

  // ------------------------------------------------------------------ GET
  if (req.method === 'GET') {
    if (action === 'config') {
      const cfg = await readRepoJson(CONFIG_PATH);
      sendJson(res, 200, { ok: true, configured: !!(cfg && cfg.hash) });
      return;
    }

    const id = (url.searchParams.get('id') || '').trim();
    if (id) {
      if (!validId(id)) {
        sendJson(res, 400, { ok: false, error: 'Geçersiz talep kimliği.' });
        return;
      }
      const record = await readRepoJson(`${REQUEST_DIR}/${id}.json`);
      if (!record) {
        sendJson(res, 404, { ok: false, error: 'Talep bulunamadı.' });
        return;
      }
      sendJson(res, 200, { ok: true, request: record });
      return;
    }

    const planId = (url.searchParams.get('planId') || '').trim();
    if (!planId || !validId(planId)) {
      sendJson(res, 400, { ok: false, error: 'planId gerekli.' });
      return;
    }

    // KVKK (veri minimizasyonu):
    //  - `teacherId` verilirse YALNIZCA o öğretmeni ilgilendiren talepler döner
    //    (öğretmen ekranı başkalarının gerekçesini GÖRMEZ).
    //  - `admin=1` yönetici panosu içindir (tüm talepler).
    //  - Hiçbiri yoksa liste VERİLMEZ.
    const teacherId = (url.searchParams.get('teacherId') || '').trim();
    const isAdmin = url.searchParams.get('admin') === '1';
    if (!teacherId && !isAdmin) {
      sendJson(res, 400, {
        ok: false,
        error: 'Listeleme için teacherId veya admin=1 gerekir.',
      });
      return;
    }

    const items = await listRepoDir(REQUEST_DIR);
    const requests = [];
    for (const it of items) {
      if (it?.type !== 'file' || !String(it.name).endsWith('.json')) continue;
      const record = await readRepoJson(String(it.path));
      if (!record || record.planId !== planId) continue;
      if (teacherId && record.from?.teacherId !== teacherId && record.to?.teacherId !== teacherId) {
        continue;
      }
      requests.push(record);
    }
    requests.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    sendJson(res, 200, { ok: true, requests });
    return;
  }

  // ----------------------------------------------------------------- POST
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Yalnızca GET ve POST desteklenir.' });
    return;
  }

  const body = await readJsonBody(req);
  if (!body || typeof body !== 'object') {
    sendJson(res, 400, { ok: false, error: 'Geçersiz istek gövdesi.' });
    return;
  }

  // --- Kurum kodu tanımlama (ilk kurulum serbest; sonrası mevcut kod ister)
  if (action === 'setcode') {
    const code = cleanText(body.code, 32);
    if (code.length < 4) {
      sendJson(res, 400, { ok: false, error: 'İdare onay kodu en az 4 karakter olmalıdır.' });
      return;
    }
    const existing = await readRepoJson(CONFIG_PATH);
    if (existing?.hash) {
      const current = cleanText(body.currentCode, 32);
      if (!current || hashCode(current, existing.salt) !== existing.hash) {
        sendJson(res, 403, {
          ok: false,
          error: 'İdare onay kodu zaten tanımlı. Değiştirmek için mevcut kodu girmelisiniz.',
        });
        return;
      }
    } else {
      // İLK KURULUM KİLİDİ: kod henüz yokken herkes kod belirleyemez. Aksi hâlde
      // adresi bilen biri kodu kendisi tanımlayıp idare onayını ele geçirebilirdi.
      const setup = await authorizeWrite(req);
      if (!setup.ok) {
        sendJson(res, setup.status || 401, {
          ok: false,
          authRequired: true,
          error: setup.error,
        });
        return;
      }
    }
    const salt = randomBytes(8).toString('hex');
    const saved = await writeRepoJson(
      CONFIG_PATH,
      { v: 1, salt, hash: hashCode(code, salt), updatedAt: new Date().toISOString() },
      'config: update approval code'
    );
    sendJson(res, saved.ok ? 200 : 502, saved.ok ? { ok: true } : { ok: false, error: saved.error });
    return;
  }

  // --- Yeni talep
  if (action === 'create') {
    const planId = cleanText(body.planId, 64);
    const from = body.from || {};
    const to = body.to || {};
    const reason = cleanText(body.reason, 400);

    if (!validId(planId)) {
      sendJson(res, 400, { ok: false, error: 'Geçersiz çizelge kimliği.' });
      return;
    }
    if (!from.teacherId || !to.teacherId || from.teacherId === to.teacherId) {
      sendJson(res, 400, { ok: false, error: 'İki farklı öğretmen seçilmelidir.' });
      return;
    }
    if (!from.duty?.date || !to.duty?.date) {
      sendJson(res, 400, { ok: false, error: 'Değişim için iki nöbet seçilmelidir.' });
      return;
    }
    // KESİN KURAL: her kademe KENDİ İÇİNDE nöbet değişimi yapar.
    if (
      from.duty.areaBlock &&
      to.duty.areaBlock &&
      from.duty.areaBlock !== to.duty.areaBlock
    ) {
      sendJson(res, 400, {
        ok: false,
        error: 'Nöbet değişimi yalnızca aynı kademe (birim) içinde yapılabilir.',
      });
      return;
    }
    if (reason.length < 10) {
      sendJson(res, 400, { ok: false, error: 'Geçerli mazeret en az 10 karakter olmalıdır.' });
      return;
    }

    const items = await listRepoDir(REQUEST_DIR);
    if (items.length >= MAX_PLAN_REQUESTS) {
      sendJson(res, 429, { ok: false, error: 'Çok fazla talep var. Yöneticiyle görüşün.' });
      return;
    }

    const id = newRequestId();
    const now = new Date().toISOString();
    const record = {
      v: 1,
      id,
      planId,
      schoolName: cleanText(body.schoolName, 120),
      il: cleanText(body.il, 40),
      ilce: cleanText(body.ilce, 60),
      planTitle: cleanText(body.planTitle, 120),
      planRange: cleanText(body.planRange, 40),
      from: {
        teacherId: cleanText(from.teacherId, 64),
        teacherName: cleanText(from.teacherName, 80),
        duty: {
          date: cleanText(from.duty.date, 10),
          areaId: cleanText(from.duty.areaId, 64),
          areaName: cleanText(from.duty.areaName, 120),
          areaBlock: cleanText(from.duty.areaBlock, 60),
        },
        approvedAt: now,
      },
      to: {
        teacherId: cleanText(to.teacherId, 64),
        teacherName: cleanText(to.teacherName, 80),
        duty: {
          date: cleanText(to.duty.date, 10),
          areaId: cleanText(to.duty.areaId, 64),
          areaName: cleanText(to.duty.areaName, 120),
          areaBlock: cleanText(to.duty.areaBlock, 60),
        },
      },
      reason,
      status: 'pending_peer',
      createdAt: now,
    };

    const saved = await writeRepoJson(
      `${REQUEST_DIR}/${id}.json`,
      record,
      `swap-request: ${id}`
    );
    if (!saved.ok) {
      sendJson(res, 502, { ok: false, error: saved.error });
      return;
    }
    sendJson(res, 200, { ok: true, request: record });
    return;
  }

  // --- 2. öğretmen onayı / reddi
  if (action === 'peer') {
    const id = cleanText(body.id, 64);
    const teacherId = cleanText(body.teacherId, 64);
    const approve = body.approve === true;

    const record = validId(id) ? await readRepoJson(`${REQUEST_DIR}/${id}.json`) : null;
    if (!record) {
      sendJson(res, 404, { ok: false, error: 'Talep bulunamadı.' });
      return;
    }
    if (record.to?.teacherId !== teacherId) {
      sendJson(res, 403, { ok: false, error: 'Bu talebi yalnızca karşı öğretmen onaylayabilir.' });
      return;
    }
    if (record.status !== 'pending_peer') {
      sendJson(res, 409, { ok: false, error: 'Bu talep zaten sonuçlanmış.' });
      return;
    }

    const now = new Date().toISOString();
    record.to = {
      ...record.to,
      ...(approve ? { approvedAt: now } : { rejectedAt: now }),
    };
    record.status = approve ? 'pending_admin' : 'rejected';
    record.updatedAt = now;

    const saved = await writeRepoJson(
      `${REQUEST_DIR}/${id}.json`,
      record,
      `swap-request peer ${approve ? 'approve' : 'reject'}: ${id}`
    );
    if (!saved.ok) {
      sendJson(res, 502, { ok: false, error: saved.error });
      return;
    }
    sendJson(res, 200, { ok: true, request: record });
    return;
  }

  // --- İdare onayı (kurum kodu ile)
  if (action === 'admin') {
    const id = cleanText(body.id, 64);
    const code = cleanText(body.code, 32);

    const record = validId(id) ? await readRepoJson(`${REQUEST_DIR}/${id}.json`) : null;
    if (!record) {
      sendJson(res, 404, { ok: false, error: 'Talep bulunamadı.' });
      return;
    }
    if (record.status !== 'pending_admin') {
      sendJson(res, 409, {
        ok: false,
        error:
          record.status === 'approved'
            ? 'Bu talep zaten onaylanmış.'
            : 'Talep henüz iki öğretmen onayını tamamlamadı.',
      });
      return;
    }

    const cfg = await readRepoJson(CONFIG_PATH);
    if (!cfg?.hash) {
      sendJson(res, 428, {
        ok: false,
        error:
          'İdare onay kodu tanımlı değil. Yönetici Ayarlar → Nöbet Takas Onayı bölümünden tanımlamalı.',
      });
      return;
    }
    if (!code || hashCode(code, cfg.salt) !== cfg.hash) {
      sendJson(res, 403, { ok: false, error: 'İdare onay kodu hatalı.' });
      return;
    }

    const now = new Date().toISOString();
    record.status = 'approved';
    record.adminApprovedAt = now;
    record.updatedAt = now;

    const saved = await writeRepoJson(
      `${REQUEST_DIR}/${id}.json`,
      record,
      `swap-request admin approve: ${id}`
    );
    if (!saved.ok) {
      sendJson(res, 502, { ok: false, error: saved.error });
      return;
    }
    sendJson(res, 200, { ok: true, request: record });
    return;
  }

  // --- Çizelgeye işlendi olarak işaretle (yönetici cihazı)
  if (action === 'applied') {
    const id = cleanText(body.id, 64);
    // Çizelgeye işlendi işareti okul verisini değiştirir → yönetici kimliği gerekir.
    const verdict = await authorizeWrite(req);
    if (!verdict.ok) {
      sendJson(res, verdict.status || 401, {
        ok: false,
        authRequired: true,
        error: verdict.error,
      });
      return;
    }
    const record = validId(id) ? await readRepoJson(`${REQUEST_DIR}/${id}.json`) : null;
    if (!record) {
      sendJson(res, 404, { ok: false, error: 'Talep bulunamadı.' });
      return;
    }
    if (record.status !== 'approved') {
      sendJson(res, 409, { ok: false, error: 'Yalnızca idare onaylı takas işaretlenebilir.' });
      return;
    }
    const now = new Date().toISOString();
    record.appliedAt = now;
    record.updatedAt = now;
    const saved = await writeRepoJson(
      `${REQUEST_DIR}/${id}.json`,
      record,
      `swap-request applied: ${id}`
    );
    sendJson(res, saved.ok ? 200 : 502, saved.ok ? { ok: true, request: record } : { ok: false, error: saved.error });
    return;
  }

  sendJson(res, 400, { ok: false, error: 'Bilinmeyen işlem.' });
}
