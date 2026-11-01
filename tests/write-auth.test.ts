/**
 * YAZMA YETKİSİ BEKÇİSİ (WA1–WA9)
 * ==============================
 * Panel ŞİFRESİZ modda çalışır (varsayılan): yazma uçları kimlik istemez.
 * İleride şifre istenirse `NOBET_WRITE_AUTH` ile açılır — kod değişmez.
 *
 * Bu dosya iki durumu da kilitler:
 *   - şifresiz modda yazma çalışır (panel kullanılamaz hâle gelmesin),
 *   - şifre modunda kimliksiz/yanlış kodlu yazma reddedilir.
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

  const sampleState = {
    school: { okulAdi: 'Deneme Okulu' },
    teachers: [{ id: 't1', name: 'Örnek Öğretmen', sinifSube: '1/A' }],
    areas: [],
    savedPlans: [],
  };

  // ---------------------------------------------------------------- WA1
  {
    // Varsayılan mod: şifresiz (env tanımlı değil).
    const verdict = await writeAuth.authorizeWrite({ headers: {} });
    record('WA1', 'Varsayılan mod şifresizdir: kimliksiz yazma kabul edilir', verdict.ok === true, [
      `Mod: ${writeAuth.writeAuthMode()}`,
      `Sonuç: ${verdict.ok ? 'kabul' : 'ret'}`,
    ]);
  }

  // ---------------------------------------------------------------- WA2
  {
    delete process.env.NOBET_WRITE_AUTH;
    calls.length = 0;
    const res = mockRes();
    await syncHandler(
      mockReq('POST', '/api/sync', { state: sampleState, updatedAt: '2026-10-01T00:00:00.000Z' }),
      res as any
    );
    const put = calls.find((c) => c.method === 'PUT');
    record(
      'WA2',
      'Şifresiz mod: kimliksiz POST /api/sync yazmayı gerçekten gerçekleştirir',
      res.statusCode === 200 && !!put,
      [`Durum: ${res.statusCode}`, `PUT: ${put ? 'yapıldı' : 'yok'}`]
    );
  }

  // ---------------------------------------------------------------- WA3
  {
    process.env.NOBET_WRITE_AUTH = 'code';
    const res = mockRes();
    await syncHandler(mockReq('POST', '/api/sync', { state: sampleState }), res as any);
    record(
      'WA3',
      "Şifre modu ('code'): kimliksiz POST /api/sync 401 döner ve depoya yazmaz",
      res.statusCode === 401 && res.body?.authRequired === true,
      [`Durum: ${res.statusCode}`, `Mesaj: ${res.body?.error}`]
    );
  }

  // ---------------------------------------------------------------- WA4
  {
    const wrong = await writeAuth.authorizeWrite({ headers: { 'x-nobet-idcode': 'yanlis' } });
    const right = await writeAuth.authorizeWrite({ headers: { 'x-nobet-idcode': CODE } });
    record(
      'WA4',
      "Şifre modu ('code'): yanlış kod reddedilir, doğru kod kabul edilir",
      wrong.ok === false && wrong.status === 403 && right.ok === true && right.via === 'code',
      [`Yanlış kod: ${wrong.status}`, `Doğru kod: ${right.ok ? 'kabul' : 'ret'}`]
    );
  }

  // ---------------------------------------------------------------- WA5
  {
    process.env.NOBET_WRITE_AUTH = 'google';
    const viaCode = await writeAuth.authorizeWrite(
      { headers: { 'x-nobet-idcode': CODE } },
      { verifyToken: async () => ({ ok: true, identity: { email: 'mudur@okul.k12.tr' } }) }
    );
    const viaToken = await writeAuth.authorizeWrite(
      { headers: { authorization: 'Bearer gecerli' } },
      { verifyToken: async () => ({ ok: true, identity: { email: 'mudur@okul.k12.tr' } }) }
    );
    record(
      "WA5",
      "Şifre modu ('google'): kod reddedilir, doğrulanan Google belirteci kabul edilir",
      viaCode.ok === false && viaToken.ok === true,
      [`Kod ile: ${viaCode.status}`, `Belirteçle: ${viaToken.ok ? 'kabul' : 'ret'}`]
    );
  }

  // ---------------------------------------------------------------- WA6
  {
    // Doğrulanamayan belirteç her modda reddedilir.
    const bad = await writeAuth.authorizeWrite(
      { headers: { authorization: 'Bearer bozuk' } },
      { verifyToken: async () => ({ ok: false, error: 'Belirteç imzası doğrulanamadı.' }) }
    );
    record('WA6', 'Doğrulanamayan Google belirteci reddedilir', bad.ok === false && bad.status === 403, [
      `Durum: ${bad.status}`,
    ]);
  }

  // ---------------------------------------------------------------- WA7
  {
    process.env.NOBET_WRITE_AUTH = 'code';
    const res = mockRes();
    await planHandler(
      mockReq('POST', '/api/plan', { id: 'plan-1234', data: 'abc' }, { 'x-nobet-share': '1' }),
      res as any
    );
    record('WA7', "Şifre modu ('code'): kimliksiz POST /api/plan 401 döner", res.statusCode === 401, [
      `Durum: ${res.statusCode}`,
    ]);
  }

  // ---------------------------------------------------------------- WA8
  {
    process.env.NOBET_WRITE_AUTH = 'code';
    approvalRecord = null;
    const res = mockRes();
    await requestsHandler(
      mockReq('POST', '/api/requests?action=setcode', { code: 'sahte-kod' }),
      res as any
    );
    record(
      'WA8',
      'İlk kurulum kilidi: onay kodu yokken kimliksiz setcode reddedilir',
      res.statusCode === 401,
      [`Durum: ${res.statusCode}`]
    );
    approvalRecord = approval;
  }

  // ---------------------------------------------------------------- WA9
  {
    delete process.env.NOBET_WRITE_AUTH;
    const res = mockRes();
    await syncHandler(mockReq('GET', '/api/sync', null), res as any);
    record(
      'WA9',
      'Okuma (GET /api/sync) hiçbir modda kimlik istemez — öğretmen/telefon erişimi bozulmaz',
      res.statusCode !== 401 && res.statusCode !== 403,
      [`Durum: ${res.statusCode}`]
    );
  }

  globalThis.fetch = originalFetch;
  delete process.env.NOBET_WRITE_AUTH;

  console.log('\n================================');
  console.log(` YAZMA YETKİSİ ÖZETİ: ${passCount}/${passCount + failCount} PASS`);
  console.log('================================');
  if (failCount > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
