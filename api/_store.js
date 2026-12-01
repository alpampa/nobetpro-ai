/**
 * PAYLAŞILAN ÇİZELGE DEPOSU (sunucu tarafı)
 * -----------------------------------------
 * Öğretmenlere gönderilen bağlantının HER CİHAZDA açılabilmesi için çizelge verisi
 * tarayıcı deposunda değil, okulun KENDİ (private) GitHub deposunda saklanır:
 *
 *   shares/{planId}.json  →  { v, okul, baslik, updatedAt, savedAt, data }
 *
 * - `data`: tarayıcıda gzip ile sıkıştırılıp base64url'e çevrilmiş çizelge verisi.
 * - `okul` / `baslik`: yalnızca önizleme başlığını üretmek için (WhatsApp kartı).
 *
 * GÜVENLİK:
 * - Belirteç (GH_TOKEN) YALNIZCA sunucu ortam değişkeninde tutulur; koda, depoya veya
 *   yedeğe asla yazılmaz.
 * - Depo PRIVATE kalmalıdır (öğretmen adları kişisel veridir).
 * - Bu dosya `_` ile başladığı için Vercel tarafından AYRI bir fonksiyon olarak yayınlanmaz;
 *   yalnızca `api/plan.js` ve `api/share.js` tarafından import edilir.
 */

const API_ROOT = 'https://api.github.com';

const OWNER = process.env.GH_OWNER || 'alpampa';
const REPO = process.env.GH_REPO || 'nobetpro-ai';
const BRANCH = process.env.GH_BRANCH || 'main';
const TOKEN = process.env.GH_TOKEN || '';
const DIR = (process.env.GH_SHARE_DIR || 'shares').replace(/^\/+|\/+$/g, '');

/** Sunucu deposu yapılandırılmış mı? (GH_TOKEN tanımlı mı) */
export function storeReady() {
  return !!TOKEN;
}

/** Çizelge kimliği: planId kullanılır (harf, rakam, - ve _). */
export function validShareId(id) {
  return /^[A-Za-z0-9_-]{4,80}$/.test(String(id || ''));
}

