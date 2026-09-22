import { AppState } from './storageService';
import { toLocalDateISO } from '../lib/utils';

/**
 * GITHUB YEDEKLEME
 * -----------------
 * Tarayıcı verisini (okul + öğretmen + alan + okul bilgisi + imza + çizelgeler)
 * GitHub deposundaki `backups/` klasörüne yedekler.
 *
 * GÜVENLİK NOTLARI (önemli):
 * - Erişim belirteci (token) YALNIZCA bu tarayıcının localStorage'ında tutulur;
 *   koda, depoya veya yedeğe ASLA yazılmaz.
 * - Belirteç yalnızca bu depoya ve yalnızca "Contents: Read and write" iznine sahip
 *   olmalıdır (fine-grained token). Başka hiçbir yetki vermeyin.
 * - Yedek dosyası kişisel veri içerir (isim, TC, telefon, imza). Depo bu yüzden
 *   PRIVATE kalmalıdır.
 * - Belirteci istediğiniz an Ayarlar'dan silebilirsiniz.
 */

const GH_CONFIG_KEY = 'nobetpro_ai_github_backup_cfg_v1';

export interface GithubBackupConfig {
  owner: string;
  repo: string;
  branch: string;
  /** Yedeklerin yazılacağı klasör (depo köküne göre) */
  dir: string;
  token: string;
}

export const DEFAULT_GH_CONFIG: Omit<GithubBackupConfig, 'token'> = {
  owner: 'alpampa',
  repo: 'nobetpro-ai',
  branch: 'main',
  dir: 'backups',
};

export function getGithubBackupConfig(): GithubBackupConfig | null {
  try {
    const raw = localStorage.getItem(GH_CONFIG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.token) return null;
    return {
      owner: parsed.owner || DEFAULT_GH_CONFIG.owner,
      repo: parsed.repo || DEFAULT_GH_CONFIG.repo,
      branch: parsed.branch || DEFAULT_GH_CONFIG.branch,
      dir: (parsed.dir || DEFAULT_GH_CONFIG.dir).replace(/^\/+|\/+$/g, ''),
      token: parsed.token,
    };
  } catch {
    return null;
  }
}

