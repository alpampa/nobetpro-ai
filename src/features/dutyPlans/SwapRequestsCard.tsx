import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import type { DutyPlan, Teacher } from '../../types';
import {
  SWAP_STATUS_LABEL,
  applySwapToPlan,
  formatSwapDuty,
  type SwapRequest,
} from '../../lib/swapRequests';
import {
  fetchSwapRequests,
  markSwapApplied,
} from '../../services/swapRequestService';

interface SwapRequestsCardProps {
  plan: DutyPlan;
  teachers: Teacher[];
  /** Onaylanan takası çizelgeye işler + denetim kaydı yazar */
  onApplySwap: (req: SwapRequest, updatedPlan: DutyPlan) => void;
}

/**
 * YÖNETİCİ PANELİ — NÖBET TAKAS TALEPLERİ
 * --------------------------------------
 * Okul idaresi onayı öğretmen linkinde (onay kodu ile) verilir. Burada yalnızca
 * ONAYLANMIŞ talepler çizelgeye işlenir (tek tuş) ve denetim kaydı yazılır.
 *
 * KESİN KURAL: İşlem sırasında hesaplama algoritması ÇALIŞMAZ. Yalnızca iki hücre
 * yer değiştirir, iki hücre kilitlenir; rotasyon onarımı onlara dokunamaz.
 */
export const SwapRequestsCard: React.FC<SwapRequestsCardProps> = ({
  plan,
  onApplySwap,
}) => {
  const [requests, setRequests] = useState<SwapRequest[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    // Yönetici panosu: tüm talepler (idare onayı öğretmen linkinde verilir)
    const res = await fetchSwapRequests(plan.id, { admin: true });
    setLoading(false);
    if (res.ok && res.data) {
      setRequests(res.data);
      setError(null);
    } else {
      setError(res.error || 'Talepler alınamadı.');
    }
  }, [plan.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const approved = requests.filter((r) => r.status === 'approved' && !r.appliedAt);
  const waiting = requests.filter((r) => r.status === 'pending_peer' || r.status === 'pending_admin');
  const done = requests.filter((r) => !!r.appliedAt || r.status === 'rejected');

  const handleApply = async (req: SwapRequest) => {
    const updated = applySwapToPlan(plan, req);
    if (updated === plan) {
      setError(`#${req.id}: çizelgede ilgili hücreler bulunamadı (çizelge değişmiş olabilir).`);
      return;
    }
    setBusyId(req.id);
    onApplySwap(req, updated);
    await markSwapApplied(req.id);
    setBusyId(null);
    void load();
  };

  if (!loading && requests.length === 0 && !error) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-[11px] font-semibold text-slate-500">
        🔄 Nöbet Takas Talebi: bu çizelge için talep yok. (Öğretmenler kendi linklerinden,
        yalnızca kendi kademeleri içinde talep oluşturur; iki öğretmen karşılıklı onayından sonra
        okul idaresi onaylar.)
      </div>
    );
  }

  return (
    <div className="rounded-2xl border-2 border-indigo-200 bg-white overflow-hidden">
      <div className="bg-indigo-50 px-4 py-2.5 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-black uppercase tracking-wider text-indigo-800">
          🔄 Nöbet Takas Talepleri ({requests.length})
        </span>
        <div className="flex items-center gap-2">
          {approved.length > 0 && (
            <span className="rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-black text-emerald-800">
              {approved.length} onaylı · işlem bekliyor
            </span>
          )}
          <button
            onClick={() => void load()}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
          >
            ⟳ Yenile
          </button>
        </div>
      </div>

      <div className="p-3 space-y-2">
        {error && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-800">
            ⚠️ {error}
          </p>
        )}

        {loading && <p className="text-[10px] text-slate-400">Talepler yükleniyor…</p>}

        {[...approved, ...waiting, ...done].map((r) => {
          const canApply = r.status === 'approved' && !r.appliedAt;
          return (
            <div
              key={r.id}
              className={`rounded-xl border px-3 py-2 text-[11px] ${
                canApply
                  ? 'border-emerald-300 bg-emerald-50'
                  : r.status === 'rejected'
                    ? 'border-slate-200 bg-slate-50'
                    : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-slate-800">
                  #{r.id} · {formatSwapDuty(r.from.duty)} — {r.from.teacherName}
                  <br />⇄ {formatSwapDuty(r.to.duty)} — {r.to.teacherName}
                </p>
                <span
                  className={`rounded-lg px-2 py-0.5 text-[10px] font-black ${
                    r.status === 'approved'
                      ? 'bg-emerald-100 text-emerald-800'
                      : r.status === 'rejected'
                        ? 'bg-slate-200 text-slate-600'
                        : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {SWAP_STATUS_LABEL[r.status]}
                  {r.appliedAt ? ' · İŞLENDİ ✅' : ''}
                </span>
              </div>
              <p className="mt-1 text-[10px] text-slate-600">Mazeret: {r.reason}</p>
              {r.adminApprovedAt && (
                <p className="text-[10px] font-semibold text-slate-500">
                  Okul idaresi onayı: {new Date(r.adminApprovedAt).toLocaleString('tr-TR')}
                </p>
              )}
              {canApply && (
                <Button
                  onClick={() => void handleApply(r)}
                  variant="success"
                  size="sm"
                  className="mt-2"
                  disabled={busyId === r.id}
                >
                  {busyId === r.id ? 'İşleniyor…' : '✅ Çizelgeye İşle ve Yayınla'}
                </Button>
              )}
            </div>
          );
        })}

        <p className="pt-1 text-[10px] leading-relaxed text-slate-500">
          ℹ️ Kural: Onaylı takas <b>hesaplama algoritmasını çalıştırmaz</b>. Yalnızca iki nöbet
          hücresi yer değiştirir ve <b>kilitlenir</b>; rotasyon onarımı bu hücrelere dokunamaz.
          “Üst üste aynı nöbet yeri” ve “üst üste görev” kuralları bu talep için esnetilmiştir.
          Takas yalnızca <b>aynı kademe</b> içinde yapılabilir.
        </p>
      </div>
    </div>
  );
};
