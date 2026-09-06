import React, { useState } from 'react';
import {
  GraduationCap,
  Calendar,
  Clock,
  MapPin,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import { Teacher, DutyPlan, PlanAcknowledgment } from '../../types';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { formatDateTR, getDayNameTR, toLocalDateISO } from '../../lib/utils';

interface TeacherPortalViewProps {
  teacher: Teacher;
  plan: DutyPlan | null;
  acknowledgments: PlanAcknowledgment[];
  onAcknowledgePlan: (planId: string, teacherId: string) => void;
}

export const TeacherPortalView: React.FC<TeacherPortalViewProps> = ({
  teacher,
  plan,
  acknowledgments,
  onAcknowledgePlan,
}) => {
  const [hasAcknowledgedLocally, setHasAcknowledgedLocally] = useState(false);

  // Bu öğretmenin tüm görevleri
  const teacherDuties = plan?.assignments.filter((a) => a.teacherId === teacher.id) || [];

  const todayStr = toLocalDateISO(new Date());

  // Gelecek ilk nöbet
  const nextDuty = teacherDuties.find((d) => d.date >= todayStr) || teacherDuties[0];

  // Bu haftaki görevler
  const thisWeekDuties = teacherDuties.filter((d) => {
    const diff = (new Date(d.date).getTime() - new Date(todayStr).getTime()) / (1000 * 60 * 60 * 24);
    return diff >= -2 && diff <= 5;
  });

  // Görüldü onayı verilmiş mi?
  const isAcknowledged =
    hasAcknowledgedLocally ||
    acknowledgments.some((ack) => ack.planId === plan?.id && ack.teacherId === teacher.id);

  const handleAcknowledge = () => {
    if (!plan) return;
    onAcknowledgePlan(plan.id, teacher.id);
    setHasAcknowledgedLocally(true);
    alert('Nöbet çizelgesi görüntülendi olarak onaylandı.');
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200 max-w-5xl mx-auto">
      {/* Teacher Profile Banner */}
      <div className="p-6 bg-white border border-slate-200 rounded-3xl shadow-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-700 font-extrabold text-xl shadow-sm">
            {teacher.name.charAt(0)}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-extrabold text-slate-900">{teacher.name}</h1>
              <Badge variant="brand" size="sm">
                {teacher.role}
              </Badge>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 font-medium">
              Branş: {teacher.branch} • Sabit Konum: {teacher.fixedBlock || 'Tüm Alanlar'}
            </p>
          </div>
        </div>

        {/* Plan Görüldü Onayı */}
        {plan && (
          <div>
            {isAcknowledged ? (
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-600 bg-emerald-50 px-3.5 py-2 rounded-xl border border-emerald-200">
                <CheckCircle2 className="w-4 h-4" />
                <span>Nöbet Planı Onaylandı</span>
              </div>
            ) : (
              <Button
                onClick={handleAcknowledge}
                variant="success"
                size="md"
                icon={<CheckCircle2 className="w-4 h-4" />}
              >
                Nöbet Planını Görüntüledim
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Sonraki Nöbet Kartı (Hero) */}
      {nextDuty ? (
        <Card className="bg-gradient-to-br from-indigo-900 to-slate-900 text-white p-6 shadow-xl relative overflow-hidden">
          <div className="relative z-10">
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-indigo-300">
              EN YAKIN NÖBET GÖREVİNİZ
            </span>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mt-2">
              <div>
                <h2 className="text-2xl font-black text-white">{nextDuty.areaName}</h2>
                <div className="flex items-center gap-3 text-xs text-indigo-200 mt-1">
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    <b>{formatDateTR(nextDuty.date)}</b> ({nextDuty.dayName})
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Tam Gün (08:30 - 15:30)</span>
                  </span>
                </div>
              </div>
              <Badge variant="warning" size="md" className="shrink-0">
                Zorluk Seviyesi: {nextDuty.areaDifficulty} / 5
              </Badge>
            </div>

            {nextDuty.explanation && (
              <div className="mt-4 pt-3 border-t border-indigo-800/80 text-xs text-indigo-200/90 leading-relaxed italic">
                ℹ️ {nextDuty.explanation}
              </div>
            )}
          </div>

          <div className="absolute -right-10 -bottom-10 w-48 h-48 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none" />
        </Card>
      ) : (
        <Card className="p-8 text-center bg-slate-50">
          <CheckCircle2 className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-700">Gelecekte atanmış nöbet göreviniz bulunmuyor.</p>
        </Card>
      )}

      {/* Grid: Bu Hafta & Tüm Nöbetlerim */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Sol: Bu Hafta */}
        <Card>
          <CardHeader>
            <CardTitle>Bu Haftaki Görevleriniz</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {thisWeekDuties.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">Bu hafta nöbetiniz bulunmuyor.</p>
            ) : (
              thisWeekDuties.map((d) => (
                <div
                  key={d.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between"
                >
                  <div>
                    <span className="font-bold text-xs text-slate-900">{d.areaName}</span>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {formatDateTR(d.date)} — {d.dayName}
                    </p>
                  </div>
                  <Badge variant="neutral" size="sm">
                    Zorluk: {d.areaDifficulty}/5
                  </Badge>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Sağ: İstatistik Özeti */}
        <Card>
          <CardHeader>
            <CardTitle>Dönemlik Nöbet İstatistikleriniz</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 bg-slate-50 rounded-xl text-center border border-slate-100">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Toplam Nöbet</span>
                <p className="text-xl font-black text-slate-900 mt-0.5">{teacherDuties.length}</p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl text-center border border-slate-100">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Toplam Zorluk</span>
                <p className="text-xl font-black text-indigo-600 mt-0.5">
                  {teacherDuties.reduce((s, a) => s + a.areaDifficulty, 0)} Puan
                </p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl text-center border border-slate-100">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Cuma Nöbeti</span>
                <p className="text-xl font-black text-slate-900 mt-0.5">
                  {teacherDuties.filter((d) => d.dayOfWeek === 5).length}
                </p>
              </div>
            </div>

            <div className="pt-2">
              <span className="text-xs font-bold text-slate-600">Görev Alanı Dağılımı</span>
              <div className="space-y-1.5 mt-2">
                {teacherDuties.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between text-xs py-1 border-b border-slate-100 last:border-b-0"
                  >
                    <span className="text-slate-700">{formatDateTR(d.date)} ({d.dayName})</span>
                    <span className="font-bold text-indigo-700">{d.areaName}</span>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
