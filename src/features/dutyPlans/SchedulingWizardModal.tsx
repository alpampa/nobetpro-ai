import React, { useEffect, useState } from 'react';
import { Sparkles, Calendar, Users, MapPin, Scale, CheckCircle2, ArrowRight, ArrowLeft, Wand2, ShieldCheck } from 'lucide-react';
import { Teacher, DutyArea, CalendarEvent, DutyRuleConfig, DutyPlan, DutyAssignment, SoftConstraints } from '../../types';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { AssignmentOptimizer } from '../../engine/scheduling/AssignmentOptimizer';
import { DoubleDutyAuditModal } from './DoubleDutyAuditModal';

import {
  getCurrentAcademicYear,
  getCurrentSemester,
  getAcademicYearsList,
  planTitleForMonth,
  teacherBlock,
  getWeekNumber,
} from '../../lib/utils';
import { FAIRNESS_PRESETS, matchFairnessPresetId } from '../../lib/constants';

interface SchedulingWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  teachers: Teacher[];
  areas: DutyArea[];
  calendar: CalendarEvent[];
  rules: DutyRuleConfig;
  savedPlans?: DutyPlan[];
  existingAssignments?: DutyAssignment[];
  /** Mevcut çizelgede elle/otomatik belirlenmiş jokerler (yeniden planlamada korunur) */
  existingJokerByWeek?: Record<string, string>;
  /** Kadro değişikliği modu doğrudan açılsın mı? */
  defaultStaffChangeMode?: boolean;
  onPlanGenerated: (plan: DutyPlan) => void;
}

