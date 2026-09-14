/**
 * YÖNETİCİ GİRİŞİ — sunucu iletişimi (tarayıcı)
 * ============================================
 * Google ID belirteci `/api/auth?action=verify` ile **sunucuda imza düzeyinde** doğrulanır.
 * Sunucu deposu yapılandırılmamışsa istemci yerel (aud/iss/süre) kontrolüne düşer; bu durum
 * kullanıcıya açıkça bildirilir.
 */

import type { GoogleIdentity } from '../lib/adminAuth';

const API = '/api/auth';

export interface AuthApiResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  /** Sunucu deposu yapılandırılmamış → istemci yerel doğrulamaya düşebilir. */
  fallback?: boolean;
}

async function post<T>(action: string, body: unknown): Promise<AuthApiResult<T>> {
  try {
    const res = await fetch(`${API}?action=${encodeURIComponent(action)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as
      | ({ ok?: boolean; error?: string; fallback?: boolean } & Record<string, unknown>)
      | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        error: data?.error || `Sunucu hatası (${res.status}).`,
        fallback: !!data?.fallback,
      };
    }
    return { ok: true, data: data as unknown as T };
  } catch (e) {
    return { ok: false, error: `Ağ hatası: ${(e as Error).message}`, fallback: true };
  }
}

export interface AuthConfig {
  clientId: string;
  allowedCount: number;
  configured: boolean;
}

/** Sunucudaki giriş yapılandırması (Client ID + yetkili hesap sayısı). */
export async function fetchAuthConfig(): Promise<AuthApiResult<AuthConfig>> {
  try {
    const res = await fetch(`${API}?action=config`);
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Sunucu hatası (${res.status}).`, fallback: true };
    }
    return {
      ok: true,
      data: {
        clientId: String(data.clientId || ''),
        allowedCount: Number(data.allowedCount || 0),
        configured: !!data.configured,
      },
    };
  } catch (e) {
    return { ok: false, error: `Ağ hatası: ${(e as Error).message}`, fallback: true };
  }
}

/** Google ID belirtecini sunucuda doğrular. */
export async function verifyGoogleCredential(
  credential: string
): Promise<AuthApiResult<{ identity: GoogleIdentity }>> {
  return post<{ identity: GoogleIdentity }>('verify', { credential });
}

/**
 * Kimlik belirtecini sunucuda doğrular.
 * `mode` yalnızca sunucuya ipucu verir (Firebase mi Google mı); sunucu belirteci kendi de
 * kontrol eder ve uygun doğrulamayı seçer.
 */
export async function verifyIdentityToken(
  credential: string,
  mode: 'firebase' | 'google'
): Promise<AuthApiResult<{ identity: GoogleIdentity }>> {
  return post<{ identity: GoogleIdentity }>('verify', { credential, mode });
}

/** İdare onay kodunu doğrular (acil giriş yolu). */
export async function verifyApprovalCode(code: string): Promise<AuthApiResult<null>> {
  return post<null>('idcode', { code });
}

/** Google giriş yapılandırmasını kaydeder (İdare Onay Kodu ile korunur). */
export async function saveAuthConfig(payload: {
  clientId: string;
  allowedEmails: string[];
  code: string;
  /** Yetki listesini AÇIKÇA boşalt (herkes girebilsin). Varsayılan: hayır. */
  clearAllowedEmails?: boolean;
}): Promise<AuthApiResult<{ allowedCount: number; keptExisting: boolean }>> {
  return post<{ allowedCount: number; keptExisting: boolean }>('setup', payload);
}
