import React, { useMemo, useState } from 'react';
import { CalendarClock, X, AlertTriangle, CheckCircle2, FileSpreadsheet } from 'lucide-react';
import { DutyPlan, Teacher } from '../../types';
import { AcademicYearArchive } from '../../services/storageService';
import {
  YearRolloverOptions,
  YearRolloverSummary,
  carryOverPolicyLabel,
  isDateInAcademicYear,
} from '../../services/yearRolloverService';
import { getAcademicYearsList, getCurrentAcademicYear } from '../../lib/utils';
import { downloadExcel } from '../../lib/excelExport';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';

interface YearRolloverModalProps {
  schoolName: string;
  teachers: Teacher[];
  savedPlans: DutyPlan[];
  archives: AcademicYearArchive[];
  onClose: () => void;
  onComplete: (options: YearRolloverOptions) => YearRolloverSummary | void;
}

const POLICY_OPTIONS: {
  id: YearRolloverOptions['carryOverPolicy'];
  label: string;
  description: string;
}[] = [
  {
    id: 'reset',
    label: 'Sayaçları Sıfırla',
    description:
      'Tüm geçmiş nöbet/zorluk sayaçları sıfırlanır. Yeni yıla en adil ve temiz başlangıç yapılır (önerilen).',
  },
  {
    id: 'half',
    label: 'Yarıya İndirerek Devret',
    description:
      'Geçmiş yük yarıya indirilerek yeni yıla taşınır. Yıl ortasında kadro değiştiyse yumuşak geçiş sağlar.',
  },
  {
    id: 'carry',
    label: 'Aynen Devret',
    description:
      'Geçmiş yük olduğu gibi korunur. Geçmişte az nöbet tutanların telafi edilmesi istendiğinde kullanılır.',
  },
];

/**
 * Sene Sonu Devir Sihirbazı — kapanan eğitim-öğretim yılını arşivler ve
 * adalet sayaçlarını seçilen politikaya göre yeni yıla devreder.
 */
