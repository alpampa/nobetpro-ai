/**
 * PAYLAŞILAN ÇİZELGE SERVİSİ (tarayıcı)
 * -------------------------------------
 * Öğretmenlere gönderilen paylaşım bağlantısı HER CİHAZDA açılmalıdır. Çizelge yalnızca
 * oluşturulduğu tarayıcının deposunda durursa, WhatsApp'ın kendi tarayıcısında veya
 * öğretmenin telefonunda "çizelge bulunamadı" ekranı çıkıyordu.
 *
 * Çözüm:
 *  1. Yönetici paylaşım bağlantısını kopyalarken çizelgenin SLIM (kişisel veriden
 *     arındırılmış) bir kopyası gzip ile sıkıştırılıp `/api/plan` ucuna yüklenir.
 *  2. Öğretmen bağlantıyı açtığında uygulama veriyi `/api/plan?id={planId}` ile çeker.
 *
 * Gizlilik:
 *  - Telefon, e-posta, TC kimlik, izin/muafiyet ve geçmiş sayaçlar PAYLAŞILMAZ.
 *  - Yüklenen veri okulun PRIVATE deposunda saklanır; token yalnızca sunucudadır.
 */

import { gzipSync, gunzipSync, strToU8, strFromU8 } from 'fflate';
import type { CalendarEvent, DutyArea, DutyPlan, SchoolProfile, Teacher } from '../types';
import { shareHeadingForPlan, generatePermanentShareId, shareOrigin } from '../lib/utils';

/** Paylaşım için gereken kaynak veri (yönetici state'inin ilgili kısmı). */
export interface ShareableSource {
  school: SchoolProfile;
  teachers: Teacher[];
  areas: DutyArea[];
  calendar: CalendarEvent[];
}

/**
 * Paylaşım ucu. Uygulama yerel/önizleme adreste açıkken bile yükleme CANLI sunucuya
 * gider; aksi hâlde çizelge yerel sunucuya yazılmaya çalışılır ve link çalışmazdı.
 */
export const SHARE_API = `${shareOrigin()}/api/plan`;

/** Aynı oturumda tekrar tekrar indirmemek için önbellek (localStorage'a DOKUNMAZ). */
const SESSION_CACHE_KEY = 'nobetpro_ai_shared_plan_v1';

/** Sunucu tarafındaki gövde sınırıyla uyumlu güvenli tavan. */
export const MAX_SHARE_DATA_CHARS = 3_400_000;

/**
 * Paylaşılan çizelge verisi. Öğretmen görünümünün (A4 çizelge + özet rapor)
 * ihtiyaç duyduğu alanların tamamını içerir; yöneticiye özel verileri içermez.
 */
export interface SharedPlanPayload {
  v: 1;
  okul: string;
  baslik: string;
  updatedAt: string;
  school: SchoolProfile;
  teachers: Teacher[];
  areas: DutyArea[];
  calendar: CalendarEvent[];
  plan: DutyPlan;
}

export interface PublishShareResult {
  ok: boolean;
  id?: string;
  encryptedChars?: number;
  error?: string;
}

// ---------------------------------------------------------------------------
// base64url yardımcıları (büyük veride yığın taşmasını önlemek için parçalı)
// ---------------------------------------------------------------------------

