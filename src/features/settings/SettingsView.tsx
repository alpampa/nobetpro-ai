import React, { useState, useRef } from 'react';
import {
  Settings,
  School,
  FileSignature,
  Download,
  Upload,
  FileArchive,
  FileSpreadsheet,
  RotateCcw,
  CalendarClock,
  CheckCircle2,
  Trash2,
  ShieldAlert,
  History,
} from 'lucide-react';
import { SchoolProfile, AuditLog, Teacher, DutyPlan } from '../../types';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { formatDateLongTR, cleanSignatureBackground, formatBuildStamp } from '../../lib/utils';
import { SignatureCanvasModal } from '../../components/ui/SignatureCanvasModal';
import { exportAuditLogExcel } from '../exportHub/dutyDirective';
import { YearRolloverModal } from './YearRolloverModal';
import { AcademicYearArchive, AppState } from '../../services/storageService';
import { GithubBackupCard } from './GithubBackupCard';
import { CloudSyncCard } from './CloudSyncCard';
import { SwapApprovalCard } from './SwapApprovalCard';
import { GoogleAuthCard } from './GoogleAuthCard';
import type { SyncStatus } from '../../services/cloudSyncService';
import { getEmbeddedDefaultSnapshot, getAutoSnapshotInfo, getRosterHistory, looksLikeLegacyRoster, savePermanentSignatures, removePermanentSignature } from '../../services/storageService';
import { YearRolloverOptions, YearRolloverSummary } from '../../services/yearRolloverService';
import { TimetableEditorCard } from './TimetableEditorCard';
import { SchoolTimetable } from '../../types';

