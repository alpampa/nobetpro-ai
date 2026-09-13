/**
 * YÖNETİCİ GİRİŞİ BEKÇİSİ (A1–A8)
 * -------------------------------
 * KESİN KURAL: Yönetim paneli **Google hesabı** ile açılır; girişten sonra karşılama
 * ekranında **hangi idareci olduğu** sorulur. Öğretmen/paylaşılan çizelge bağlantıları bu
 * kapıdan GEÇMEZ (G12). Bu dosya kuralları testle kilitler.
 *
 *   A1  İdareci listesi: okul müdürü + müdür yardımcıları, tekrar yok
 *   A2  Geçerli Google belirteci kabul edilir (Türkçe karakterler bozulmaz)
 *   A2b Türkçe karakterler UTF-8 olarak doğru çözülür
 *   A3  Farklı istemci kimliği (aud) reddedilir
 *   A4  Süresi dolmuş belirteç reddedilir
 *   A5  Google dışı kaynak (iss) reddedilir
 *   A6  Doğrulanmamış e-posta reddedilir
 *   A7  Bozuk / eksik belirteç reddedilir
 *   A8  Okul/kadro verisi bu modüle girmez; oturum anahtarı ayrıdır (veri korunur)
 *   A9  Firebase (Google) belirteci kabul edilir; başka proje/sağlayıcı reddedilir
 *   A10 Firebase belirteci için süre ve audience kontrolü
 */

import { DEMO_SCHOOL } from '../src/services/demoDataService';
import type { SchoolProfile, Teacher } from '../src/types';
import {
  DEFAULT_FIREBASE_CONFIG,
  FIREBASE_PROJECT_ID,
  GOOGLE_ISSUERS,
  adminOptions,
  decodeFirebaseIdToken,
  decodeGoogleCredential,
  getGoogleClientId,
  readAdminSession,
} from '../src/lib/adminAuth';

let passCount = 0;
let failCount = 0;

function record(id: string, title: string, ok: boolean, details: string[] = []) {
  if (ok) passCount += 1;
  else failCount += 1;
  console.log(`[${ok ? 'PASS' : 'FAIL'}] ${id} - ${title}`);
  details.forEach((d) => console.log(`        ${d}`));
}

/* -------------------------------------------------------------------------- */
/* Yardımcılar                                                                 */
/* -------------------------------------------------------------------------- */