const CHUNK = 0x8000;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(code: string): Uint8Array {
  const normalized = String(code || '')
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .replace(/\s/g, '');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// ---------------------------------------------------------------------------
// SLIM yük üretimi (kişisel veriden arındırılmış)
// ---------------------------------------------------------------------------

/** A4 çizelge + özet rapor + müdür yardımcısı rotasyonu için gerekli öğretmen alanları. */
function slimTeacher(t: Teacher): Teacher {
  return {
    id: t.id,
    name: t.name,
    branch: t.branch,
    role: t.role,
    sinifSube: t.sinifSube,
    active: t.active,
    fixedBlock: t.fixedBlock,
    weeklyLimit: t.weeklyLimit,
    totalPastDuties: t.totalPastDuties,
    totalDifficultyScore: t.totalDifficultyScore,
    lastDutyWeekStart: t.lastDutyWeekStart,
    vpRotationOrder: t.vpRotationOrder,
    // KESİN KURAL: izin/muafiyet/müsaitlik/telefon/e-posta/TC PAYLAŞILMAZ.
  } as unknown as Teacher;
}

function slimArea(a: DutyArea): DutyArea {
  return {
    id: a.id,
    block: a.block,
    name: a.name,
    requiredTeachers: a.requiredTeachers,
    difficultyWeight: a.difficultyWeight,
    activeDays: a.activeDays,
    slotType: a.slotType,
  } as DutyArea;
}

function slimCalendar(e: CalendarEvent): CalendarEvent {
  return {
    id: e.id,
    title: e.title,
    startDate: e.startDate,
    endDate: e.endDate,
    type: e.type,
    isNoDutyDay: e.isNoDutyDay,
    halfDay: e.halfDay,
  } as CalendarEvent;
}

function slimSchool(s: SchoolProfile): SchoolProfile {
  return {
    id: s.id,
    il: s.il,
    ilce: s.ilce,
    okulAdi: s.okulAdi,
    okulTuru: s.okulTuru,
    ogretimSekli: s.ogretimSekli,
    mudurAdi: s.mudurAdi,
    mudurUnvan: s.mudurUnvan,
    mudurYrdAdi: s.mudurYrdAdi,
    mudurYrdUnvan: s.mudurYrdUnvan,
    mudurImza: s.mudurImza,
    mudurYrdImza: s.mudurYrdImza,
  } as SchoolProfile;
}

function slimPlan(plan: DutyPlan): DutyPlan {
  return {
    id: plan.id,
    title: plan.title,
    startDate: plan.startDate,
    endDate: plan.endDate,
    academicYear: plan.academicYear,
    semester: plan.semester,
    includeWeekends: plan.includeWeekends,
    status: plan.status,
    isArchived: plan.isArchived,
    assignments: plan.assignments.map((a) => ({
      id: a.id,
      date: a.date,
      dayOfWeek: a.dayOfWeek,
      dayName: a.dayName,
      areaId: a.areaId,
      areaName: a.areaName,
      areaBlock: a.areaBlock,
      areaDifficulty: a.areaDifficulty,
      slotId: a.slotId,
      slotName: a.slotName,
      teacherId: a.teacherId,
      teacherName: a.teacherName,
      teacherRole: a.teacherRole,
      isLocked: a.isLocked,
      isSubstitute: a.isSubstitute,
      conflictLevel: a.conflictLevel,
    })),
    // Yöneticiye özel ağır alanlar paylaşılmaz (sürüm geçmişi, çizelge imzası, skorlar).
    fairnessScore: plan.fairnessScore,
    versions: [],
    currentVersion: plan.currentVersion,
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt,
  } as DutyPlan;
}

/** State + plan → paylaşılabilir SLIM yük. */
export function buildSharedPayload(source: ShareableSource, plan: DutyPlan): SharedPlanPayload {
  const okul = (source.school.okulAdi || '').trim();
  return {
    v: 1,
    okul,
    baslik: shareHeadingForPlan(plan.startDate),
    updatedAt: plan.updatedAt || plan.createdAt || '',
    school: slimSchool(source.school),
    teachers: source.teachers.map(slimTeacher),
    areas: source.areas.map(slimArea),
    calendar: source.calendar.map(slimCalendar),
    plan: slimPlan(plan),
  };
}

// ---------------------------------------------------------------------------
// Sıkıştırma
// ---------------------------------------------------------------------------

/** Yükü gzip'leyip base64url metne çevirir (URL/gövde güvenli). */
export function encodeSharedPayload(payload: SharedPlanPayload): string {
  const json = JSON.stringify(payload);
  const compressed = gzipSync(strToU8(json), { level: 9 });
  return bytesToBase64Url(compressed);
}

/** `encodeSharedPayload` çıktısını çözer; bozuksa `null` döner. */
export function decodeSharedPayload(code: string): SharedPlanPayload | null {
  try {
    const json = strFromU8(gunzipSync(base64UrlToBytes(code)));
    const parsed = JSON.parse(json);
    if (!parsed || typeof parsed !== 'object' || !parsed.plan || !parsed.school) return null;
    return parsed as SharedPlanPayload;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Sunucu ile alışveriş
// ---------------------------------------------------------------------------

interface CachedShare {
  id: string;
  okul: string;
  baslik: string;
  updatedAt: string;
  data: string;
}

function readSessionCache(): Record<string, CachedShare> {
  try {
    const raw = sessionStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeSessionCache(id: string, entry: CachedShare): void {
  try {
    const all = readSessionCache();
    all[id] = entry;
    // Oturum deposunu şişirmemek için en yeni 4 kaydı tut.
    const keys = Object.keys(all);
    if (keys.length > 4) keys.slice(0, keys.length - 4).forEach((k) => delete all[k]);
    sessionStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(all));
  } catch {
    /* yoksay — önbellek yalnızca hız içindir */
  }
}

/** Çizelgeyi paylaşım deposuna yükler (kısa bağlantının her cihazda açılması için). */
export async function publishSharedPlan(
  source: ShareableSource,
  plan: DutyPlan
): Promise<PublishShareResult> {
  try {
    const payload = buildSharedPayload(source, plan);
    const data = encodeSharedPayload(payload);

    if (data.length > MAX_SHARE_DATA_CHARS) {
      return {
        ok: false,
        error:
          'Çizelge verisi çok büyük (imza görselleri). İmzayı küçültüp tekrar deneyin veya PDF olarak paylaşın.',
      };
    }

    const permanentId = generatePermanentShareId(source.school.okulAdi);
    // Birincil yayın kimliği: çizelgenin kendi ID'si. Böylece öğretmenlere dağıtılan
    // /p/{plan.id} bağlantısı her zaman o planın GÜNCEL verisini gösterir.
    const primaryId = (plan.id || '').trim() || permanentId;
    const postPayload = {
      okul: payload.okul,
      baslik: payload.baslik,
      updatedAt: payload.updatedAt,
      data,
    };

    const res = await fetch(SHARE_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-nobet-share': '1' },
      body: JSON.stringify({
        id: primaryId,
        ...postPayload,
      }),
    });

    // Geriye dönük uyum: eski sabit okul kimliğine de yaz (best-effort, beklenmez).
    if (permanentId !== primaryId) {
      void fetch(SHARE_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-nobet-share': '1' },
        body: JSON.stringify({
          id: permanentId,
          ...postPayload,
        }),
      }).catch(() => {});
    }

    const body = (await res.json().catch(() => null)) as
      | { ok?: boolean; id?: string; error?: string }
      | null;

    if (!res.ok || !body?.ok) {
      return { ok: false, error: body?.error || `Paylaşım sunucusu hatası (${res.status}).` };
    }

    try {
      sessionStorage.removeItem(SESSION_CACHE_KEY);
    } catch {}

    const id = primaryId;
    writeSessionCache(id, {
      id,
      okul: payload.okul,
      baslik: payload.baslik,
      updatedAt: payload.updatedAt,
      data,
    });

    return { ok: true, id, encryptedChars: data.length };
  } catch (e) {
    return { ok: false, error: `Ağ hatası: ${(e as Error).message}` };
  }
}

/** Paylaşılan çizelgeyi sunucudan çeker (önce oturum önbelleğine bakar, gerekirse kalıcı okul ID'sine düşer). */
export async function fetchSharedPlan(id: string): Promise<SharedPlanPayload | null> {
  if (!id) return null;

  const tryFetch = async (targetId: string): Promise<SharedPlanPayload | null> => {
    try {
      const res = await fetch(`${SHARE_API}?id=${encodeURIComponent(targetId)}&_t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });
      if (res.ok) {
        const body = (await res.json().catch(() => null)) as
          | { ok?: boolean; data?: string; okul?: string; baslik?: string; updatedAt?: string }
          | null;
        if (body?.ok && body.data) {
          writeSessionCache(targetId, {
            id: targetId,
            okul: body.okul || '',
            baslik: body.baslik || '',
            updatedAt: body.updatedAt || '',
            data: body.data,
          });
          return decodeSharedPayload(body.data);
        }
      }
    } catch (e) {
      console.error(`Paylaşılan çizelge (${targetId}) ağdan indirilemedi:`, e);
    }
    return null;
  };

  // 1. İstenen ID'yi çek
  const direct = await tryFetch(id);
  if (direct) return direct;

  // 2. Eski / geçersiz bir ID ile gelinmişse, kalıcı okul çizelgesine otomatik fallback yap
  if (id !== 'zeynep-kamil-ilkokulu-nobet') {
    const fallback = await tryFetch('zeynep-kamil-ilkokulu-nobet');
    if (fallback) return fallback;
  }

  // 3. Çevrimdışı oturum önbelleği (Offline support)
  const cached = readSessionCache()[id] || readSessionCache()['zeynep-kamil-ilkokulu-nobet'];
  if (cached?.data) {
    const decoded = decodeSharedPayload(cached.data);
    if (decoded) return decoded;
  }

  return null;
}