export function saveGithubBackupConfig(cfg: GithubBackupConfig): void {
  try {
    localStorage.setItem(GH_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    /* yoksay */
  }
}

export function clearGithubBackupConfig(): void {
  try {
    localStorage.removeItem(GH_CONFIG_KEY);
  } catch {
    /* yoksay */
  }
}

/** Belirtecin kaydedildiği adres (güvenli seçim için) */
export const GH_TOKEN_URL =
  'https://github.com/settings/personal-access-tokens/new';

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------

/** UTF-8 uyumlu base64 (büyük metinlerde parça parça çevirir). */
function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

function fromBase64(b64: string): string {
  const clean = b64.replace(/\s/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function apiUrl(cfg: GithubBackupConfig, path: string): string {
  const clean = path.replace(/^\/+/, '');
  return `https://api.github.com/repos/${cfg.owner}/${cfg.repo}/contents/${clean}`;
}

function headers(cfg: GithubBackupConfig): Record<string, string> {
  return {
    Authorization: `Bearer ${cfg.token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'Content-Type': 'application/json',
  };
}

/** GitHub hata yanıtından okunabilir mesaj üretir. */
async function readError(res: Response): Promise<string> {
  try {
    const body = await res.json();
    if (body?.message) {
      if (res.status === 401) return 'Belirteç geçersiz veya süresi dolmuş (401).';
      if (res.status === 403) return `Yetki yok (403): ${body.message}`;
      if (res.status === 404)
        return 'Depo/klasör bulunamadı veya belirtecin bu depoya erişimi yok (404).';
      if (res.status === 409) return 'Çakışma (409): aynı isimde dosya var.';
      if (res.status === 422) return `İstek reddedildi (422): ${body.message}`;
      return `${res.status}: ${body.message}`;
    }
  } catch {
    /* yoksay */
  }
  return `GitHub isteği başarısız (${res.status}).`;
}

export interface GithubBackupFile {
  name: string;
  path: string;
  sizeKb: number;
  savedAt: string | null;
}

/** Yedeği GitHub'a yükler. Dosya adı: nobetpro-yedek-YYYY-MM-DD_HHmm.json */
export async function uploadBackupToGithub(
  state: AppState,
  label?: string
): Promise<{ ok: boolean; path?: string; error?: string }> {
  const cfg = getGithubBackupConfig();
  if (!cfg) return { ok: false, error: 'GitHub yedekleme ayarları yok (belirteç girilmemiş).' };

  try {
    const now = new Date();
    const hhmm = `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;
    const slug = (label || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24);
    const fileName = `nobetpro-yedek-${toLocalDateISO(now)}_${hhmm}${slug ? `_${slug}` : ''}.json`;
    const fullPath = `${cfg.dir}/${fileName}`;

    const payload = JSON.stringify(state, null, 2);
    const body = {
      message: `backup: ${fileName}`,
      content: toBase64(payload),
      branch: cfg.branch,
    };

    const res = await fetch(apiUrl(cfg, fullPath), {
      method: 'PUT',
      headers: headers(cfg),
      body: JSON.stringify(body),
    });

    if (!res.ok) return { ok: false, error: await readError(res) };
    return { ok: true, path: fullPath };
  } catch (e) {
    return { ok: false, error: `Ağ hatası: ${(e as Error).message}` };
  }
}

/** Depodaki yedek dosyalarını listeler (en yeni önce). */
export async function listGithubBackups(): Promise<{
  ok: boolean;
  files: GithubBackupFile[];
  error?: string;
}> {
  const cfg = getGithubBackupConfig();
  if (!cfg) return { ok: false, files: [], error: 'GitHub yedekleme ayarları yok.' };

  try {
    const res = await fetch(`${apiUrl(cfg, cfg.dir)}?ref=${encodeURIComponent(cfg.branch)}`, {
      headers: headers(cfg),
    });

    if (res.status === 404) return { ok: true, files: [] }; // klasör henüz yok
    if (!res.ok) return { ok: false, files: [], error: await readError(res) };

    const items = await res.json();
    if (!Array.isArray(items)) return { ok: true, files: [] };

    const files: GithubBackupFile[] = items
      .filter((it: any) => it?.type === 'file' && String(it.name).endsWith('.json'))
      .map((it: any) => {
        const m = /nobetpro-yedek-(\d{4}-\d{2}-\d{2})_(\d{2})(\d{2})/.exec(String(it.name));
        return {
          name: String(it.name),
          path: String(it.path),
          sizeKb: Math.max(1, Math.round((it.size || 0) / 1024)),
          savedAt: m ? `${m[1]} ${m[2]}:${m[3]}` : null,
        };
      })
      .sort((a, b) => b.name.localeCompare(a.name));

    return { ok: true, files };
  } catch (e) {
    return { ok: false, files: [], error: `Ağ hatası: ${(e as Error).message}` };
  }
}

/** Depodaki bir yedeğin içeriğini (JSON metni) indirir. */
export async function fetchGithubBackup(
  path: string
): Promise<{ ok: boolean; content?: string; error?: string }> {
  const cfg = getGithubBackupConfig();
  if (!cfg) return { ok: false, error: 'GitHub yedekleme ayarları yok.' };

  try {
    const res = await fetch(`${apiUrl(cfg, path)}?ref=${encodeURIComponent(cfg.branch)}`, {
      headers: headers(cfg),
    });
    if (!res.ok) return { ok: false, error: await readError(res) };

    const body = await res.json();
    if (!body?.content) return { ok: false, error: 'Yedek içeriği okunamadı.' };
    return { ok: true, content: fromBase64(String(body.content)) };
  } catch (e) {
    return { ok: false, error: `Ağ hatası: ${(e as Error).message}` };
  }
}

// ---------------------------------------------------------------------------
// Bulut Senkronizasyonu (Otomatik)
// ---------------------------------------------------------------------------

const SYNC_FILE_NAME = 'nobetpro-cloud-sync.json';

/** Bulut senkronizasyon dosyasını (nobetpro-cloud-sync.json) GitHub'a yükler (üzerine yazar). */
export async function syncAppStateWithGithub(
  state: AppState
): Promise<{ ok: boolean; error?: string }> {
  const cfg = getGithubBackupConfig();
  if (!cfg) return { ok: false, error: 'GitHub yapılandırması eksik.' };

  try {
    const fullPath = `${cfg.dir}/${SYNC_FILE_NAME}`;
    
    // Önce varsa mevcut dosyanın SHA'sını al (güncelleme için şart)
    let sha: string | undefined;
    const checkRes = await fetch(apiUrl(cfg, fullPath), { headers: headers(cfg) });
    if (checkRes.ok) {
      const info = await checkRes.json();
      sha = info.sha;
    }

    const payload = JSON.stringify({
      ...state,
      lastCloudSyncAt: new Date().toISOString()
    }, null, 2);

    const body = {
      message: 'cloud-sync: update latest state',
      content: toBase64(payload),
      branch: cfg.branch,
      sha, // varsa ekle (update), yoksa yeni oluşturur (create)
    };

    const res = await fetch(apiUrl(cfg, fullPath), {
      method: 'PUT',
      headers: headers(cfg),
      body: JSON.stringify(body),
    });

    if (!res.ok) return { ok: false, error: await readError(res) };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** GitHub'daki en güncel senkron dosyasını indirir. */
export async function getLatestSyncFromGithub(): Promise<{
  ok: boolean;
  state?: AppState;
  error?: string;
}> {
  const cfg = getGithubBackupConfig();
  if (!cfg) return { ok: false, error: 'GitHub yapılandırması eksik.' };

  try {
    const fullPath = `${cfg.dir}/${SYNC_FILE_NAME}`;
    const res = await fetch(`${apiUrl(cfg, fullPath)}?ref=${encodeURIComponent(cfg.branch)}`, {
      headers: headers(cfg),
    });
    
    if (res.status === 404) return { ok: false, error: 'Senkronizasyon dosyası henüz yok.' };
    if (!res.ok) return { ok: false, error: await readError(res) };

    const body = await res.json();
    const content = fromBase64(String(body.content));
    const parsed = JSON.parse(content);

    return { ok: true, state: parsed };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
