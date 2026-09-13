/**
 * NÖBET TAKAS TALEBİ — sunucu iletişimi (tarayıcı)
 * -------------------------------------------------
 * Talep kaydı okulun PRIVATE deposunda saklanır (`swap-requests/{id}.json`).
 * Kişisel veri yoktur: ad, tarih, nöbet yeri ve gerekçe.
 */

import type { SwapRequest } from '../lib/swapRequests';

const API = '/api/requests';

export interface SwapApiResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

async function post<T>(action: string, body: unknown): Promise<SwapApiResult<T>> {
  try {
    const res = await fetch(`${API}?action=${encodeURIComponent(action)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => null)) as
      | { ok?: boolean; error?: string; request?: T }
      | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Sunucu hatası (${res.status}).` };
    }
    return { ok: true, data: (data.request ?? (data as unknown as T)) as T };
  } catch (e) {
    return { ok: false, error: `Ağ hatası: ${(e as Error).message}` };
  }
}

/** Yeni takas talebi oluşturur (1/2). */
export async function createSwapRequest(payload: {
  planId: string;
  schoolName?: string;
  planTitle?: string;
  from: SwapRequest['from'];
  to: SwapRequest['to'];
  reason: string;
}): Promise<SwapApiResult<SwapRequest>> {
  return post<SwapRequest>('create', payload);
}

/** 2. öğretmenin onayı/reddi (2/2). */
export async function decideSwapAsPeer(
  id: string,
  teacherId: string,
  approve: boolean
): Promise<SwapApiResult<SwapRequest>> {
  return post<SwapRequest>('peer', { id, teacherId, approve });
}

/** İdare onayı — kurum kodu ile. */
export async function approveSwapAsAdmin(
  id: string,
  code: string
): Promise<SwapApiResult<SwapRequest>> {
  return post<SwapRequest>('admin', { id, code });
}

/** Kurum kodunu tanımlar/değiştirir (özet olarak sunucuda saklanır). */
export async function setApprovalCode(
  code: string,
  currentCode?: string
): Promise<SwapApiResult<null>> {
  return post<null>('setcode', { code, currentCode });
}

/** Kurum kodu tanımlı mı? */
export async function fetchApprovalConfig(): Promise<{ ok: boolean; configured: boolean }> {
  try {
    const res = await fetch(`${API}?action=config`);
    const data = await res.json().catch(() => null);
    return { ok: !!data?.ok, configured: !!data?.configured };
  } catch {
    return { ok: false, configured: false };
  }
}

/** Bir plana ait talepler. */
export async function fetchSwapRequests(planId: string): Promise<SwapApiResult<SwapRequest[]>> {
  try {
    const res = await fetch(`${API}?planId=${encodeURIComponent(planId)}`);
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) return { ok: false, error: data?.error || `Sunucu hatası (${res.status}).` };
    return { ok: true, data: Array.isArray(data.requests) ? data.requests : [] };
  } catch (e) {
    return { ok: false, error: `Ağ hatası: ${(e as Error).message}` };
  }
}

/** Tek talep (WhatsApp'tan gelen idare onay linki için). */
export async function fetchSwapRequest(id: string): Promise<SwapApiResult<SwapRequest>> {
  try {
    const res = await fetch(`${API}?id=${encodeURIComponent(id)}`);
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) return { ok: false, error: data?.error || `Sunucu hatası (${res.status}).` };
    return { ok: true, data: data.request as SwapRequest };
  } catch (e) {
    return { ok: false, error: `Ağ hatası: ${(e as Error).message}` };
  }
}

/** Talebi çizelgeye işlendi olarak işaretler (yönetici cihazı). */
export async function markSwapApplied(
  id: string
): Promise<SwapApiResult<SwapRequest>> {
  return post<SwapRequest>('applied', { id });
}
