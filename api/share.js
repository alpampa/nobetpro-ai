/**
 * PAYLAŞIM ÖNİZLEME KARTI (WhatsApp / Telegram / Slack / LinkedIn)
 * ---------------------------------------------------------------
 * Mesajlaşma uygulamaları, gönderilen bağlantının önizleme kartını SUNUCUDAN okur ve
 * sayfadaki JavaScript'i ÇALIŞTIRMAZ. Bu yüzden `/` yoluna `?cizelge=...&okul=...&baslik=...`
 * parametreleriyle gelen isteği bu fonksiyon karşılar ve meta etiketlerini
 * — platform adı yerine — OKUL ADI + ÇİZELGE BAŞLIĞI ile üretir.
 *
 * Gerçek kullanıcı (tarayıcı) ise aynı bağlantıyla uygulamaya yönlendirilir; uygulama
 * öğretmen görünümünü açar (#cizelge=...&t=...).
 *
 * KISA BAĞLANTI: `/p/{planId}` biçimindeki kısa bağlantıda okul adı ve çizelge başlığı
 * URL'de taşınmaz; önizleme başlığı, çizelgenin sunucu deposundan (shares/{planId}.json)
 * okunan `okul` + `baslik` alanlarından üretilir. Böylece bağlantı kısa kalır ve
 * metin içine yapıştırıldığında okul adı + çizelge başlığı görünür.
 */

import { readShare } from './_store.js';

/** HTML kaçışı — başlık ve okul adı kullanıcı girdisidir. */
function esc(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default async function handler(req, res) {
  const url = new URL(req.url, `https://${req.headers.host || 'nobetpro-ai.vercel.app'}`);

  /** base64url kodu çöz: "{Okul}|{YIL}|{Ay No}" */
  const decodeCode = (code) => {
    try {
      const b64 = String(code || '').replace(/-/g, '+').replace(/_/g, '/');
      return Buffer.from(b64, 'base64').toString('utf8');
    } catch {
      return '';
    }
  };

  const TR_MONTHS = [
    'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
    'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık',
  ];

  // Yeni kısa biçim: /p/{planId}/{kisaKod}  •  Eski biçim: /paylas?cizelge=...&okul=...&baslik=...
  const pathMatch = url.pathname.match(/^\/p\/([^/]+)(?:\/([^/]+))?\/?$/);
  let planId = '';
  let okul = '';
  let baslik = '';

  if (pathMatch) {
    planId = decodeURIComponent(pathMatch[1] || '').trim();
    const decoded = decodeCode(pathMatch[2]);
    const [schoolPart, yearPart, monthPart] = decoded.split('|');
    okul = (schoolPart || '').trim().slice(0, 120);
    const year = (yearPart || '').trim();
    const monthNo = parseInt(monthPart || '', 10);
    if (year && monthNo >= 1 && monthNo <= 12) {
      baslik = `${year} ${TR_MONTHS[monthNo - 1]} Ayı Öğretmen Nöbet Çizelgesi`;
    }
  } else {
    planId = (url.searchParams.get('cizelge') || url.searchParams.get('plan') || '').trim();
    okul = (url.searchParams.get('okul') || '').trim().slice(0, 120);
    baslik = (url.searchParams.get('baslik') || '').trim().slice(0, 120);
  }

  const teacherId = (url.searchParams.get('t') || '').trim();
  const personal = url.searchParams.get('kisisel') === '1';

  if (!planId) {
    res.statusCode = 302;
    res.setHeader('Location', '/');
    res.end();
    return;
  }

  // Okul adı ve/veya başlık URL'de yoksa (kısa bağlantı) sunucu deposundan tamamlanır.
  // Depo erişilemezse bağlantı yine de açılır; yalnızca önizleme başlığı genel kalır.
  if (!okul || !baslik) {
    try {
      const record = await readShare(planId);
      if (record) {
        if (!okul && record.okul) okul = String(record.okul).slice(0, 120);
        if (!baslik && record.baslik) baslik = String(record.baslik).slice(0, 120);
      }
    } catch {
      /* yoksay — önizleme başlığı genel kalır, bağlantı çalışır */
    }
  }

  // Hash'e çevirerek uygulamayı aç (öğretmen görünümü). Paylaşılan çizelge verisi
  // uygulama tarafından `/api/plan?id={planId}` ile çekildiği için URL'de taşınmaz.
  // `talep` parametresi varsa (WhatsApp'tan gelen idare onay linki) aynen taşınır.
  const hashParams = new URLSearchParams();
  hashParams.set('cizelge', planId);
  if (teacherId) hashParams.set('t', teacherId);
  const talepId = (url.searchParams.get('talep') || '').trim();
  if (talepId) hashParams.set('talep', talepId);
  const appTarget = `/#${hashParams.toString()}`;

  // KESİN KURAL: "{Okul Adı} - {YIL} {Ay} Öğretmen Nöbet Çizelgesi"
  const fullTitle =
    okul && baslik ? `${okul} - ${baslik}` : baslik || okul || 'Öğretmen Nöbet Çizelgesi';
  const description = `${fullTitle} — nöbet çizelgesi ve özet rapor${
    personal ? ' (kişisel nöbet görünümü)' : ''
  }.`;

  const html = `<!DOCTYPE html>
<html lang="tr">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${esc(fullTitle)}</title>
    <meta name="description" content="${esc(description)}" />
    <meta property="og:type" content="article" />
    <meta property="og:locale" content="tr_TR" />
    <meta property="og:site_name" content="${esc(okul || 'Öğretmen Nöbet Çizelgesi')}" />
    <meta property="og:title" content="${esc(fullTitle)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content="${esc(fullTitle)}" />
    <meta name="twitter:description" content="${esc(description)}" />
    <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🛡️</text></svg>" />
    <script>location.replace(${JSON.stringify(appTarget)});</script>
    <!-- JS engellenirse de bağlantı açılsın (bazı uygulama içi tarayıcılar inline script'i engeller) -->
    <meta http-equiv="refresh" content="0;url=${esc(appTarget)}" />
    <noscript><meta http-equiv="refresh" content="0;url=${esc(appTarget)}" /></noscript>
  </head>
  <body>
    <p>${esc(fullTitle)} — <a href="${esc(appTarget)}">çizelgeyi aç</a></p>
  </body>
</html>`;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
  res.end(html);
}
