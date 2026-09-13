import React, { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { fetchAuthConfig, saveAuthConfig } from '../../services/authService';
import { getGoogleClientId, setGoogleClientId } from '../../lib/adminAuth';
import { GoogleSetupSteps } from '../../components/auth/GoogleSetupSteps';

/**
 * AYARLAR — GOOGLE İLE YÖNETİCİ GİRİŞİ
 * ------------------------------------
 * Panele erişim Google hesabı ile yapılır. Bu bölümde istemci kimliği (Client ID) ve
 * panele girebilecek **yetkili Google hesapları** tanımlanır. Değişiklik, İdare Onay
 * Kodu ile korunur; ayarlar okulun PRIVATE deposunda (`config/auth.json`) saklanır ve
 * **kişisel veri içermez** (yalnızca e-posta adresleri, o da yalnızca yetki listesi için).
 */
export const GoogleAuthCard: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [serverClientId, setServerClientId] = useState('');
  const [allowedCount, setAllowedCount] = useState(0);
  const [clientId, setClientId] = useState('');
  const [emails, setEmails] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchAuthConfig().then((res) => {
      if (res.ok && res.data) {
        setServerClientId(res.data.clientId);
        setAllowedCount(res.data.allowedCount);
        setClientId(res.data.clientId || getGoogleClientId());
      } else {
        setClientId(getGoogleClientId());
        setError(res.error || 'Sunucu yapılandırması okunamadı.');
      }
      setLoading(false);
    });
  }, []);

  const handleSave = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    const emailList = emails
      .split(/[\s,;]+/)
      .map((e) => e.trim())
      .filter(Boolean);
    const res = await saveAuthConfig({
      clientId: clientId.trim(),
      allowedEmails: emailList,
      code: code.trim(),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Kaydedilemedi.');
      return;
    }
    // İstemci kimliği tarayıcıda da saklanır: sunucu deposu okunamazsa giriş yine çalışır.
    setGoogleClientId(clientId.trim());
    setServerClientId(clientId.trim());
    setCode('');
    if (emailList.length) {
      setAllowedCount(emailList.length);
      setEmails('');
    }
    setMessage(
      emailList.length
        ? '✅ Google girişi güncellendi. Yetki listesi e-postaları kaydedildi.'
        : '✅ İstemci kimliği kaydedildi. Yetki listesi boş bırakıldı (sınır yok).'
    );
  };

  const dirty = clientId.trim() !== serverClientId;

  return (
    <div className="surface-panel p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold text-slate-900">🔐 Google ile Yönetici Girişi</h3>
        <span
          className={`rounded-lg px-2 py-0.5 text-[10px] font-black ${
            loading
              ? 'bg-slate-100 text-slate-600'
              : serverClientId
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-800'
          }`}
        >
          {loading ? 'Kontrol ediliyor…' : serverClientId ? 'Kurulu' : 'Kurulu değil'}
        </span>
      </div>

      <p className="mt-1 text-xs text-slate-500 leading-relaxed">
        Panel <b>Google hesabı</b> ile açılır; girişten sonra hangi idareci olduğunuz sorulur.
        Giriş, okulun kendi <b>Firebase projesi</b> üzerinden çalışır ve <b>istemci kimliği
        gerektirmez</b> — aşağıdaki alan yalnızca <b>isteğe bağlı ikinci yol</b> içindir.
        <br />
        <b>Yetkili hesaplar</b> boş bırakılırsa okulun her Google hesabı girebilir; doldurulursa
        yalnızca yazdığınız adresler panele erişebilir. Değişiklik <b>İdare Onay Kodu</b> ile
        korunur; kod depoda açık saklanmaz.
      </p>

      {!serverClientId && (
        <div className="mt-3">
          <GoogleSetupSteps />
        </div>
      )}

      {serverClientId && (
        <p className="mt-2 text-[11px] font-semibold text-slate-600">
          Kayıtlı istemci kimliği: <span className="font-mono">{serverClientId}</span>
          {' • '}
          {allowedCount > 0 ? `${allowedCount} yetkili hesap` : 'yetki sınırı yok'}
        </p>
      )}

      <div className="mt-3 space-y-2">
        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Google istemci kimliği (Client ID)
          <input
            value={clientId}
            onChange={(e) => setClientId(e.target.value)}
            placeholder="…apps.googleusercontent.com"
            className="mt-1 block h-9 w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-[11px] font-semibold"
          />
        </label>
        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
          Yetkili Google hesapları (virgülle; boşsa sınır yok)
          <input
            value={emails}
            onChange={(e) => setEmails(e.target.value)}
            placeholder="mudur@okul.k12.tr, muduryardimcisi@okul.k12.tr"
            className="mt-1 block h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-semibold"
          />
        </label>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            İdare onay kodu
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              type="password"
              className="mt-1 block h-9 w-44 rounded-lg border border-slate-300 bg-white px-2 text-[12px] font-semibold"
            />
          </label>
          <Button
            onClick={() => void handleSave()}
            variant="primary"
            size="sm"
            disabled={busy || clientId.trim().length < 10}
          >
            {busy ? 'Kaydediliyor…' : dirty || serverClientId ? 'Kaydet' : 'Kur'}
          </Button>
        </div>
      </div>

      {error && <p className="mt-2 text-[11px] font-semibold text-rose-700">⚠️ {error}</p>}
      {message && <p className="mt-2 text-[11px] font-semibold text-emerald-700">{message}</p>}
    </div>
  );
};
