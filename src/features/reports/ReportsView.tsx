import React, { useState } from 'react';
import {
  BarChart3,
  Scale,
  Users,
  MapPin,
  Calendar,
  CheckCircle2,
  TrendingUp,
  Download,
} from 'lucide-react';
import { DutyPlan, Teacher, DutyArea } from '../../types';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';

interface ReportsViewProps {
  plan: DutyPlan | null;
  teachers: Teacher[];
  areas: DutyArea[];
}

export const ReportsView: React.FC<ReportsViewProps> = ({ plan, teachers, areas }) => {
  if (!plan) {
    return (
      <EmptyState
        icon={<BarChart3 className="w-8 h-8" />}
        title="Rapor Üretmek İçin Plan Gereklidir"
        description="Önce bir nöbet çizelgesi oluşturarak adalet ve görev dağılım raporlarını inceleyin."
      />
    );
  }

  // Öğretmen bazlı istatistikler
  const teacherStats = teachers
    .filter((t) => t.active)
    .map((t) => {
      const duties = plan.assignments.filter((a) => a.teacherId === t.id);
      const totalDifficulty = duties.reduce((s, a) => s + (a.areaDifficulty || 3), 0);
      const fridayCount = duties.filter((d) => d.dayOfWeek === 5).length;
      const areaCounts: Record<string, number> = {};
      duties.forEach((d) => {
        areaCounts[d.areaName] = (areaCounts[d.areaName] || 0) + 1;
      });

      return {
        teacher: t,
        dutyCount: duties.length,
        totalDifficulty,
        fridayCount,
        areaCounts,
      };
    })
    .sort((a, b) => b.dutyCount - a.dutyCount || b.totalDifficulty - a.totalDifficulty);

  // Alan bazlı istatistikler
  const areaStats = areas.map((area) => {
    const duties = plan.assignments.filter((a) => a.areaId === area.id);
    return {
      area,
      dutyCount: duties.length,
      assignedCount: duties.filter((d) => d.teacherId).length,
    };
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            <BarChart3 className="w-7 h-7 text-indigo-600" />
            <span>Nöbet İstatistik ve Adalet Raporları</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Öğretmenler arası görev dağılımı, alan yoğunlukları ve adalet skoru analizi.
          </p>
        </div>
      </div>

      {/* Adalet Skoru KPI Kartı */}
      {plan.fairnessScore && (
        <Card className="bg-gradient-to-r from-indigo-50/70 via-white to-indigo-50/30 border-indigo-100">
          <CardHeader>
            <div className="flex items-center justify-between w-full">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
                  <Scale className="w-5 h-5" />
                </div>
                <div>
                  <CardTitle>Genel Adalet Skoru: {plan.fairnessScore.overallScore} / 100</CardTitle>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Kısıt tabanlı optimizasyon motorunun adalet ölçüm matrisi
                  </p>
                </div>
              </div>
              <Badge variant="success" size="md">
                Yüksek Adalet Standardı
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="p-3 bg-white rounded-xl border border-slate-200">
                <span className="text-[11px] font-bold text-slate-400 uppercase">Nöbet Sayısı Dengesi</span>
                <p className="text-xl font-black text-slate-900 mt-1">
                  %{plan.fairnessScore.dutyCountScore}
                </p>
              </div>
              <div className="p-3 bg-white rounded-xl border border-slate-200">
                <span className="text-[11px] font-bold text-slate-400 uppercase">Zorluk Yükü Dengesi</span>
                <p className="text-xl font-black text-slate-900 mt-1">
                  %{plan.fairnessScore.difficultyScore}
                </p>
              </div>
              <div className="p-3 bg-white rounded-xl border border-slate-200">
                <span className="text-[11px] font-bold text-slate-400 uppercase">Alan Rotasyonu</span>
                <p className="text-xl font-black text-slate-900 mt-1">
                  %{plan.fairnessScore.areaRotationScore}
                </p>
              </div>
              <div className="p-3 bg-white rounded-xl border border-slate-200">
                <span className="text-[11px] font-bold text-slate-400 uppercase">Cuma Nöbeti Dengesi</span>
                <p className="text-xl font-black text-slate-900 mt-1">
                  %{plan.fairnessScore.fridayFairnessScore}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Öğretmen Karşılaştırma Tablosu */}
      <Card>
        <CardHeader>
          <CardTitle>Öğretmen Bazlı Görev & Zorluk Dağılımı</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                <tr>
                  <th className="p-3">No</th>
                  <th className="p-3">Öğretmen Adı</th>
                  <th className="p-3">Branş</th>
                  <th className="p-3 text-center">Bu Planda Nöbet</th>
                  <th className="p-3 text-center">Toplam Zorluk Puanı</th>
                  <th className="p-3 text-center">Cuma Nöbeti</th>
                  <th className="p-3">En Çok Görev Aldığı Alan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {teacherStats.map((st, idx) => {
                  const topArea = Object.entries(st.areaCounts).sort((a, b) => b[1] - a[1])[0];
                  return (
                    <tr key={st.teacher.id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-3 text-slate-400 font-bold">{idx + 1}</td>
                      <td className="p-3 font-bold text-slate-900">{st.teacher.name}</td>
                      <td className="p-3 text-slate-500">{st.teacher.branch}</td>
                      <td className="p-3 text-center font-black text-slate-900">
                        {st.dutyCount}
                      </td>
                      <td className="p-3 text-center font-bold text-indigo-600">
                        {st.totalDifficulty} Puan
                      </td>
                      <td className="p-3 text-center">{st.fridayCount}</td>
                      <td className="p-3 text-slate-600">
                        {topArea ? `${topArea[0]} (${topArea[1]})` : '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
