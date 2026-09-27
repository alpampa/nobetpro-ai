/**
 * TARAYICI BİLDİRİM API'Sİ KATMANI
 * ----------------------------------
 * OS seviyesinde bildirim gösterir (sayfa arka plandayken de görünür).
 * Mevcut uygulama-içi toast ve ses sistemiyle birlikte çalışır.
 *
 * Kullanım:
 *   await requestNotificationPermission();
 *   showBrowserNotification('Nöbet Hatırlatması', 'Yarın Bahçe nöbetiniz var');
 */

const PERMISSION_KEY = 'nobetpro_ai_notification_permission_v1';

/** Tarayıcı Notification API'sini destekliyor mu? */
export function isBrowserNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

/** Mevcut izin durumu */
export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

/**
 * Bildirim izni iste. Daha önce reddedildiyse tekrar soramayız (tarayıcı kuralı).
 * @returns 'granted' | 'denied' | 'default' | 'unsupported'
 */
export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!isBrowserNotificationSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';

  try {
    const result = await Notification.requestPermission();
    try {
      localStorage.setItem(PERMISSION_KEY, result);
    } catch { /* yoksay */ }
    return result;
  } catch {
    return 'default';
  }
}

export interface BrowserNotificationOptions {
  body?: string;
  icon?: string;
  badge?: string;
  tag?: string;
  /** Bildirime tıklanınca yönlendirilecek URL yolu */
  navigateUrl?: string;
  /** Bildirimin otomatik kapanma süresi (ms) */
  autoCloseMs?: number;
  /** Sessiz bildirim (ses çalmaz) — uygulama kendi sesini çalıyorsa */
  silent?: boolean;
}

/**
 * OS seviyesinde bildirim gösterir.
 * Service Worker varsa SW üzerinden gösterir (arka planda da çalışır).
 * Yoksa doğrudan Notification API kullanır.
 */
export async function showBrowserNotification(
  title: string,
  options: BrowserNotificationOptions = {}
): Promise<boolean> {
  if (!isBrowserNotificationSupported()) return false;
  if (Notification.permission !== 'granted') return false;

  const notifOptions: NotificationOptions = {
    body: options.body,
    icon: options.icon || '/icons/icon-192x192.png',
    badge: options.badge || '/icons/icon-192x192.png',
    tag: options.tag || 'nobetpro-notification',
    silent: options.silent ?? true, // Varsayılan sessiz — uygulama kendi sesini çalıyor
  };

  try {
    // Service Worker varsa SW üzerinden göster (arka planda da çalışır)
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(title, {
        ...notifOptions,
        data: { navigateUrl: options.navigateUrl || '/' },
      });
    } else {
      // Fallback: doğrudan Notification API
      const n = new Notification(title, notifOptions);
      if (options.autoCloseMs) {
        setTimeout(() => n.close(), options.autoCloseMs);
      }
      if (options.navigateUrl) {
        n.onclick = () => {
          window.focus();
          n.close();
        };
      }
    }
    return true;
  } catch (err) {
    console.error('Bildirim gösterilemedi:', err);
    return false;
  }
}
