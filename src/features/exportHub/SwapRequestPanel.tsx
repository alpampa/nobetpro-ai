import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import type { DutyPlan, SchoolProfile, Teacher } from '../../types';
import {
  SWAP_FLOW_DESCRIPTION,
  SWAP_STATUS_LABEL,
  buildSwapApproveUrl,
  buildSwapRequestMessage,
  formatSwapDuty,
  peerPendingFor,
  swapOptionsForTeacher,
  swapTargetsFrom,
  swapUnitOf,
  type SwapRequest,
} from '../../lib/swapRequests';
import {
  approveSwapAsAdmin,
  createSwapRequest,
  decideSwapAsPeer,
  fetchSwapRequest,
  fetchSwapRequests,
} from '../../services/swapRequestService';
import { shareTitleForPlan, formatDateTR } from '../../lib/utils';

interface SwapRequestPanelProps {
  plan: DutyPlan;
  teachers: Teacher[];
  /** Antet bilgileri için okul profili (okul adı, il/ilçe) */
  school: SchoolProfile;
  /** Ekranda kendi adını seçen / kişisel linkle gelen öğretmen */
  focusTeacherId?: string;
  /** WhatsApp'tan gelen İDARE onay linki (#cizelge=..&talep=..) */
  adminRequestId?: string;
}

/**
 * NÖBET TAKAS TALEBİ PANELİ (öğretmen ekranı)
 * ------------------------------------------
 * 1) Öğretmen talep oluşturur (kendi nöbeti ⇄ karşı nöbet + gerekçe)  → 1/2
 * 2) Karşı öğretmen kendi linkinde onaylar                            → 2/2
 * 3) Sistem teknik mesajı üretilir, WhatsApp ile idareye gönderilir
 * 4) Okul idaresi, mesajdaki linki açıp ONAY KODU ile onaylar
 */
