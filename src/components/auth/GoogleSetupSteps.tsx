import React, { useState } from 'react';
import { GOOGLE_CONSENT_URL, GOOGLE_OAUTH_SETUP_URL, GOOGLE_SITE_ORIGIN } from '../../lib/adminAuth';

/**
 * GOOGLE GİRİŞİ KURULUM ADIMLARI (ortak bileşen)
 * ----------------------------------------------
 * İstemci kimliği (Client ID) **yalnızca okulun kendi Google hesabından** oluşturulabilir;
 * hiçbir uygulama bunu sizin adınıza yapamaz. Bu bileşen doğru sayfaya götüren bağlantıyı
 * ve kopyalanacak değerleri verir; böylece kurulum tek tıklık hâle gelir.
 */
export const GoogleSetupSteps: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const [copied, setCopied] = useState('');

  const copy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
      setTimeout(() => setCopied(''), 2000);
    } catch {
      setCopied('');
      window.prompt('Bu değeri kopyalayın:', value);
    }
  };

  const CopyButton: React.FC<{ value: string; id: string; label?: string }> = ({
    value,
    id,
    label,
  }) => (
    <button
      type="button"
      onClick={() => void copy(value, id)}
      className="ml-2 shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-1 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
    >
      {copied === id ? '✓ Kopyalandı' : label || 'Kopyala'}
    </button>
  );

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-[11px] font-extrabold text-slate-900">
        İsteğe bağlı: Google Cloud istemci kimliği (gerekli değil)
      </p>

      {!compact && (
        <p className="mt-1 text-[10px] text-slate-500 leading-relaxed">
          Giriş zaten okulun Firebase projesi üzerinden çalışır. Bu bölüm yalnızca Google Cloud
          istemci kimliğiyle <b>ikinci bir giriş yolu</b> eklemek için kullanılır.
        </p>
      )}

      {/* 1. adım */}
      <div className="mt-2.5 space-y-1.5">
        <div className="flex flex-wrap items-start gap-2">
          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[9px] font-bold text-white">
            1
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold text-slate-800">
              Google Cloud Console'da <b>OAuth istemci kimliği</b> (Web uygulaması) oluşturun.
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <a
                href={GOOGLE_OAUTH_SETUP_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[10px] font-bold text-white hover:bg-indigo-700"
              >
                ↗ Google Console'u Aç
              </a>
              <a
                href={GOOGLE_CONSENT_URL}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[10px] font-bold text-slate-600 hover:bg-slate-50"
              >
                ↗ İzin ekranı (gerekirse)
              </a>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2">
          <p className="text-[10px] font-bold text-amber-900">
            İstemcide “Yetkili JavaScript kaynağı” olarak bunu ekleyin:
          </p>
          <div className="mt-1 flex items-center">
            <code className="min-w-0 flex-1 truncate rounded bg-white px-2 py-1 font-mono text-[10px] text-slate-800">
              {GOOGLE_SITE_ORIGIN}
            </code>
            <CopyButton value={GOOGLE_SITE_ORIGIN} id="origin" />
          </div>
          <p className="mt-1 text-[10px] text-amber-900 leading-relaxed">
            İzin ekranı “Testing” durumundaysa panele girecek Google hesaplarını <b>Test users</b>{' '}
            listesine ekleyin; aksi hâlde giriş reddedilir.
          </p>
        </div>

        {/* 2. adım */}
        <div className="flex flex-wrap items-start gap-2 pt-0.5">
          <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[9px] font-bold text-white">
            2
          </span>
          <p className="min-w-0 flex-1 text-[11px] font-bold text-slate-800">
            Çıkan istemci kimliğini (<span className="font-mono">…apps.googleusercontent.com</span>)
            aşağıdaki alana yapıştırıp <b>Kaydet</b>'e basın.
          </p>
        </div>
      </div>
    </div>
  );
};
