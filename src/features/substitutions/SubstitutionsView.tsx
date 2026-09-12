import React, { useState } from 'react';
import {
  UserCheck,
  AlertCircle,
  Sparkles,
  CheckCircle2,
  Calendar,
  MapPin,
  Clock,
  ArrowRight,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { DutyPlan, DutyAssignment, Teacher, DutyArea, HardConstraints } from '../../types';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { EmptyState } from '../../components/ui/EmptyState';
import { formatDateTR, getDayNameTR } from '../../lib/utils';
import { MinimumDisruption } from '../../engine/scheduling/MinimumDisruption';

interface SubstitutionsViewProps {
  plan: DutyPlan | null;
  teachers: Teacher[];
  areas: DutyArea[];
  hardRules: HardConstraints;
  onUpdatePlan: (plan: DutyPlan) => void;
}

export const SubstitutionsView: React.FC<SubstitutionsViewProps> = ({
  plan,
  teachers,
  areas,
  hardRules,
  onUpdatePlan,
}) => {
  const [selectedAssignment, setSelectedAssignment] = useState<DutyAssignment | null>(null);

  if (!plan) {
    return (
      <EmptyState
        icon={<UserCheck className="w-8 h-8" />}
        title="Aktif Plan Bulunmuyor"
        description="Yedek nöbetçi ve değişiklik yönetimi için önce bir nöbet planı oluşturulmalıdır."
      />
    );
  }

  // Boş veya kritik görevler
  const problemAssignments = plan.assignments.filter(
    (a) => !a.teacherId || a.conflictLevel === 'critical' || a.conflictLevel === 'warning'
  );

  // Seçili görev için uygun adayları Minimum Disruption motoruyla bul
  const candidates = selectedAssignment
    ? MinimumDisruption.findSubstitutes(
        selectedAssignment,
        plan.assignments,
        teachers,
        areas,
        hardRules
      )
    : [];

  const handleAssignSubstitute = (teacher: Teacher, matchScore: number, reasons: string[]) => {
    if (!selectedAssignment) return;

    const updatedAssignments = plan.assignments.map((a) =>
      a.id === selectedAssignment.id
        ? {
            ...a,
            teacherId: teacher.id,
            teacherName: teacher.name,
            teacherRole: teacher.role,
            isSubstitute: true,
            isLocked: true,
            manuallyCleared: false,
            conflictLevel: 'none' as const,
            conflictReason: undefined,
            explanation: `Minimum Disruption Ataması: %${matchScore} uygunluk skoru ile yedek atandı (${reasons.join(', ')}).`,
          }
        : a
    );

    onUpdatePlan({ ...plan, assignments: updatedAssignments });
    alert(`${teacher.name} başarıyla bu göreve yedek olarak atandı.`);
    setSelectedAssignment(null);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            <UserCheck className="w-7 h-7 text-indigo-600" />
            <span>Yedek Nöbetçi & Değişiklik Yönetimi</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Minimum Disruption Motoru: Tüm çizelgeyi bozmadan sadece boşalan göreve en uygun alternatifi önerir.
          </p>
        </div>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Sol: İnceleme / Boşluk Listesi */}
        <div className="md:col-span-1 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span>Atama Bekleyen / Riskli Görevler</span>
                <Badge variant={problemAssignments.length > 0 ? 'warning' : 'success'} size="sm">
                  {problemAssignments.length} Görev
                </Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 p-3">
              {problemAssignments.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">
                  Tüm görevler eksiksiz atanmış ve çakışmasız durumda.
                </p>
              ) : (
                problemAssignments.map((a) => (
                  <div
                    key={a.id}
                    onClick={() => setSelectedAssignment(a)}
                    className={`p-3 rounded-2xl border transition-all cursor-pointer ${
                      selectedAssignment?.id === a.id
                        ? 'border-indigo-600 bg-indigo-50/50 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-bold text-xs text-slate-900 truncate">
                        {a.areaName}
                      </span>
                      <Badge variant={a.teacherId ? 'warning' : 'danger'} size="sm">
                        {a.teacherId ? 'Çakışma' : 'Boş Görev'}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {formatDateTR(a.date)} — {a.dayName}
                    </p>
                    <p className="text-[11px] font-semibold text-slate-700 mt-1">
                      {a.teacherName}
                    </p>
                  </div>
                ))
              )}

              {/* Ayrıca herhangi bir görevi seçebilmek için hızlı liste */}
              <div className="pt-3 border-t border-slate-100">
                <p className="text-[11px] font-bold text-slate-400 uppercase mb-2">
                  Veya Yaklaşan Görevlerden Seç
                </p>
                <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
                  {plan.assignments.slice(0, 8).map((a) => (
                    <button
                      key={a.id}
                      onClick={() => setSelectedAssignment(a)}
                      className={`w-full text-left p-2 rounded-xl text-xs flex items-center justify-between transition-colors ${
                        selectedAssignment?.id === a.id
                          ? 'bg-indigo-600 text-white font-bold'
                          : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="truncate">{a.teacherName}</span>
                      <span className="text-[10px] opacity-75 shrink-0">
                        {formatDateTR(a.date)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Sağ: Yapay Zeka Aday Sıralaması */}
        <div className="md:col-span-2 space-y-4">
          {selectedAssignment ? (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-indigo-600" />
                    <span>Akıllı Yedek Öneri Motoru</span>
                  </CardTitle>
                  <p className="text-xs text-slate-500 mt-1">
                    <b>{selectedAssignment.areaName}</b> alanı için{' '}
                    <b>{formatDateTR(selectedAssignment.date)} ({selectedAssignment.dayName})</b> tarihinde en uygun alternatifler:
                  </p>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {candidates.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-6">
                    Bu gün ve alanda hard constraints kurallarını sağlayan boşta öğretmen bulunamadı.
                  </p>
                ) : (
                  candidates.slice(0, 5).map((cand, idx) => (
                    <div
                      key={cand.teacher.id}
                      className="p-4 rounded-2xl border border-slate-200 bg-white hover:shadow-subtle transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-sm text-slate-900">
                            {cand.teacher.name}
                          </span>
                          <span className="text-xs text-slate-400">({cand.teacher.branch})</span>
                          <Badge
                            variant={
                              cand.matchScore >= 95
                                ? 'success'
                                : cand.matchScore >= 85
                                ? 'info'
                                : 'warning'
                            }
                            size="sm"
                          >
                            %{cand.matchScore} Uygunluk
                          </Badge>
                        </div>
                        <p className="text-xs text-slate-500 leading-relaxed">
                          • {cand.reasons.join(' • ')}
                        </p>
                      </div>

                      <Button
                        onClick={() =>
                          handleAssignSubstitute(cand.teacher, cand.matchScore, cand.reasons)
                        }
                        variant="primary"
                        size="sm"
                        className="shrink-0"
                        icon={<CheckCircle2 className="w-4 h-4" />}
                      >
                        Yedek Olarak Ata
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          ) : (
            <EmptyState
              icon={<Sparkles className="w-8 h-8 text-indigo-600" />}
              title="Bir Görev Seçiniz"
              description="Sol taraftan nöbetçisi değiştirilecek veya boş kalmış bir görev seçtiğinizde sistem otomatik olarak en uygun yedek öğretmenleri listeleyecektir."
            />
          )}
        </div>
      </div>
    </div>
  );
};
