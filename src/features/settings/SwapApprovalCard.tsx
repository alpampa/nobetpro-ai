import React, { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { fetchApprovalConfig, setApprovalCode } from '../../services/swapRequestService';

/**
 * AYARLAR — NÖBET TAKAS ONAYI (İDARE ONAY KODU)
 * -------------------------------------------
 * Öğretmenlerin karşılıklı takas talebini **okul idaresi**, mesajdaki bağlantıyı açıp bu
 * onay kodunu girerek onaylar. Kod depoda AÇIK saklanmaz; yalnızca tuzlu SHA-256 özeti
 * (`config/approval.json`) sunucuda tutulur.
 */
export const SwapApprovalCard: React.FC = () => {
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [code, setCode] = useState('');
  const [currentCode, setCurrentCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchApprovalConfig().then((res) => setConfigured(res.ok ? res.configured : null));
  }, []);

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    const res = await setApprovalCode(code.trim(), currentCode.trim() || undefined);
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Kaydedilemedi.');
      return;
    }
    setConfigured(true);
    setCode('');
    setCurrentCode('');
    setMessage('✅ İdare onay kodu kaydedildi. Takas onayları bu kodla yapılacak.');
  };

  return (
    <div className="surface-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold text-slate-900">
          🔄 Nöbet Takas Onayı — İdare Onay Kodu
        </h3>
        <span
          className={`rounded-lg px-2 py-0.5 text-[10px] font-black ${
            configured
              ? 'bg-emerald-100 text-emerald-800'
              : configured === null
                ? 'bg-slate-100 text-slate-600'
                : 'bg-amber-100 text-amber-800'
          }`}
        >
          {configured ? 'Tanımlı' : configured === null ? 'Kontrol ediliyor…' : 'Tanımlı değil'}
        </span>
      </div>

      <p className="mt-1 text-xs text-slate-500 leading-relaxed">
        İki öğretmen karşılıklı olarak kendi isimlerini seçip <b>geçerli mazeret</b> yazarak talep
        oluşturur; talep öğretmen kanalından <b>okul idaresine</b> iletilir. Okul idaresi, mesajdaki
        bağlantıyı açıp bu <b>onay kodunu</b> girerek nöbet değişimini onaylar. Kod depoda
        <b> açık saklanmaz</b>; yalnızca geri döndürülemez özeti tutulur. En az 4 karakter olmalıdır.
      </p>

      <div className="mt-3 flex flex-wrap items-end gap-2">
        {configured && (
          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Mevcut kod
            <input
              value={currentCode}
              onChange={(e) => setCurrentCode(e.target.value)}
              className="mt-1 block h-9 w-36 rounded-lg border border-slate-300 bg-white px-2 text-[12px] font-semibold"
            />
          </label>
        )}
        <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
          {configured ? 'Yeni idare onay kodu' : 'İdare onay kodu'}
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            inputMode="numeric"
            className="mt-1 block h-9 w-44 rounded-lg border border-slate-300 bg-white px-2 text-[12px] font-semibold"
          />
        </label>
        <Button
          onClick={() => void handleSave()}
          variant="primary"
          size="sm"
          disabled={busy || code.trim().length < 4}
        >
          {busy ? 'Kaydediliyor…' : configured ? 'Kodu Değiştir' : 'Kodu Kaydet'}
        </Button>
      </div>

      {error && <p className="mt-2 text-[11px] font-semibold text-rose-700">⚠️ {error}</p>}
      {message && <p className="mt-2 text-[11px] font-semibold text-emerald-700">{message}</p>}
    </div>
  );
};
