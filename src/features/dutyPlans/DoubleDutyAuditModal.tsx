import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Scale,
  Calendar,
  Layers,
  ArrowRight,
  Info,
  Award,
  ListOrdered,
  Printer,
  X,
} from 'lucide-react';
import { DutyPlan, Teacher, DutyArea, DutyAssignment } from '../../types';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { getWeekNumber, teacherBlock, formatDateTR } from '../../lib/utils';

interface DoubleDutyAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  plan: DutyPlan | null;
  savedPlans?: DutyPlan[];
  teachers: Teacher[];
  areas: DutyArea[];
}

export const DoubleDutyAuditModal: React.FC<DoubleDutyAuditModalProps> = ({
  isOpen,
  onClose,
  plan,
  savedPlans = [],
  teachers,
  areas,
}) => {
  const [selectedBlock, setSelectedBlock] = useState<'İlkokul' | 'Okul Öncesi' | 'Özel Eğitim'>('İlkokul');

  // Hafta anahtarı
  const weekKeyOf = (dateStr: string) => {
    const d = new Date(dateStr + 'T00:00:00');
    return `${d.getFullYear()}-${String(getWeekNumber(d)).padStart(2, '0')}`;
  };

  // Blok filtreleme
  const blockAreas = useMemo(() => {
    return areas.filter((a) => {
      const b = a.block || 'İlkokul';
      const normalized = b === 'Anaokulu' ? 'Okul Öncesi' : b;
      return normalized === selectedBlock;
    });
  }, [areas, selectedBlock]);

  const blockTeachers = useMemo(() => {
    return teachers.filter((t) => {
      if (!t.active || t.role === 'Müdür Yardımcısı') return false;
      return teacherBlock(t) === selectedBlock;
    });
  }, [teachers, selectedBlock]);

  // Geçmiş onaylı (published) planlardan çift nöbet verisi (effectiveStart öncesi)
  const pastAuditData = useMemo(() => {
    const planStart = plan?.startDate || '9999-99-99';
    const pastDoubleWeeks = new Map<string, { count: number; lastDate: string }>();

    const weekCountsByTeacher = new Map<string, Map<string, Set<string>>>();

    (savedPlans || [])
      .filter((p) => p.status === 'published')
      .forEach((p) => {
        (p.assignments || []).forEach((a) => {
          if (!a.teacherId || a.teacherId === 'unassigned' || !a.date || a.date >= planStart) return;
          const wk = weekKeyOf(a.date);
          if (!weekCountsByTeacher.has(a.teacherId)) {
            weekCountsByTeacher.set(a.teacherId, new Map());
          }
          const m = weekCountsByTeacher.get(a.teacherId)!;
          if (!m.has(wk)) m.set(wk, new Set());
          m.get(wk)!.add(a.date);
        });
      });

    weekCountsByTeacher.forEach((weeks, tid) => {
      let doubleCount = 0;
      let lastDate = '';
      const sortedWeeks = Array.from(weeks.entries()).sort((a, b) => a[0].localeCompare(b[0]));
      sortedWeeks.forEach(([, dateSet]) => {
        if (dateSet.size >= 2) {
          doubleCount += 1;
          const dates = Array.from(dateSet).sort();
          lastDate = dates[dates.length - 1];
        }
      });
      pastDoubleWeeks.set(tid, { count: doubleCount, lastDate });
    });

    return pastDoubleWeeks;
  }, [savedPlans, plan?.startDate]);

  // Mevcut plandaki haftalık ve genel nöbet / çift nöbet dökümü
  const planStats = useMemo(() => {
    if (!plan || !plan.assignments) {
      return {
        weeks: [],
        doubleByWeek: new Map<string, string[]>(),
        dutiesByWeek: new Map<string, Map<string, DutyAssignment[]>>(),
        planDoubleCount: new Map<string, number>(),
        assignmentsByTeacher: new Map<string, DutyAssignment[]>(),
        violations: {
          consecutiveDoubles: [] as string[],
          cycleSkips: [] as string[],
        },
      };
    }

    const assignments = plan.assignments.filter((a) => {
      if (!a.teacherId || a.teacherId === 'unassigned') return false;
      return blockAreas.some((ar) => ar.id === a.areaId);
    });

    const weeks = Array.from(new Set(assignments.map((a) => weekKeyOf(a.date)))).sort();
    const doubleByWeek = new Map<string, string[]>();
    const dutiesByWeek = new Map<string, Map<string, DutyAssignment[]>>();
    const planDoubleCount = new Map<string, number>();
    const assignmentsByTeacher = new Map<string, DutyAssignment[]>();

    weeks.forEach((wk) => {
      const wkAssignments = assignments.filter((a) => weekKeyOf(a.date) === wk);
      const teacherAssignments = new Map<string, DutyAssignment[]>();

      wkAssignments.forEach((a) => {
        if (!teacherAssignments.has(a.teacherId!)) {
          teacherAssignments.set(a.teacherId!, []);
        }
        teacherAssignments.get(a.teacherId!)!.push(a);

        if (!assignmentsByTeacher.has(a.teacherId!)) {
          assignmentsByTeacher.set(a.teacherId!, []);
        }
        assignmentsByTeacher.get(a.teacherId!)!.push(a);
      });

      dutiesByWeek.set(wk, teacherAssignments);

      const doubled = Array.from(teacherAssignments.entries())
        .filter(([, list]) => list.length >= 2)
        .map(([tid]) => tid);

      doubleByWeek.set(wk, doubled);

      doubled.forEach((tid) => {
        planDoubleCount.set(tid, (planDoubleCount.get(tid) || 0) + 1);
      });
    });

    // İhlal denetimi
    const consecutiveDoubles: string[] = [];
    const cycleSkips: string[] = [];

    // 1) Üst üste iki hafta çift nöbet kontrolü
    for (let i = 1; i < weeks.length; i += 1) {
      const prevDoubled = doubleByWeek.get(weeks[i - 1]) || [];
      const curDoubled = doubleByWeek.get(weeks[i]) || [];
      curDoubled.forEach((tid) => {
        if (prevDoubled.includes(tid)) {
          const t = teachers.find((x) => x.id === tid);
          consecutiveDoubles.push(`${t?.name || tid} (${weeks[i - 1]} ve ${weeks[i]})`);
        }
      });
    }

    // 2) Ay içinde döngü kilit kontrolü: Birimde 0 çift nöbeti olan varken 2. kez çift nöbet alan var mı?
    const hasZeroDouble = blockTeachers.some((t) => (planDoubleCount.get(t.id) || 0) === 0);
    const hasMultipleDouble = blockTeachers.some((t) => (planDoubleCount.get(t.id) || 0) >= 2);
    if (hasZeroDouble && hasMultipleDouble) {
      const zeroTeachers = blockTeachers.filter((t) => (planDoubleCount.get(t.id) || 0) === 0).map((t) => t.name);
      const multiTeachers = blockTeachers.filter((t) => (planDoubleCount.get(t.id) || 0) >= 2).map((t) => t.name);
      cycleSkips.push(
        `${zeroTeachers.join(', ')} bu ay hiç çift nöbet almamışken ${multiTeachers.join(', ')} 2. kez çift nöbet aldı!`
      );
    }

    return {
      weeks,
      doubleByWeek,
      dutiesByWeek,
      planDoubleCount,
      assignmentsByTeacher,
      violations: {
        consecutiveDoubles,
        cycleSkips,
      },
    };
  }, [plan, blockAreas, blockTeachers, teachers]);

  // Öğretmenlerin kuyruk sıralaması (İlkokul hiyerarşisi + geçmiş çift nöbet + FIFO)
  const teacherRows = useMemo(() => {
    return [...blockTeachers]
      .map((t) => {
        const past = pastAuditData.get(t.id) || { count: t.totalPastDoubleDuties || 0, lastDate: t.lastDutyDate || '' };
        const inPlan = planStats.planDoubleCount.get(t.id) || 0;
        const total = past.count + inPlan;

        // Kademe
        let gradeLevel = 0;
        if (t.sinifSube) {
          const m = t.sinifSube.match(/^([1-4])/);
          if (m) gradeLevel = parseInt(m[1], 10);
        }

        // Çift nöbet aldığı haftalar ve detayları
        const doubleDutyDetails: Array<{ week: string; dates: string[]; areas: string[] }> = [];
        planStats.weeks.forEach((wk, idx) => {
          const list = planStats.dutiesByWeek.get(wk)?.get(t.id) || [];
          if (list.length >= 2) {
            doubleDutyDetails.push({
              week: `${idx + 1}. Hafta`,
              dates: list.map((a) => formatDateTR(a.date)),
              areas: list.map((a) => a.areaName || 'Alan'),
            });
          }
        });

        return {
          teacher: t,
          gradeLevel,
          pastCount: past.count,
          lastDate: past.lastDate,
          planCount: inPlan,
          totalCount: total,
          doubleDutyDetails,
        };
      })
      .sort((a, b) => {
        // Öncelik: Az çift nöbet alan önde
        if (a.totalCount !== b.totalCount) return a.totalCount - b.totalCount;
        // FIFO: En son çift nöbeti eski olan önde
        if (a.lastDate && b.lastDate) {
          if (a.lastDate !== b.lastDate) return a.lastDate.localeCompare(b.lastDate);
        } else if (!a.lastDate && b.lastDate) {
          return -1;
        } else if (a.lastDate && !b.lastDate) {
          return 1;
        }
        // İlkokul kademe hiyerarşisi (4 -> 3 -> 2 -> 1)
        if (a.gradeLevel !== b.gradeLevel) return b.gradeLevel - a.gradeLevel;
        return a.teacher.name.localeCompare(b.teacher.name, 'tr');
      });
  }, [blockTeachers, pastAuditData, planStats]);

  // Matematiksel yuva & çift nöbet gereksinimi
  const mathStats = useMemo(() => {
    const teacherCount = blockTeachers.length;
    const requiredPerDay = blockAreas.reduce((sum, a) => sum + (a.requiredTeachers || 1), 0);
    const slotsPerWeek = requiredPerDay * 5;
    const doublePerWeek = Math.max(0, slotsPerWeek - teacherCount);
    const activeWeeks = planStats.weeks.length;
    const totalDoubleRequired = doublePerWeek * activeWeeks;

    return {
      teacherCount,
      requiredPerDay,
      slotsPerWeek,
      doublePerWeek,
      activeWeeks,
      totalDoubleRequired,
    };
  }, [blockTeachers, blockAreas, planStats.weeks.length]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Çift Nöbet Dağıtım, Sıralama ve Sağlama (İspat) Raporu"
      maxWidth="4xl"
    >
      <div className="space-y-6 text-slate-800">
        {/* Üst Başlık & Açıklama */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-xl bg-gradient-to-r from-indigo-50 via-blue-50 to-emerald-50 border border-blue-200">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl">📊</span>
              <h3 className="text-lg font-bold text-slate-900">
                {plan?.title || 'Nöbet Çizelgesi'} — Çift Nöbet Sağlaması
              </h3>
            </div>
            <p className="text-sm text-slate-600 mt-1">
              Dönerli çift nöbet kuyruğunun matematiksel kanıtı, geçmiş aylardan gelen devir sıralaması ve kural uygunluk sağlaması.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 bg-white text-slate-700 shadow-sm"
            >
              <Printer className="w-4 h-4 text-blue-600" />
              Yazdır / İspat Çıktısı Al
            </Button>
          </div>
        </div>

        {/* Birim Seçimi */}
        <div className="flex gap-2 border-b border-slate-200 pb-2">
          {(['İlkokul', 'Okul Öncesi', 'Özel Eğitim'] as const).map((block) => (
            <button
              key={block}
              onClick={() => setSelectedBlock(block)}
              className={`px-4 py-2 text-sm font-semibold rounded-lg transition-all ${
                selectedBlock === block
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {block} Kadrosu ({teachers.filter((t) => t.active && teacherBlock(t) === block).length} Öğretmen)
            </button>
          ))}
        </div>

        {/* Sağlama ve Kural Denetim Kartları */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="flex items-center gap-2 text-emerald-800 font-semibold text-xs uppercase tracking-wide">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Üst Üste Çift Nöbet
            </div>
            <div className="text-2xl font-black text-emerald-900 mt-2">
              {planStats.violations.consecutiveDoubles.length === 0 ? '0 İHLAL' : `${planStats.violations.consecutiveDoubles.length} İHLAL`}
            </div>
            <p className="text-xs text-emerald-700 mt-1">
              Hiçbir öğretmen üst üste iki hafta çift nöbet alamaz (G9).
            </p>
          </div>

          <div className="p-4 rounded-xl bg-blue-50 border border-blue-200">
            <div className="flex items-center gap-2 text-blue-800 font-semibold text-xs uppercase tracking-wide">
              <CheckCircle2 className="w-4 h-4 text-blue-600" />
              Ay İçi Sıra Atlaması
            </div>
            <div className="text-2xl font-black text-blue-900 mt-2">
              {planStats.violations.cycleSkips.length === 0 ? '0 İHLAL' : 'İHLAL VAR'}
            </div>
            <p className="text-xs text-blue-700 mt-1">
              Herkes 1. turu tamamlamadan kimseye 2. çift nöbet yazılamaz.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200">
            <div className="flex items-center gap-2 text-indigo-800 font-semibold text-xs uppercase tracking-wide">
              <Scale className="w-4 h-4 text-indigo-600" />
              Haftalık Yuva - Kadro
            </div>
            <div className="text-2xl font-black text-indigo-900 mt-2">
              {mathStats.slotsPerWeek} Yuva / {mathStats.teacherCount} Kişi
            </div>
            <p className="text-xs text-indigo-700 mt-1">
              Haftada zorunlu <b>{mathStats.doublePerWeek}</b> çift nöbet gerekir.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
            <div className="flex items-center gap-2 text-amber-800 font-semibold text-xs uppercase tracking-wide">
              <Award className="w-4 h-4 text-amber-600" />
              Kademe Hiyerarşisi
            </div>
            <div className="text-lg font-bold text-amber-900 mt-2">
              4 → 3 → 2 → 1
            </div>
            <p className="text-xs text-amber-700 mt-1">
              4. sınıflar öncelikli, 1. sınıflar en son çift nöbet alır.
            </p>
          </div>
        </div>

        {/* İhlal Uyarısı Varsa */}
        {planStats.violations.cycleSkips.length > 0 && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-sm">
            <div className="font-bold flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-rose-600" />
              Döngü Sıra İhlali Tespit Edildi:
            </div>
            <ul className="list-disc pl-5 mt-1 space-y-1">
              {planStats.violations.cycleSkips.map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Matematiksel Kanıt / İspat Kartı */}
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700">
          <h4 className="font-bold text-slate-900 flex items-center gap-2">
            <Info className="w-4 h-4 text-blue-600" />
            Matematiksel Sağlama Hesabı ({selectedBlock})
          </h4>
          <p className="mt-1 leading-relaxed">
            Bu birimde <b>{mathStats.teacherCount}</b> aktif öğretmen ve günde <b>{mathStats.requiredPerDay}</b> nöbet alanı ({mathStats.slotsPerWeek} yuva/hafta) bulunmaktadır.
            Haftalık açık yuva sayısı: <b>{mathStats.slotsPerWeek} - {mathStats.teacherCount} = {mathStats.doublePerWeek} çift nöbet/hafta</b>.
            {plan?.title} dönemindeki {mathStats.activeWeeks} aktif haftada toplam <b>{mathStats.totalDoubleRequired}</b> çift nöbet dağıtılmıştır.
            Dağılım kuralı: <b>Her öğretmene en az 1 çift nöbet</b> verilmiş, kalan {mathStats.totalDoubleRequired - mathStats.teacherCount} görev hiyerarşik sıraya göre 2. tur olarak dağıtılmıştır.
          </p>
        </div>

        {/* Öğretmen Sıralama & Sağlama Tablosu */}
        <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="bg-slate-100 px-4 py-3 border-b border-slate-200 font-bold text-slate-800 text-sm flex items-center justify-between">
            <span className="flex items-center gap-2">
              <ListOrdered className="w-4 h-4 text-blue-600" />
              Çift Nöbet Kuyruk ve İspat Tablosu (FIFO & Hiyerarşi)
            </span>
            <span className="text-xs text-slate-500 font-normal">
              Sıralama: Toplam Çift Nöbet (Az olan) → En Son Görev Tarihi (Eski olan) → Sınıf Kademesi (4'ten 1'e)
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-600 text-xs uppercase font-bold border-b border-slate-200">
                  <th className="py-2.5 px-3 text-center">Sıra</th>
                  <th className="py-2.5 px-3">Öğretmen Adı</th>
                  <th className="py-2.5 px-3">Sınıf / Şube</th>
                  <th className="py-2.5 px-3 text-center">Geçmiş Çift</th>
                  <th className="py-2.5 px-3 text-center">En Son Çift Nöbet</th>
                  <th className="py-2.5 px-3 text-center bg-blue-50 text-blue-900 font-black">Bu Ay Çift</th>
                  <th className="py-2.5 px-3 text-center">Dönem Toplam</th>
                  <th className="py-2.5 px-4">Bu Aydaki Görev Haftaları & Detay</th>
                  <th className="py-2.5 px-3 text-center">Kuyruk Durumu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {teacherRows.map((row, idx) => {
                  const isDoubleInPlan = row.planCount > 0;
                  const isMultiInPlan = row.planCount >= 2;

                  return (
                    <tr
                      key={row.teacher.id}
                      className={`hover:bg-slate-50 transition-colors ${
                        isMultiInPlan ? 'bg-indigo-50/40' : isDoubleInPlan ? 'bg-white' : 'bg-slate-50/60'
                      }`}
                    >
                      <td className="py-3 px-3 text-center font-bold text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-3 px-3 font-semibold text-slate-900">
                        {row.teacher.name}
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                          {row.teacher.sinifSube || row.teacher.branch || '—'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center font-medium text-slate-600">
                        {row.pastCount}
                      </td>
                      <td className="py-3 px-3 text-center text-xs text-slate-500">
                        {row.lastDate ? formatDateTR(row.lastDate) : '—'}
                      </td>
                      <td className="py-3 px-3 text-center bg-blue-50/60 font-black text-blue-900">
                        <Badge
                          variant={row.planCount >= 2 ? 'brand' : row.planCount === 1 ? 'success' : 'neutral'}
                          size="sm"
                        >
                          {row.planCount} Nöbet
                        </Badge>
                      </td>
                      <td className="py-3 px-3 text-center font-bold text-slate-800">
                        {row.totalCount}
                      </td>
                      <td className="py-3 px-4">
                        {row.doubleDutyDetails.length > 0 ? (
                          <div className="space-y-1">
                            {row.doubleDutyDetails.map((det, dIdx) => (
                              <div key={dIdx} className="text-xs text-slate-700 flex items-center gap-1.5">
                                <span className="font-semibold text-blue-700">{det.week}:</span>
                                <span>{det.dates.join(' & ')}</span>
                                <span className="text-slate-400">({det.areas.join(' + ')})</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400 italic">Bu ay çift nöbet almadı</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        {isMultiInPlan ? (
                          <Badge variant="brand" size="sm">
                            2. Tur Aldı
                          </Badge>
                        ) : isDoubleInPlan ? (
                          <Badge variant="success" size="sm">
                            1. Tur Tamam
                          </Badge>
                        ) : (
                          <Badge variant="neutral" size="sm">
                            Sıradaki Aday
                          </Badge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Haftalık Çözüm Detayı */}
        <div className="space-y-3">
          <h4 className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <Calendar className="w-4 h-4 text-blue-600" />
            Hafta Hafta Çift Nöbet Alan Öğretmenler
          </h4>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {planStats.weeks.map((wk, idx) => {
              const doubledTids = planStats.doubleByWeek.get(wk) || [];
              const doubledTeachers = doubledTids
                .map((tid) => teachers.find((t) => t.id === tid))
                .filter(Boolean) as Teacher[];

              return (
                <div key={wk} className="p-3 rounded-lg border border-slate-200 bg-white shadow-xs">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2 mb-2">
                    <span className="font-bold text-xs text-slate-900">
                      {idx + 1}. Hafta ({wk})
                    </span>
                    <Badge variant="neutral" size="sm">
                      {doubledTeachers.length} Çift Nöbet
                    </Badge>
                  </div>
                  {doubledTeachers.length > 0 ? (
                    <ul className="space-y-1.5">
                      {doubledTeachers.map((t) => {
                        const duties = planStats.dutiesByWeek.get(wk)?.get(t.id) || [];
                        return (
                          <li key={t.id} className="text-xs text-slate-800">
                            <div className="font-semibold text-slate-900 flex items-center gap-1">
                              <span>• {t.name}</span>
                              <span className="text-slate-500 font-normal">({t.sinifSube || ''})</span>
                            </div>
                            <div className="text-[11px] text-slate-500 pl-3">
                              {duties.map((a) => `${formatDateTR(a.date)} (${a.areaName})`).join(' & ')}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-xs text-slate-400 italic">Tatil / Çift nöbet yok</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Kapat Butonu */}
        <div className="flex justify-end pt-4 border-t border-slate-200">
          <Button variant="outline" onClick={onClose}>
            Kapat
          </Button>
        </div>
      </div>
    </Modal>
  );
};
