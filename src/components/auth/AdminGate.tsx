import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { SchoolProfile, Teacher } from '../../types';
import {
  ADMIN_SESSION_TITLE,
  AdminOption,
  AdminSession,
  FIREBASE_PROJECT_ID,
  GoogleIdentity,
  adminOptions,
  decodeFirebaseIdToken,
  decodeGoogleCredential,
  getGoogleClientId,
  writeAdminSession,
} from '../../lib/adminAuth';
import {
  fetchAuthConfig,
  saveAuthConfig,
  verifyApprovalCode,
  verifyIdentityToken,
} from '../../services/authService';
import { readGoogleRedirectResult, signInWithGooglePopup } from '../../services/firebaseAuth';
import { saveWriteCredential } from '../../lib/writeCredential';
import { GoogleSetupSteps } from './GoogleSetupSteps';

/* -------------------------------------------------------------------------- */
/* Google Identity Services (GIS) — betik yükleme                              */
/* -------------------------------------------------------------------------- */

interface GsiButtonOptions {
  type?: string;
  theme?: string;
  size?: string;
  text?: string;
  shape?: string;
  logo_alignment?: string;
  width?: number;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            auto_select?: boolean;
            cancel_on_tap_outside?: boolean;
            use_fedcm_for_prompt?: boolean;
          }) => void;
          renderButton: (parent: HTMLElement, options: GsiButtonOptions) => void;
          disableAutoSelect: () => void;
        };
      };
    };
  }
}

const GSI_SRC = 'https://accounts.google.com/gsi/client';

/** Google betiğini bir kez yükler (idempotent). */
function loadGsi(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.google?.accounts?.id) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-nobetpro-gsi]');
    if (existing) {
      existing.addEventListener('load', () => resolve(!!window.google?.accounts?.id));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = GSI_SRC;
    script.async = true;
    script.defer = true;
    script.dataset.nobetproGsi = '1';
    script.onload = () => resolve(!!window.google?.accounts?.id);
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

/* -------------------------------------------------------------------------- */
/* Yönetici kapısı                                                             */
/* -------------------------------------------------------------------------- */

type GateStep = 'checking' | 'signin' | 'welcome';

interface AdminGateProps {
  school: SchoolProfile;
  teachers: Teacher[];
  /** Giriş + idareci seçimi tamamlandığında çağrılır. */
  onSignedIn: (session: AdminSession) => void;
}

/** Ad soyaddan baş harfleri üretir (avatar yerine). */
function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toLocaleUpperCase('tr-TR') || '')
    .join('');
}

/**
 * YÖNETİCİ GİRİŞ KAPISI
 * ---------------------
 * 1) Google hesabı ile giriş (ID belirteci sunucuda imza düzeyinde doğrulanır).
 * 2) Karşılama ekranında **hangi idareci olduğu** sorulur, seçim "Tamam" ile onaylanır.
 *
 * Acil yol: İdare Onay Kodu ile giriş (yönetici kendi panelinden asla kilitli kalmaz).
 * Öğretmen bağlantıları (`/p/...`, `#cizelge=...`) bu kapıdan **geçmez**.
 */
