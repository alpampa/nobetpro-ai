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
 * Not: `baslik`/`okul` yalnızca GÖRÜNTÜLEME amaçlıdır; hiçbir veri sunucuda saklanmaz.
 */

/** HTML kaçışı — başlık ve okul adı kullanıcı girdisidir. */
function esc(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export default function handler(req, res) {
  const url = new URL(req.url, `https://${req.headers.host || 'nobetpro-ai.vercel.app'}`);
  const planId = (url.searchParams.get('cizelge') || url.searchParams.get('plan') || '').trim();
  const okul = (url.searchParams.get('okul') || '').trim().slice(0, 120);
  const baslik = (url.searchParams.get('baslik') || '').trim().slice(0, 120);
  const teacherId = (url.searchParams.get('t') || '').trim();
  const personal = url.searchParams.get('kisisel') === '1';

  // Hash'e çevirerek uygulamayı aç (öğretmen görünümü)
  const hashParams = new URLSearchParams();
  if (planId) hashParams.set('cizelge', planId);
  if (teacherId) hashParams.set('t', teacherId);
  const appTarget = `/#${hashParams.toString()}`;

  if (!planId) {
    res.statusCode = 302;
    res.setHeader('Location', '/');
    res.end();
    return;
  }

  const fullTitle =
    okul && baslik ? `${okul} — ${baslik}` : baslik || okul || 'Öğretmen Nöbet Çizelgesi';
  const description = `${okul ? `${okul} · ` : ''}${baslik || 'Öğretmen nöbet çizelgesi'}${
    personal ? ' (kişisel nöbet görünümü)' : ''
  } — nöbet çizelgesi ve özet rapor.`;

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
    <meta property="og:title" content="${esc(baslik || fullTitle)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta name="twitter:card" content="summary" />
    <meta name="twitter:title" content="${esc(baslik || fullTitle)}" />
    <meta name="twitter:description" content="${esc(description)}" />
    <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22><text y=%22.9em%22 font-size=%2290%22>🛡️</text></svg>" />
    <script>location.replace(${JSON.stringify(appTarget)});</script>
    <noscript><meta http-equiv="refresh" content="0;url=${esc(appTarget)}" /></noscript>
  </head>
  <body>
    <p>${esc(fullTitle)} — <a href="${esc(appTarget)}">çizelgeyi aç</a></p>
  </body>
</html>`;

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // Önizleme botları için kısa önbellek; tarayıcı tarafında önbellek sorun çıkarmasın.
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
  res.end(html);
}
