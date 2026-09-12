import React, { useState } from 'react';
import { AlertTriangle, Database, Download, ShieldCheck, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import {
  getEmbeddedDefaultSnapshot,
  getStoredDataDiagnostics,
  dismissMismatchNotice,
} from '../../services/storageService';
import { SchoolProfile } from '../../types';
import { formatBuildStamp } from '../../lib/utils';

interface DataMismatchModalProps {
  school: SchoolProfile;
  teacherCount: number;
  areaCount: number;
  sampleTeachers: { id: string; name: string }[];
  onLoadEmbeddedDefaults: () => void;
}

/**
 * Veri Uyuşmazlığı Uyarısı
 * ------------------------
 * Uygulama verisini tarayıcının localStorage'ında tutar ve kayıtlı veri, uygulamaya gömülü
 * varsayılan veriye göre önceliklidir. Tarayıcıda eski bir demo/deneme kadrosu kalmışsa
 * kullanıcı gerçek okul verisini göremez. Bu modal farkı gösterir ve tek tuşla düzeltir.
 */
export const DataMismatchModal: React.FC<DataMismatchModalProps> = ({
  school,
  teacherCount,
  areaCount,
  sampleTeachers,
  onLoadEmbeddedDefaults,
}) => {
  const embedded = getEmbeddedDefaultSnapshot();
  const diag = getStoredDataDiagnostics();
  const [showDetails, setShowDetails] = useState(false);

  return (
    <div className="fixed inset-0 z-[60] bg-slate-900/70 backdrop-blur-sm overflow-y-auto">
      <div className="min-h-full flex items-start justify-center p-4 md:p-8">
        <div className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-amber-200 bg-amber-50">
            <h2 className="text-base font-extrabold text-amber-950 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-600" />
              <span>Tarayıcıdaki kadro ile varsayılan okul kadrosu farklı</span>
            </h2>
            <p className="text-[11px] text-amber-900 mt-1 leading-relaxed">
              Bu uygulama verilerini <b>tarayıcınızda</b> saklar (sunucu yok). Tarayıcıda kayıtlı bir
              veri varsa, uygulamaya gömülü olan gerçek okul verisi yerine o gösterilir. Aşağıda
              tarayıcınızda ne olduğunu görüyorsunuz:
            </p>
          </div>

          <div className="px-5 py-4 space-y-3">
            {/* Karşılaştırma */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-2xl border border-rose-200 bg-rose-50/60">
                <p className="text-[10px] font-black uppercase tracking-wider text-rose-700">
                  Tarayıcıda kayıtlı (şu an görünen)
                </p>
                <p className="text-sm font-extrabold text-slate-900 mt-1 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-rose-600" />
                  {teacherCount} kişi
                </p>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {school.okulAdi || 'Okul adı yok'} • {areaCount} nöbet alanı
                </p>
                {sampleTeachers.length > 0 && (
                  <p className="text-[10px] text-slate-500 mt-1.5 leading-relaxed">
                    İlk kayıtlar: {sampleTeachers.slice(0, 4).map((t) => t.name).join(', ')}
                    {sampleTeachers.length > 4 ? ' …' : ''}
                  </p>
                )}
              </div>

              <div className="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/60">
                <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
                  Uygulamaya gömülü varsayılan
                </p>
                <p className="text-sm font-extrabold text-slate-900 mt-1 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  {embedded.teacherCount} kişi
                </p>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {embedded.schoolName} • {embedded.areaCount} nöbet alanı
                </p>
                <p className="text-[10px] text-slate-500 mt-1.5">
                  Okul Müdürü: {embedded.principal}
                </p>
              </div>
            </div>

            {/* Teşhis */}
            <button
              onClick={() => setShowDetails((v) => !v)}
              className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 hover:underline"
            >
              {showDetails ? 'Teşhis ayrıntılarını gizle' : 'Teşhis ayrıntılarını göster'}
            </button>

            {showDetails && (
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-[11px] text-slate-700 space-y-1">
                <p className="font-bold text-slate-800 flex items-center gap-1.5">
                  <Database className="w-3.5 h-3.5 text-slate-500" />
                  Tarayıcı deposu (localStorage)
                </p>
                <p>
                  • Kayıtlı veri var mı: <b>{diag.hasStoredState ? 'Evet' : 'Hayır'}</b> • Boyut:{' '}
                  <b>{diag.storedSizeKb} KB</b>
                </p>
                <p>
                  • Kayıtlı kadro: <b>{diag.storedTeacherCount} kişi</b> • alan:{' '}
                  <b>{diag.storedAreaCount}</b> • kayıtlı çizelge: <b>{diag.savedPlanCount}</b>
                </p>
                <p>
                  • Eski demo (yapay) kimlik oranı: <b>%{Math.round(diag.syntheticRatio * 100)}</b>{' '}
                  <span className="text-slate-500">(yüksekse kadro eski demo verisidir)</span>
                </p>
                <p>
                  • Eski fabrika ayarı temeli: <b>{diag.hasFactoryBaseline ? 'var' : 'yok'}</b>{' '}
                  <span className="text-slate-500">(varsa sıfırlama da eski veriyi getirir)</span>
                </p>
                {diag.sampleTeachers.length > 0 && (
                  <p className="text-slate-600">
                    • Örnek kayıtlar:{' '}
                    {diag.sampleTeachers
                      .slice(0, 5)
                      .map((t) => `${t.name} [${t.id}]`)
                      .join(' · ')}
                  </p>
                )}
                <p className="text-slate-600">
                  • Bu ekranın derleme zamanı: <b>{formatBuildStamp()}</b>
                </p>
              </div>
            )}

            <div className="p-3 rounded-2xl bg-indigo-50 border border-indigo-200 text-[11px] text-indigo-900">
              <b>Neden olur?</b> Uygulama daha önce eski bir demo/deneme kadrosuyla açıldıysa, o kadro
              tarayıcıya kaydedilir ve sonradan eklenen gerçek okul verisini gizler. Aşağıdaki buton
              tarayıcıdaki eski kaydı siler ve <b>{embedded.teacherCount} kişilik gerçek kadronuzu</b>{' '}
              yükler.
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center sm:justify-between gap-2 pt-2 border-t border-slate-100">
              <Button
                onClick={() => {
                  dismissMismatchNotice();
                  alert(
                    'Tarayıcıdaki veri korunacak. Bu uyarıyı Ayarlar ekranından istediğiniz zaman "Varsayılan Okul Verisini Yükle" düğmesiyle düzeltebilirsiniz.'
                  );
                  window.location.reload();
                }}
                variant="outline"
                size="sm"
              >
                Tarayıcıdaki Veriyi Kullan
              </Button>
              <Button
                onClick={() => {
                  if (
                    confirm(
                      `Tarayıcıdaki mevcut kadro (${teacherCount} kişi) silinecek ve gerçek okul kadrosu (${embedded.teacherCount} kişi) yüklenecek.\n\nMevcut kayıtlı çizelgeler de silinir. Devam edilsin mi?`
                    )
                  ) {
                    onLoadEmbeddedDefaults();
                  }
                }}
                variant="primary"
                size="sm"
                icon={<Download className="w-4 h-4" />}
              >
                Varsayılan Okul Verisini Yükle ({embedded.teacherCount} kişi)
              </Button>
            </div>

            <p className="text-[10px] text-slate-400 text-center">
              Yalnızca <b>https://nobetpro-ai.vercel.app</b> adresini kullanın. Rastgele harf içeren{' '}
              <span className="font-mono">nobetpro-xxxx.vercel.app</span> adresleri eski, donmuş
              sürümlerdir ve <b>ayrı bir tarayıcı deposu</b> kullanır. • Sürüm: {formatBuildStamp()}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DataMismatchModal;
