import React, { useMemo, useState } from 'react';
import { AlertTriangle, X, ShieldCheck, ShieldAlert, Info, FileSpreadsheet, Lightbulb } from 'lucide-react';
import { DutyPlan, Teacher, DutyArea, HardConstraints, CalendarEvent } from '../../types';
import { ViolationEngine, ViolationSeverity, PlanViolation } from '../../engine/scheduling/ViolationEngine';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { downloadExcel } from '../../lib/excelExport';

interface ViolationReportModalProps {
  plan: DutyPlan;
  teachers: Teacher[];
  areas: DutyArea[];
  hardRules: HardConstraints;
  calendar?: CalendarEvent[];
  onClose: () => void;
}

const SEVERITY_META: Record<
  ViolationSeverity,
  { label: string; badge: 'danger' | 'warning' | 'info'; icon: React.ReactNode; ring: string }
> = {
  critical: {
    label: 'Kritik',
    badge: 'danger',
    icon: <ShieldAlert className="w-4 h-4 text-rose-600" />,
    ring: 'border-rose-200 bg-rose-50/60',
  },
  warning: {
    label: 'Uyarı',
    badge: 'warning',
    icon: <AlertTriangle className="w-4 h-4 text-amber-600" />,
    ring: 'border-amber-200 bg-amber-50/60',
  },
  info: {
    label: 'Bilgi',
    badge: 'info',
    icon: <Info className="w-4 h-4 text-sky-600" />,
    ring: 'border-sky-200 bg-sky-50/60',
  },
};

/**
 * İhlal & Uyarı Raporu — planı kurallara göre tarar, kritik/uyarı/bilgi olarak
 * sınıflandırır ve her bulgu için çözüm önerisi sunar. Excel olarak indirilebilir.
 */