/** Base64url kodlama (test amaçlı imzasız belirteç üretir). */
function b64url(value: string): string {
  return Buffer.from(value, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

interface TokenClaims {
  aud?: string | string[];
  iss?: string;
  exp?: number;
  iat?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
}

function makeToken(claims: TokenClaims, alg = 'RS256'): string {
  const header = b64url(JSON.stringify({ alg, kid: 'test-key', typ: 'JWT' }));
  const payload = b64url(JSON.stringify(claims));
  return `${header}.${payload}.signature`;
}

const CLIENT_ID = '1234567890-abcdef.apps.googleusercontent.com';

function claims(overrides: TokenClaims = {}): TokenClaims {
  const now = Math.floor(Date.now() / 1000);
  return {
    aud: CLIENT_ID,
    iss: GOOGLE_ISSUERS[1],
    exp: now + 3600,
    iat: now,
    email: 'mudur@okul.k12.tr',
    email_verified: true,
    name: 'Recep KIZILIRMAK',
    ...overrides,
  };
}

function teacher(id: string, name: string, role: Teacher['role']): Teacher {
  return {
    id,
    name,
    branch: 'Sınıf Öğretmeni',
    role,
    active: true,
    weeklyLimit: 1,
    availability: {},
    leaves: [],
    exemptions: [],
    totalPastDuties: 0,
    totalDifficultyScore: 0,
  };
}

/* -------------------------------------------------------------------------- */
/* A1 — İdareci listesi                                                        */
/* -------------------------------------------------------------------------- */

const school: SchoolProfile = {
  ...DEMO_SCHOOL,
  mudurAdi: 'Recep KIZILIRMAK',
  mudurUnvan: 'Okul Müdürü',
  mudurYrdAdi: 'Funda FİDAN',
  mudurYrdUnvan: 'Müdür Yardımcısı',
};

const roster: Teacher[] = [
  teacher('t1', 'Filiz YOKUŞ', 'Öğretmen'),
  teacher('vp1', 'Funda FİDAN', 'Müdür Yardımcısı'),
  teacher('vp2', 'Ahmet YILMAZ', 'Müdür Yardımcısı'),
  // Aynı isim okul profilinde de var → tekrarlanmamalı
  teacher('vp3', 'Funda FİDAN', 'Müdür Yardımcısı'),
];

const options = adminOptions(school, roster);
record(
  'A1',
  'İdareci listesi: okul müdürü + müdür yardımcıları (tekrar yok)',
  options.length === 3 &&
    options[0].kind === 'principal' &&
    options[0].name === 'Recep KIZILIRMAK' &&
    options.filter((o) => o.kind === 'vice_principal').length === 2 &&
    options.filter((o) => o.teacherId).length === 2,
  [`Liste: ${options.map((o) => `${o.name} (${o.title})`).join(' • ')}`]
);

/* -------------------------------------------------------------------------- */
/* A2 — Geçerli belirteç                                                       */
/* -------------------------------------------------------------------------- */

const valid = decodeGoogleCredential(
  makeToken(claims({ name: 'Recep KIZILIRMAK', email: 'Recep.KIZILIRMAK@okul.k12.tr' })),
  CLIENT_ID
);
record(
  'A2',
  'Geçerli Google belirteci kabul edilir (e-posta küçük harfe çevrilir)',
  valid.ok === true && valid.identity?.email === 'recep.kizilirmak@okul.k12.tr',
  [`Hata: ${valid.error || '—'}`, `Kimlik: ${valid.identity?.email || '—'}`]
);

const turkish = decodeGoogleCredential(
  makeToken(claims({ name: 'Şükrü ÇÖĞÜŞ İĞÜ' })),
  CLIENT_ID
);
record(
  'A2b',
  'Türkçe karakterler bozulmadan çözülür (UTF-8)',
  turkish.ok === true && turkish.identity?.name === 'Şükrü ÇÖĞÜŞ İĞÜ',
  [`Ad: ${turkish.identity?.name || '—'}`]
);

/* -------------------------------------------------------------------------- */
/* A3–A7 — Reddedilmesi gereken durumlar                                       */
/* -------------------------------------------------------------------------- */

const wrongAud = decodeGoogleCredential(
  makeToken(claims({ aud: 'baska-uygulama.apps.googleusercontent.com' })),
  CLIENT_ID
);
record('A3', 'Farklı istemci kimliği (aud) reddedilir', wrongAud.ok === false, [
  `Mesaj: ${wrongAud.error || '—'}`,
]);

const expired = decodeGoogleCredential(
  makeToken(claims({ exp: Math.floor(Date.now() / 1000) - 600 })),
  CLIENT_ID
);
record('A4', 'Süresi dolmuş belirteç reddedilir', expired.ok === false, [
  `Mesaj: ${expired.error || '—'}`,
]);

const wrongIssuer = decodeGoogleCredential(
  makeToken(claims({ iss: 'https://kotu-site.example' })),
  CLIENT_ID
);
record('A5', 'Google dışı kaynak (iss) reddedilir', wrongIssuer.ok === false, [
  `Mesaj: ${wrongIssuer.error || '—'}`,
]);

const unverified = decodeGoogleCredential(
  makeToken(claims({ email_verified: false })),
  CLIENT_ID
);
record('A6', 'Doğrulanmamış e-posta reddedilir', unverified.ok === false, [
  `Mesaj: ${unverified.error || '—'}`,
]);

const malformed = decodeGoogleCredential('bu-bir-token-degil', CLIENT_ID);
const wrongAlg = decodeGoogleCredential(makeToken(claims(), 'HS256'), CLIENT_ID);
record(
  'A7',
  'Bozuk belirteç ve beklenmeyen algoritma reddedilir',
  malformed.ok === false && wrongAlg.ok === false,
  [`Bozuk: ${malformed.error || '—'}`, `Alg: ${wrongAlg.error || '—'}`]
);

/* -------------------------------------------------------------------------- */
/* A8 — Kullanıcı verisi korunur                                               */
/* -------------------------------------------------------------------------- */

// Giriş modülü yalnızca giriş listesini okur; okul/kadro verisini DEĞİŞTİRMEZ.
const schoolBefore = JSON.stringify(school);
const rosterBefore = JSON.stringify(roster);
adminOptions(school, roster);
decodeGoogleCredential(makeToken(claims()), CLIENT_ID);
const untouched =
  JSON.stringify(school) === schoolBefore && JSON.stringify(roster) === rosterBefore;

// Oturum anahtarı, çizelge/kadro verisinden AYRIDIR ve tarayıcı dışında boş döner.
const sessionOutsideBrowser = readAdminSession();
const clientIdOutsideBrowser = getGoogleClientId();
record(
  'A8',
  'Okul/kadro verisi giriş modülü tarafından değiştirilmez; oturum ayrı tutulur',
  untouched && sessionOutsideBrowser === null && typeof clientIdOutsideBrowser === 'string',
  [
    `Veri değişmedi: ${untouched ? 'evet' : 'HAYIR'}`,
    `Tarayıcı dışı oturum: ${sessionOutsideBrowser === null ? 'yok (doğru)' : 'VAR (hatalı)'}`,
  ]
);

/* -------------------------------------------------------------------------- */
/* A9–A10 — Firebase (Google) belirteci                                        */
/* -------------------------------------------------------------------------- */

/** Firebase ID belirteci alanlarıyla sahte belirteç üretir. */
function firebaseToken(overrides: TokenClaims & { sub?: string; provider?: string } = {}): string {
  const now = Math.floor(Date.now() / 1000);
  const { sub, provider, ...rest } = overrides;
  return makeToken({
    aud: FIREBASE_PROJECT_ID,
    iss: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
    exp: now + 3600,
    iat: now,
    email: 'mudur@okul.k12.tr',
    email_verified: true,
    name: 'Recep KIZILIRMAK',
    ...rest,
    // Bu alanlar JWT gövdesine ek alan olarak yazılır
    ...({ sub: sub ?? 'uid-1', firebase: { sign_in_provider: provider ?? 'google.com' } } as object),
  });
}

const fbOk = decodeFirebaseIdToken(firebaseToken(), FIREBASE_PROJECT_ID);
const fbWrongProject = decodeFirebaseIdToken(
  firebaseToken({ iss: 'https://securetoken.google.com/baska-proje', aud: 'baska-proje' }),
  FIREBASE_PROJECT_ID
);
const fbWrongProvider = decodeFirebaseIdToken(
  firebaseToken({ provider: 'password' }),
  FIREBASE_PROJECT_ID
);
record(
  'A9',
  'Firebase (Google) belirteci kabul edilir; başka proje ve sağlayıcı reddedilir',
  fbOk.ok === true &&
    fbOk.identity?.email === 'mudur@okul.k12.tr' &&
    fbWrongProject.ok === false &&
    fbWrongProvider.ok === false,
  [
    `Geçerli: ${fbOk.ok ? fbOk.identity?.email : fbOk.error}`,
    `Başka proje: ${fbWrongProject.error || 'KABUL EDİLDİ (hatalı)'}`,
    `Başka sağlayıcı: ${fbWrongProvider.error || 'KABUL EDİLDİ (hatalı)'}`,
  ]
);

const fbExpired = decodeFirebaseIdToken(
  firebaseToken({ exp: Math.floor(Date.now() / 1000) - 600 }),
  FIREBASE_PROJECT_ID
);
const fbWrongAud = decodeFirebaseIdToken(firebaseToken({ aud: 'baska-proje' }), FIREBASE_PROJECT_ID);
const fbNoSub = decodeFirebaseIdToken(firebaseToken({ sub: '' }), FIREBASE_PROJECT_ID);
record(
  'A10',
  'Firebase belirteci: süre, audience ve kullanıcı kimliği kontrol edilir',
  fbExpired.ok === false && fbWrongAud.ok === false && fbNoSub.ok === false,
  [
    `Süresi dolmuş: ${fbExpired.error || 'KABUL EDİLDİ (hatalı)'}`,
    `Yanlış audience: ${fbWrongAud.error || 'KABUL EDİLDİ (hatalı)'}`,
    `Kimliksiz: ${fbNoSub.error || 'KABUL EDİLDİ (hatalı)'}`,
  ]
);

record(
  'A11',
  'Gömülü Firebase yapılandırması geçerli ve gizli bilgi içermiyor',
  DEFAULT_FIREBASE_CONFIG.projectId === FIREBASE_PROJECT_ID &&
    /^1:\d+:web:[a-z0-9]+$/.test(DEFAULT_FIREBASE_CONFIG.appId) &&
    DEFAULT_FIREBASE_CONFIG.authDomain.endsWith('.firebaseapp.com') &&
    DEFAULT_FIREBASE_CONFIG.apiKey.startsWith('AIza'),
  [
    `Proje: ${DEFAULT_FIREBASE_CONFIG.projectId}`,
    `authDomain: ${DEFAULT_FIREBASE_CONFIG.authDomain}`,
    'Not: apiKey istemciye açık, gizli değildir (Firebase web istemci anahtarı).',
  ]
);

/* -------------------------------------------------------------------------- */

console.log('\n================================');
console.log(` GİRİŞ BEKÇİ ÖZETİ: ${passCount}/${passCount + failCount} PASS`);
console.log('================================');
if (failCount > 0) process.exitCode = 1;