interface SettingsViewProps {
  school: SchoolProfile;
  timetable?: SchoolTimetable;
  onUpdateTimetable?: (timetable: SchoolTimetable) => void;
  auditLogs: AuditLog[];
  teachers?: Teacher[];
  savedPlans?: DutyPlan[];
  academicYearArchives?: AcademicYearArchive[];
  onUpdateSchool: (school: SchoolProfile) => void;
  onExportBackup: () => void;
  onExportZipBackup?: () => void;
  onImportBackup: (content: ArrayBuffer | string) => void;
  onResetToDemo: () => void;
  onSaveAsFactoryBaseline?: () => void;
  onYearRollover?: (options: YearRolloverOptions) => YearRolloverSummary | void;
  /** Tarayıcı verisini ve fabrika temelini silip gömülü varsayılan okul verisine döner */
  onResetToEmbeddedDefaults?: () => void;
  /** Yıkıcı bir işlem öncesi alınan otomatik anlık yedeği geri yükler */
  onRestoreAutoSnapshot?: () => void;
  /** Çizelge, bildirim ve kayıtları temizler; okul/öğretmen/alan verisini KORUR */
  onResetWorkingData?: () => void;
  /** Kadro geçmişinden bir sürümü geri yükler */
  onRestoreRoster?: (id: string) => void;
  /** GitHub yedekleme için güncel uygulama durumu */
  appState?: AppState;
  /** GitHub'dan indirilen yedeği uygular */
  onRestoreFromGithub?: (json: string) => void;
  /** Bulut senkronu (tüm cihazlar/tarayıcılar) durumu */
  cloudSyncInfo?: { status: SyncStatus; lastTime: string | null; error: string | null };
  /** “Buluttan Getir” — bulut verisini bu cihaza uygular */
  onCloudPull?: () => void;
  /** “Hemen Buluta Gönder” — bu cihazdaki veriyi buluta gönderir */
  onCloudPush?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  school,
  timetable,
  onUpdateTimetable,
  auditLogs,
  teachers = [],
  savedPlans = [],
  academicYearArchives = [],
  onUpdateSchool,
  onExportBackup,
  onExportZipBackup,
  onImportBackup,
  onResetToDemo,
  onSaveAsFactoryBaseline,
  onYearRollover,
  onResetToEmbeddedDefaults,
  onRestoreAutoSnapshot,
  onResetWorkingData,
  onRestoreRoster,
  appState,
  onRestoreFromGithub,
  cloudSyncInfo,
  onCloudPull,
  onCloudPush,
}) => {
  const [isRolloverOpen, setIsRolloverOpen] = useState(false);
  const embeddedDefault = getEmbeddedDefaultSnapshot();
  const autoSnapshot = getAutoSnapshotInfo();
  const rosterHistory = getRosterHistory();
  const suspiciousRoster = looksLikeLegacyRoster(teachers);
  const [formData, setFormData] = useState<SchoolProfile>({ ...school });
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [activeSignatureModal, setActiveSignatureModal] = useState<'mudur' | 'mudurYrd' | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // school prop'u değiştiğinde formu senkronize et
  React.useEffect(() => {
    setFormData({ ...school });
  }, [school]);

  const handleSave = () => {
    onUpdateSchool(formData);
    savePermanentSignatures({
      mudurImza: formData.mudurImza,
      mudurYrdImza: formData.mudurYrdImza,
    });
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  };

  const handleSignatureUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    type: 'mudur' | 'mudurYrd'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      const rawBase64 = evt.target?.result as string;
      const cleaned = await cleanSignatureBackground(rawBase64);
      const field = type === 'mudur' ? 'mudurImza' : 'mudurYrdImza';
      const updatedSchool: SchoolProfile = {
        ...formData,
        [field]: cleaned,
      };
      setFormData(updatedSchool);
      onUpdateSchool(updatedSchool);
      savePermanentSignatures({ [field]: cleaned });
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    };
    reader.readAsDataURL(file);
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        // Zip arşivi ikili, JSON yedeği metin olarak okunur; içerik ayrımı servis katmanında yapılır.
        const result = evt.target?.result;
        if (typeof result === 'string') {
          onImportBackup(result);
        } else if (result instanceof ArrayBuffer) {
          onImportBackup(result);
        } else {
          throw new Error('Desteklenmeyen yedek içeriği.');
        }
        alert('Yedek başarıyla yüklendi.');
      } catch (err) {
        alert(
          `Yedek dosyası yüklenirken hata oluştu.\n\n${
            err instanceof Error ? err.message : 'Dosya bozuk olabilir.'
          }`
        );
      } finally {
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    // Dosya uzantısına göre okuma modu: .zip ikili, .json metin.
    if (file.name.toLowerCase().endsWith('.zip')) {
      reader.readAsArrayBuffer(file);
    } else {
      reader.readAsText(file);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 max-w-5xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Settings className="w-7 h-7 text-indigo-600" />
            <span>Okul Kimliği & Sistem Ayarları</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Resmi evrak başlıkları, amir bilgileri, ıslak imzalar ve yedekleme yönetimi.
          </p>
        </div>

        <Button onClick={handleSave} variant="primary" size="sm" icon={<CheckCircle2 className="w-4 h-4" />}>
          {savedSuccess ? 'Kaydedildi!' : 'Bilgileri Güncelle'}
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Okul Kimliği */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <School className="w-5 h-5 text-indigo-600" />
              <span>Okul / Kurum Bilgileri</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">İl</label>
              <input
                type="text"
                value={formData.il}
                onChange={(e) => setFormData({ ...formData, il: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">İlçe</label>
              <input
                type="text"
                value={formData.ilce}
                onChange={(e) => setFormData({ ...formData, ilce: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Okul / Kurum Adı</label>
                <input
                  type="text"
                  value={formData.okulAdi}
                  onChange={(e) => setFormData({ ...formData, okulAdi: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-bold border border-slate-300 rounded-xl outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                  Kurum Kodu <span className="text-indigo-600 font-normal">(KBS)</span>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Örn: 123456"
                  value={formData.kurumKodu || ''}
                  onChange={(e) =>
                    setFormData({ ...formData, kurumKodu: e.target.value.replace(/\D/g, '').slice(0, 6) })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl outline-none tracking-wide"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Okul Türü</label>
                <select
                  value={formData.okulTuru}
                  onChange={(e) => setFormData({ ...formData, okulTuru: e.target.value as any })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl outline-none bg-white font-medium"
                >
                  <option value="İlkokul">İlkokul</option>
                  <option value="Ortaokul">Ortaokul</option>
                  <option value="Lise">Lise</option>
                  <option value="Anaokulu">Anaokulu</option>
                  <option value="Kampüs">Çok Binalı Kampüs</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Öğretim Şekli</label>
                <select
                  value={formData.ogretimSekli}
                  onChange={(e) => setFormData({ ...formData, ogretimSekli: e.target.value as any })}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl outline-none bg-white font-medium"
                >
                  <option value="Normal Öğretim">Normal Öğretim</option>
                  <option value="İkili Öğretim">İkili Öğretim</option>
                  <option value="Sabahçı">Sabahçı</option>
                  <option value="Öğlenci">Öğlenci</option>
                </select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Yetkililer ve Islak İmzalar */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileSignature className="w-5 h-5 text-indigo-600" />
              <span>Yetkili İmzaları & Onay</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Okul Müdürü */}
            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
              <span className="text-xs font-bold text-slate-900 block">Onay Yetkilisi (Amir)</span>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Müdür Adı Soyadı"
                  value={formData.mudurAdi}
                  onChange={(e) => setFormData({ ...formData, mudurAdi: e.target.value })}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg outline-none font-bold"
                />
                <input
                  type="text"
                  placeholder="Unvan"
                  value={formData.mudurUnvan}
                  onChange={(e) => setFormData({ ...formData, mudurUnvan: e.target.value })}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg outline-none"
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setActiveSignatureModal('mudur')}
                  className="text-[11px] font-bold text-indigo-600 hover:underline flex items-center gap-1"
                >
                  <span>✏️ Ekranda Çiz / Görsel Yükle</span>
                </button>
                {formData.mudurImza && (
                  <div className="flex items-center gap-2">
                    <img src={formData.mudurImza} alt="İmza" className="h-[50px] max-w-[120px] object-contain border p-0.5 rounded bg-white" />
                    <button
                      type="button"
                      onClick={() => {
                        const updated = { ...formData, mudurImza: undefined };
                        setFormData(updated);
                        onUpdateSchool(updated);
                        removePermanentSignature('mudur');
                      }}
                      className="text-xs text-rose-500 hover:underline"
                    >
                      Kaldır
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Müdür Yardımcısı */}
            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
              <span className="text-xs font-bold text-slate-900 block">Çizelgeyi Hazırlayan</span>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Müdür Yrd. Adı Soyadı"
                  value={formData.mudurYrdAdi}
                  onChange={(e) => setFormData({ ...formData, mudurYrdAdi: e.target.value })}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg outline-none font-bold"
                />
                <input
                  type="text"
                  placeholder="Unvan"
                  value={formData.mudurYrdUnvan}
                  onChange={(e) => setFormData({ ...formData, mudurYrdUnvan: e.target.value })}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg outline-none"
                />
              </div>
              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setActiveSignatureModal('mudurYrd')}
                  className="text-[11px] font-bold text-indigo-600 hover:underline flex items-center gap-1"
                >
                  <span>✏️ Ekranda Çiz / Görsel Yükle</span>
                </button>
                {formData.mudurYrdImza && (
                  <div className="flex items-center gap-2">
                    <img src={formData.mudurYrdImza} alt="İmza" className="h-[50px] max-w-[120px] object-contain border p-0.5 rounded bg-white" />
                    <button
                      type="button"
                      onClick={() => {
                        const updated = { ...formData, mudurYrdImza: undefined };
                        setFormData(updated);
                        onUpdateSchool(updated);
                        removePermanentSignature('mudurYrd');
                      }}
                      className="text-xs text-rose-500 hover:underline"
                    >
                      Kaldır
                    </button>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
            </Card>

            {/* TIMETABLE EDITOR */}
            {onUpdateTimetable && (
              <TimetableEditorCard 
                timetable={timetable} 
                onUpdate={onUpdateTimetable} 
              />
            )}
          </div>

      {/* Veri & Yedekleme */}
      <SwapApprovalCard />

      {/* Yönetici girişi (Google hesabı + idareci seçimi) */}
      <GoogleAuthCard />

      <Card>
        <CardHeader>
          <CardTitle>Veri Yönetimi & Yedekleme</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="file"
              ref={fileInputRef}
              accept=".zip,.json"
              onChange={handleFileImport}
              className="hidden"
            />
            {onExportZipBackup && (
              <Button
                onClick={() => {
                  onExportZipBackup();
                  alert(
                    'Zip yedeği indirildi. Arşiv içinde: geri yüklenebilir JSON yedeği, personel listesi, alan listesi, tatil takvimi ve çizelge özeti bulunur.'
                  );
                }}
                variant="primary"
                size="sm"
                icon={<FileArchive className="w-4 h-4 text-white" />}
              >
                Yedek Al (Zip)
              </Button>
            )}
            <Button
              onClick={onExportBackup}
              variant="outline"
              size="sm"
              icon={<Download className="w-4 h-4" />}
            >
              Tam Sistem Yedeğini İndir (.json)
            </Button>
            <Button
              onClick={() => fileInputRef.current?.click()}
              variant="outline"
              size="sm"
              icon={<Upload className="w-4 h-4 text-indigo-600" />}
            >
              Yedekten Geri Yükle (Zip / Eski veya Yeni JSON)
            </Button>
            {onResetWorkingData && (
              <Button
                onClick={() => {
                  if (
                    confirm(
                      `Çalışma verisi temizlenecek:\n\n` +
                        `• Silinecek: çizelgeler (${savedPlans.length}), bildirimler, denetim kayıtları, arşivler\n` +
                        `• KORUNACAK: okul bilgisi, ${teachers.length} öğretmen, nöbet alanları, takvim ve kurallar\n\n` +
                        `Silinmeden önce otomatik yedek alınır. Devam edilsin mi?`
                    )
                  ) {
                    onResetWorkingData();
                  }
                }}
                variant="outline"
                size="sm"
                icon={<Trash2 className="w-4 h-4 text-rose-600" />}
              >
                Çalışma Verisini Temizle (Öğretmen/Alan Korumalı)
              </Button>
            )}
            {onResetToEmbeddedDefaults && (
              <Button
                onClick={() => {
                  if (
                    confirm(
                      `Tarayıcıdaki mevcut veriler ve fabrika ayarı temeli SİLİNECEK, uygulamanın gömülü varsayılan okul verisi yüklenecek.\n\n` +
                        `• Gömülü varsayılan: ${embeddedDefault.schoolName} — ${embeddedDefault.teacherCount} kişi, ${embeddedDefault.areaCount} nöbet alanı\n` +
                        `• Şu anki tarayıcı verisi: ${teachers.length} kişi, ${savedPlans.length} kayıtlı çizelge\n\n` +
                        `SİLİNMEDEN ÖNCE otomatik yedek alınır; gerekirse "Son Otomatik Yedeği Geri Yükle" ile kurtarabilirsiniz.\n\n` +
                        `Devam etmek istiyor musunuz?`
                    )
                  ) {
                    onResetToEmbeddedDefaults();
                  }
                }}
                variant="outline"
                size="sm"
                icon={<RotateCcw className="w-4 h-4 text-indigo-600" />}
              >
                Varsayılan Okul Verisini Yükle ({embeddedDefault.teacherCount} kişi)
              </Button>
            )}
            {onRestoreAutoSnapshot && autoSnapshot && (
              <Button
                onClick={() => {
                  if (
                    confirm(
                      `Son otomatik yedek geri yüklenecek.\n\n` +
                        `• Yedek zamanı: ${new Date(autoSnapshot.savedAt).toLocaleString('tr-TR')}\n` +
                        `• Yedekteki kadro: ${autoSnapshot.teacherCount} kişi, ${autoSnapshot.areaCount} nöbet alanı\n\n` +
                        `Devam edilsin mi?`
                    )
                  ) {
                    onRestoreAutoSnapshot();
                  }
                }}
                variant="outline"
                size="sm"
                icon={<History className="w-4 h-4 text-emerald-600" />}
              >
                Son Otomatik Yedeği Geri Yükle ({autoSnapshot.teacherCount} kişi)
              </Button>
            )}
            {onSaveAsFactoryBaseline && (
              <Button
                onClick={() => {
                  onSaveAsFactoryBaseline();
                  alert('Mevcut veri girişleriniz (öğretmenler, alanlar, okul ayarları) yeni varsayılan Fabrika Ayarları olarak kaydedildi.');
                }}
                variant="primary"
                size="sm"
                icon={<CheckCircle2 className="w-4 h-4 text-emerald-300" />}
              >
                Mevcut Verileri Fabrika Ayarı Yap
              </Button>
            )}
            <Button
              onClick={() => {
                if (confirm('Tüm veriler tanımladığınız varsayılan Fabrika Ayarlarınıza sıfırlanacak. Emin misiniz?')) {
                  onResetToDemo();
                }
              }}
              variant="danger"
              size="sm"
              icon={<RotateCcw className="w-4 h-4" />}
            >
              Fabrika Ayarlarına Sıfırla
            </Button>
            {onYearRollover && (
              <Button
                onClick={() => setIsRolloverOpen(true)}
                variant="outline"
                size="sm"
                icon={<CalendarClock className="w-4 h-4 text-indigo-600" />}
              >
                Sene Sonu Devir Sihirbazı
              </Button>
            )}
          </div>

          {/* KADRO GEÇMİŞİ — kullanıcı verisi her zaman geri alınabilir */}
          {onRestoreRoster && rosterHistory.length > 0 && (
            <div className="mt-4 p-4 rounded-2xl border border-emerald-200 bg-emerald-50/50">
              <p className="text-xs font-extrabold text-emerald-900 flex items-center gap-2">
                <History className="w-4 h-4" />
                <span>Kadro Geçmişi ({rosterHistory.length} sürüm)</span>
              </p>
              <p className="text-[11px] text-emerald-800 mt-1">
                Öğretmen, nöbet alanı ve okul bilgilerinizin son sürümleri saklanır. Yanlışlıkla
                değişen bir liste olursa buradan geri dönebilirsiniz.
              </p>
              <div className="mt-3 space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {rosterHistory.map((h, i) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white border border-emerald-100"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-slate-800">
                        {i === 0 ? 'Şu anki kayıt' : `${i} sürüm önce`} •{' '}
                        {new Date(h.savedAt).toLocaleString('tr-TR')}
                      </p>
                      <p className="text-[10px] text-slate-500 truncate">
                        {h.teacherCount} öğretmen • {h.areaCount} alan
                        {h.sample.length > 0 ? ` • ${h.sample.join(', ')}…` : ''}
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        if (
                          confirm(
                            `Bu sürüm geri yüklenecek:\n\n` +
                              `• Zaman: ${new Date(h.savedAt).toLocaleString('tr-TR')}\n` +
                              `• Kadro: ${h.teacherCount} öğretmen, ${h.areaCount} nöbet alanı\n\n` +
                              `Öğretmen, nöbet alanı ve okul bilgileri değişir; mevcut imzanız korunur. Devam edilsin mi?`
                          )
                        ) {
                          onRestoreRoster(h.id);
                        }
                      }}
                      className="shrink-0 text-[11px] font-bold text-emerald-700 hover:text-emerald-900 hover:underline"
                    >
                      Geri Yükle
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {suspiciousRoster && (
            <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-1">
              <p className="font-extrabold">⚠️ Tarayıcıdaki kadro ile varsayılan kadro farklı</p>
              <p>
                Tarayıcıda kayıtlı: <b>{teachers.length} kişi</b> • Uygulamaya gömülü varsayılan:{' '}
                <b>{embeddedDefault.teacherCount} kişi</b> ({embeddedDefault.schoolName})
              </p>
              <p className="text-amber-800">
                Nöbet verileri tarayıcıda (localStorage) tutulur ve kayıtlı veri önceliklidir. Eski bir
                deneme/demo verisi kaldıysa gömülü gerçek kadronuz görünmez. Düzeltmek için soldaki
                “Varsayılan Okul Verisini Yükle” düğmesini kullanın.
              </p>
            </div>
          )}
          <p className="text-[11px] text-slate-400 mt-2">
            💡 Girdiğiniz veya içe aktardığınız veriler otomatik olarak varsayılan fabrika ayarınız kabul edilir. İsterseniz yukarıdaki buton ile mevcut durumu dilediğiniz an Fabrika Ayarı olarak kitleyebilirsiniz.
          </p>
          <p className="text-[10px] text-slate-400 mt-1">
            🏷️ Arayüz derleme zamanı: <b>{formatBuildStamp()}</b> — sayfa yenilendiğinde bu değer
            değişmiyorsa tarayıcınız eski sürümü önbellekten gösteriyor olabilir (Ctrl+Shift+R).
          </p>
          <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 space-y-1">
            <p className="font-bold text-slate-700">📦 Yedek Al (Zip) — tek dosyada ne var?</p>
            <p>• <b>NobetPro_AI_Yedek.json</b> → geri yüklenen tam sistem yedeği (tek gerekli dosya)</p>
            <p>• <b>Personel_Listesi.csv</b> → öğretmen listesi (ad, branş, e-posta, kapalı günler) — Excel ile açılır</p>
            <p>• <b>Alan_Listesi.csv</b>, <b>Tatil_Takvimi.csv</b>, <b>Plan_Ozeti.csv</b> → nöbet alanları, MEB tatilleri ve kayıtlı çizelge özeti</p>
            <p>• <b>OKU_BENI.txt</b> → yedek bilgi notu</p>
            <p className="text-slate-500 italic">
              Geri yükleme için zip dosyasının kendisini seçebilirsiniz; eski (.json) yedekleriniz de çalışmaya devam eder.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* BULUT SENKRONİZASYONU — tüm cihazlar/tarayıcılar arası otomatik eşitleme */}
      {onCloudPull && onCloudPush && (
        <CloudSyncCard cloudSyncInfo={cloudSyncInfo} onCloudPull={onCloudPull} onCloudPush={onCloudPush} />
      )}

      {/* GITHUB YEDEKLEME — tarayıcı verisi silinse bile yedek depoda durur */}
      {appState && onRestoreFromGithub && (
        <GithubBackupCard appState={appState} onRestoreFromGithub={onRestoreFromGithub} />
      )}

      {/* Audit Log / Geçmiş */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <History className="w-5 h-5 text-indigo-600" />
              <CardTitle>Son Sistem Hareketleri (Audit Log)</CardTitle>
            </div>
            <Button
              onClick={() => {
                if (auditLogs.length === 0) {
                  alert('İndirilecek işlem kaydı bulunmuyor.');
                  return;
                }
                exportAuditLogExcel(auditLogs, school);
              }}
              variant="outline"
              size="sm"
              icon={<FileSpreadsheet className="w-4 h-4 text-emerald-600" />}
            >
              Log Excel İndir ({auditLogs.length})
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="max-h-48 overflow-y-auto space-y-2 divide-y divide-slate-100">
            {auditLogs.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">Kayıt bulunmuyor.</p>
            ) : (
              auditLogs.slice(0, 8).map((log) => (
                <div key={log.id} className="pt-2 text-xs flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900">{log.action}</span>
                    <p className="text-slate-500 text-[11px]">{log.details}</p>
                  </div>
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {new Date(log.timestamp).toLocaleTimeString('tr-TR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>

      {/* Signature Canvas Modal */}
      {activeSignatureModal && (
        <SignatureCanvasModal
          isOpen={!!activeSignatureModal}
          onClose={() => setActiveSignatureModal(null)}
          title={
            activeSignatureModal === 'mudur'
              ? `${formData.mudurAdi || 'Okul Müdürü'} Dijital İmza`
              : `${formData.mudurYrdAdi || 'Müdür Yardımcısı'} Dijital İmza`
          }
          initialSignature={
            activeSignatureModal === 'mudur' ? formData.mudurImza : formData.mudurYrdImza
          }
          onSave={(base64) => {
            const field = activeSignatureModal === 'mudur' ? 'mudurImza' : 'mudurYrdImza';
            const updatedSchool: SchoolProfile = {
              ...formData,
              [field]: base64,
            };
            setFormData(updatedSchool);
            onUpdateSchool(updatedSchool);
            savePermanentSignatures({ [field]: base64 });
            setSavedSuccess(true);
            setTimeout(() => setSavedSuccess(false), 3000);
          }}
        />
      )}
      {/* Sene Sonu Devir Sihirbazı */}
      {isRolloverOpen && onYearRollover && (
        <YearRolloverModal
          schoolName={school.okulAdi}
          teachers={teachers}
          savedPlans={savedPlans}
          archives={academicYearArchives}
          onClose={() => setIsRolloverOpen(false)}
          onComplete={(options) => onYearRollover(options)}
        />
      )}
    </div>
  );
};