export const SwapRequestPanel: React.FC<SwapRequestPanelProps> = ({
  plan,
  teachers,
  school,
  focusTeacherId,
  adminRequestId,
}) => {
  const [requests, setRequests] = useState<SwapRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [formStep, setFormStep] = useState<'own' | 'target' | 'reason'>('own');
  const [ownDutyKey, setOwnDutyKey] = useState('');
  const [targetKey, setTargetKey] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Okul idaresi onay ekranı (onay kodu) durumu */
  const [adminCode, setAdminCode] = useState('');
  const [adminTarget, setAdminTarget] = useState<SwapRequest | null>(null);

  const myTeacher = focusTeacherId ? teachers.find((t) => t.id === focusTeacherId) : undefined;
  const myDuties = focusTeacherId ? swapOptionsForTeacher(plan.assignments, focusTeacherId) : [];
  const targets = focusTeacherId ? swapTargetsFrom(plan.assignments, teachers, focusTeacherId) : [];

  const load = useCallback(async () => {
    // KVKK: yalnızca kendi taleplerimiz + onayımızı bekleyen talepler çekilir.
    if (!focusTeacherId) {
      setRequests([]);
      return;
    }
    setLoading(true);
    const res = await fetchSwapRequests(plan.id, { teacherId: focusTeacherId });
    setLoading(false);
    if (res.ok && res.data) setRequests(res.data);
  }, [plan.id, focusTeacherId]);

  useEffect(() => {
    void load();
  }, [load]);

  /** İdare onay linkiyle gelindiyse talebi yükle ve onay kartını aç. */
  useEffect(() => {
    if (!adminRequestId) {
      setAdminTarget(null);
      return;
    }
    let cancelled = false;
    void fetchSwapRequest(adminRequestId).then((res) => {
      if (cancelled) return;
      if (res.ok && res.data) setAdminTarget(res.data);
      else setError(res.error || 'Talep bulunamadı.');
    });
    return () => {
      cancelled = true;
    };
  }, [adminRequestId]);

  const parseKey = (key: string) => {
    const [date, areaId] = key.split('|');
    return { date, areaId };
  };

  const handleCreate = async () => {
    if (!myTeacher) {
      setError('Önce "Ben kimim?" listesinden adınızı seçin.');
      return;
    }
    const own = parseKey(ownDutyKey);
    const tgt = parseKey(targetKey);
    const ownEntry = myDuties.find((d) => d.date === own.date && d.areaId === own.areaId);
    const tgtEntry = targets.find((t) => t.duty.date === tgt.date && t.duty.areaId === tgt.areaId);
    if (!ownEntry || !tgtEntry) {
      setError('Lütfen değiştirmek istediğiniz iki nöbeti seçin.');
      return;
    }
    if (reason.trim().length < 10) {
      setError('Geçerli mazeret en az 10 karakter olmalıdır.');
      return;
    }
    setBusy(true);
    setError(null);
    const res = await createSwapRequest({
      planId: plan.id,
      schoolName: school.okulAdi,
      il: school.il,
      ilce: school.ilce,
      planTitle: shareTitleForPlan(school.okulAdi, plan.startDate),
      planRange: `${formatDateTR(plan.startDate)} — ${formatDateTR(plan.endDate)}`,
      from: {
        teacherId: myTeacher.id,
        teacherName: myTeacher.name,
        duty: ownEntry,
        approvedAt: new Date().toISOString(),
      },
      to: {
        teacherId: tgtEntry.teacher.id,
        teacherName: tgtEntry.teacher.name,
        duty: tgtEntry.duty,
      },
      reason: reason.trim(),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Talep gönderilemedi.');
      return;
    }
    setMessage(
      `Talebiniz oluşturuldu (#${res.data?.id}). Karşı öğretmen onayı bekleniyor (1/2).`
    );
    setFormOpen(false);
    setOwnDutyKey('');
    setTargetKey('');
    setReason('');
    setFormStep('own');
    void load();
  };

  const handlePeer = async (req: SwapRequest, approve: boolean) => {
    if (!myTeacher) return;
    setBusy(true);
    const res = await decideSwapAsPeer(req.id, myTeacher.id, approve);
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'İşlem yapılamadı.');
      return;
    }
    setMessage(
      approve
        ? `Talebi onayladınız (#${req.id}). Artık idare onayı bekleniyor (2/2).`
        : `Talebi reddettiniz (#${req.id}).`
    );
    void load();
  };

  const handleAdminApprove = async () => {
    if (!adminTarget) return;
    if (adminCode.trim().length < 4) {
      setError('İdare onay kodunu giriniz.');
      return;
    }
    setBusy(true);
    setError(null);
    const res = await approveSwapAsAdmin(adminTarget.id, adminCode.trim());
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Onaylanamadı.');
      return;
    }
    setAdminTarget(res.data || adminTarget);
    setMessage(
      `Talep okul idaresince onaylandı (#${adminTarget.id}). Çizelgeye işlenmesi için yönetici cihazında tek tuş gerekir.`
    );
    void load();
  };

  const handleSendToAdmin = async (req: SwapRequest) => {
    const approveUrl = buildSwapApproveUrl(req.planId, req.id);
    const text = buildSwapRequestMessage(req, approveUrl);
    setMessage(text);
    const nativeShare = (
      navigator as unknown as {
        share?: (d: { title?: string; text?: string }) => Promise<void>;
      }
    ).share;
    if (nativeShare) {
      try {
        await nativeShare.call(navigator, {
          title: `Nöbet Takas Talebi #${req.id}`,
          text,
        });
        return;
      } catch {
        /* kullanıcı iptal etti */
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setMessage(`${text}\n\n(Mesaj panoya kopyalandı.)`);
    } catch {
      /* mesaj zaten ekranda */
    }
  };

  const mine = requests.filter((r) => r.from.teacherId === focusTeacherId);
  const peerPending = focusTeacherId ? peerPendingFor(requests, focusTeacherId) : [];
  const readyToSend = requests.filter(
    (r) =>
      r.status === 'pending_admin' &&
      ((r.from.teacherId === focusTeacherId && !r.from.rejectedAt) ||
        r.to.teacherId === focusTeacherId) &&
      !r.appliedAt
  );

  return (
    <div className="no-print w-full rounded-2xl bg-white border-2 border-indigo-200 overflow-hidden font-sans">
      <div className="bg-indigo-50 px-4 py-2.5 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-black uppercase tracking-wider text-indigo-800">
          🔄 Nöbet Takas Talebi
        </span>
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-semibold text-slate-500">
            Yalnızca kendi kademeniz içinde
          </span>
          <Button
            onClick={() => setFormOpen((v) => !v)}
            variant="outline"
            size="sm"
            disabled={!focusTeacherId}
          >
            {formOpen ? 'Kapat' : 'Yeni Talep'}
          </Button>
        </div>
      </div>

      <div className="px-4 py-2 border-b border-indigo-100 bg-white">
        <p className="text-[10px] font-semibold leading-relaxed text-slate-600">
          ℹ️ {SWAP_FLOW_DESCRIPTION}
        </p>
        {myTeacher && (
          <p className="mt-0.5 text-[10px] font-bold text-indigo-700">
            Kademeniz: {swapUnitOf(myTeacher)} — değişim yalnızca bu kademedeki nöbetlerle yapılabilir.
          </p>
        )}
      </div>

      <div className="p-4 space-y-3">
        {!focusTeacherId && (
          <p className="text-[11px] text-slate-500">
            Talep oluşturmak veya onaylamak için yukarıdaki <b>“Ben kimim?”</b> listesinden
            adınızı seçin (kişisel linkte otomatik seçilidir).
          </p>
        )}

        {error && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-800">
            ⚠️ {error}
          </p>
        )}

        {/* İDARE ONAYI — WhatsApp mesajındaki linkle gelen ekran */}
        {adminTarget && (
          <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-3">
            <p className="text-[11px] font-black uppercase tracking-wider text-amber-800">
              Okul İdaresi Onayı — Talep #{adminTarget.id}
            </p>
            <p className="mt-1 text-[11px] font-semibold text-slate-700">
              {formatSwapDuty(adminTarget.from.duty)} — {adminTarget.from.teacherName}
              <br />⇄ {formatSwapDuty(adminTarget.to.duty)} — {adminTarget.to.teacherName}
            </p>
            <p className="mt-1 text-[10px] text-slate-600">Mazeret: {adminTarget.reason}</p>
            <p className="mt-1 text-[10px] font-bold text-slate-600">
              Durum: {SWAP_STATUS_LABEL[adminTarget.status]}
            </p>

            {adminTarget.status === 'pending_admin' ? (
              <div className="mt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  value={adminCode}
                  onChange={(e) => setAdminCode(e.target.value)}
                  inputMode="numeric"
                  placeholder="İdare onay kodu"
                  className="h-10 sm:h-9 w-full sm:w-44 rounded-lg border border-amber-300 bg-white px-3 sm:px-2 text-[12px] font-bold text-slate-800"
                />
                <Button
                  onClick={() => void handleAdminApprove()}
                  variant="success"
                  size="sm"
                  disabled={busy}
                  className="w-full sm:w-auto h-10 sm:h-9"
                >
                  ✅ Nöbet Değişimini Onayla
                </Button>
              </div>
            ) : adminTarget.status === 'approved' ? (
              <p className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-bold text-emerald-800">
                ✅ Talep okul idaresince onaylandı. Çizelgeye işlenmesi için yönetici cihazında uygulanır.
              </p>
            ) : (
              <p className="mt-2 text-[11px] font-semibold text-slate-600">
                Bu talep henüz iki öğretmen onayını tamamlamadı ya da reddedildi.
              </p>
            )}
          </div>
        )}

        {/* YENİ TALEP FORMU */}
        {formOpen && focusTeacherId && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
            {formStep === 'own' && (
              <>
                <p className="text-[11px] font-black text-slate-700">
                  1. Değiştirmek istediğiniz kendi nöbetinizi seçin
                </p>
                <select
                  value={ownDutyKey}
                  onChange={(e) => setOwnDutyKey(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-semibold"
                >
                  <option value="">Seçiniz…</option>
                  {myDuties.map((d) => (
                    <option key={`${d.date}|${d.areaId}`} value={`${d.date}|${d.areaId}`}>
                      {formatSwapDuty(d)}
                    </option>
                  ))}
                </select>
                <div className="flex justify-end">
                  <Button
                    onClick={() => setFormStep('target')}
                    variant="primary"
                    size="sm"
                    disabled={!ownDutyKey}
                  >
                    İleri
                  </Button>
                </div>
              </>
            )}

            {formStep === 'target' && (
              <>
                <p className="text-[11px] font-black text-slate-700">
                  2. Karşı nöbeti seçin (yalnızca kendi kademeniz){' '}
                  {myTeacher ? `— ${swapUnitOf(myTeacher)}` : ''}
                </p>
                <select
                  value={targetKey}
                  onChange={(e) => setTargetKey(e.target.value)}
                  className="h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-semibold"
                >
                  <option value="">Seçiniz…</option>
                  {targets.map((t) => (
                    <option key={`${t.duty.date}|${t.duty.areaId}`} value={`${t.duty.date}|${t.duty.areaId}`}>
                      {formatSwapDuty(t.duty)} — {t.teacher.name}
                    </option>
                  ))}
                </select>
                {targets.length === 0 && (
                  <p className="text-[10px] font-semibold text-amber-700">
                    Kademenizde değişim yapılabilecek başka nöbet bulunmuyor.
                  </p>
                )}
                <div className="flex justify-between">
                  <Button onClick={() => setFormStep('own')} variant="outline" size="sm">
                    Geri
                  </Button>
                  <Button
                    onClick={() => setFormStep('reason')}
                    variant="primary"
                    size="sm"
                    disabled={!targetKey}
                  >
                    İleri
                  </Button>
                </div>
              </>
            )}

            {formStep === 'reason' && (
              <>
                <p className="text-[11px] font-black text-slate-700">
                  3. Geçerli mazeretinizi yazın (en az 10 karakter)
                </p>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={3}
                  placeholder="Örn. Sağlık randevum nedeniyle 14.09 nöbetimi değiştirmek istiyorum."
                  className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px]"
                />
                <div className="flex justify-between">
                  <Button onClick={() => setFormStep('target')} variant="outline" size="sm">
                    Geri
                  </Button>
                  <Button
                    onClick={() => void handleCreate()}
                    variant="primary"
                    size="sm"
                    disabled={busy}
                  >
                    {busy ? 'Gönderiliyor…' : 'Talebi Gönder (1/2)'}
                  </Button>
                </div>
              </>
            )}
          </div>
        )}

        {/* KARŞI ÖĞRETMENİN ONAYINI BEKLEYEN TALEPLER (ben onaylayacağım) */}
        {peerPending.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] font-black uppercase tracking-wider text-slate-600">
              ✋ Onayınızı bekleyen takas talepleri
            </p>
            {peerPending.map((r) => (
              <div key={`peer-${r.id}`} className="rounded-xl border border-amber-300 bg-amber-50 p-3">
                <p className="text-[11px] font-bold text-slate-800">
                  #{r.id} · {r.from.teacherName}: {formatSwapDuty(r.from.duty)}
                  <br />⇄ Sizin: {formatSwapDuty(r.to.duty)}
                </p>
                <p className="mt-1 text-[10px] text-slate-600">Mazeret: {r.reason}</p>
                <div className="mt-2 flex gap-2">
                  <Button
                    onClick={() => void handlePeer(r, true)}
                    variant="success"
                    size="sm"
                    disabled={busy}
                  >
                    ✅ Onaylıyorum (2/2)
                  </Button>
                  <Button
                    onClick={() => void handlePeer(r, false)}
                    variant="outline"
                    size="sm"
                    disabled={busy}
                  >
                    ❌ Reddet
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* İKİ ONAY TAMAM → İDAREYE GÖNDER */}
        {readyToSend.length > 0 && (
          <div className="space-y-2">
            {readyToSend.map((r) => (
              <div key={`send-${r.id}`} className="rounded-xl border border-emerald-300 bg-emerald-50 p-3">
                <p className="text-[11px] font-bold text-emerald-900">
                  ✅ #{r.id} iki öğretmen tarafından karşılıklı onaylandı — okul idaresi onayı bekleniyor.
                </p>
                <Button
                  onClick={() => void handleSendToAdmin(r)}
                  variant="primary"
                  size="sm"
                  className="mt-2"
                >
                  📤 Mesajı Okul İdaresine Gönder
                </Button>
              </div>
            ))}
          </div>
        )}

        {/* BENİM TALEPLERİM */}
        {mine.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-black uppercase tracking-wider text-slate-600">
              📋 Taleplerim
            </p>
            {mine.map((r) => (
              <div
                key={`mine-${r.id}`}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px]"
              >
                <p className="font-bold text-slate-800">
                  #{r.id} · {formatSwapDuty(r.from.duty)} ⇄ {formatSwapDuty(r.to.duty)} ({r.to.teacherName})
                </p>
                <p className="text-[10px] font-semibold text-slate-500">
                  {SWAP_STATUS_LABEL[r.status]}
                  {r.appliedAt ? ' · çizelgeye işlendi ✅' : ''}
                </p>
              </div>
            ))}
          </div>
        )}

        {loading && <p className="text-[10px] text-slate-400">Talepler yükleniyor…</p>}

        {message && (
          <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[10px] leading-relaxed text-slate-700">
            {message}
          </pre>
        )}
      </div>
    </div>
  );
};