export const SchedulingWizardModal: React.FC<SchedulingWizardModalProps> = ({
  isOpen,
  onClose,
  teachers,
  areas,
  calendar,
  rules,
  savedPlans = [],
  existingAssignments,
  existingJokerByWeek,
  defaultStaffChangeMode = false,
  onPlanGenerated,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState(false);

  // Yerel tarih → YYYY-MM-DD (toISOString UTC kaymasına yol açar, kullanılmaz)
  const toLocalDateStr = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  const today = new Date();

  /**
   * Bir sonraki dönem, mevcut çizelgenin kaldığı yerden başlar.
   * Mevcut çizelge varsa: başlangıç = son planlanan günün ertesi, bitiş = o ayın sonu.
   * Yoksa: içinde bulunulan ay.
   */
  const computeNextPeriod = (): { start: Date; end: Date } => {
    const lastPlanned = (existingAssignments || [])
      .map((a) => a.date)
      .filter(Boolean)
      .sort()
      .pop();
    if (lastPlanned) {
      const start = new Date(lastPlanned + 'T00:00:00');
      start.setDate(start.getDate() + 1);
      const end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
      return { start, end };
    }
    return {
      start: new Date(today.getFullYear(), today.getMonth(), 1),
      end: new Date(today.getFullYear(), today.getMonth() + 1, 0),
    };
  };

  const monthTitleOf = (d: Date) => planTitleForMonth(toLocalDateStr(d));

  const initialPeriod = computeNextPeriod();

  const [academicYear, setAcademicYear] = useState<string>(getCurrentAcademicYear(today));
  const [semester, setSemester] = useState<'1. Dönem' | '2. Dönem'>(getCurrentSemester(today));

  const [title, setTitle] = useState(monthTitleOf(initialPeriod.start));
  const [startDate, setStartDate] = useState(toLocalDateStr(initialPeriod.start));
  const [endDate, setEndDate] = useState(toLocalDateStr(initialPeriod.end));

  // Kadro Değişikliği (Dönem Ortası) Modu
  const [isStaffChangeMode, setIsStaffChangeMode] = useState(defaultStaffChangeMode);
  const [effectiveDate, setEffectiveDate] = useState<string>(() => {
    const d = new Date();
    const day = d.getDay();
    const diff = day === 0 ? 1 : (8 - day) % 7 || 7;
    const nextMon = new Date(d);
    nextMon.setDate(d.getDate() + diff);
    return toLocalDateStr(nextMon);
  });
  const [showAdvancedPresets, setShowAdvancedPresets] = useState(false);

  // Sihirbaz her açıldığında konumunu ayarla
  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    if (defaultStaffChangeMode && existingAssignments && existingAssignments.length > 0) {
      setIsStaffChangeMode(true);
      const sortedDates = existingAssignments
        .map((a) => a.date)
        .filter(Boolean)
        .sort();
      if (sortedDates.length > 0) {
        setStartDate(sortedDates[0]);
        setEndDate(sortedDates[sortedDates.length - 1]);
        setTitle(planTitleForMonth(sortedDates[0]));
      }
    } else {
      setIsStaffChangeMode(false);
      const p = computeNextPeriod();
      setStartDate(toLocalDateStr(p.start));
      setEndDate(toLocalDateStr(p.end));
      setTitle(monthTitleOf(p.start));
      setAcademicYear(getCurrentAcademicYear(p.start));
      setSemester(getCurrentSemester(p.start));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, defaultStaffChangeMode]);
  const [includeWeekends, setIncludeWeekends] = useState(false);
  const [applyJoker, setApplyJoker] = useState(false);
  const [preserveLocked, setPreserveLocked] = useState(true);

  const [selectedAreaIds, setSelectedAreaIds] = useState<string[]>(areas.map((a) => a.id));

  // Adalet modu: 'default' → kural ekranındaki kayıtlı ağırlıklar, aksi halde preset id'si
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    matchFairnessPresetId(rules.soft) ?? 'default'
  );

  const selectedPreset = FAIRNESS_PRESETS.find((p) => p.id === selectedPresetId);
  const effectiveSoft: SoftConstraints = selectedPreset ? selectedPreset.soft : rules.soft;
  const effectiveRules: DutyRuleConfig = { ...rules, soft: effectiveSoft };

  const lockedCount = existingAssignments?.filter((a) => a.isLocked).length || 0;

  // Başlık OTOMATİK üretilmişse başlangıç tarihi değişince ay adını güncelle;
  // kullanıcı kendi başlığını yazdıysa dokunma.
  useEffect(() => {
    setTitle((prev) =>
      /(NÖBET ÇİZELGESİ|Öğretmen Nöbet Çizelgesi)\s*$/i.test(prev.trim()) ? planTitleForMonth(startDate) : prev
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate]);

  // Hazır dönem seçenekleri
  const applyRange = (a: Date, b: Date) => {
    setStartDate(toLocalDateStr(a));
    setEndDate(toLocalDateStr(b));
    setTitle(planTitleForMonth(toLocalDateStr(a)));
  };
  const continuity = computeNextPeriod();
  const monthPresets: { label: string; from: Date; to: Date }[] = [
    ...((existingAssignments && existingAssignments.length > 0)
      ? [
          {
            label: 'Kaldığı Yerden Devam',
            from: continuity.start,
            to: continuity.end,
          },
        ]
      : []),
    {
      label: 'Bu Ay',
      from: new Date(today.getFullYear(), today.getMonth(), 1),
      to: new Date(today.getFullYear(), today.getMonth() + 1, 0),
    },
    {
      label: 'Gelecek Ay',
      from: new Date(today.getFullYear(), today.getMonth() + 1, 1),
      to: new Date(today.getFullYear(), today.getMonth() + 2, 0),
    },
    {
      label: 'Gelecek 2 Ay',
      from: new Date(today.getFullYear(), today.getMonth() + 1, 1),
      to: new Date(today.getFullYear(), today.getMonth() + 3, 0),
    },
  ];

  const handleToggleArea = (id: string) => {
    if (selectedAreaIds.includes(id)) {
      if (selectedAreaIds.length === 1) return alert('En az bir nöbet alanı seçili olmalıdır.');
      setSelectedAreaIds(selectedAreaIds.filter((x) => x !== id));
    } else {
      setSelectedAreaIds([...selectedAreaIds, id]);
    }
  };

  const handleGenerate = () => {
    // Tarih aralığı doğrulaması
    if (!startDate || !endDate) {
      alert('Lütfen nöbet dönemi için başlangıç ve bitiş tarihini seçiniz.');
      return;
    }
    if (endDate < startDate) {
      alert('Bitiş tarihi başlangıç tarihinden önce olamaz.');
      return;
    }

    setIsGenerating(true);
    setTimeout(() => {
      try {
        let lockedToPreserve: DutyAssignment[] | undefined;
        let effectiveStart = startDate;
        let effectiveEnd = endDate;

        if (isStaffChangeMode && existingAssignments && existingAssignments.length > 0) {
          const sortedDates = existingAssignments
            .map((a) => a.date)
            .filter(Boolean)
            .sort();
          if (sortedDates.length > 0) {
            effectiveStart = sortedDates[0];
            effectiveEnd = sortedDates[sortedDates.length - 1];
          }
          // effectiveDate öncesindeki tüm görevler kilitlenir ve korunur:
          const beforeEffective = existingAssignments
            .filter((a) => a.date < effectiveDate && a.teacherId)
            .map((a) => ({ ...a, isLocked: true }));
          // effectiveDate sonrasındaki kilitli görevler de korunur:
          const afterLocked = preserveLocked
            ? existingAssignments.filter((a) => a.date >= effectiveDate && a.isLocked)
            : [];
          // Kadrosu değişmeyen birimler (Okul Öncesi / Özel Eğitim) tüm ay kilitli kalır.
          // Yalnızca öğretmen çıkan birimin (ör. İlkokul 8→7) kalan haftaları yeniden yazılır.
          const changedBlocks = new Set<string>();
          existingAssignments.forEach((a) => {
            if (!a.teacherId || a.date >= effectiveDate) return;
            const t = teachers.find((x) => x.id === a.teacherId);
            if (!t || !t.active) {
              changedBlocks.add((t ? teacherBlock(t) : a.areaBlock) || 'İlkokul');
            }
          });
          const unchangedAfter =
            changedBlocks.size === 0
              ? []
              : existingAssignments
                  .filter(
                    (a) =>
                      a.date >= effectiveDate &&
                      !!a.teacherId &&
                      !changedBlocks.has(a.areaBlock || 'İlkokul')
                  )
                  .map((a) => ({ ...a, isLocked: true }));
          lockedToPreserve = [...beforeEffective, ...afterLocked, ...unchangedAfter];
        } else {
          lockedToPreserve = preserveLocked
            ? existingAssignments?.filter((a) => a.isLocked)
            : undefined;
        }

        // Geçmiş nöbet sayılarını (totalPastDuties) onaylanmış/kayıtlı çizelgelerden ve
        // mevcut plandan plan başlangıç tarihinden (effectiveStart) öncesi için dinamik senkronize et.
        // Bu sayede motor, kimin geçmişte kaç nöbet tuttuğunu, kimin çift nöbet borcu/hakkı olduğunu kesin bilir.
        const teachersWithSyncedPast = teachers.map((t) => {
          const earlierDates = new Set<string>();
          const weekDuties = new Map<string, Set<string>>();
          let latestDoubleDate = '';

          // 1) Onaylanmış planlardan effectiveStart öncesi tarihler:
          (savedPlans || []).filter(p => p.status === 'published').forEach((p) => {
            p.assignments?.forEach((a) => {
              if ((a.teacherId === t.id || (a.teacherName && a.teacherName.trim() === t.name.trim())) && a.date && a.date < effectiveStart) {
                earlierDates.add(a.date);
                const dt = new Date(a.date + 'T00:00:00');
                const wk = `${dt.getFullYear()}-${getWeekNumber(dt)}`;
                if (!weekDuties.has(wk)) weekDuties.set(wk, new Set());
                weekDuties.get(wk)!.add(a.date);
              }
            });
          });
          // 2) Mevcut çizelgeden (varsa) effectiveStart öncesi tarihler:
          (existingAssignments || []).forEach((a) => {
            if ((a.teacherId === t.id || (a.teacherName && a.teacherName.trim() === t.name.trim())) && a.date && a.date < effectiveStart) {
              earlierDates.add(a.date);
              const dt = new Date(a.date + 'T00:00:00');
              const wk = `${dt.getFullYear()}-${getWeekNumber(dt)}`;
              if (!weekDuties.has(wk)) weekDuties.set(wk, new Set());
              weekDuties.get(wk)!.add(a.date);
            }
          });

          // Çift nöbet haftalarını bul
          let pastDoubleCount = 0;
          const sortedWeeks = Array.from(weekDuties.entries()).sort((a, b) => a[0].localeCompare(b[0]));
          sortedWeeks.forEach(([, dateSet]) => {
            if (dateSet.size >= 2) {
              pastDoubleCount += 1;
              const dates = Array.from(dateSet).sort();
              const wkLast = dates[dates.length - 1];
              // Hafta anahtarı sözlüksel sıra bozabiliyor (2026-10 < 2026-9): gerçek MAKİMUM kullan.
              if (wkLast > latestDoubleDate) latestDoubleDate = wkLast;
            }
          });

          return {
            ...t,
            // Math.max: savedPlans kısmi liste içerirse bilinen geçmiş yük ASLA küçülmez.
            totalPastDuties: Math.max(t.totalPastDuties || 0, earlierDates.size),
            totalPastDoubleDuties: Math.max(t.totalPastDoubleDuties || 0, pastDoubleCount),
            lastDoubleDutyDate: latestDoubleDate || t.lastDoubleDutyDate,
          };
        });

        const now = new Date();
        const timeTag = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        const stampedTitle = /\(\d{2}:\d{2}\)\s*$/.test(title.trim())
          ? title.trim()
          : `${title.trim()} (${timeTag})`;

        const newPlan = AssignmentOptimizer.generatePlan(
          {
            title: stampedTitle,
            startDate: effectiveStart,
            endDate: effectiveEnd,
            includeWeekends,
            applyJoker,
            selectedAreaIds,
            preserveLockedAssignments: lockedToPreserve,
            preserveJokerByWeek: applyJoker ? existingJokerByWeek : undefined,
            savedPlans,
          },
          teachersWithSyncedPast,
          areas,
          calendar,
          effectiveRules
        );

        newPlan.academicYear = academicYear;
        newPlan.semester = semester;

        onPlanGenerated(newPlan);
        setIsGenerating(false);
        onClose();
      } catch (err) {
        setIsGenerating(false);
        alert('Planlama sırasında bir sorun oluştu.');
      }
    }, 600);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Akıllı Nöbet Planlama Sihirbazı"
      description={`Adım ${step} / 3 — Kısıt Tabanlı Optimizasyon Motoru`}
      maxWidth="xl"
    >
      <div className="space-y-6">
        {/* Step Indicator */}
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-2">
            <span
              className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center ${
                step >= 1 ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'
              }`}
            >
              1
            </span>
            <span className="text-xs font-bold text-slate-800">Tarih Aralığı</span>
          </div>
          <div className="h-0.5 flex-1 bg-slate-200 mx-3" />
          <div className="flex items-center gap-2">
            <span
              className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center ${
                step >= 2 ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'
              }`}
            >
              2
            </span>
            <span className="text-xs font-bold text-slate-800">Nöbet Alanları</span>
          </div>
          <div className="h-0.5 flex-1 bg-slate-200 mx-3" />
          <div className="flex items-center gap-2">
            <span
              className={`w-7 h-7 rounded-full text-xs font-bold flex items-center justify-center ${
                step === 3 ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500'
              }`}
            >
              3
            </span>
            <span className="text-xs font-bold text-slate-800">Optimizasyon</span>
          </div>
        </div>

        {/* Step 1: Tarih Aralığı */}
        {step === 1 && (
          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                  Eğitim-Öğretim Yılı
                </label>
                <select
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  className="w-full px-3.5 py-2 text-xs font-bold border border-slate-300 rounded-xl outline-none bg-white"
                >
                  {getAcademicYearsList().map((yr) => (
                    <option key={yr} value={yr}>
                      {yr} Eğitim Yılı {yr === getCurrentAcademicYear() ? '(Aktif Yıl)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                  Dönem
                </label>
                <select
                  value={semester}
                  onChange={(e) => setSemester(e.target.value as any)}
                  className="w-full px-3.5 py-2 text-xs font-bold border border-slate-300 rounded-xl outline-none bg-white"
                >
                  <option value="1. Dönem">1. Dönem (Güz Yarıyılı)</option>
                  <option value="2. Dönem">2. Dönem (Bahar Yarıyılı)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                Çizelge Başlığı
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-bold border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none"
              />
            </div>

            {existingAssignments && existingAssignments.length > 0 && (
              <div className="p-3.5 rounded-2xl border border-indigo-200 bg-indigo-50/60 space-y-2.5">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isStaffChangeMode}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setIsStaffChangeMode(checked);
                      if (checked) {
                        const sortedDates = existingAssignments
                          .map((a) => a.date)
                          .filter(Boolean)
                          .sort();
                        if (sortedDates.length > 0) {
                          setStartDate(sortedDates[0]);
                          setEndDate(sortedDates[sortedDates.length - 1]);
                          setTitle(planTitleForMonth(sortedDates[0]));
                        }
                      }
                    }}
                    className="w-4 h-4 text-indigo-600 rounded mt-0.5"
                  />
                  <div>
                    <p className="text-xs font-black text-indigo-950 flex items-center gap-1.5 flex-wrap">
                      <span>🔄 Kadro Değişikliği / Kalan Haftaları Yeniden Planla</span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] bg-indigo-600 text-white font-bold">Önerilen</span>
                    </p>
                    <p className="text-[11px] text-indigo-900/80 mt-0.5 leading-relaxed">
                      Dönem ortasında ayrılan/görevlendirilen veya yeni gelen öğretmen olduğunda: Geçmiş haftaları kilitler ve korur; seçtiğiniz tarihten itibaren kalan haftaları güncel kadroya göre yeniden dağıtır. <b>Çizelge bölünmez, tüm ay tek parça kalır.</b>
                    </p>
                  </div>
                </label>

                {isStaffChangeMode && (
                  <div className="pl-6 pt-1 space-y-2">
                    <div>
                      <label className="block text-[11px] font-bold text-indigo-950 mb-1">
                        Kadro Değişikliğinin Geçerli Olacağı Tarih (Yeni Dağıtım Başlangıcı):
                      </label>
                      <input
                        type="date"
                        value={effectiveDate}
                        onChange={(e) => setEffectiveDate(e.target.value)}
                        className="px-3 py-1.5 text-xs font-bold border border-indigo-300 rounded-xl bg-white text-indigo-950 focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                    </div>
                    <div className="text-[10px] text-indigo-900 bg-white/90 p-2.5 rounded-xl border border-indigo-100 leading-normal">
                      🛡️ <b>{effectiveDate}</b> öncesindeki tüm nöbetler ({existingAssignments.filter((a) => a.date < effectiveDate && a.teacherId).length} görev) tutulduğu gibi kilitlenir. Kadrosu değişmeyen birimler (Okul Öncesi / Özel Eğitim) ayın geri kalanında da aynı kalır; yalnızca öğretmen çıkan birimin (ör. İlkokul) kalan haftaları o geçmişin üzerine, aynı adalet ve dönerlilikle yeniden yazılır.
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase text-slate-400 block">Hızlı Dönem / Ay Seçimi:</span>
              <div className="flex items-center gap-2 flex-wrap">
                {monthPresets.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => applyRange(p.from, p.to)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                      startDate === toLocalDateStr(p.from) && endDate === toLocalDateStr(p.to)
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                  Başlangıç Tarihi
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    const v = e.target.value;
                    setStartDate(v);
                    if (v && endDate && v > endDate) setEndDate(v);
                  }}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                  Bitiş Tarihi
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEndDate(v);
                    if (v && startDate && v < startDate) setStartDate(v);
                  }}
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 bg-white"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer">
              <input
                type="checkbox"
                checked={includeWeekends}
                onChange={(e) => setIncludeWeekends(e.target.checked)}
                className="w-4 h-4 text-indigo-600 rounded"
              />
              <div>
                <p className="text-xs font-bold text-slate-900">Hafta Sonu Günlerini Dahil Et</p>
                <p className="text-[11px] text-slate-500">
                  Varsayılan olarak hafta sonları resmi tatil kabul edilir.
                </p>
              </div>
            </label>

            <label className="flex items-center gap-2.5 p-3 rounded-xl border border-purple-200 bg-purple-50/50 hover:bg-purple-50 cursor-pointer">
              <input
                type="checkbox"
                checked={applyJoker}
                onChange={(e) => setApplyJoker(e.target.checked)}
                className="w-4 h-4 text-purple-600 rounded"
              />
              <div>
                <p className="text-xs font-bold text-purple-950">🃏 Joker Nöbeti Uygula</p>
                <p className="text-[11px] text-purple-900/80">
                  Her hafta bir öğretmen destek/dinlenme jokeri olarak belirlenir ve o hafta normal nöbete yazılmaz.
                </p>
              </div>
            </label>
          </div>
        )}

        {/* Step 2: Nöbet Alanları */}
        {step === 2 && (
          <div className="space-y-3 pt-2">
            <p className="text-xs text-slate-500">
              Bu çizelgede nöbet atanacak alanları seçiniz ({selectedAreaIds.length} alan seçili):
            </p>

            <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
              {areas.map((area) => {
                const isSelected = selectedAreaIds.includes(area.id);
                return (
                  <div
                    key={area.id}
                    onClick={() => handleToggleArea(area.id)}
                    className={`p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/50 text-slate-900'
                        : 'border-slate-200 bg-white text-slate-400'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-5 h-5 rounded-lg border flex items-center justify-center text-white ${
                          isSelected ? 'bg-indigo-600 border-indigo-600' : 'border-slate-300 bg-white'
                        }`}
                      >
                        {isSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
                      </div>
                      <div>
                        <p className="text-xs font-bold">{area.name}</p>
                        <p className="text-[10px] text-slate-400">{area.block}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Step 3: Optimizasyon */}
        {step === 3 && (
          <div className="space-y-4 pt-2">
            {lockedCount > 0 && (
              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-amber-200 bg-amber-50/60 cursor-pointer">
                <input
                  type="checkbox"
                  checked={preserveLocked}
                  onChange={(e) => setPreserveLocked(e.target.checked)}
                  className="w-4 h-4 text-indigo-600 rounded mt-0.5"
                />
                <div>
                  <p className="text-xs font-bold text-amber-950">
                    Kilitli Görevleri Koru ({lockedCount} Kilitli Görev)
                  </p>
                  <p className="text-[11px] text-amber-900/80 mt-0.5">
                    Daha önce manuel olarak onayladığınız ve kilitlediğiniz görevler değiştirilmez; diğer boşluklar optimize edilir.
                  </p>
                </div>
              </label>
            )}

            {/* Önerilen ve Aktif Mod Kartı */}
            <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-black text-emerald-950">
                  ⭐ Akıllı MEB Adalet ve Rotasyon Motoru (Önerilen & Aktif)
                </p>
                <p className="text-[11px] text-emerald-900/80 mt-1 leading-relaxed">
                  Tüm MEB standartları otomatik olarak devrededir: Nöbet sayıları eşitlenir, <b>A-B-A-B nöbet yeri rotasyonu</b>, dönerli <b>çift nöbet sırası</b> ve <b>Cuma/Pazartesi dengesi</b> en üst düzeyde optimize edilir. Özel bir seçim yapmanıza gerek yoktur.
                </p>
              </div>
            </div>

            {/* İsteğe Bağlı Gelişmiş Ağırlık Seçenekleri */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowAdvancedPresets((v) => !v)}
                className="text-[11px] font-bold text-slate-500 hover:text-indigo-600 flex items-center gap-1.5 transition-colors"
              >
                <span>⚙️ Gelişmiş Ağırlık Tercihleri (İsteğe Bağlı)</span>
                <span>{showAdvancedPresets ? '▲' : '▼'}</span>
              </button>

              {showAdvancedPresets && (
                <div className="mt-2.5 space-y-2 p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedPresetId('default')}
                      className={`text-left p-2.5 rounded-xl border transition-all ${
                        selectedPresetId === 'default'
                          ? 'border-indigo-600 bg-indigo-50/50 ring-1 ring-indigo-200'
                          : 'border-slate-200 bg-white hover:border-indigo-200'
                      }`}
                    >
                      <p className="text-xs font-bold text-slate-800">Kural Ekranındaki Ağırlıklar</p>
                      <p className="text-[10px] text-slate-500 mt-0.5 leading-snug">
                        Kural & Kısıt Yapılandırması ekranında kaydedilen güncel soft ağırlıklar kullanılır.
                      </p>
                    </button>
                    {FAIRNESS_PRESETS.map((preset) => {
                      const isActive = preset.id === selectedPresetId;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setSelectedPresetId(preset.id)}
                          className={`text-left p-2.5 rounded-xl border transition-all ${
                            isActive
                              ? 'border-indigo-600 bg-indigo-50/50 ring-1 ring-indigo-200'
                              : 'border-slate-200 bg-white hover:border-indigo-200'
                          }`}
                        >
                          <p className={`text-xs font-bold ${isActive ? 'text-indigo-700' : 'text-slate-800'}`}>
                            {preset.label}
                          </p>
                          <p className="text-[10px] text-slate-500 mt-0.5 leading-snug">{preset.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Planlama Özeti
              </h4>
              <div className="text-xs text-slate-600 space-y-1">
                <p>
                  • <b>Tarih Aralığı:</b> {startDate} — {endDate}
                </p>
                <p>
                  • <b>Kadro:</b> {teachers.filter((t) => t.active).length} Aktif Öğretmen
                </p>
                <p>
                  • <b>Alanlar:</b> {selectedAreaIds.length} Nöbet Konumu
                </p>
                <p>
                  • <b>Adalet Motoru:</b> {selectedPreset ? `${selectedPreset.label} modu` : 'Kayıtlı kural ağırlıkları'} ile nöbet sayısı, dönerli alan rotasyonu (A-B-A-B) ve Cuma adaleti dengelenir.
                </p>
                <div className="pt-2">
                  <Button
                    type="button"
                    onClick={() => setIsAuditModalOpen(true)}
                    variant="outline"
                    size="sm"
                    icon={<ShieldCheck className="w-4 h-4 text-emerald-600" />}
                    className="w-full justify-center bg-white border-blue-200 text-blue-900 font-bold hover:bg-blue-50"
                  >
                    📊 Çift Nöbet Sıralama & Sağlama (İspat) Raporunu Gör
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Navigation Buttons */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-100">
          {step > 1 ? (
            <Button
              onClick={() => setStep((s) => (s - 1) as any)}
              variant="outline"
              size="sm"
              icon={<ArrowLeft className="w-4 h-4" />}
            >
              Geri
            </Button>
          ) : (
            <div />
          )}

          {step < 3 ? (
            <Button
              onClick={() => setStep((s) => (s + 1) as any)}
              variant="primary"
              size="sm"
              icon={<ArrowRight className="w-4 h-4" />}
            >
              İleri
            </Button>
          ) : (
            <Button
              onClick={handleGenerate}
              variant="primary"
              size="md"
              isLoading={isGenerating}
              icon={<Sparkles className="w-4 h-4 text-indigo-200" />}
            >
              {isGenerating ? 'Yapay Zeka Planlıyor...' : 'Planı Optimize Et & Oluştur'}
            </Button>
          )}
        </div>
      </div>
      <DoubleDutyAuditModal
        isOpen={isAuditModalOpen}
        onClose={() => setIsAuditModalOpen(false)}
        plan={null}
        savedPlans={savedPlans}
        teachers={teachers}
        areas={areas}
      />
    </Modal>
  );
};
