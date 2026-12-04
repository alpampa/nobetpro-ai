import React, { useMemo, useState } from 'react';
import {
  Users,
  MapPin,
  CalendarCheck,
  AlertTriangle,
  Scale,
  Sparkles,
  ArrowUpRight,
  Clock,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  AlertCircle,
  Info,
  Lightbulb,
  Plus,
  Repeat,
  Mail,
} from 'lucide-react';
import {
  DutyPlan,
  Teacher,
  DutyArea,
  SchoolProfile,
  HardConstraints,
  CalendarEvent,
} from '../../types';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { BarChart } from '../../components/ui/BarChart';
import { DonutChart } from '../../components/ui/DonutChart';
import { formatDateTR, getDayNameTR, toLocalDateISO } from '../../lib/utils';
import { ViolationEngine, ViolationSeverity } from '../../engine/scheduling/ViolationEngine';
import { findSubstituteCandidates } from '../../engine/scheduling/SubstituteFinder';

interface DashboardViewProps {
  school: SchoolProfile;
  /** Google ile giriş yapan / seçilen idarecinin adı (karşılama başlığı için). */
  welcomeName?: string;
  plan: DutyPlan | null;
  teachers: Teacher[];
  areas: DutyArea[];
  hardRules: HardConstraints;
  calendar: CalendarEvent[];
  onOpenScheduler: () => void;
  onNavigateToPlan: () => void;
  onNavigateToTeachers: () => void;
  onNavigateToSubstitutions: () => void;
}

const SEVERITY_META: Record<
  ViolationSeverity,
  { variant: 'danger' | 'warning' | 'info'; label: string; icon: React.ReactNode }