function headers(extra = {}) {
  return {
    Authorization: `Bearer ${TOKEN}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'nobetpro-ai-share',
    ...extra,
  };
}

function contentsUrl(path) {
  return `${API_ROOT}/repos/${OWNER}/${REPO}/contents/${path}`;
}

/**
 * Depodan JSON okur; 404 dışında (5xx/ağ/JSON bozukluğu) hata fırlatır.
 * Sync bekçilerinin (G18/G19) geçici GitHub hatalarında "depo boş" sanmasını önler.
 */
export async function readRepoJsonStrict(path) {
  if (!TOKEN) throw new Error('Sunucu deposu yapılandırılmamış (GH_TOKEN tanımlı değil).');
  const res = await fetch(`${contentsUrl(path)}?ref=${encodeURIComponent(BRANCH)}`, {
    headers: headers(),
  });
  if (res.status === 404) {
    return { data: null, sha: null, notFound: true };
  }
  if (!res.ok) {
    throw new Error(`GitHub okuma hatası (${res.status})`);
  }
  const body = await res.json();
  const sha = body?.sha || null;
  if (!body?.content) {
    const blobText = await readBlobText(sha);
    if (blobText === null) {
      throw new Error('GitHub blob içeriği okunamadı.');
    }
    return { data: JSON.parse(blobText), sha, notFound: false };
  }
  const text = Buffer.from(String(body.content).replace(/\s/g, ''), 'base64').toString('utf8');
  return { data: JSON.parse(text), sha, notFound: false };
}

/** Depodan herhangi bir JSON dosyasını okur (alt klasör serbest). */
export async function readRepoJson(path) {
  if (!TOKEN) return null;
  try {
    const res = await fetch(`${contentsUrl(path)}?ref=${encodeURIComponent(BRANCH)}`, {
      headers: headers(),
    });
    if (!res.ok) return null;
    const body = await res.json();
    // 1 MB üstü dosyada content boş gelir -> sha ile Blobs API uzerinden oku.
    if (!body?.content) {
      const blobText = await readBlobText(body?.sha);
      return blobText ? JSON.parse(blobText) : null;
    }
    const text = Buffer.from(String(body.content).replace(/\s/g, ''), 'base64').toString('utf8');
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Git Blobs API'sinden dosya içeriğini okur.
 * NEDEN: Contents API 1 MB üstü dosyalarda content alanını BOŞ döndürür.
 * Bu yüzden 1,1 MB'lık gerçek okul verisi okunamıyor, uygulama "bulutta veri yok"
 * sanıp gömülü ÖRNEK kadroya düşüyordu. Blobs API 100 MB'a kadar destekler.
 */
async function readBlobText(sha) {
  if (!TOKEN || !sha) return null;
  try {
    const url = `${API_ROOT}/repos/${OWNER}/${REPO}/git/blobs/${sha}`;
    const res = await fetch(url, { headers: headers() });
    if (!res.ok) return null;
    const body = await res.json();
    if (!body || !body.content) return null;
    return Buffer.from(String(body.content).replace(/\s/g, ''), 'base64').toString('utf8');
  } catch {
    return null;
  }
}

/** Depoya herhangi bir JSON dosyası yazar (varsa günceller; expectedSha TOCTOU yarışını önler). */
export async function writeRepoJson(path, record, message, expectedSha) {
  if (!TOKEN) return { ok: false, error: 'Sunucu deposu yapılandırılmamış (GH_TOKEN tanımlı değil).' };

  let sha = expectedSha || undefined;
  if (!sha) {
    try {
      const head = await fetch(`${contentsUrl(path)}?ref=${encodeURIComponent(BRANCH)}`, {
        headers: headers(),
      });
      if (head.ok) {
        const existing = await head.json();
        if (existing?.sha) sha = existing.sha;
      }
    } catch {
      /* yoksay */
    }
  }

  try {
    const put = await fetch(contentsUrl(path), {
      method: 'PUT',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        message: message || `update: ${path}`,
        content: Buffer.from(JSON.stringify(record), 'utf8').toString('base64'),
        branch: BRANCH,
        ...(sha ? { sha } : {}),
      }),
    });
    if (!put.ok) {
      let msg = `Depoya yazılamadı (${put.status})`;
      try {
        const body = await put.json();
        if (body?.message) msg = `${msg}: ${body.message}`;
      } catch {
        /* yoksay */
      }
      return { ok: false, status: put.status, error: msg };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: `Ağ hatası: ${e?.message || e}` };
  }
}

/** Depodaki dosya listesini döndürür (yoksa boş dizi). */
export async function listRepoDir(dir) {
  if (!TOKEN) return [];
  try {
    const res = await fetch(`${contentsUrl(dir)}?ref=${encodeURIComponent(BRANCH)}`, {
      headers: headers(),
    });
    if (!res.ok) return [];
    const items = await res.json();
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

/** Kayıtlı çizelgeyi okur; yoksa `null` döner. */
export async function readShare(id) {
  if (!TOKEN || !validShareId(id)) return null;
  const path = `${DIR}/${id}.json`;
  try {
    const res = await fetch(`${contentsUrl(path)}?ref=${encodeURIComponent(BRANCH)}`, {
      headers: headers(),
    });
    if (!res.ok) return null;
    const body = await res.json();
    // 1 MB üstü dosyada content boş gelir -> sha ile Blobs API uzerinden oku.
    if (!body?.content) {
      const blobText = await readBlobText(body?.sha);
      return blobText ? JSON.parse(blobText) : null;
    }
    const text = Buffer.from(String(body.content).replace(/\s/g, ''), 'base64').toString('utf8');
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Çizelgeyi depoya yazar (varsa üzerine günceller). */
export async function writeShare(id, record) {
  if (!TOKEN) return { ok: false, error: 'Sunucu deposu yapılandırılmamış (GH_TOKEN tanımlı değil).' };
  if (!validShareId(id)) return { ok: false, error: 'Geçersiz çizelge kimliği.' };

  const path = `${DIR}/${id}.json`;

  let sha;
  try {
    const head = await fetch(`${contentsUrl(path)}?ref=${encodeURIComponent(BRANCH)}`, {
      headers: headers(),
    });
    if (head.ok) {
      const existing = await head.json();
      if (existing?.sha) sha = existing.sha;
    }
  } catch {
    /* yoksay — dosya yoksa sha olmadan oluşturulur */
  }

  const content = Buffer.from(JSON.stringify(record), 'utf8').toString('base64');

  try {
    const put = await fetch(contentsUrl(path), {
      method: 'PUT',
      headers: headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        message: `share: ${id}`,
        content,
        branch: BRANCH,
        ...(sha ? { sha } : {}),
      }),
    });
    if (!put.ok) {
      let msg = `Depoya yazılamadı (${put.status})`;
      try {
        const body = await put.json();
        if (body?.message) msg = `${msg}: ${body.message}`;
      } catch {
        /* yoksay */
      }
      return { ok: false, error: msg };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: `Ağ hatası: ${e?.message || e}` };
  }
}
