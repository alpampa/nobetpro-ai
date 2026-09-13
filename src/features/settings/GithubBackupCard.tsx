import React, { useEffect, useState } from 'react';
import { CloudUpload, RefreshCw, KeyRound, ShieldAlert, CheckCircle2, Trash2, Download } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { AppState } from '../../services/storageService';
import {
  DEFAULT_GH_CONFIG,
  GH_TOKEN_URL,
  clearGithubBackupConfig,
  fetchGithubBackup,
  getGithubBackupConfig,
  listGithubBackups,
  saveGithubBackupConfig,
  uploadBackupToGithub,
  GithubBackupFile,
} from '../../services/githubBackupService';

interface GithubBackupCardProps {
  /** Yedeklenecek güncel uygulama durumu */
  appState: AppState;
  /** GitHub'dan indirilen yedeği uygulamaya uygular */
  onRestoreFromGithub: (json: string) => void;
}

/**
 * GitHub Yedekleme Kartı
 * ----------------------
 * Tarayıcı verisini GitHub deposundaki `backups/` klasörüne yedekler ve
 * oradan geri yükler. Belirteç yalnızca bu tarayıcıda saklanır.
 */
export const GithubBackupCard: React.FC<GithubBackupCardProps> = ({
  appState,
  onRestoreFromGithub,
}) => {
  const [token, setToken] = useState('');
  const [owner, setOwner] = useState(DEFAULT_GH_CONFIG.owner);
  const [repo, setRepo] = useState(DEFAULT_GH_CONFIG.repo);
  const [branch, setBranch] = useState(DEFAULT_GH_CONFIG.branch);
  const [dir, setDir] = useState(DEFAULT_GH_CONFIG.dir);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err' | 'info'; text: string } | null>(null);
  const [files, setFiles] = useState<GithubBackupFile[]>([]);
  const [configured, setConfigured] = useState(false);

  useEffect(() => {
    const cfg = getGithubBackupConfig();
    if (cfg) {
      setOwner(cfg.owner);
      setRepo(cfg.repo);
      setBranch(cfg.branch);
      setDir(cfg.dir);
      setToken(cfg.token);
      setConfigured(true);
    }
  }, []);

  const handleSave = () => {
    const clean = token.trim();
    if (!clean) {
      setStatus({ kind: 'err', text: 'Erişim belirtecini girin.' });
      return;
    }
    saveGithubBackupConfig({
      token: clean,
      owner: owner.trim() || DEFAULT_GH_CONFIG.owner,
      repo: repo.trim() || DEFAULT_GH_CONFIG.repo,
      branch: branch.trim() || DEFAULT_GH_CONFIG.branch,
      dir: (dir.trim() || DEFAULT_GH_CONFIG.dir).replace(/^\/+|\/+$/g, ''),
    });
    setConfigured(true);
    setStatus({ kind: 'ok', text: 'Ayarlar bu tarayıcıya kaydedildi. Belirteç depoya yazılmaz.' });
  };

  const handleClear = () => {
    if (!confirm('Kayıtlı GitHub erişim belirteci bu tarayıcıdan silinsin mi?')) return;
    clearGithubBackupConfig();
    setToken('');
    setConfigured(false);
    setFiles([]);
    setStatus({ kind: 'info', text: 'Belirteç silindi.' });
  };

  const handleUpload = async () => {
    setBusy(true);
    setStatus({ kind: 'info', text: 'GitHub\'a yükleniyor…' });
    const res = await uploadBackupToGithub(appState);
    setBusy(false);
    if (res.ok) {
      setStatus({ kind: 'ok', text: `Yedek yüklendi: ${res.path}` });
      void handleList();
    } else {
      setStatus({ kind: 'err', text: res.error || 'Yedek yüklenemedi.' });
    }
  };

  const handleList = async () => {
    setBusy(true);
    const res = await listGithubBackups();
    setBusy(false);
    if (res.ok) {
      setFiles(res.files);
      setStatus(
        res.files.length === 0
          ? { kind: 'info', text: 'Depoda henüz yedek dosyası yok.' }
          : { kind: 'ok', text: `${res.files.length} yedek bulundu.` }
      );
    } else {
      setStatus({ kind: 'err', text: res.error || 'Yedekler listelenemedi.' });
    }
  };

  const handleRestore = async (file: GithubBackupFile) => {
    if (
      !confirm(
        `Bu yedek geri yüklenecek:\n\n• Dosya: ${file.name}\n• Boyut: ${file.sizeKb} KB\n\n` +
          `Mevcut okul, öğretmen, alan ve çizelge verileri bu yedekle değiştirilir. Devam edilsin mi?`
      )
    ) {
      return;
    }
    setBusy(true);
    setStatus({ kind: 'info', text: 'Yedek indiriliyor…' });
    const res = await fetchGithubBackup(file.path);
    setBusy(false);
    if (res.ok && res.content) {
      onRestoreFromGithub(res.content);
      setStatus({ kind: 'ok', text: `${file.name} geri yüklendi.` });
    } else {
      setStatus({ kind: 'err', text: res.error || 'Yedek indirilemedi.' });
    }
  };

  const statusStyles =
    status?.kind === 'ok'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
      : status?.kind === 'err'
        ? 'bg-rose-50 border-rose-200 text-rose-900'
        : 'bg-slate-50 border-slate-200 text-slate-700';

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between w-full gap-3">
          <div className="flex items-center gap-2.5">
            <CloudUpload className="w-5 h-5 text-indigo-600" />
            <CardTitle>GitHub Yedekleme</CardTitle>
          </div>
          {configured ? (
            <Badge variant="success" size="sm">
              Bağlı: {owner}/{repo}
            </Badge>
          ) : (
            <Badge variant="warning" size="sm">
              Belirteç girilmedi
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <p className="text-xs text-slate-500 leading-relaxed">
          Okul, öğretmen, nöbet alanı, imza ve çizelgeleriniz <b>{dir}/</b> klasörüne
          <code className="mx-1 px-1 rounded bg-slate-100 text-[10px]">nobetpro-yedek-TARİH_SAAT.json</code>
          olarak kaydedilir. Böylece tarayıcı verisi silinse bile yedeğiniz depoda durur.
        </p>

        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-1.5">
          <p className="font-extrabold flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5" /> Güvenlik — lütfen okuyun
          </p>
          <p>
            • Erişim belirteci <b>yalnızca bu tarayıcıda</b> saklanır; koda ve depoya <b>yazılmaz</b>.
          </p>
          <p>
            • Belirteci <b>fine-grained</b> oluşturun, yalnızca <b>{owner}/{repo}</b> deposunu seçin ve
            tek izin olarak <b>Contents: Read and write</b> verin. Başka yetki vermeyin.
          </p>
          <p>
            • Yedek dosyası kişisel veri içerir (isim, TC, telefon, imza). Depo <b>PRIVATE</b> kalmalıdır.
          </p>
          <a
            href={GH_TOKEN_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-bold text-amber-800 underline"
          >
            <KeyRound className="w-3.5 h-3.5" /> Belirteç oluştur (GitHub)
          </a>
        </div>

        <div className="space-y-2">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
            GitHub Erişim Belirteci (token)
          </label>
          <input
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="github_pat_…"
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl outline-none font-mono focus:border-indigo-500"
          />

          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="text-[11px] font-bold text-indigo-600 hover:underline"
          >
            {showAdvanced ? 'Gelişmiş ayarları gizle' : 'Gelişmiş ayarları göster'}
          </button>

          {showAdvanced && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">Depo sahibi</label>
                <input
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">Depo adı</label>
                <input
                  value={repo}
                  onChange={(e) => setRepo(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">Dal (branch)</label>
                <input
                  value={branch}
                  onChange={(e) => setBranch(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">Klasör</label>
                <input
                  value={dir}
                  onChange={(e) => setDir(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl outline-none"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button variant="outline" size="sm" onClick={handleSave} icon={<CheckCircle2 className="w-4 h-4 text-emerald-600" />}>
              Belirteci Kaydet
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={handleUpload}
              disabled={!configured || busy}
              icon={<CloudUpload className="w-4 h-4" />}
            >
              Şimdi GitHub'a Yedekle
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleList}
              disabled={!configured || busy}
              icon={<RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />}
            >
              Yedekleri Listele
            </Button>
            {configured && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleClear}
                icon={<Trash2 className="w-4 h-4 text-rose-600" />}
              >
                Belirteci Sil
              </Button>
            )}
          </div>
        </div>

        {status && (
          <div className={`p-3 rounded-xl border text-[11px] leading-relaxed ${statusStyles}`}>
            {status.text}
          </div>
        )}

        {files.length > 0 && (
          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
            {files.map((f) => (
              <div
                key={f.path}
                className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white border border-slate-200"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-slate-800 truncate" title={f.name}>
                    {f.savedAt ? f.savedAt : f.name}
                  </p>
                  <p className="text-[10px] text-slate-500 truncate">
                    {f.name} • {f.sizeKb} KB
                  </p>
                </div>
                <button
                  onClick={() => handleRestore(f)}
                  disabled={busy}
                  className="shrink-0 inline-flex items-center gap-1 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 hover:underline disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" /> Geri Yükle
                </button>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};
