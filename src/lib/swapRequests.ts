/**
 * NÖBET TAKAS TALEBİ — model, teknik mesaj ve takas uygulama
 * ---------------------------------------------------------
 * ÖZEL DURUM KURALI: Onaylanan takas **hesaplama algoritmasına dokunmaz**; yalnızca
 * iki nöbet hücresi yer değiştirir (nöbet sayıları aynı kalır → adalet bozulmaz).
 * Takas edilen hücreler `isLocked` + `swapApproved` ile işaretlenir; yeniden
 * hesaplamada rotasyon onarımı onlara DOKUNMAZ.
 */

import type { DutyAssignment, DutyPlan, Teacher } from '../types';
import { formatDistrictLine, getDayNameTR, teacherBlock } from './utils';

export interface SwapDuty {
  date: string;
  areaId: string;
  areaName: string;
  areaBlock: string;
}

export interface SwapParty {
  teacherId: string;
  teacherName: string;
  duty: SwapDuty;
  /** Onay zamanı (ISO) */
  approvedAt?: string;
  /** Red zamanı (ISO) */
  rejectedAt?: string;
}

export type SwapStatus = 'pending_peer' | 'pending_admin' | 'approved' | 'rejected';

export interface SwapRequest {
  v: number;
  id: string;
  planId: string;
  schoolName?: string;
  /** Antet için: ilçe (ör. "Üsküdar") — "T.C. / … KAYMAKAMLIĞI" satırı */
  ilce?: string;
  /** İl (kayıt amaçlı) */
  il?: string;
  planTitle?: string;
  /** Çizelge tarih aralığı: "14.09.2026 — 02.10.2026" (mesaj başlığında) */
  planRange?: string;
  from: SwapParty;
  to: SwapParty;
  reason: string;
  status: SwapStatus;
  adminApprovedAt?: string;
  /** Yönetici panelinde çizelgeye işlendi mi? */
  appliedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export const SWAP_STATUS_LABEL: Record<SwapStatus, string> = {
  pending_peer: '1/2 · Karşı öğretmen onayı bekleniyor',
  pending_admin: '2/2 · İdare onayı bekleniyor',
  approved: 'İdare onayladı',
  rejected: 'Reddedildi',
};

/**
 * Takas akışının ekranda gösterilen açıklaması (tek doğruluk kaynağı).
 * Akış: iki öğretmen karşılıklı talep → geçerli mazeret → öğretmen kanalından idareye mesaj
 * → okul idaresi onayı.
 */
export const SWAP_FLOW_DESCRIPTION =
  'İki öğretmen karşılıklı olarak kendi isimlerini seçip talep oluşturur · geçerli mazeret yazılır · ' +
  'öğretmen kanalından okul idaresine mesaj gönderilir · okul idaresi onaylar.';

/** Kademe (birim) adı: nöbet değişimi yalnızca KENDİ kademesi içinde yapılabilir. */
export function swapUnitOf(teacher: Teacher | undefined): string {
  return teacher ? teacherBlock(teacher) : '';
}

/** Ekranda kısa nöbet etiketi: "14.09.2026 · Bahçe ve Bina Girişi" */
export function formatSwapDuty(duty: SwapDuty): string {
  const [y, m, d] = (duty.date || '').split('-');
  const date = d && m && y ? `${d}.${m}.${y}` : duty.date || '-';
  return `${date} · ${duty.areaName || '-'}`;
}

/** Öğretmenin kendi nöbetlerinden takas seçeneği üretir. */
export function swapOptionsForTeacher(
  assignments: DutyAssignment[],
  teacherId: string
): SwapDuty[] {
  return assignments
    .filter((a) => a.teacherId === teacherId)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((a) => ({
      date: a.date,
      areaId: a.areaId,
      areaName: a.areaName,
      areaBlock: a.areaBlock,
    }));
}

/**
 * Karşı taraf için seçilebilecek nöbetler.
 *
 * KESİN KURAL: **Her kademe kendi içinde** nöbet değişimi yapar. Öğretmen yalnızca KENDİ
 * kademesindeki (İlkokul / Okul Öncesi / Özel Eğitim) nöbetleri listede görür; uygun olmayan
 * kademelerin nöbetleri listede **görünmez**.
 */
export function swapTargetsFrom(
  assignments: DutyAssignment[],
  teachers: Teacher[],
  ownTeacherId: string
): { duty: SwapDuty; teacher: { id: string; name: string } }[] {
  const me = teachers.find((t) => t.id === ownTeacherId);
  const myBlock = swapUnitOf(me);

  return assignments
    .filter((a) => a.teacherId && a.teacherId !== ownTeacherId)
    .filter((a) => !myBlock || a.areaBlock === myBlock)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((a) => ({
      duty: {
        date: a.date,
        areaId: a.areaId,
        areaName: a.areaName,
        areaBlock: a.areaBlock,
      },
      teacher: {
        id: a.teacherId as string,
        name: teachers.find((t) => t.id === a.teacherId)?.name || a.teacherName,
      },
    }));
}

/**
 * SİSTEMİN ÜRETTİĞİ TEKNİK MESAJ (WhatsApp ile idareye gönderilir).
 * Metin, talep + iki öğretmen onayı + kurum kodu ile onay yönergesini içerir.
 */
export function buildSwapRequestMessage(req: SwapRequest, approveUrl: string): string {
  const stamp = (iso?: string) => {
    if (!iso) return '-';
    const dt = new Date(iso);
    if (isNaN(dt.getTime())) return '-';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(dt.getDate())}.${pad(dt.getMonth() + 1)}.${dt.getFullYear()} ${pad(
      dt.getHours()
    )}:${pad(dt.getMinutes())}`;
  };

  /** "14.09.2026 Pazartesi · 1. ve 2. Kat" */
  const formalDuty = (duty: SwapDuty) => {
    const [y, m, d] = (duty.date || '').split('-');
    const date = d && m && y ? `${d}.${m}.${y}` : duty.date || '-';
    const day = duty.date ? getDayNameTR(duty.date) : '';
    return `${date}${day ? ` ${day}` : ''} · ${duty.areaName || '-'}`;
  };

  const district = formatDistrictLine(req.ilce || '');
  const school = (req.schoolName || '').trim();
  const reason = (req.reason || '').replace(/\s*arz ederim\.?\s*$/i, '').trim();

  const lines = [
    'T.C.',
    ...(district ? [district] : []),
    school ? `${school.toLocaleUpperCase('tr-TR')} MÜDÜRLÜĞÜNE` : 'OKUL MÜDÜRLÜĞÜNE',
    '',
    `Konu    : Öğretmen Nöbet Değişimi Talebi${req.planRange ? ` — ${req.planRange}` : ''}`,
    `Talep No: ${req.id}`,
    '',
    'Sayın Müdürlüğümüze,',
    '',
    `${
      req.planTitle || 'Nöbet çizelgesi'
    } kapsamında, aşağıda bilgileri belirtilen nöbet değişiminin yapılmasını arz ederiz.`,
    '',
    '1) DEĞİŞİM BİLGİLERİ',
    `   Talep Sahibi   : ${req.from.teacherName}${req.from.duty.areaBlock ? ` (${req.from.duty.areaBlock})` : ''}`,
    `   Nöbeti         : ${formalDuty(req.from.duty)}`,
    `   Karşı Öğretmen : ${req.to.teacherName}${req.to.duty.areaBlock ? ` (${req.to.duty.areaBlock})` : ''}`,
    `   Nöbeti         : ${formalDuty(req.to.duty)}`,
    '',
    '2) MAZERET',
    `   ${reason} Nöbet değişiminin yapılmasını arz ederim.`,
    '',
    '3) ONAYLAR',
    `   Talep Sahibi   : ${req.from.teacherName} — ${stamp(req.from.approvedAt)}`,
    `   Karşı Öğretmen : ${req.to.teacherName} — ${stamp(req.to.approvedAt)}`,
    '',
    '4) OKUL İDARESİ ONAYI',
    `   Onay ekranı: ${approveUrl}`,
    '   (Bağlantıyı açıp idare onay kodunu girerek nöbet değişimini onaylayabilirsiniz.)',
    '',
    'Gereğini bilgilerinize arz ederiz.',
  ];
  return lines.join('\n');
}

/** İdare onay ekranının bağlantısı (öğretmen linki + talep kimliği). */
export function buildSwapApproveUrl(planId: string, requestId: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/p/${encodeURIComponent(planId)}?talep=${encodeURIComponent(requestId)}`;
}

/**
 * ONAYLANAN TAKASI ÇİZELGEYE İŞLER.
 * - Yalnızca iki hücrenin öğretmeni yer değiştirir (nöbet sayıları değişmez).
 * - İki hücre kilitlenir ve `swapApproved` ile işaretlenir → rotasyon onarımı dokunamaz.
 * - Hesaplama algoritması ÇALIŞTIRILMAZ.
 */
export function applySwapToPlan(plan: DutyPlan, req: SwapRequest): DutyPlan {
  const a = plan.assignments.find(
    (x) => x.date === req.from.duty.date && x.areaId === req.from.duty.areaId
  );
  const b = plan.assignments.find(
    (x) => x.date === req.to.duty.date && x.areaId === req.to.duty.areaId
  );
  if (!a || !b) return plan;

  const assignments = plan.assignments.map((x) => {
    if (x.id === a.id) {
      return {
        ...x,
        teacherId: b.teacherId,
        teacherName: b.teacherName,
        teacherRole: b.teacherRole,
        isLocked: true,
        swapApproved: true,
        explanation: `İdare onaylı nöbet değişimi (#${req.id}) — ${req.from.teacherName} ⇄ ${req.to.teacherName}`,
      } as DutyAssignment;
    }
    if (x.id === b.id) {
      return {
        ...x,
        teacherId: a.teacherId,
        teacherName: a.teacherName,
        teacherRole: a.teacherRole,
        isLocked: true,
        swapApproved: true,
        explanation: `İdare onaylı nöbet değişimi (#${req.id}) — ${req.from.teacherName} ⇄ ${req.to.teacherName}`,
      } as DutyAssignment;
    }
    return x;
  });

  return { ...plan, assignments, updatedAt: new Date().toISOString() };
}

/** Bir talebin hangi öğretmenleri ilgilendirdiğini söyler. */
export function swapInvolvesTeacher(req: SwapRequest, teacherId: string): boolean {
  return req.from.teacherId === teacherId || req.to.teacherId === teacherId;
}

/** Öğretmen ekranında gösterilecek "onayımı bekleyen" talepler. */
export function peerPendingFor(reqs: SwapRequest[], teacherId: string): SwapRequest[] {
  return reqs.filter((r) => r.status === 'pending_peer' && r.to.teacherId === teacherId);
}
