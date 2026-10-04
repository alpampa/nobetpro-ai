/**
 * NÖBETPRO AI — Service Worker
 *
 * STRATEJİ: AĞ ÖNCELİKLİ (network-first).
 *
 * Neden: Önceki sürüm "önce önbellek" çalışıyordu; bu yüzden sayfa yenilendiğinde
 * (F5) veya linke tıklandığında tarayıcı ESKİ sürümü gösterebiliyordu. Kullanıcı bunu
 * "verilerim gitti" olarak görüyordu. Artık her zaman en yeni sürüm yüklenir; internet
 * yoksa önbellekten servis edilir (uygulama çevrimdışı da açılır).
 */
const CACHE_NAME = 'nobetpro-ai-1791138342183';
const CORE_ASSETS = ['/', '/index.html', '/manifest.json'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS))
      .catch(() => {
        /* önbelleğe alma başarısız olsa da kurulum devam eder */
      })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.map((n) => (n !== CACHE_NAME ? caches.delete(n) : undefined)))
    )
  );
  self.clients.claim();
});

/* Bildirime tıklanınca uygulamayı ön plana getir */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.navigateUrl) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      // Zaten açık bir pencere varsa onu odakla
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          return client.focus();
        }
      }
      // Yoksa yeni pencere aç
      return self.clients.openWindow(url);
    })
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Yalnızca aynı kaynaktan gelen GET istekleriyle ilgileniriz.
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;

  // API uçları ve dinamik çizelge paylaşımları asla önbelleğe alınmaz (her zaman canlı ağ)
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/p/')) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(req, copy))
            .catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches.match(req).then((cached) => cached || caches.match('/index.html'))
      )
  );
});
