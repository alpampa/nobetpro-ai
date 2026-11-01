/**
 * YAZMA YETKİSİ BEKÇİSİ (WA1–WA7)
 * ==============================
 * KESİN KURAL: Okul verisini DEĞİŞTİREN uçlar (`POST /api/sync`, `POST /api/plan`,
 * idare işlemleri) yönetici kimliği ister — Google/Firebase ID belirteci veya
 * İdare Onay Kodu. Adresi bilen biri yayınlanmış çizelgenin İÇERİĞİNİ değiştiremez
 * (G18/G19 yalnızca SİLMEYİ engelliyordu).
 *
 * Öğretmen okuması ve takas talebi (`create`/`peer`) etkilenmez (G12).
 */

import { createHash } from 'node:crypto';

let passCount = 0;
let failCount = 0;

function record(id: string, title: string, ok: boolean, details: string[] = []) {
  if (ok) passCount += 1;
  else failCount += 1;
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${id} - ${title}`);
  details.forEach((d) => console.log(`        ${d}`));
}

function jsonRes(payload: unknown) {
  return {
    ok: true,
    status: 200,
    json: async () => payload,
  } as unknown as Response;
}

function gitHubContents(record: unknown) {
  const text = JSON.stringify(record);
  return jsonRes({ content: Buffer.from(text, 'utf8').toString('base64'), sha: 'sha-1' });
}

interface MockRes {
  statusCode: number;
  headers: Record<string, unknown>;
  body: any;
  setHeader(name: string, value: unknown): void;
  end(chunk?: string): void;
}

function mockRes(): MockRes {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name: string, value: unknown) {
      this.headers[name] = value;
    },
    end(chunk?: string) {
      this.body = chunk ? JSON.parse(chunk) : null;
    },
  };
}

function mockReq(method: string, url: string, body: unknown, headers: Record<string, string> = {}) {
  return {
    method,
    url,
    headers: { host: 'nobetpro-ai.vercel.app', ...headers },
    body,
    async *[Symbol.asyncIterator]() {
      /* gövde `body` alanından okunur */
    },
  } as any;
}

const hashCode = (code: string, salt: string) =>
  createHash('sha256').update(`${salt}:${code}`).digest('hex');

const SALT = 'test-salt';
const CODE = 'okul-2026';

async function main() {
  // Depo "yapılandırılmış" sayılsın (GH_TOKEN). Ağa çıkmamak için fetch taklit edilir.
  process.env.GH_TOKEN = 'test-token';

  const calls: Array<{ url: string; method: string; body?: any }> = [];
  const approval = { v: 1, salt: SALT, hash: hashCode(CODE, SALT) };
  /** Testler arasında değiştirilebilir: `null` = kod henüz tanımlı değil. */
  let approvalRecord: unknown = approval;

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: any, init: any = {}) => {
    const url = String(input);
    const method = String(init?.method || 'GET').toUpperCase();
    let parsedBody: any = null;
    try {
      parsedBody = init?.body ? JSON.parse(String(init.body)) : null;
    } catch {
      parsedBody = null;
    }
    calls.push({ url, method, body: parsedBody });

    if (method === 'PUT') return jsonRes({ content: { sha: 'sha-2' } });
    if (url.includes('config/approval.json')) return gitHubContents(approvalRecord);
    return { ok: false, status: 404, json: async () => ({}) } as unknown as Response;
  }) as typeof fetch;

  const writeAuth = await import('../api/_writeAuth.js');
  const { default: syncHandler } = await import('../api/sync.js');
  const { default: planHandler } = await import('../api/plan.js');
  const { default: requestsHandler } = await import('../api/requests.js');

  // ---------------------------------------------------------------- WA1
  {
    const verdict = await writeAuth.authorizeWrite({ headers: {} });
    record('WA1', 'Kimliksiz yazma reddedilir (401)', verdict.ok === false && verdict.status === 401, [
      `Durum: ${verdict.status}`,
      `Mesaj: ${verdict.error}`,
    ]);
  }

  // ---------------------------------------------------------------- WA2
  {
    const wrong = await writeAuth.authorizeWrite({ headers: { 'x-nobet-idcode': 'yanlis' } });
    const right = await writeAuth.authorizeWrite({ headers: { 'x-nobet-idcode': CODE } });
    record(
      'WA2',
      'İdare Onay Kodu: yanlış kod reddedilir, doğru kod kabul edilir',
      wrong.ok === false && wrong.status === 403 && right.ok === true,
      [`Yanlış kod: ${wrong.status}`, `Doğru kod: ${right.ok ? 'kabul' : 'ret'}`]
    );
  }

  // ---------------------------------------------------------------- WA3
  {
    const bad = await writeAuth.authorizeWrite(
      { headers: { authorization: 'Bearer bozuk-belirtec' } },
      { verifyToken: async () => ({ ok: false, error: 'Belirteç imzası doğrulanamadı.' }) }
    );
    const good = await writeAuth.authorizeWrite(
      { headers: { authorization: 'Bearer gecerli' } },
      { verifyToken: async () => ({ ok: true, identity: { email: 'mudur@okul.k12.tr' } }) }
    );
    record(
      'WA3',
      'Google belirteci: doğrulanamayan reddedilir, doğrulanan kabul edilir',
      bad.ok === false && bad.status === 403 && good.ok === true && good.via === 'google',
      [`Bozuk: ${bad.status} (${bad.error})`, `Geçerli: ${good.ok ? 'kabul' : 'ret'}`]
    );
  }

  // ---------------------------------------------------------------- WA4
  {
    const res = mockRes();
    await syncHandler(mockReq('POST', '/api/sync', { state: { teachers: [] } }), res as any);
    const wroteToRepo = calls.some((c) => c.method === 'PUT');
    record(
      'WA4',
      'POST /api/sync kimliksiz istekte 401 döner ve depoya YAZMAZ',
      res.statusCode === 401 && res.body?.authRequired === true && !wroteToRepo,
      [`Durum: ${res.statusCode}`, `Depoya yazma denemesi: ${wroteToRepo ? 'VAR (hata)' : 'yok (doğru)'}`]
    );
  }

  // ---------------------------------------------------------------- WA5
  {
    const res = mockRes();
    await planHandler(
      mockReq('POST', '/api/plan', { id: 'plan-1234', data: 'abc' }, { 'x-nobet-share': '1' }),
      res as any
    );
    record('WA5', 'POST /api/plan kimliksiz istekte 401 döner', res.statusCode === 401, [
      `Durum: ${res.statusCode}`,
    ]);
  }

  // ---------------------------------------------------------------- WA6
  {
    // Kod henüz tanımlı değil: ilk kurulumu herkes yapamamalı.
    approvalRecord = null;
    const res = mockRes();
    await requestsHandler(
      mockReq('POST', '/api/requests?action=setcode', { code: 'sahte-kod' }),
      res as any
    );
    record(
      'WA6',
      'İlk kurulum kilidi: kod yokken kimliksiz setcode reddedilir',
      res.statusCode === 401,
      [`Durum: ${res.statusCode}`, `Mesaj: ${res.body?.error || ''}`]
    );
    approvalRecord = approval;
  }

  // ---------------------------------------------------------------- WA7
  {
    const res = mockRes();
    await syncHandler(mockReq('GET', '/api/sync', null), res as any);
    record(
      'WA7',
      'Okuma (GET /api/sync) kimlik istemez — öğretmen/telefon erişimi bozulmaz',
      res.statusCode !== 401 && res.statusCode !== 403,
      [`Durum: ${res.statusCode}`]
    );
  }

  // ---------------------------------------------------------------- WA8
  {
    // Doğru kod ile yetkilendirilen yazma depoya ULAŞIR (uçtan uca).
    calls.length = 0;
    const res = mockRes();
    const state = {
      school: { okulAdi: 'Deneme Okulu' },
      teachers: [{ id: 't1', name: 'Örnek Öğretmen', sinifSube: '1/A' }],
      areas: [],
      savedPlans: [],
    };
    await syncHandler(
      mockReq('POST', '/api/sync', { state, updatedAt: '2026-10-01T00:00:00.000Z' }, {
        'x-nobet-idcode': CODE,
      }),
      res as any
    );
    const put = calls.find((c) => c.method === 'PUT');
    record(
      'WA8',
      'Doğru İdare Onay Kodu ile yazma kabul edilir ve depoya yazılır',
      res.statusCode === 200 && !!put,
      [`Durum: ${res.statusCode}`, `PUT: ${put ? 'yapıldı' : 'yok'}`]
    );
  }

  globalThis.fetch = originalFetch;

  console.log('\n================================');
  console.log(` YAZMA YETKİSİ ÖZETİ: ${passCount}/${passCount + failCount} PASS`);
  console.log('================================');
  if (failCount > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