export const YearRolloverModal: React.FC<YearRolloverModalProps> = ({
  schoolName,
  teachers,
  savedPlans,
  archives,
  onClose,
  onComplete,
}) => {
  const yearOptions = useMemo(() => {
    const list = getAcademicYearsList();
    const current = getCurrentAcademicYear();
    // Kapatılabilecek yıllar: içinde bulunulan yıl ve öncesi
    const idx = list.indexOf(current);
    return idx >= 0 ? list.slice(0, idx + 1) : list;
  }, []);

  const [academicYear, setAcademicYear] = useState<string>(
    yearOptions[yearOptions.length - 1] || getCurrentAcademicYear()
  );
  const [carryOverPolicy, setCarryOverPolicy] = useState<YearRolloverOptions['carryOverPolicy']>(
    'reset'
  );
  const [archivePlans, setArchivePlans] = useState(true);
  const [done, setDone] = useState<YearRolloverSummary | null>(null);

  const nextAcademicYear = useMemo(() => {
    const startYear = parseInt(academicYear.split('-')[0], 10);
    if (Number.isNaN(startYear)) return '';
    return `${startYear + 1}-${startYear + 2}`;
  }, [academicYear]);

  const yearPlans = savedPlans.filter((p) =>
    p.academicYear ? p.academicYear === academicYear : isDateInAcademicYear(p.startDate, academicYear)
  );
  const assignmentCount = yearPlans.reduce(
    (s, p) => s + p.assignments.filter((a) => !!a.teacherId).length,
    0
  );
  const totalPast = teachers.reduce((s, t) => s + (t.totalPastDuties || 0), 0);

  const handleComplete = () => {
    if (yearPlans.length === 0 && savedPlans.length > 0) {
      if (
        !confirm(
          `Seçilen "${academicYear}" yılına ait çizelge bulunamadı. Yine de sayaç devri yapılsın mı?`
        )
      )
        return;
    }
    if (
      !confirm(
        `${academicYear} yılı kapatılacak ve ${nextAcademicYear} yılına geçilecek.\n\n` +
          `• Arşivlenecek çizelge: ${yearPlans.length}\n` +
          `• Sayaç politikası: ${carryOverPolicyLabel(carryOverPolicy)}\n\n` +
          `Bu işlem geri alınamaz (arşiv kaydı korunur). Onaylıyor musunuz?`
      )
    )
      return;

    const summary = onComplete({
      academicYear,
      nextAcademicYear,
      carryOverPolicy,
      archivePlans,
      performedBy: 'Okul Müdürü',
    });
    if (summary) setDone(summary);
  };

  const handleExportSummary = async (summary: YearRolloverSummary) => {
    await downloadExcel(
      [
        {
          name: 'Devir Özeti',
          data: [
            ['SENE SONU DEVİR ÖZETİ'],
            [`${schoolName} • ${summary.academicYear} → ${summary.nextAcademicYear}`],
            [`Devir politikası: ${carryOverPolicyLabel(summary.carryOverPolicy)}`],
            [`Kapanan çizelge: ${summary.archivedPlanCount} • Arşivlenen görev: ${summary.archivedAssignmentCount}`],
            [],
            ['Öğretmen', 'Devir Öncesi Nöbet', 'Devir Sonrası Nöbet'],
            ...summary.affectedTeachers.map((t) => [t.teacherName, t.before, t.after]),
          ],
          cols: [{ wch: 30 }, { wch: 20 }, { wch: 20 }],
        },
      ],
      `Sene_Sonu_Devir_${summary.academicYear}.xlsx`
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
      <div className="min-h-full flex items-start justify-center p-4 md:p-8">
        <div className="w-full max-w-2xl bg-white rounded-3xl shadow-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <CalendarClock className="w-5 h-5 text-indigo-600" />
                <span>Sene Sonu Devir Sihirbazı</span>
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Eğitim-öğretim yılı kapanışı: çizelgeleri arşivleyin, adalet sayaçlarını devredin.
              </p>
            </div>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              title="Kapat"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {done ? (
            <div className="px-5 py-5">
              <div className="flex items-center gap-2 text-emerald-700 font-extrabold">
                <CheckCircle2 className="w-5 h-5" />
                <span>Devir tamamlandı</span>
              </div>
              <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { l: 'Kapanan yıl', v: done.academicYear },
                  { l: 'Yeni yıl', v: done.nextAcademicYear },
                  { l: 'Arşivlenen çizelge', v: String(done.archivedPlanCount) },
                  { l: 'Arşivlenen görev', v: String(done.archivedAssignmentCount) },
                ].map((k) => (
                  <div key={k.l} className="p-3 rounded-2xl bg-slate-50 border border-slate-200">
                    <p className="text-[10px] uppercase font-bold text-slate-500">{k.l}</p>
                    <p className="text-sm font-extrabold text-slate-900 mt-0.5">{k.v}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 max-h-48 overflow-y-auto space-y-1">
                {done.affectedTeachers.slice(0, 40).map((t) => (
                  <div
                    key={t.teacherName}
                    className="flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded-lg bg-white border border-slate-100"
                  >
                    <span className="font-semibold text-slate-800">{t.teacherName}</span>
                    <span className="text-slate-500">
                      {t.before} → <b className="text-indigo-700">{t.after}</b>
                    </span>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-end gap-2">
                <Button
                  onClick={() => handleExportSummary(done)}
                  variant="outline"
                  size="sm"
                  icon={<FileSpreadsheet className="w-4 h-4 text-emerald-600" />}
                >
                  Devir Özetini Excel'e Aktar
                </Button>
                <Button onClick={onClose} variant="primary" size="sm">
                  Kapat
                </Button>
              </div>
            </div>
          ) : (
            <div className="px-5 py-4 space-y-4">
              {/* Yıl seçimi */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                    Kapatılacak Eğitim-Öğretim Yılı
                  </label>
                  <select
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl outline-none bg-white"
                  >
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                    Yeni Eğitim-Öğretim Yılı
                  </label>
                  <div className="px-3 py-2 text-sm border border-slate-200 rounded-xl bg-slate-50 font-bold text-indigo-700">
                    {nextAcademicYear || '—'}
                  </div>
                </div>
              </div>

              {/* Özet */}
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-[11px] text-slate-700 space-y-1">
                <p>
                  📊 Seçili yıla ait <b>{yearPlans.length}</b> çizelge ve <b>{assignmentCount}</b>{' '}
                  atanmış görev bulundu.
                </p>
                <p>
                  👥 <b>{teachers.length}</b> öğretmen • mevcut toplam geçmiş nöbet yükü:{' '}
                  <b>{totalPast}</b>
                </p>
                <p>
                  🗄️ Bu okulda kayıtlı <b>{archives.length}</b> geçmiş yıl arşivi var.
                </p>
              </div>

              {/* Politika */}
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">
                  Adalet Sayacı Devir Politikası
                </label>
                <div className="space-y-2">
                  {POLICY_OPTIONS.map((opt) => (
                    <label
                      key={opt.id}
                      className={`flex items-start gap-2.5 p-3 rounded-2xl border cursor-pointer transition-colors ${
                        carryOverPolicy === opt.id
                          ? 'border-indigo-300 bg-indigo-50/60'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="radio"
                        name="rollover-policy"
                        checked={carryOverPolicy === opt.id}
                        onChange={() => setCarryOverPolicy(opt.id)}
                        className="w-4 h-4 text-indigo-600 mt-0.5"
                      />
                      <div>
                        <p className="text-xs font-extrabold text-slate-900">{opt.label}</p>
                        <p className="text-[11px] text-slate-600 mt-0.5">{opt.description}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-2xl border border-slate-200 bg-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={archivePlans}
                  onChange={(e) => setArchivePlans(e.target.checked)}
                  className="w-4 h-4 text-indigo-600 rounded mt-0.5"
                />
                <div>
                  <p className="text-xs font-extrabold text-slate-900">
                    Kapanan yılın çizelgelerini arşive taşı
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Arşivlenen çizelgeler geçmiş kayıt olarak korunur ve aktif plan listesinden
                    çıkarılır.
                  </p>
                </div>
              </label>

              {carryOverPolicy === 'reset' && (
                <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Sıfırlama seçildi: tüm öğretmenlerin geçmiş nöbet, çift nöbet ve zorluk puanları
                    sıfırlanacak. Arşiv kaydı bu değerleri saklar, gerekirse elle geri dönülebilir.
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <Badge variant="neutral" size="sm">
                  Arşivde {archives.length} yıl
                </Badge>
                <div className="flex items-center gap-2">
                  <Button onClick={onClose} variant="outline" size="sm">
                    Vazgeç
                  </Button>
                  <Button onClick={handleComplete} variant="primary" size="sm">
                    Devri Tamamla
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default YearRolloverModal;