export const ViolationReportModal: React.FC<ViolationReportModalProps> = ({
  plan,
  teachers,
  areas,
  hardRules,
  calendar = [],
  onClose,
}) => {
  const report = useMemo(
    () => ViolationEngine.analyze(plan, teachers, areas, hardRules, calendar),
    [plan, teachers, areas, hardRules, calendar]
  );
  const [filter, setFilter] = useState<ViolationSeverity | 'all'>('all');

  const visible = filter === 'all' ? report.violations : report.violations.filter((v) => v.severity === filter);

  const handleExportExcel = async () => {
    const header = ['Önem', 'Kategori', 'Bulgu', 'Ayrıntı', 'Çözüm Önerisi', 'Öğretmen', 'Hafta', 'Tarih', 'Alan'];
    const rows = report.violations.map((v) => [
      SEVERITY_META[v.severity].label,
      v.category,
      v.title,
      v.detail,
      v.suggestion,
      v.scope.teacherName || '',
      v.scope.week || '',
      v.scope.date || '',
      v.scope.areaName || '',
    ]);

    await downloadExcel(
      [
        {
          name: 'İhlal Raporu',
          data: [
            ['NÖBET ÇİZELGESİ İHLAL & UYARI RAPORU'],
            [`${plan.title} • ${plan.startDate} — ${plan.endDate}`],
            [
              `Rapor: ${report.generatedAt} • Uyumluluk skoru: %${report.complianceScore} • Kritik: ${report.criticalCount} • Uyarı: ${report.warningCount} • Bilgi: ${report.infoCount}`,
            ],
            [],
            header,
            ...rows,
          ],
          cols: [
            { wch: 10 },
            { wch: 16 },
            { wch: 34 },
            { wch: 70 },
            { wch: 70 },
            { wch: 26 },
            { wch: 16 },
            { wch: 12 },
            { wch: 30 },
          ],
        },
        {
          name: 'Özet',
          data: [
            ['UYUMLULUK ÖZETİ'],
            [],
            ['Başlık', 'Değer', 'Durum'],
            ...report.summary.map((s) => [s.label, s.value, s.ok ? 'UYGUN' : 'KONTROL EDİN']),
            [],
            ['Cuma Nöbeti Dağılımı'],
            ['Öğretmen', 'Cuma Sayısı'],
            ...report.fridayLoads.map((f) => [f.teacherName, f.count]),
            [],
            ['Zorluk Yükü Dağılımı'],
            ['Öğretmen', 'Toplam Zorluk'],
            ...report.difficultyLoads.map((f) => [f.teacherName, f.total]),
          ],
          cols: [{ wch: 30 }, { wch: 14 }, { wch: 16 }],
        },
      ],
      `Nobet_Ihlal_Raporu_${plan.startDate}.xlsx`
    );
  };

  const scoreColor =
    report.criticalCount > 0
      ? 'text-rose-600'
      : report.warningCount > 0
      ? 'text-amber-600'
      : 'text-emerald-600';

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm overflow-y-auto">
      <div className="min-h-full flex items-start justify-center p-4 md:p-8">
        <div className="w-full max-w-4xl bg-white rounded-3xl shadow-2xl overflow-hidden">
          {/* Başlık */}
          <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-indigo-600" />
                <span>İhlal &amp; Uyarı Raporu</span>
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {plan.title} • {plan.startDate} — {plan.endDate} • Rapor: {report.generatedAt}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                onClick={handleExportExcel}
                variant="outline"
                size="sm"
                icon={<FileSpreadsheet className="w-4 h-4 text-emerald-600" />}
              >
                Excel
              </Button>
              <button
                onClick={onClose}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                title="Kapat"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Skor + özet */}
          <div className="px-5 py-4 bg-slate-50/70 border-b border-slate-200">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="flex items-center gap-3">
                <div className={`text-3xl font-black ${scoreColor}`}>%{report.complianceScore}</div>
                <div className="text-[11px] text-slate-500 leading-tight">
                  Uyumluluk
                  <br />
                  Skoru
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {(['all', 'critical', 'warning', 'info'] as const).map((key) => {
                  const count =
                    key === 'all'
                      ? report.violations.length
                      : key === 'critical'
                      ? report.criticalCount
                      : key === 'warning'
                      ? report.warningCount
                      : report.infoCount;
                  const label = key === 'all' ? 'Tümü' : SEVERITY_META[key].label;
                  const active = filter === key;
                  return (
                    <button
                      key={key}
                      onClick={() => setFilter(key)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-600'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {label}: {count}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap mt-3">
              {report.summary.map((s) => (
                <Badge key={s.label} variant={s.ok ? 'success' : s.severity === 'critical' ? 'danger' : s.severity === 'warning' ? 'warning' : 'info'} size="sm">
                  {s.label}: {s.value}
                </Badge>
              ))}
            </div>
          </div>

          {/* Bulgular */}
          <div className="px-5 py-4 max-h-[55vh] overflow-y-auto space-y-2.5">
            {visible.length === 0 ? (
              <div className="py-10 text-center">
                <ShieldCheck className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                <p className="font-bold text-slate-800 text-sm">
                  {filter === 'all' ? 'Kural ihlali bulunmuyor 🎉' : 'Bu önem derecesinde bulgu yok.'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Çizelge tanımlı tüm kurallara uygun görünüyor.
                </p>
              </div>
            ) : (
              visible.map((v: PlanViolation) => {
                const meta = SEVERITY_META[v.severity];
                return (
                  <div key={v.id} className={`p-3.5 rounded-2xl border ${meta.ring}`}>
                    <div className="flex items-start gap-2.5">
                      <div className="mt-0.5 shrink-0">{meta.icon}</div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Badge variant={meta.badge} size="sm">
                            {meta.label}
                          </Badge>
                          {v.scope.teacherName && (
                            <span className="text-xs font-bold text-slate-900">{v.scope.teacherName}</span>
                          )}
                          {v.scope.week && <span className="text-[11px] text-slate-500">{v.scope.week}</span>}
                          {v.scope.dayName && (
                            <span className="text-[11px] text-slate-500">({v.scope.dayName})</span>
                          )}
                        </div>
                        <p className="text-sm font-bold text-slate-900 mt-1">{v.title}</p>
                        <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">{v.detail}</p>
                        <p className="text-[11px] text-indigo-800 bg-indigo-50 border border-indigo-100 rounded-lg px-2.5 py-1.5 mt-2 flex items-start gap-1.5">
                          <Lightbulb className="w-3.5 h-3.5 mt-0.5 shrink-0 text-indigo-600" />
                          <span>
                            <b>Çözüm önerisi:</b> {v.suggestion}
                          </span>
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Alt bilgi */}
          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3 flex-wrap">
            <p className="text-[11px] text-slate-500">
              Kritik bulgular kural ihlalidir; bilgi niteliğindeki bulgular kadro yapısından kaynaklanan
              zorunlulukları gösterir.
            </p>
            <Button onClick={onClose} variant="primary" size="sm">
              Kapat
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
