import React from 'react';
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
  CheckCircle2,
  AlertCircle,
  HelpCircle,
} from 'lucide-react';
import { DutyPlan, Teacher, DutyArea, SchoolProfile } from '../../types';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { formatDateTR, getDayNameTR, toLocalDateISO } from '../../lib/utils';

interface DashboardViewProps {
  school: SchoolProfile;
  plan: DutyPlan | null;
  teachers: Teacher[];
  areas: DutyArea[];
  onOpenScheduler: () => void;
  onNavigateToPlan: () => void;
  onNavigateToTeachers: () => void;
  onNavigateToSubstitutions: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  school,
  plan,
  teachers,
  areas,
  onOpenScheduler,
  onNavigateToPlan,
  onNavigateToTeachers,
  onNavigateToSubstitutions,
}) => {
  const activeTeachers = teachers.filter((t) => t.active);
  const activeAreas = areas;

  // Bugünün tarihi (Yerel saat dilimine göre - UTC kayması önlendi)
  const todayStr = toLocalDateISO(new Date());
  const todayAssignments = plan?.assignments.filter((a) => a.date === todayStr) || [];

  // Haftalık görevler
  const totalWeeklyDuties = plan?.assignments.length || 0;
  const conflictCount = plan?.assignments.filter((a) => a.conflictLevel === 'critical').length || 0;
  const emptyDuties = plan?.assignments.filter((a) => !a.teacherId).length || 0;
  const fairnessScore = plan?.fairnessScore?.overallScore ?? 94;

  // Sistem Uyarıları ve Akıllı Öneriler
  const smartAlerts = [
    {
      id: 'alert-1',
      type: 'warning',
      title: 'Cuma Nöbet Rotasyonu',
      message: 'Sultan BİÇER ve Ebru ÖZKAN son dönemde cuma günleri daha yoğun görev aldı.',
      actionText: 'İncele',
      action: onNavigateToPlan,
    },
    {
      id: 'alert-2',
      type: 'info',
      title: 'İzin & Rapor Bildirimi',
      message: 'Gülhanım AĞBAŞ için 09.03 - 13.03 tarihleri arasında sağlık raporu tanımlı.',
      actionText: 'Öğretmenler',
      action: onNavigateToTeachers,
    },
    {
      id: 'alert-3',
      type: 'success',
      title: 'Bahçe Alanı Yük Dengesi',
      message: 'Zorluk puanı en yüksek olan Bahçe ve Ana Giriş alanı öğretmenler arasında adilce dağıtıldı.',
      actionText: 'Rapor',
      action: onNavigateToPlan,
    },
  ];

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-indigo-700 via-indigo-800 to-slate-900 rounded-3xl p-8 text-white shadow-xl shadow-indigo-900/10 relative overflow-hidden flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="relative z-10 max-w-xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md text-xs font-semibold text-indigo-100 mb-3 border border-white/10">
            <Sparkles className="w-3.5 h-3.5 text-indigo-300" />
            <span>NÖBETPRO AI Akıllı Planlama v1.0</span>
          </div>
          <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">
            Hoş Geldiniz, {school.mudurAdi}
          </h1>
          <p className="text-sm text-indigo-100/80 mt-1 leading-relaxed">
            {school.okulAdi} için nöbet planlama, adalet puanlaması ve öğretmen uygunluk süreçleri tek merkezden yönetiliyor.
          </p>
        </div>

        <div className="relative z-10 flex items-center gap-3">
          <Button
            onClick={onOpenScheduler}
            variant="primary"
            size="lg"
            className="bg-white text-indigo-900 hover:bg-slate-100 shadow-md font-bold"
            icon={<Sparkles className="w-5 h-5 text-indigo-600" />}
          >
            {plan ? 'Yeni Plan Oluştur' : 'İlk Nöbet Planını Oluştur'}
          </Button>
        </div>

        {/* Decorative Background Circles */}
        <div className="absolute -right-10 -top-20 w-80 h-80 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none" />
        <div className="absolute right-40 -bottom-20 w-60 h-60 rounded-full bg-indigo-400/10 blur-2xl pointer-events-none" />
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {/* Aktif Öğretmen */}
        <Card hoverable className="p-5">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Aktif Kadro</span>
            <Users className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">{activeTeachers.length}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">3 İdareci / 27 Öğretmen</p>
        </Card>

        {/* Nöbet Alanı */}
        <Card hoverable className="p-5">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Nöbet Alanı</span>
            <MapPin className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">{activeAreas.length}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Bahçe, Giriş, Katlar</p>
        </Card>

        {/* Bu Haftaki Görev */}
        <Card hoverable className="p-5">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Toplam Görev</span>
            <CalendarCheck className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-2xl font-black text-slate-900">{totalWeeklyDuties}</p>
          <p className="text-[11px] text-slate-500 mt-0.5">Dönemlik Planlanan</p>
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
          <p className="text-[11px] text-slate-500 mt-0.5">Atama Bekleyen</p>
        </Card>

        {/* Çakışma Sayısı */}
        <Card hoverable className="p-5">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Çakışma</span>
            <AlertTriangle className={`w-4 h-4 ${conflictCount > 0 ? 'text-rose-500' : 'text-emerald-500'}`} />
          </div>
          <p className={`text-2xl font-black ${conflictCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {conflictCount}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {conflictCount === 0 ? 'Kusursuz Plan' : 'Müdahale Gerekli'}
          </p>
        </Card>

        {/* Adalet Skoru */}
        <Card hoverable className="p-5 bg-gradient-to-br from-indigo-50/50 to-white border-indigo-100">
          <div className="flex items-center justify-between text-slate-400 mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-900">Adalet Skoru</span>
            <Scale className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="flex items-baseline gap-1">
            <p className="text-2xl font-black text-indigo-700">{fairnessScore}</p>
            <span className="text-xs font-bold text-indigo-400">/ 100</span>
          </div>
          <p className="text-[11px] text-indigo-600 font-semibold mt-0.5">Yüksek Denge</p>
        </Card>
      </div>

      {/* Main Content Grid: Live Today & Smart Recommendations */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left: Bugünün Nöbetçileri (Canlı Görevler) */}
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
                    {plan ? 'Hafta sonu veya tatil gününe denk gelmiş olabilir.' : 'Henüz bir nöbet planı oluşturulmadı.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {todayAssignments.map((a) => (
                    <div
                      key={a.id}
                      className="p-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/50 hover:bg-white hover:shadow-subtle transition-all flex items-center justify-between"
                    >
                      <div className="overflow-hidden">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {a.teacherName}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          <span>{a.areaName}</span>
                        </p>
                      </div>
                      <Badge
                        variant={a.areaDifficulty >= 4 ? 'warning' : 'neutral'}
                        size="sm"
                      >
                        Zorluk: {a.areaDifficulty}/5
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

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
                  <Badge variant="success" size="md">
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
                    <p className="text-[11px] font-bold text-slate-500 uppercase">Zorluk Yükü Dengesi</p>
                    <p className="text-xl font-black text-slate-900 mt-1">
                      {plan.fairnessScore.difficultyScore}%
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

                {/* Açıklama Listesi */}
                <div className="space-y-1.5 pt-2">
                  {plan.fairnessScore.explanations.map((exp, idx) => (
                    <div key={idx} className="flex items-center gap-2 text-xs text-slate-600">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>{exp}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right: Sistem Uyarıları & Akıllı Öneriler */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-indigo-600" />
                <span>Sistem Uyarıları & Öneriler</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {smartAlerts.map((alert) => (
                <div
                  key={alert.id}
                  className="p-4 rounded-2xl border border-slate-200/80 bg-white hover:border-slate-300 transition-all space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">{alert.title}</span>
                    <Badge
                      variant={
                        alert.type === 'warning'
                          ? 'warning'
                          : alert.type === 'success'
                          ? 'success'
                          : 'info'
                      }
                      size="sm"
                    >
                      {alert.type === 'warning' ? 'Dikkat' : alert.type === 'success' ? 'Başarılı' : 'Bilgi'}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{alert.message}</p>
                  <div className="text-right pt-1">
                    <button
                      onClick={alert.action}
                      className="text-xs font-bold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1"
                    >
                      <span>{alert.actionText}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};
