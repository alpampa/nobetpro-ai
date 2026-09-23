import React, { useEffect, useState } from 'react';
import { Cloud, RefreshCw, CloudDownload, CloudUpload, ShieldCheck, WifiOff } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { formatDateTimeTR } from '../../lib/utils';
import {
  getCloudSyncStatus,
  subscribeCloudSync,
  type SyncStatus,
} from '../../services/cloudSyncService';

interface CloudSyncCardProps {
  /** Güncel senkron durumu ve son eşitleme zamanı (ilk render için) */
  cloudSyncInfo?: { status: SyncStatus; lastTime: string | null; error: string | null };
  /** “Buluttan Getir” — bulut verisini bu cihaza uygular */
  onCloudPull?: () => void;
  /** “Hemen Buluta Gönder” — bu cihazdaki veriyi buluta gönderir */
  onCloudPush?: () => void;
}

function statusBadge(status: SyncStatus): { variant: 'success' | 'info' | 'warning' | 'danger' | 'neutral'; label: string } {
  switch (status) {
    case 'syncing':
      return { variant: 'info', label: 'Eşitleniyor…' };
    case 'synced':
      return { variant: 'success', label: 'Senkron ✅' };
    case 'error':
      return { variant: 'danger', label: 'Hata' };
    case 'offline':
      return { variant: 'warning', label: 'Çevrimdışı' };
    default:
      return { variant: 'neutral', label: 'Hazır' };
  }
}

/**
 * Bulut Senkronizasyonu Kartı
 * ---------------------------
 * Öğretmen, nöbet alanı ve okul bilgilerinin tüm tarayıcılarda (Chrome, Safari, Edge)
 * ve cihazlarda (telefon, tablet, bilgisayar) HER ZAMAN aynı olmasını sağlayan otomatik
 * eşitlemenin durumunu gösterir ve istendiğinde manuel “Getir / Gönder” yaptırır.
 */
export const CloudSyncCard: React.FC<CloudSyncCardProps> = ({
  cloudSyncInfo,
  onCloudPull,
  onCloudPush,
}) => {
  const [status, setStatus] = useState<{ status: SyncStatus; lastTime: string | null; error: string | null }>(
    () => cloudSyncInfo || getCloudSyncStatus()
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // Canlı durumu dinle (otomatik eşitleme olayları da buraya düşer).
    const unsub = subscribeCloudSync((s, lastTime, error) => {
      setStatus({ status: s, lastTime, error });
    });
    return unsub;
  }, []);

  const badge = statusBadge(status.status);

  const handlePull = () => {
    setBusy(true);
    try {
      onCloudPull?.();
    } finally {
      // Sonuç asenkron olduğundan kısa gecikmeyle bırak; durum dinleyiciden güncellenir.
      setTimeout(() => setBusy(false), 900);
    }
  };

  const handlePush = () => {
    setBusy(true);
    try {
      onCloudPush?.();
    } finally {
      setTimeout(() => setBusy(false), 900);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between w-full gap-3">
          <div className="flex items-center gap-2.5">
            <Cloud className="w-5 h-5 text-indigo-600" />
            <CardTitle>Bulut Senkronizasyonu</CardTitle>
          </div>
          <Badge variant={badge.variant} size="sm" icon={status.status === 'offline' ? <WifiOff className="w-3 h-3" /> : undefined}>
            {badge.label}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <p className="text-xs text-slate-500 leading-relaxed">
          Öğretmen, nöbet alanı ve okul bilgileriniz okulun kendi <b>private GitHub deposunda</b> saklanır.
          Böylece telefon, e-posta ve pasife alma/silme işlemleri <b>her tarayıcıda ve cihazda otomatik</b> güncellenir.
        </p>

        <div className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px]">
          <span className="text-slate-600 font-semibold">Son eşitleme</span>
          <span className="text-slate-800 font-bold">
            {status.lastTime ? formatDateTimeTR(status.lastTime) : '—'}
          </span>
        </div>

        {status.status === 'error' && status.error && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-900 leading-relaxed">
            {status.error}
          </div>
        )}

        {status.status === 'offline' && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-relaxed">
            İnternet bağlantınız yok; değişiklikler yerelde saklanır ve bağlantı gelince otomatik gönderilir.
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={handlePull}
            disabled={busy}
            icon={<CloudDownload className="w-4 h-4" />}
          >
            Buluttan Getir
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handlePush}
            disabled={busy}
            icon={<CloudUpload className="w-4 h-4 text-emerald-600" />}
          >
            Hemen Buluta Gönder
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onCloudPull?.()}
            disabled={busy}
            icon={<RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />}
          >
            Şimdi Denetle
          </Button>
        </div>

        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 space-y-1.5">
          <p className="font-extrabold flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" /> Nasıl çalışır?
          </p>
          <p>
            • Açılışta ve sekmeye döndüğünüzde bulut otomatik denetlenir; en yeni veri kazanır,
            <b> hiçbir verinin üzerine sessizce yazılmaz</b>.
          </p>
          <p>
            • Telefon, e-posta gibi bilgileri güncellediğinizde kısa süre sonra otomatik buluta gönderilir
            ve diğer cihazlarınızda görünür.
          </p>
          <p>
            • Veriler yalnızca okulun kendi <b>private</b> deposunda tutulur (KVKK); hiçbir dış sunucuya gönderilmez.
          </p>
        </div>
      </CardContent>
    </Card>
  );
};