> = {
  critical: {
    variant: 'danger',
    label: 'Kritik',
    icon: <ShieldAlert className="w-3.5 h-3.5" />,
  },
  warning: {
    variant: 'warning',
    label: 'Uyarı',
    icon: <AlertTriangle className="w-3.5 h-3.5" />,
  },
  info: {
    variant: 'info',
    label: 'Bilgi',
    icon: <Info className="w-3.5 h-3.5" />,
  },
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  school,
  welcomeName,
  plan,
  teachers,
  areas,
  hardRules,
  calendar,
  onOpenScheduler,
  onNavigateToPlan,
  onNavigateToTeachers,
  onNavigateToSubstitutions,
}) => {
  const activeTeachers = teachers.filter((t) => t.active);
  const assignableTeachers = activeTeachers.filter((t) => t.role !== 'Müdür Yardımcısı');
  const activeAreas = areas;

  // Bugünün tarihi (Yerel saat dilimine göre - UTC kayması önlendi)
  const todayStr = toLocalDateISO(new Date());
  const todayAssignments = plan?.assignments.filter((a) => a.date === todayStr) || [];
  const [subTargetId, setSubTargetId] = useState<string | null>(null);

  const subTarget = useMemo(
    () => todayAssignments.find((a) => a.id === subTargetId) || null,
    [todayAssignments, subTargetId]
  );

  const substituteCandidates = useMemo(() => {
    if (!subTarget || !plan) return [];
    return findSubstituteCandidates(subTarget, plan, teachers, areas).slice(0, 3);
  }, [subTarget, plan, teachers, areas]);

  const totalDuties = plan?.assignments.length || 0;
  const emptyDuties = plan?.assignments.filter((a) => !a.teacherId).length || 0;

  // ---- CANLI İHLAL & UYARI MOTORU ----
  // Panel, çizelge ve rapor aynı tek doğruluk kaynağından beslenir; sabit metin yoktur.
  const violationReport = useMemo(
    () => (plan ? ViolationEngine.analyze(plan, teachers, areas, hardRules, calendar) : null),
    [plan, teachers, areas, hardRules, calendar]
  );

  const criticalCount = violationReport?.criticalCount ?? 0;
  const complianceScore = violationReport?.complianceScore;
  const fairnessScore = plan?.fairnessScore?.overallScore;

  const fairnessLabel = (score?: number): string => {
    if (score === undefined || score === null) return 'Plan bekleniyor';
    if (score >= 92) return 'Mükemmel Denge';
    if (score >= 80) return 'Yüksek Denge';
    if (score >= 65) return 'İyileştirilebilir';
    return 'Müdahale Gerekli';
  };

  const scoreTone = (score?: number): string => {
    if (score === undefined || score === null) return 'text-slate-400';
    if (score >= 90) return 'text-emerald-600';
    if (score >= 75) return 'text-indigo-600';
    if (score >= 60) return 'text-amber-600';
    return 'text-rose-600';
  };

  // Alan açıklaması veriden türetilir ("Bahçe, Giriş, Katlar" gibi sabit metin yok)
  const areaBlockSummary = useMemo(() => {
    const blocks = Array.from(new Set(activeAreas.map((a) => a.block))).filter(Boolean);
    return blocks.length > 0 ? blocks.join(' • ') : 'Tanımlı alan yok';
  }, [activeAreas]);

  // ---- Öğretmen yük dağılımı (mevcut plan) ----
  const teacherLoads = useMemo(() => {
    const counts: Record<string, number> = {};
    (plan?.assignments || []).forEach((a) => {
      if (a.teacherId) counts[a.teacherId] = (counts[a.teacherId] || 0) + 1;
    });
    return assignableTeachers
      .map((t) => ({
        id: t.id,
        name: t.name,
        branch: t.branch,
        count: counts[t.id] || 0,
        past: t.totalPastDuties || 0,
        block: t.fixedBlock || t.branch,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'tr'));
  }, [plan, assignableTeachers]);

  const maxLoad = Math.max(1, ...teacherLoads.map((t) => t.count));

  // ---- Birim (blok) bazlı nöbet dağılımı ----
  const blockDistribution = useMemo(() => {
    const counts: Record<string, number> = {};
    (plan?.assignments || []).forEach((a) => {
      if (!a.teacherId) return;
      const b = a.areaBlock || 'Diğer';
      counts[b] = (counts[b] || 0) + 1;
    });
    return Object.entries(counts)
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  }, [plan]);

  // ---- ADALET DEVRİ (Kaldığı yer) ----
  // Yayınlanan her çizelge kadroya işlenir; bu değerler sonraki dönemlere devreder.
  const fairnessCarryOver = useMemo(() => {
    const totalPast = assignableTeachers.reduce((s, t) => s + (t.totalPastDuties || 0), 0);
    const totalPastDouble = assignableTeachers.reduce(
      (s, t) => s + (t.totalPastDoubleDuties || 0),
      0
    );
    const dates = assignableTeachers
      .map((t) => t.lastDutyDate)
      .filter((d): d is string => !!d)
      .sort();
    return {
      totalPast,
      totalPastDouble,
      lastProcessedDate: dates.length > 0 ? dates[dates.length - 1] : null,
    };
  }, [assignableTeachers]);

  // ---- Canlı bulgular (önem sırasına göre) ----
  const liveFindings = useMemo(() => {
    if (!violationReport) return [];
    const rank: Record<ViolationSeverity, number> = { critical: 0, warning: 1, info: 2 };
    return [...violationReport.violations]
      .sort((a, b) => rank[a.severity] - rank[b.severity] || a.id.localeCompare(b.id))
      .slice(0, 6);
  }, [violationReport]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Üst Komut Şeridi (Sadeleştirilmiş Yönetici Özeti) */}
      <div className="surface-panel px-6 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-l-4 border-l-indigo-600">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg md:text-xl font-extrabold text-slate-900 tracking-tight truncate">
              {school.okulAdi}
            </h1>
            <Badge variant="brand" size="sm">
              {welcomeName || school.mudurAdi}
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {formatDateTR(todayStr)} • {getDayNameTR(todayStr)} — Nöbet durumu, canlı kural denetimi ve hızlı ikame merkezi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button onClick={onNavigateToPlan} variant="outline" size="sm" icon={<CalendarCheck className="w-4 h-4" />}>
            Çizelge
          </Button>
          <Button onClick={onNavigateToTeachers} variant="outline" size="sm" icon={<Mail className="w-4 h-4" />}>
            Kadro
          </Button>
          <Button onClick={onNavigateToSubstitutions} variant="outline" size="sm" icon={<Repeat className="w-4 h-4" />}>
            İkame
          </Button>
          <Button
            onClick={onOpenScheduler}
            variant="primary"
            size="sm"
            icon={<Sparkles className="w-4 h-4" />}
          >
            {plan ? 'Yeni Dönem Planla' : 'İlk Planı Oluştur'}
          </Button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {/* Aktif Kadro */}
        <Card hoverable className="p-5">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Aktif Kadro</span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">{activeTeachers.length}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {activeTeachers.filter((t) => t.role === 'Müdür Yardımcısı').length} İdareci /{' '}
            {assignableTeachers.length} Öğretmen
          </p>
        </Card>

        {/* Nöbet Alanı */}
        <Card hoverable className="p-5">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Nöbet Alanı</span>
            <MapPin className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">{activeAreas.length}</p>
          <p className="text-[11px] text-slate-500 mt-0.5 truncate" title={areaBlockSummary}>
            {areaBlockSummary}
          </p>
        </Card>

        {/* Planlanan Görev */}
        <Card hoverable className="p-5">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Planlanan Görev</span>
            <CalendarCheck className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">{totalDuties}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {plan ? `${formatDateTR(plan.startDate)} – ${formatDateTR(plan.endDate)}` : 'Plan yok'}
          </p>
        </Card>

        {/* Boş Görev */}
        <Card hoverable className="p-5">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Boş Görev</span>
            <AlertCircle className={`w-4 h-4 ${emptyDuties > 0 ? 'text-amber-500' : 'text-slate-400'}`} />
          </div>
          <p className={`text-2xl font-black ${emptyDuties > 0 ? 'text-amber-600' : 'text-slate-900'}`}>
            {emptyDuties}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {emptyDuties === 0 ? 'Atanmayan yok' : 'Atama bekleyen'}
          </p>
        </Card>

        {/* Kritik İhlal */}
        <Card hoverable className="p-5">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Kritik İhlal</span>
            <AlertTriangle className={`w-4 h-4 ${criticalCount > 0 ? 'text-rose-500' : 'text-emerald-500'}`} />
          </div>
          <p className={`text-2xl font-black ${criticalCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {criticalCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {plan ? (criticalCount === 0 ? 'Kurallara uygun' : 'Müdahale gerekli') : 'Plan yok'}
          </p>
        </Card>

        {/* Adalet Skoru */}
        <Card hoverable className="p-5 bg-gradient-to-br from-indigo-50/50 to-white border-indigo-100">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-900">Adalet Skoru</span>
            <Scale className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="flex items-baseline gap-1">
            <p className={`text-2xl font-black ${scoreTone(fairnessScore)}`}>
              {fairnessScore ?? '—'}
            </p>
            {fairnessScore !== undefined && <span className="text-xs font-bold text-indigo-400">/ 100</span>}
          </div>
          <p className={`text-[11px] font-semibold mt-0.5 ${scoreTone(fairnessScore)}`}>
            {fairnessLabel(fairnessScore)}
          </p>
        </Card>
      </div>

      {/* Main Content Grid: Live Today & Smart Recommendations */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left: Bugün + Yük Dağılımı + Adalet */}
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader className="flex items-center justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Clock className="w-5 h-5 text-indigo-600" />
                  <span>Bugünün Nöbetçileri</span>
                </CardTitle>
                <p className="text-xs text-slate-500 mt-0.5">
                  {formatDateTR(todayStr)} — {getDayNameTR(todayStr)}
                </p>
              </div>
              <Button onClick={onNavigateToPlan} variant="outline" size="sm">
                Tam Çizelgeyi Gör
              </Button>
            </CardHeader>
            <CardContent>
              {todayAssignments.length === 0 ? (
                <div className="text-center py-8 bg-slate-50/50 rounded-2xl border border-slate-100">
                  <CheckCircle2 className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                  <p className="text-sm font-bold text-slate-700">Bugün için atanmış nöbet bulunmuyor.</p>
                  <p className="text-xs text-slate-400 mt-1">
                    {plan
                      ? 'Hafta sonu veya tatil gününe denk gelmiş olabilir.'
                      : 'Henüz bir nöbet planı oluşturulmadı.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {todayAssignments.map((a) => {
                      const isSelected = subTargetId === a.id;
                      return (
                        <div
                          key={a.id}
                          className={`p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-2 ${
                            isSelected
                              ? 'border-indigo-400 bg-indigo-50/40 shadow-subtle'
                              : 'border-slate-200/80 bg-slate-50/50 hover:bg-white hover:shadow-subtle'
                          }`}
                        >
                          <div className="overflow-hidden min-w-0">
                            <p className="text-xs font-bold text-slate-900 truncate">{a.teacherName}</p>
                            <p className="text-[11px] text-slate-500 truncate flex items-center gap-1 mt-0.5">
                              <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="truncate">{a.areaName}</span>
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Badge variant="neutral" size="sm">
                              {a.areaBlock}
                            </Badge>
                            {a.teacherId && (
                              <button
                                type="button"
                                onClick={() => setSubTargetId(isSelected ? null : a.id)}
                                title="Bu öğretmen gelmediyse uygun yedek öner"
                                className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                                  isSelected
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-white border border-slate-200 text-slate-600 hover:border-indigo-300 hover:text-indigo-700'
                                }`}
                              >
                                Yedek Öner
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {subTarget && (
                    <div className="p-4 rounded-2xl border border-indigo-200 bg-indigo-50/50 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold text-indigo-950">
                          {subTarget.teacherName} ({subTarget.areaName}) yerine önerilen yedekler:
                        </p>
                        <Button
                          onClick={onNavigateToSubstitutions}
                          variant="outline"
                          size="sm"
                          icon={<ArrowUpRight className="w-3.5 h-3.5" />}
                        >
                          İkame Ekranında Uygula
                        </Button>
                      </div>
                      {substituteCandidates.length === 0 ? (
                        <p className="text-xs text-slate-600">
                          Aynı birimde bugün için uygun ek yedek öğretmen bulunamadı.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {substituteCandidates.map((cand, idx) => (
                            <div
                              key={cand.teacher.id}
                              className="p-2.5 rounded-xl bg-white border border-indigo-100 flex flex-col justify-between gap-1"
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-xs font-bold text-slate-900 truncate">
                                  {idx + 1}. {cand.teacher.name}
                                </span>
                                <Badge variant={cand.isIdeal ? 'success' : 'warning'} size="sm">
                                  {cand.isIdeal ? 'İdeal' : 'Uygun'}
                                </Badge>
                              </div>
                              <p className="text-[11px] text-slate-500 truncate">
                                {cand.reasons.slice(0, 2).join(' • ')}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Görsel Dağılım: Birim ve Öğretmen Yükü */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-emerald-600" />
                  <span>Birim Bazlı Nöbet Dağılımı</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <DonutChart
                  data={blockDistribution}
                  centerValue={String(blockDistribution.reduce((s, b) => s + b.value, 0))}
                  centerLabel="Nöbet"
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-indigo-600" />
                  <span>Öğretmen Yük Dağılımı</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <BarChart
                  data={teacherLoads.map((t) => ({
                    label: t.name,
                    sublabel: t.count > 0 ? `${t.branch} • geçmiş ${t.past}` : `${t.branch} • bu planda yok`,
                    value: t.count,
                    highlight: t.count >= maxLoad && maxLoad > 1,
                  }))}
                  valueSuffix="nöbet"
                  labelWidthClass="w-36"
                  emptyText="Atanabilir öğretmen bulunmuyor."
                />
              </CardContent>
            </Card>
          </div>

          {/* Adalet Skor Detayı Kartı */}
          {plan && plan.fairnessScore && (
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between w-full">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Scale className="w-5 h-5 text-indigo-600" />
                      <span>Adalet ve Eşitlik Dağılım Analizi</span>
                    </CardTitle>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Kısıt tabanlı optimizasyon motorunun adalet ölçüm raporu
                    </p>
                  </div>
                  <Badge variant={plan.fairnessScore.overallScore >= 80 ? 'success' : 'warning'} size="md">
                    Adalet Skoru: {plan.fairnessScore.overallScore}/100
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                    <p className="text-[11px] font-bold text-slate-500 uppercase">Nöbet Sayısı Dengesi</p>
                    <p className="text-xl font-black text-slate-900 mt-1">
                      {plan.fairnessScore.dutyCountScore}%
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                    <p className="text-[11px] font-bold text-slate-500 uppercase">Çift Nöbet Sıra Dengesi</p>
                    <p className="text-xl font-black text-slate-900 mt-1">
                      {plan.fairnessScore.doubleDutyFairnessScore ?? 100}%
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                    <p className="text-[11px] font-bold text-slate-500 uppercase">Alan Rotasyonu</p>
                    <p className="text-xl font-black text-slate-900 mt-1">
                      {plan.fairnessScore.areaRotationScore}%
                    </p>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                    <p className="text-[11px] font-bold text-slate-500 uppercase">Cuma Nöbeti Dengesi</p>
                    <p className="text-xl font-black text-slate-900 mt-1">
                      {plan.fairnessScore.fridayFairnessScore}%
                    </p>
                  </div>
                </div>

                {plan.fairnessScore.explanations.length > 0 && (
                  <div className="space-y-1.5 pt-2">
                    {plan.fairnessScore.explanations.map((exp, idx) => (
                      <div key={idx} className="flex items-center gap-2 text-xs text-slate-600">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span>{exp}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right: Canlı Kural Denetimi + Adalet Devri */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-indigo-600" />
                  <span>Canlı Kural Denetimi</span>
                </CardTitle>
                <p className="text-xs text-slate-500 mt-0.5">
                  {violationReport
                    ? `Uyum skoru %${complianceScore} • ${violationReport.criticalCount} kritik, ${violationReport.warningCount} uyarı`
                    : 'Plan oluşturulduğunda otomatik denetlenir'}
                </p>
                {violationReport && (
                  <p
                    className={`mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-black px-2.5 py-1 rounded-lg ${
                      violationReport.criticalCount === 0
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    {violationReport.criticalCount === 0
                      ? '✅ TEMİZ — kesin kurallar sağlandı, yayınlanabilir'
                      : `⛔ ${violationReport.criticalCount} KRİTİK İHLAL — yayınlanmamalı`}
                  </p>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {!plan ? (
                <div className="text-center py-8">
                  <AlertCircle className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-bold text-slate-700">Henüz plan yok</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Plan oluşturduğunuzda kural ihlalleri burada canlı listelenir.
                  </p>
                </div>
              ) : liveFindings.length === 0 ? (
                <div className="text-center py-8 bg-emerald-50/50 rounded-2xl border border-emerald-100">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                  <p className="text-sm font-bold text-emerald-800">Tüm kurallar eksiksiz</p>
                  <p className="text-xs text-emerald-600 mt-1">
                    İhlal, atanmamış yuva veya adalet uyarısı bulunmuyor.
                  </p>
                </div>
              ) : (
                <>
                  {liveFindings.map((v) => {
                    const meta = SEVERITY_META[v.severity];
                    return (
                      <div
                        key={v.id}
                        className="p-4 rounded-2xl border border-slate-200/80 bg-white hover:border-slate-300 transition-all space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900">{v.title}</span>
                          <Badge variant={meta.variant} size="sm" icon={meta.icon}>
                            {meta.label}
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">{v.detail}</p>
                        {(v.scope.teacherName || v.scope.dayName || v.scope.areaName || v.scope.date) && (
                          <div className="flex flex-wrap gap-1.5">
                            {v.scope.teacherName && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                                {v.scope.teacherName}
                              </span>
                            )}
                            {v.scope.date && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                                {formatDateTR(v.scope.date)}
                              </span>
                            )}
                            {v.scope.dayName && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                                {v.scope.dayName}
                              </span>
                            )}
                            {v.scope.areaName && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-semibold">
                                {v.scope.areaName}
                              </span>
                            )}
                          </div>
                        )}
                        <div className="flex items-start gap-1.5 text-[11px] text-indigo-700 bg-indigo-50/60 rounded-xl px-2.5 py-2">
                          <Lightbulb className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{v.suggestion}</span>
                        </div>
                      </div>
                    );
                  })}
                  <button
                    onClick={onNavigateToPlan}
                    className="w-full text-xs font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center justify-center gap-1 py-2"
                  >
                    <span>Tüm bulguları ve raporu gör</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </CardContent>
          </Card>

          {/* Adalet Devri — kaldığı yerden devam */}
          <Card className="bg-gradient-to-br from-slate-900 to-indigo-950 text-white border-slate-800">
            <CardHeader className="border-white/10">
              <CardTitle className="flex items-center gap-2 text-white">
                <Scale className="w-5 h-5 text-indigo-300" />
                <span>Adalet Devri</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-indigo-100/80 leading-relaxed">
                Yayınlanan her çizelge kadroya işlenir. Sonraki dönemler <strong>kaldığı yerden</strong>{' '}
                devam eder; adalet yıl boyunca birikerek korunur.
              </p>
              <div className="grid grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                    İşlenmiş Nöbet
                  </p>
                  <p className="text-xl font-black text-white mt-1">{fairnessCarryOver.totalPast}</p>
                </div>
                <div className="p-3 rounded-xl bg-white/5 border border-white/10">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                    Çift Nöbet
                  </p>
                  <p className="text-xl font-black text-white mt-1">{fairnessCarryOver.totalPastDouble}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-indigo-200 bg-white/5 rounded-xl px-3 py-2 border border-white/10">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {fairnessCarryOver.lastProcessedDate
                    ? `Son işlenen tarih: ${formatDateTR(fairnessCarryOver.lastProcessedDate)}`
                    : 'Henüz yayınlanmış çizelge işlenmedi'}
                </span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};