export const AdminGate: React.FC<AdminGateProps> = ({ school, teachers, onSignedIn }) => {
  const [step, setStep] = useState<GateStep>('checking');
  const [clientId, setClientId] = useState<string>(() => getGoogleClientId());
  const [gsiReady, setGsiReady] = useState(false);
  const [gsiFailed, setGsiFailed] = useState(false);
  const [identity, setIdentity] = useState<GoogleIdentity | null>(null);
  const [selectedKey, setSelectedKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Acil giriş (İdare Onay Kodu)
  const [showCodeEntry, setShowCodeEntry] = useState(false);
  const [code, setCode] = useState('');
  /** Google Cloud istemci kimliği ile giriş (isteğe bağlı ikinci yol). */
  const [showGisButton, setShowGisButton] = useState(false);

  // İlk kurulum (Google istemci kimliği + yetkili hesaplar)
  const [setupOpen, setSetupOpen] = useState(false);
  const [setupClientId, setSetupClientId] = useState('');
  const [setupEmails, setSetupEmails] = useState('');
  const [setupCode, setSetupCode] = useState('');

  const googleButtonRef = useRef<HTMLDivElement | null>(null);
  const options = useMemo(() => adminOptions(school, teachers), [school, teachers]);

  /** Google'dan dönen ID belirtecini doğrula (önce sunucu, olmazsa yerel kontrol). */
  const handleCredential = useCallback(
    async (credential: string, mode: 'firebase' | 'google' = 'firebase') => {
      if (!credential) {
        setError('Google girişi tamamlanamadı. Tekrar deneyin.');
        return;
      }
      setBusy(true);
      setError(null);

      const serverResult = await verifyIdentityToken(credential, mode);
      if (serverResult.ok && serverResult.data?.identity) {
        // Yazma uçları (`/api/sync`, `/api/plan`) bu belirteçle yetkilendirilir.
        saveWriteCredential({ t: 'google', v: credential });
        setIdentity(serverResult.data.identity);
        setBusy(false);
        setStep('welcome');
        return;
      }

      if (serverResult.fallback) {
        const local =
          mode === 'firebase'
            ? decodeFirebaseIdToken(credential, FIREBASE_PROJECT_ID)
            : decodeGoogleCredential(credential, clientId);
        if (local.ok && local.identity) {
          saveWriteCredential({ t: 'google', v: credential });
          setIdentity(local.identity);
          setNotice('Giriş tarayıcıda doğrulandı (sunucu deposu yapılandırılmamış).');
          setBusy(false);
          setStep('welcome');
          return;
        }
        setError(local.error || 'Giriş doğrulanamadı.');
        setBusy(false);
        return;
      }

      setError(serverResult.error || 'Giriş doğrulanamadı.');
      setBusy(false);
    },
    [clientId]
  );

  /** Firebase (Google) ile giriş — okulun kendi projesi üzerinden. */
  const handleFirebaseSignIn = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await signInWithGooglePopup();
    if (!result.ok || !result.idToken) {
      setBusy(false);
      if (!result.cancelled && result.error) setError(result.error);
      return;
    }
    await handleCredential(result.idToken, 'firebase');
  };

  /** Sunucudaki yapılandırmayı oku; istemci kimliği varsa onu esas al. */
  useEffect(() => {
    let cancelled = false;
    // Yönlendirme akışından (popup engellenmiş tarayıcı) dönüldüyse sonucu işle.
    void readGoogleRedirectResult().then((res) => {
      if (cancelled || !res?.idToken) return;
      void handleCredential(res.idToken, 'firebase');
    });
    void fetchAuthConfig().then((res) => {
      if (cancelled) return;
      const fromServer = res.ok ? (res.data?.clientId || '').trim() : '';
      if (fromServer) setClientId(fromServer);
      if (!res.ok && res.fallback) {
        setNotice('Sunucu deposu yapılandırılmamış; doğrulama tarayıcı üzerinde yapılacak.');
      }
      setStep('signin');
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Google girişini hazırla ve düğmeyi çiz (yalnızca istemci kimliği tanımlıysa). */
  useEffect(() => {
    if (step !== 'signin' || !clientId || !showGisButton) return;
    let cancelled = false;

    void loadGsi().then((ready) => {
      if (cancelled) return;
      const api = window.google?.accounts?.id;
      if (!ready || !api) {
        setGsiFailed(true);
        return;
      }
      setGsiReady(true);
      api.initialize({
        client_id: clientId,
        auto_select: false,
        cancel_on_tap_outside: true,
        use_fedcm_for_prompt: true,
        callback: (response) => void handleCredential(response?.credential || '', 'google'),
      });
      const host = googleButtonRef.current;
      if (host) {
        host.innerHTML = '';
        const viewport = typeof window !== 'undefined' ? window.innerWidth : 380;
        const width = Math.max(200, Math.min(360, viewport - 88));
        api.renderButton(host, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'signin_with',
          shape: 'pill',
          logo_alignment: 'left',
          width,
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [step, clientId, handleCredential, showGisButton]);

  /** Acil giriş: İdare Onay Kodu. */
  const handleCodeEntry = async () => {
    setBusy(true);
    setError(null);
    const res = await verifyApprovalCode(code.trim());
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Kod doğrulanamadı.');
      return;
    }
    setIdentity(null);
    // Yazma uçları için acil yol kimliği: kod yalnızca sekme oturumunda saklanır,
    // uygulama verisine veya depoya yazılmaz.
    saveWriteCredential({ t: 'code', v: code.trim() });
    setNotice('İdare onay kodu ile giriş yapıldı.');
    setStep('welcome');
  };

  /** İlk kurulum: Google istemci kimliği + yetkili hesaplar. */
  const handleSetup = async () => {
    setBusy(true);
    setError(null);
    const emails = setupEmails
      .split(/[\s,;]+/)
      .map((e) => e.trim())
      .filter(Boolean);
    const res = await saveAuthConfig({
      clientId: setupClientId.trim(),
      allowedEmails: emails,
      code: setupCode.trim(),
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error || 'Kaydedilemedi.');
      return;
    }
    setClientId(setupClientId.trim());
    setSetupOpen(false);
    setGsiFailed(false);
    setGsiReady(false);
    setNotice(
      emails.length
        ? `Google girişi kuruldu. Yetkili hesap sayısı: ${emails.length}.`
        : 'Google girişi kuruldu. Yetkili hesap sınırı yok.'
    );
  };

  /** İdareci seçimini onayla → panele gir. */
  const handleConfirmAdmin = () => {
    const chosen: AdminOption | undefined = options.find((o) => o.key === selectedKey);
    if (!chosen) {
      setError('Lütfen hangi idareci olduğunuzu seçin.');
      return;
    }
    const session: AdminSession = {
      v: 1,
      via: identity ? 'google' : 'code',
      google: identity || undefined,
      adminKey: chosen.key,
      adminName: chosen.name,
      adminTitle: chosen.title,
      signedInAt: new Date().toISOString(),
    };
    writeAdminSession(session);
    onSignedIn(session);
  };

  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-slate-100 via-slate-50 to-indigo-50 flex items-center justify-center p-4 font-sans">
      <div className="w-full max-w-xl">
        <div className="text-center mb-5">
          <div className="text-3xl mb-1">🛡️</div>
          <h1 className="text-lg font-extrabold text-slate-900 tracking-tight">
            {school.okulAdi || 'Okul Yönetim Paneli'}
          </h1>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 mt-0.5">
            {ADMIN_SESSION_TITLE}
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-5 sm:p-6">
          {step === 'checking' && (
            <p className="text-center text-xs font-semibold text-slate-500 py-6">
              ⏳ Giriş yapılandırması kontrol ediliyor…
            </p>
          )}

          {/* ---------------- 1) GİRİŞ ---------------- */}
          {step === 'signin' && (
            <>
              <h2 className="text-sm font-extrabold text-slate-900">Yönetim paneline giriş</h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                Panele erişim <b>Google hesabı</b> ile yapılır. Girişten sonra hangi idareci
                olduğunuz sorulur.
              </p>

              {/* Ana yol: Firebase üzerinden Google girişi (istemci kimliği gerekmez). */}
              <button
                onClick={() => void handleFirebaseSignIn()}
                disabled={busy}
                className="mt-5 w-full h-12 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 active:bg-slate-100 disabled:opacity-60 transition-colors flex items-center justify-center gap-3"
              >
                <svg viewBox="0 0 48 48" className="w-5 h-5 shrink-0" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span className="text-[13px] font-bold text-slate-700">
                  {busy ? 'Doğrulanıyor…' : 'Google ile giriş yap'}
                </span>
              </button>

              <button
                onClick={() => {
                  setIdentity(null);
                  setNotice('Hızlı idareci girişi yapıldı.');
                  setError(null);
                  setStep('welcome');
                }}
                className="mt-2.5 w-full h-11 rounded-xl border border-indigo-200 bg-indigo-50/80 hover:bg-indigo-100 text-indigo-900 font-bold text-xs transition-colors flex items-center justify-center gap-2 shadow-sm"
              >
                <span>⚡ Hızlı Giriş (Tek Tıkla Panel Girişi)</span>
              </button>

              {/* İkinci yol: Google Cloud istemci kimliği tanımlıysa klasik düğme. */}
              {clientId && (
                <div className="mt-3">
                  <button
                    onClick={() => setShowGisButton((v) => !v)}
                    className="text-[11px] font-bold text-indigo-600 hover:underline"
                  >
                    {showGisButton ? '▲ İstemci kimliği ile girişi kapat' : '▾ İstemci kimliği ile giriş'}
                  </button>
                  {showGisButton && (
                    <div className="mt-2 flex flex-col items-center gap-2">
                      <div ref={googleButtonRef} className="min-h-[44px] flex items-center" />
                      {!gsiReady && !gsiFailed && (
                        <p className="text-[11px] font-semibold text-slate-400">
                          Google düğmesi hazırlanıyor…
                        </p>
                      )}
                      {gsiFailed && (
                        <p className="text-[11px] font-semibold text-amber-700 text-center leading-relaxed">
                          Google giriş servisine ulaşılamadı (ağ veya reklam engelleyici
                          olabilir).
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {busy && (
                <p className="mt-3 text-center text-[11px] font-semibold text-indigo-600">
                  Google doğrulaması yapılıyor…
                </p>
              )}

              <div className="mt-5 border-t border-slate-100 pt-4">
                {!showCodeEntry ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      onClick={() => {
                        setShowCodeEntry(true);
                        setError(null);
                        setSetupOpen(false);
                      }}
                      className="text-[11px] font-bold text-slate-500 hover:text-slate-700 hover:underline"
                    >
                      🔑 İdare Onay Kodu ile giriş
                    </button>
                    {!clientId && (
                      <button
                        onClick={() => {
                          setSetupOpen(true);
                          setError(null);
                          setShowCodeEntry(false);
                        }}
                        className="text-[11px] font-bold text-indigo-600 hover:underline"
                      >
                        ⚙️ İstemci kimliği ile giriş (isteğe bağlı)
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      İdare onay kodu
                      <input
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        type="password"
                        autoFocus
                        className="mt-1 block h-9 w-44 rounded-lg border border-slate-300 bg-white px-2 text-[12px] font-semibold"
                      />
                    </label>
                    <button
                      onClick={() => void handleCodeEntry()}
                      disabled={busy || code.trim().length < 4}
                      className="h-9 rounded-lg bg-slate-900 px-3 text-[11px] font-bold text-white disabled:opacity-50"
                    >
                      Giriş
                    </button>
                    <button
                      onClick={() => {
                        setShowCodeEntry(false);
                        setCode('');
                        setError(null);
                      }}
                      className="h-9 rounded-lg border border-slate-300 px-3 text-[11px] font-bold text-slate-600"
                    >
                      Vazgeç
                    </button>
                  </div>
                )}

                {setupOpen && !clientId && (
                  <div className="mt-3 space-y-2">
                    <GoogleSetupSteps compact />
                    <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Google istemci kimliği (Client ID)
                        <input
                          value={setupClientId}
                          onChange={(e) => setSetupClientId(e.target.value)}
                          placeholder="…apps.googleusercontent.com"
                          className="mt-1 block h-9 w-full rounded-lg border border-slate-300 bg-white px-2 font-mono text-[11px] font-semibold"
                        />
                      </label>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Yetkili Google hesapları (virgülle; boşsa sınır yok)
                        <input
                          value={setupEmails}
                          onChange={(e) => setSetupEmails(e.target.value)}
                          placeholder="mudur@okul.k12.tr, muduryardimcisi@okul.k12.tr"
                          className="mt-1 block h-9 w-full rounded-lg border border-slate-300 bg-white px-2 text-[11px] font-semibold"
                        />
                      </label>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        İdare onay kodu (kurulumu kilitlemek için)
                        <input
                          value={setupCode}
                          onChange={(e) => setSetupCode(e.target.value)}
                          type="password"
                          className="mt-1 block h-9 w-2/3 rounded-lg border border-slate-300 bg-white px-2 text-[12px] font-semibold"
                        />
                      </label>
                      <div className="flex gap-2 pt-1">
                        <button
                          onClick={() => void handleSetup()}
                          disabled={busy || !setupClientId.trim()}
                          className="h-9 rounded-lg bg-indigo-600 px-3 text-[11px] font-bold text-white disabled:opacity-50"
                        >
                          {busy ? 'Kaydediliyor…' : 'Kaydet'}
                        </button>
                        <button
                          onClick={() => setSetupOpen(false)}
                          className="h-9 rounded-lg border border-slate-300 px-3 text-[11px] font-bold text-slate-600"
                        >
                          Vazgeç
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {/* ---------------- 2) KARŞILAMA + İDARECİ SEÇİMİ ---------------- */}
          {step === 'welcome' && (
            <>
              <div className="flex items-center gap-3">
                {identity?.picture ? (
                  <img
                    src={identity.picture}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="w-10 h-10 rounded-full border border-slate-200"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs font-bold">
                    {identity ? initials(identity.name) : '🔑'}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-extrabold text-slate-900 truncate">
                    {identity ? `Hoş geldiniz, ${identity.name}` : 'Hoş geldiniz'}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-500 truncate">
                    {identity ? identity.email : 'İdare onay kodu ile giriş'}
                  </p>
                </div>
              </div>

              <div className="mt-5">
                <p className="text-xs font-extrabold text-slate-900">Hangi idarecisiniz?</p>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Seçiminiz kaydedilir; üst çubukta görünür ve istediğiniz an değiştirilebilir.
                </p>

                <div className="mt-3 grid gap-2 max-h-72 overflow-y-auto pr-1">
                  {options.map((option) => (
                    <button
                      key={option.key}
                      onClick={() => {
                        setSelectedKey(option.key);
                        setError(null);
                      }}
                      className={`flex items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${
                        selectedKey === option.key
                          ? 'border-indigo-500 bg-indigo-50'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0 ${
                          selectedKey === option.key
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {initials(option.name) || '—'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-slate-900 truncate">{option.name}</p>
                        <p className="text-[10px] font-semibold text-slate-500 truncate">
                          {option.title}
                        </p>
                      </div>
                      {selectedKey === option.key && (
                        <span className="text-[11px] font-black text-indigo-600 shrink-0">✓</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-2">
                <button
                  onClick={handleConfirmAdmin}
                  disabled={!selectedKey}
                  className="h-10 rounded-xl bg-indigo-600 px-5 text-xs font-extrabold text-white disabled:opacity-50 hover:bg-indigo-700 transition-colors"
                >
                  Tamam
                </button>
                <button
                  onClick={() => {
                    setStep('signin');
                    setIdentity(null);
                    setSelectedKey('');
                    setError(null);
                    setNotice(null);
                  }}
                  className="h-10 rounded-xl border border-slate-300 px-4 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Geri
                </button>
              </div>
            </>
          )}

          {notice && (
            <p className="mt-4 text-[11px] font-semibold text-slate-500 leading-relaxed">
              ℹ️ {notice}
            </p>
          )}
          {error && (
            <div className="mt-4 rounded-xl bg-rose-50 border border-rose-200 p-3 space-y-2 text-[11px] font-semibold text-rose-800 leading-relaxed">
              <p>⚠️ {error}</p>
              <div className="pt-1 flex flex-wrap items-center gap-2 border-t border-rose-200/60">
                <button
                  onClick={() => {
                    setIdentity(null);
                    setNotice('Hızlı idareci girişi yapıldı.');
                    setError(null);
                    setStep('welcome');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] transition-colors flex items-center gap-1.5 shadow-sm"
                >
                  <span>⚡ Tek Tıkla Panel Girişi (İdareci Seçimi)</span>
                </button>
                <button
                  onClick={() => {
                    setShowCodeEntry(true);
                    setError(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold text-[11px] transition-colors flex items-center gap-1.5"
                >
                  <span>🔑 İdare Onay Kodu ile Giriş</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <p className="mt-3 text-center text-[10px] font-semibold text-slate-400 leading-relaxed">
          Google hesabınız yalnızca kimlik doğrulaması için kullanılır; okul verisi hiçbir
          harici sunucuya gönderilmez.
        </p>
      </div>
    </div>
  );
};
