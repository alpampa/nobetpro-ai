import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Scale,
  Users,
  MapPin,
  Calendar,
  CheckCircle2,
  TrendingUp,
  Download,
  FileSpreadsheet,
  Landmark,
  Printer,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import { DutyPlan, Teacher, DutyArea, SchoolProfile, DutyAssignment } from '../../types';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { BarChart } from '../../components/ui/BarChart';
import { DonutChart } from '../../components/ui/DonutChart';
import { formatDateTR, getWeekNumber, getDutyVicePrincipalName, formatDistrictLine, sortTeachersForReport, teacherBlock, getActiveCalculatedPlan } from '../../lib/utils';
import { DEFAULT_SCHOOL_PROFILE } from '../../lib/constants';
import { downloadExcel } from '../../lib/excelExport';
import { DoubleDutyAuditModal } from '../dutyPlans/DoubleDutyAuditModal';

interface ReportsViewProps {
  school?: SchoolProfile;
  plan: DutyPlan | null;
  teachers: Teacher[];
  areas: DutyArea[];
  savedPlans?: DutyPlan[];
}

type ReportMode = 'adalet' | 'puantaj';

export const ReportsView: React.FC<ReportsViewProps> = ({
  school = DEFAULT_SCHOOL_PROFILE,
  plan: inputPlan,
  teachers,
  areas,
  savedPlans = [],
}) => {
  // Tüm mevcut planları topla (inputPlan + savedPlans tekilleştirilmiş)
  const availablePlans = useMemo(() => {
    const map = new Map<string, DutyPlan>();
    if (inputPlan) map.set(inputPlan.id, inputPlan);
    savedPlans.forEach((p) => {
      if (p && p.id && !map.has(p.id)) map.set(p.id, p);
    });
    return Array.from(map.values()).sort(
      (a, b) => (b.startDate || '').localeCompare(a.startDate || '') || (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  }, [inputPlan, savedPlans]);

  // En güncel hesaplanan aktif plan:
  const activeCalculatedPlan = useMemo(() => {
    return getActiveCalculatedPlan(inputPlan, savedPlans);
  }, [inputPlan, savedPlans]);

  // Kullanıcının seçtiği plan id'si (varsayılan: her zaman en güncel hesaplanan aktif plan!)
  const [selectedPlanId, setSelectedPlanId] = useState<string>(() => {
    return activeCalculatedPlan?.id || inputPlan?.id || availablePlans[0]?.id || '';
  });

  const plan = useMemo(() => {
    const found = availablePlans.find((p) => p.id === selectedPlanId);
    return found || activeCalculatedPlan || inputPlan || availablePlans[0] || null;
  }, [availablePlans, selectedPlanId, activeCalculatedPlan, inputPlan]);

  const [reportMode, setReportMode] = useState<ReportMode>('adalet');
  const [isDoubleDutyAuditOpen, setIsDoubleDutyAuditOpen] = useState(false);
  // MEB uygulamasında nöbet tutulan her hafta için ödenen ek ders saati (kurum/il onayı ile 2-3 saat)
  const [puantajHours, setPuantajHours] = useState<number>(3);
  // Puantaj dönemi (YYYY-MM) ve yönetici dahil etme tercihi
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [includeManagers, setIncludeManagers] = useState<boolean>(false);

  if (!plan) {
    return (
      <EmptyState
        icon={<BarChart3 className="w-8 h-8" />}
        title="Rapor Üretmek İçin Plan Gereklidir"
        description="Önce bir nöbet çizelgesi oluşturarak adalet ve görev dağılım raporlarını inceleyin."
      />
    );
  }

  // Plandaki aylar (YYYY-MM) ve seçili puantaj dönemi - varsayılan en güncel/son ay!
  const monthKeys = Array.from(new Set(plan.assignments.map((a) => a.date.slice(0, 7)))).sort();
  const effectiveMonth = selectedMonth || monthKeys[monthKeys.length - 1] || plan.startDate.slice(0, 7);
  const spansMultipleMonths = monthKeys.length > 1;
  const monthLabelOf = (key: string) =>
    new Date(key + '-01T00:00:00').toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });

  // Aya ait etiket (seçili puantaj dönemi)
  const ayAdi = monthLabelOf(effectiveMonth);

  // Hafta anahtarı (yıl-hafta): farklı aylara taşan planlarda çakışmayı önler
  const weekKey = (dateStr: string) => {
    const dt = new Date(dateStr + 'T00:00:00');
    return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
  };

  // Öğretmen bazlı istatistikler
  // Sıra: İlkokul (sınıf/şube sırası, branş öğretmenleri en altta) → Okul Öncesi → Özel Eğitim → İdare
  const teacherStats = sortTeachersForReport(teachers.filter((t) => t.active)).map((t) => {
    const duties = plan.assignments.filter((a) => a.teacherId === t.id);
    const totalDifficulty = duties.reduce((s, a) => s + (a.areaDifficulty || 3), 0);
    const fridayCount = duties.filter((d) => d.dayOfWeek === 5).length;
    const areaCounts: Record<string, number> = {};
    duties.forEach((d) => {
      areaCounts[d.areaName] = (areaCounts[d.areaName] || 0) + 1;
    });

    // Geçmiş çizelgelerden, mevcut planın BAŞLANGICINDAN ÖNCEKİ fiilen görev yapılan tarihler toplanır.
    // Tarih bazında tekilleştirme (Set): Arşivde birden fazla plan olsa bile aynı öğretmene
    // aynı takvim gününde mükerrer sayım yapılmasını kesin olarak engeller.
    const earlierDates = new Set<string>();
    (savedPlans || [])
      .filter((p) => p.id !== plan.id && p.status === 'published')
      .forEach((p) => {
        p.assignments?.forEach((a) => {
          if ((a.teacherId === t.id || (a.teacherName && a.teacherName.trim() === t.name.trim())) && a.date && a.date < plan.startDate) {
            earlierDates.add(a.date);
          }
        });
      });
    (plan.assignments || []).forEach((a) => {
      if ((a.teacherId === t.id || (a.teacherName && a.teacherName.trim() === t.name.trim())) && a.date && a.date < plan.startDate) {
        earlierDates.add(a.date);
      }
    });

    const pastDutyCount = earlierDates.size;
    const cumulativeTotal = duties.length + pastDutyCount;

    return {
      teacher: t,
      dutyCount: duties.length,
      pastDutyCount,
      cumulativeTotal,
      totalDifficulty,
      fridayCount,
      areaCounts,
    };
  });

  // Alan bazlı istatistikler
  const areaStats = areas.map((area) => {
    const duties = plan.assignments.filter((a) => a.areaId === area.id);
    return {
      area,
      dutyCount: duties.length,
      assignedCount: duties.filter((d) => d.teacherId).length,
    };
  });

  // ------------------------------------------------------------------
  // HAFTALIK ADALET ANALİZİ
  // "Her öğretmen her hafta en az 1 nöbet" kuralının hafta hafta karşılanıp
  // karşılanmadığını gösterir; karşılanamıyorsa NEDENİNİ (yuva < kadro) yazar.
  // ------------------------------------------------------------------
  const reportBlocks = ['İlkokul', 'Okul Öncesi', 'Özel Eğitim'] as const;

  const weeklyFairness = (() => {
    const weekKeysInPlan = Array.from(new Set(plan.assignments.map((a) => weekKey(a.date)))).sort();
    const staff = teachers.filter((t) => t.active && t.role !== 'Müdür Yardımcısı');
    const staffByBlock: Record<string, Teacher[]> = {};
    reportBlocks.forEach((b) => {
      staffByBlock[b] = staff.filter((t) => teacherBlock(t) === b);
    });

    const teacherWeekCount: Record<string, Record<string, number>> = {};
    const slotByWeekBlock: Record<string, Record<string, number>> = {};
    plan.assignments.forEach((a) => {
      if (!a.teacherId) return;
      const wk = weekKey(a.date);
      const t = teachers.find((x) => x.id === a.teacherId);
      if (!t) return;
      const b = teacherBlock(t);
      slotByWeekBlock[wk] = slotByWeekBlock[wk] || {};
      slotByWeekBlock[wk][b] = (slotByWeekBlock[wk][b] || 0) + 1;
      teacherWeekCount[a.teacherId] = teacherWeekCount[a.teacherId] || {};
      teacherWeekCount[a.teacherId][wk] = (teacherWeekCount[a.teacherId][wk] || 0) + 1;
    });

    return weekKeysInPlan.map((wk) => {
      const dayCount = new Set(
        plan.assignments.filter((a) => weekKey(a.date) === wk).map((a) => a.date)
      ).size;
      const blocks = reportBlocks.map((b) => {
        const list = staffByBlock[b];
        const slots = slotByWeekBlock[wk]?.[b] || 0;
        const missing = list.filter((t) => (teacherWeekCount[t.id]?.[wk] || 0) === 0);
        return {
          block: b,
          staff: list.length,
          slots,
          // Yuva kadrodan azsa birileri ZORUNLU olarak nöbetsiz kalır (aritmetik).
          impossible: slots < list.length,
          missing: missing.map((t) => t.name),
        };
      });
      return { week: wk, dayCount, blocks };
    });
  })();

  // Kümesel adalet: birim bazında dönem toplamı ve fark
  const cumulativeByBlock = reportBlocks
    .map((b) => {
      const list = sortTeachersForReport(
        teachers.filter((t) => t.active && t.role !== 'Müdür Yardımcısı' && teacherBlock(t) === b)
      ).map((t) => ({
        name: t.name,
        sube: t.sinifSube || '',
        branch: t.branch,
        n: plan.assignments.filter((a) => a.teacherId === t.id).length,
      }));
      const values = list.map((x) => x.n);
      return {
        block: b,
        list,
        min: values.length ? Math.min(...values) : 0,
        max: values.length ? Math.max(...values) : 0,
      };
    })
    .filter((x) => x.list.length > 0);

  // --- MEB Ek Ders Puantaj Hesaplama ---
  interface PuantajRow {
    teacher: Teacher;
    weeklyDuties: Record<string, number>;
    dutyWeeks: number;
    totalDuties: number;
    pastDuties: number;
    semesterTotal: number;
    ekDersHours: number;
  }

  // Sıra: İlkokul (sınıf/şube, branş en altta) → Okul Öncesi → Özel Eğitim → İdare
  const puantajRows: PuantajRow[] = sortTeachersForReport(teachers.filter((t) => t.active)).map(
    (t) => {
      // Sadece seçili ay içindeki nöbetler puantaja girer:
      // Hem aktif plandaki, hem de diğer onaylanmış planlardaki o aya ait görev yapılan nöbetler birleştirilir!
      const currentMonthDuties = plan.assignments.filter(
        (a) => a.teacherId === t.id && a.date.slice(0, 7) === effectiveMonth
      );
      // Diğer onaylı planlardan aynı ay içindeki görev yapılan günler (tarihe göre tekil)
      const otherMonthDates = new Set<string>();
      const otherMonthDuties: DutyAssignment[] = [];
      (savedPlans || [])
        .filter((p) => p.id !== plan.id && p.status === 'published')
        .forEach((p) => {
          p.assignments.forEach((a) => {
            if (
              a.teacherId === t.id &&
              a.date.slice(0, 7) === effectiveMonth &&
              a.date < plan.startDate &&
              !currentMonthDuties.some((cmd) => cmd.date === a.date) &&
              !otherMonthDates.has(a.date)
            ) {
              otherMonthDates.add(a.date);
              otherMonthDuties.push(a);
            }
          });
        });
      const duties = [...currentMonthDuties, ...otherMonthDuties];
      const weeklyDuties: Record<string, number> = {};
      duties.forEach((d) => {
        const wk = weekKey(d.date);
        weeklyDuties[wk] = (weeklyDuties[wk] || 0) + 1;
      });
      const dutyWeeks = Object.keys(weeklyDuties).length;

      // Geçmiş aylardaki onaylı nöbetler (seçili aydan önceki onaylı aylar - tarihe göre tekil)
      const pastMonthsDates = new Set<string>();
      (savedPlans || [])
        .filter((p) => p.id !== plan.id && p.status === 'published')
        .forEach((p) => {
          p.assignments.forEach((a) => {
            if ((a.teacherId === t.id || (a.teacherName && a.teacherName.trim() === t.name.trim())) && a.date.slice(0, 7) < effectiveMonth) {
              pastMonthsDates.add(a.date);
            }
          });
        });
      const pastDuties = pastMonthsDates.size;
      const semesterTotal = duties.length + pastDuties;

      return {
        teacher: t,
        weeklyDuties,
        dutyWeeks,
        totalDuties: duties.length,
        pastDuties,
        semesterTotal,
        ekDersHours: dutyWeeks * puantajHours,
      };
    }
  );

  const isExempt = (t: Teacher) => !!t.exemptions?.some((e) => e.active);

  // Ücrete esas satırlar: nöbeti olan ve (yönetici hariç tutuluyorsa) öğretmen olanlar
  const paidRows = puantajRows.filter(
    (r) => r.totalDuties > 0 && (includeManagers || r.teacher.role !== 'Müdür Yardımcısı')
  );
  // Ücret dışı bırakılan/boş satırlar: muafiyetliler, nöbeti olmayanlar, hariç tutulan yöneticiler
  const unpaidRows = puantajRows.filter((r) => !paidRows.includes(r));

  const totalEkDers = paidRows.reduce((s, r) => s + r.ekDersHours, 0);
  const totalDutyTeachers = paidRows.length;
  const totalDutyDaysInMonth = paidRows.reduce((s, r) => s + r.totalDuties, 0);

  const unpaidReason = (r: PuantajRow) => {
    if (r.teacher.role === 'Müdür Yardımcısı' && !includeManagers) return 'İdari görev (ücret dışı) *';
    if (isExempt(r.teacher)) return 'Muafiyetli';
    return 'Bu ay nöbeti yok';
  };

  // Puantajı Excel'e aktar (KBS uyumlu resmi başlık + imza bloğu)
  const handleExportPuantaj = async () => {
    const header = [
      'Sıra No',
      'TC Kimlik No',
      'Ad Soyad',
      'Branş',
      'Rol',
      'Bu Ay Nöbet Günü',
      'Geçmiş Aylar Nöbet',
      'Dönem Toplam Nöbet',
      'Nöbetli Hafta',
      'Hafta Başı Ek Ders (Saat)',
      'Toplam Ek Ders (Saat)',
      'Öğretmen İmza',
    ];
    const body = paidRows.map((r, idx) => [
      idx + 1,
      r.teacher.nationalId || '',
      r.teacher.name,
      r.teacher.branch,
      r.teacher.role,
      r.totalDuties,
      r.pastDuties,
      r.semesterTotal,
      r.dutyWeeks,
      puantajHours,
      r.ekDersHours,
      '',
    ]);
    const unpaidBody = unpaidRows.map((r, idx) => [
      idx + 1,
      r.teacher.nationalId || '',
      r.teacher.name,
      r.teacher.branch,
      r.teacher.role,
      r.totalDuties,
      r.pastDuties,
      r.semesterTotal,
      r.dutyWeeks,
      '',
      '',
      unpaidReason(r),
    ]);

    const kbsData = [
      [`T.C. ${formatDistrictLine(school.ilce)}`],
      [`${school.okulAdi}`],
      [`Kurum Kodu: ${school.kurumKodu || '-'}`],
      [`${ayAdi.toUpperCase()} AYI NÖBET EK DERS PUANTAJ ÇİZELGESİ`],
      [`${plan.title} (${formatDateTR(plan.startDate)} - ${formatDateTR(plan.endDate)})`],
      [],
      header,
      ...body,
      [],
      ['ÜCRET DIŞI / MUAFİYETLİ KADRO'],
      ['Sıra No', 'TC Kimlik No', 'Ad Soyad', 'Branş', 'Rol', 'Toplam Nöbet Günü', 'Nöbetli Hafta', '', '', 'Durum / Açıklama'],
      ...unpaidBody,
      [],
      [`TOPLAM: ${totalDutyTeachers} öğretmen, ${totalEkDers} saat ek ders`],
      ['* Yönetici nöbetinin ücretlendirilmesi ilgili mevzuat ve il uygulamasına göre teyit edilmelidir.'],
      [],
      [`Hazırlayan: ${school.mudurYrdAdi} (${school.mudurYrdUnvan})`],
      [`Onaylayan: ${school.mudurAdi} (${school.mudurUnvan})`],
    ];

    // --- Haftalık Döküm (KBS tarzı: hafta × öğretmen nöbet günleri) ---
    const monthWeekKeys = Array.from(
      new Set(
        plan.assignments
          .filter((a) => a.date.slice(0, 7) === effectiveMonth)
          .map((a) => weekKey(a.date))
      )
    ).sort();
    const weekRangeOf = (wk: string) => {
      const dates = plan.assignments
        .filter((a) => weekKey(a.date) === wk)
        .map((a) => a.date)
        .sort();
      return dates.length > 0
        ? `${formatDateTR(dates[0])} - ${formatDateTR(dates[dates.length - 1])}`
        : '';
    };
    const weeklyHeader = ['Hafta', 'Tarih Aralığı', ...paidRows.map((r) => r.teacher.name)];
    const weeklyBody = monthWeekKeys.map((wk, idx) => [
      `${idx + 1}. Hafta`,
      weekRangeOf(wk),
      ...paidRows.map((r) => r.weeklyDuties[wk] || ''),
    ]);

    const weeklyData = [
      [`${school.okulAdi} — ${ayAdi.toUpperCase()} NÖBET HAFTALIK DÖKÜM`],
      [`Hafta başı ek ders: ${puantajHours} saat • Nöbet tutulan her hafta ücrete esas alınır`],
      [],
      weeklyHeader,
      ...weeklyBody,
    ];

    await downloadExcel(
      [
        {
          name: 'Ek Ders Puantajı',
          data: kbsData,
          cols: header.map(() => ({ wch: 22 })),
        },
        {
          name: 'Haftalık Döküm',
          data: weeklyData,
          cols: weeklyHeader.map(() => ({ wch: 20 })),
        },
      ],
      `${school.okulAdi.replace(/\s+/g, '_')}_Nobet_EkDers_Puantaj_${effectiveMonth}.xlsx`
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            <BarChart3 className="w-7 h-7 text-indigo-600" />
            <span>Nöbet Raporları ve Ek Ders Puantajı</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {plan.title} • {formatDateTR(plan.startDate)} — {formatDateTR(plan.endDate)}
          </p>
        </div>

        {/* Rapor Türü ve Dönem Seçicileri */}
        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {availablePlans.length > 1 && (
            <div className="flex items-center gap-2 bg-indigo-50/90 border border-indigo-200 rounded-xl px-3 py-1.5 shadow-xs">
              <Calendar className="w-4 h-4 text-indigo-600 shrink-0" />
              <span className="text-xs font-bold text-indigo-900 shrink-0">Raporlanan Çizelge:</span>
              <select
                value={plan.id}
                onChange={(e) => {
                  setSelectedPlanId(e.target.value);
                  setSelectedMonth('');
                }}
                className="text-xs font-bold text-indigo-950 bg-white border border-indigo-200 rounded-lg px-2.5 py-1 outline-none cursor-pointer hover:border-indigo-400"
              >
                {availablePlans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id === activeCalculatedPlan?.id ? '🌟 ' : '📁 '}
                    {p.title} ({p.status === 'published' ? 'Onaylı' : 'Aktif Hesaplanan'})
                  </option>
                ))}
              </select>
              {plan.id !== activeCalculatedPlan?.id && activeCalculatedPlan && (
                <button
                  onClick={() => {
                    setSelectedPlanId(activeCalculatedPlan.id);
                    setSelectedMonth('');
                  }}
                  className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline ml-1"
                  title="En son hesaplanan aktif aya ait raporlara geri dön"
                >
                  Aktif Aya Dön
                </button>
              )}
            </div>
          )}

          <div className="flex items-center gap-1 border border-slate-200 rounded-xl p-1 bg-slate-50">
            <button
              onClick={() => setReportMode('adalet')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                reportMode === 'adalet'
                  ? 'bg-white text-indigo-600 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Scale className="w-3.5 h-3.5" />
              Adalet Raporu
            </button>
            <button
              onClick={() => setReportMode('puantaj')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                reportMode === 'puantaj'
                  ? 'bg-white text-indigo-600 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Landmark className="w-3.5 h-3.5" />
              Ek Ders Puantajı
            </button>
            <button
              onClick={() => setIsDoubleDutyAuditOpen(true)}
              className="px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-emerald-100 shadow-xs"
              title="Çift nöbet sıralama, FIFO kuyruk kanıtı ve kural sağlaması"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Çift Nöbet Sağlama Raporu
            </button>
          </div>
          <Button
            variant="outline"
            size="sm"
            icon={<Printer className="w-4 h-4" />}
            onClick={() => window.print()}
            className="no-print"
          >
            Yazdır
          </Button>
        </div>
      </div>

      {/* Nöbetçi Müdür Yardımcısı (İdari Sorumlu) Banner */}
      <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-lg">
            👔
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 block">
              Sorumlu Nöbetçi Müdür Yardımcısı
            </span>
            <span className="text-sm font-extrabold text-indigo-950 block">
              {getDutyVicePrincipalName(plan.startDate, teachers, plan.assignments, school?.mudurYrdAdi)}
            </span>
          </div>
        </div>
        <Badge variant="brand" size="sm">
          Nöbet İdare & Denetim Başı
        </Badge>
      </div>

      {reportMode === 'adalet' ? (
        <>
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
                  <Badge
                    variant={
                      plan.fairnessScore.overallScore >= 85
                        ? 'success'
                        : plan.fairnessScore.overallScore >= 65
                        ? 'warning'
                        : 'danger'
                    }
                    size="md"
                  >
                    {plan.fairnessScore.overallScore >= 85
                      ? 'Yüksek Adalet Standardı'
                      : plan.fairnessScore.overallScore >= 65
                      ? 'İyileştirilebilir Denge'
                      : 'Müdahale Gerekli'}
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
                    <span className="text-[11px] font-bold text-slate-400 uppercase">Çift Nöbet Sıra Dengesi</span>
                    <p className="text-xl font-black text-slate-900 mt-1">
                      %{plan.fairnessScore.doubleDutyFairnessScore || 100}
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

          {/* Haftalık Adalet Analizi: "her öğretmen her hafta en az 1 nöbet" denetimi */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Haftalık Adalet Analizi</span>
                </CardTitle>
                <p className="text-xs text-slate-500 mt-0.5">
                  “Her öğretmen her hafta en az 1 nöbet” kuralının hafta hafta denetimi
                </p>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                    <tr>
                      <th className="p-2.5">Hafta</th>
                      <th className="p-2.5 text-center">İş Günü</th>
                      {reportBlocks.map((b) => (
                        <th key={b} className="p-2.5">
                          {b}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {weeklyFairness.map((w) => (
                      <tr key={w.week} className="hover:bg-slate-50/60">
                        <td className="p-2.5 font-bold text-slate-800 tabular">{w.week}</td>
                        <td className="p-2.5 text-center text-slate-500">{w.dayCount}</td>
                        {w.blocks.map((b) => (
                          <td key={b.block} className="p-2.5">
                            {b.staff === 0 ? (
                              <span className="text-slate-300">—</span>
                            ) : b.impossible ? (
                              <span className="text-amber-700 font-semibold">
                                ⚠️ {b.slots} yuva / {b.staff} kişi
                              </span>
                            ) : (
                              <span className="text-emerald-700 font-semibold">✅ Herkes ≥ 1</span>
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {weeklyFairness.some((w) => w.blocks.some((b) => b.impossible)) && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 space-y-1.5">
                  <p className="font-bold">Kısa haftalarda zorunlu nöbetsizlik (aritmetik)</p>
                  {weeklyFairness
                    .filter((w) => w.blocks.some((b) => b.impossible))
                    .map((w) => (
                      <p key={w.week}>
                        • <b>{w.week}</b> ({w.dayCount} iş günü):{' '}
                        {w.blocks
                          .filter((b) => b.impossible)
                          .map((b) => `${b.block} ${b.slots} yuva / ${b.staff} kişi → ${b.missing.join(', ')}`)
                          .join(' | ')}
                      </p>
                    ))}
                  <p className="text-amber-800">
                    Yuva sayısı kadrodan az olduğu için bu hafta herkes nöbet alamaz. Eksik kalan
                    öğretmenler sonraki haftalarda öncelikli atanır ve dönem toplamı dengelenir.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {cumulativeByBlock.map((c) => (
                  <div key={c.block} className="p-3 rounded-xl border border-slate-200 bg-slate-50/40">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-slate-800">{c.block}</span>
                      <Badge variant={c.max - c.min <= 1 ? 'success' : 'warning'} size="sm">
                        fark {c.max - c.min}
                      </Badge>
                    </div>
                    <p className="text-[10px] text-slate-500">
                      Dönem toplamı: {c.min}–{c.max} nöbet
                    </p>
                    <ul className="mt-2 space-y-1 max-h-52 overflow-y-auto pr-1">
                      {c.list.map((x) => (
                        <li key={x.name} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate text-slate-600">
                            {x.sube ? `${x.sube} • ` : ''}
                            {x.name}
                          </span>
                          <span className="font-bold text-slate-900 tabular">{x.n}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Görsel Dağılım: Alan ve Öğretmen Yükü */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 no-print-break">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-emerald-600" />
                  <span>Alan Bazlı Nöbet Dağılımı</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <DonutChart
                  data={areaStats.map((a) => ({ label: a.area.name, value: a.assignedCount }))}
                  centerValue={String(areaStats.reduce((s, a) => s + a.assignedCount, 0))}
                  centerLabel="Nöbet"
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-indigo-600" />
                  <span>Öğretmen Bazlı Yük Dağılımı</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <BarChart
                  data={(() => {
                    const rows = teacherStats.filter((s) => s.teacher.role !== 'Müdür Yardımcısı');
                    const peak = Math.max(1, ...rows.map((s) => s.dutyCount));
                    return rows.map((s) => ({
                      label: s.teacher.name,
                      sublabel: s.teacher.sinifSube || s.teacher.branch,
                      value: s.dutyCount,
                      highlight: s.dutyCount === peak && peak > 1,
                    }));
                  })()}
                  valueSuffix="nöbet"
                />
              </CardContent>
            </Card>
          </div>

          {/* Öğretmen Karşılaştırma Tablosu */}
          <Card>
            <CardHeader>
              <CardTitle>Öğretmen Bazlı Görev Dağılımı</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                    <tr>
                      <th className="p-3">No</th>
                      <th className="p-3">Öğretmen Adı</th>
                      <th className="p-3">Rol</th>
                      <th className="p-3">Branş</th>
                      <th className="p-3">Sınıf / Şube</th>
                      <th className="p-3 text-center font-bold text-slate-700">Bu Planda Nöbet</th>
                      <th className="p-3 text-center text-slate-500">Geçmiş Nöbetler</th>
                      <th className="p-3 text-center bg-indigo-50/70 text-indigo-950 font-black">DÖNEM TOPLAMI</th>
                      <th className="p-3 text-center">Cuma Nöbeti</th>
                      <th className="p-3">En Çok Görev Aldığı Alan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                    {teacherStats.map((st, idx) => {
                      const topArea = Object.entries(st.areaCounts).sort((a, b) => b[1] - a[1])[0];
                      const isVp = st.teacher.role === 'Müdür Yardımcısı';
                      return (
                        <tr key={st.teacher.id} className={`hover:bg-slate-50 transition-colors ${isVp ? 'bg-indigo-50/40 font-semibold' : ''}`}>
                          <td className="p-3 text-slate-400 font-bold">{idx + 1}</td>
                          <td className="p-3 font-bold text-slate-900 flex items-center gap-1.5">
                            {isVp && <span>👔</span>}
                            <span>{st.teacher.name}</span>
                          </td>
                          <td className="p-3">
                            <Badge variant={isVp ? 'brand' : 'neutral'} size="sm">
                              {st.teacher.role}
                            </Badge>
                          </td>
                          <td className="p-3 text-slate-500">{st.teacher.branch}</td>
                          <td className="p-3 font-medium text-slate-700">{st.teacher.sinifSube || '-'}</td>
                          <td className="p-3 text-center font-bold text-slate-800">
                            {st.dutyCount}
                          </td>
                          <td className="p-3 text-center text-slate-500">
                            {st.pastDutyCount > 0 ? st.pastDutyCount : '-'}
                          </td>
                          <td className="p-3 text-center font-black text-indigo-700 bg-indigo-50/40">
                            {st.cumulativeTotal}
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
        </>
      ) : (
        <>
          {/* MEB Ek Ders Puantajı */}
          <Card>
            <CardHeader>
              <div className="flex items-start justify-between w-full gap-4 flex-wrap">
                <div>
                  <CardTitle>{ayAdi} Ayı Nöbet Ek Ders Puantaj Çizelgesi</CardTitle>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Nöbet tutulan her hafta için ek ders ücreti hesabı (MEB yöntemine uygun)
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {spansMultipleMonths && (
                    <div className="flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5">
                      <span className="text-[11px] font-bold text-amber-700">Puantaj Dönemi:</span>
                      <select
                        value={effectiveMonth}
                        onChange={(e) => setSelectedMonth(e.target.value)}
                        className="text-xs font-bold text-amber-800 bg-white border border-amber-200 rounded-lg px-2 py-1 outline-none"
                      >
                        {monthKeys.map((mk) => (
                          <option key={mk} value={mk}>
                            {monthLabelOf(mk)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Saat Seçimi */}
                  <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
                    <span className="text-[11px] font-bold text-slate-500">Nöbetli hafta başı ek ders:</span>
                    <select
                      value={puantajHours}
                      onChange={(e) => setPuantajHours(parseInt(e.target.value))}
                      className="text-xs font-bold text-indigo-700 bg-white border border-slate-200 rounded-lg px-2 py-1 outline-none"
                    >
                      {[1, 2, 3, 4, 5].map((h) => (
                        <option key={h} value={h}>
                          {h} saat
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeManagers}
                      onChange={(e) => setIncludeManagers(e.target.checked)}
                      className="w-3.5 h-3.5 text-indigo-600 rounded"
                    />
                    <span className="text-[11px] font-bold text-slate-600">Müdür yardımcılarını puantaja dahil et</span>
                  </label>

                  <Button
                    onClick={handleExportPuantaj}
                    variant="primary"
                    size="sm"
                    icon={<FileSpreadsheet className="w-4 h-4" />}
                  >
                    Excel İndir (.xlsx)
                  </Button>
                </div>
              </div>
            </CardHeader>

            <CardContent>
              {spansMultipleMonths && (
                <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-relaxed">
                  ⚠️ <b>Dikkat:</b> Bu plan birden fazla ayı kapsıyor ({monthKeys.map((mk) => monthLabelOf(mk)).join(', ')}).
                  Puantaj <b>seçili dönem ({ayAdi})</b> için hesaplanır; diğer ay için yukarıdan dönem seçerek ayrı puantaj alınız.
                </div>
              )}

              {/* Özet KPI */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="text-[11px] font-bold text-slate-400 uppercase">Nöbetli Öğretmen</span>
                  <p className="text-lg font-black text-slate-900 mt-0.5">{totalDutyTeachers} kişi</p>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="text-[11px] font-bold text-slate-400 uppercase">Toplam Nöbet Günü</span>
                  <p className="text-lg font-black text-slate-900 mt-0.5">{totalDutyDaysInMonth} gün</p>
                </div>
                <div className="p-3 bg-indigo-50 rounded-xl border border-indigo-100">
                  <span className="text-[11px] font-bold text-indigo-400 uppercase">Hafta Başı Ek Ders</span>
                  <p className="text-lg font-black text-indigo-700 mt-0.5">{puantajHours} saat</p>
                </div>
                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-100">
                  <span className="text-[11px] font-bold text-emerald-500 uppercase">Toplam Ek Ders</span>
                  <p className="text-lg font-black text-emerald-700 mt-0.5">{totalEkDers} saat</p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                    <tr>
                      <th className="p-3">No</th>
                      <th className="p-3">TC Kimlik No</th>
                      <th className="p-3">Ad Soyad</th>
                      <th className="p-3">Rol</th>
                      <th className="p-3">Branş</th>
                      <th className="p-3">Sınıf / Şube</th>
                      <th className="p-3 text-center">Bu Ay Nöbet</th>
                      <th className="p-3 text-center">Geçmiş Aylar</th>
                      <th className="p-3 text-center bg-indigo-50/70 text-indigo-950 font-black">Dönem Toplamı</th>
                      <th className="p-3 text-center">Nöbetli Hafta</th>
                      <th className="p-3 text-center">Hafta Başı (Saat)</th>
                      <th className="p-3 text-center">Toplam Ek Ders (Saat)</th>
                      <th className="p-3">Öğretmen İmza</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                    {paidRows.map((r, idx) => {
                      const isVp = r.teacher.role === 'Müdür Yardımcısı';
                      return (
                        <tr key={r.teacher.id} className={`hover:bg-slate-50 transition-colors ${isVp ? 'bg-indigo-50/40 font-semibold' : ''}`}>
                          <td className="p-3 text-slate-400 font-bold">{idx + 1}</td>
                          <td className="p-3 font-bold text-slate-900 flex items-center gap-1.5">
                            {isVp && <span>👔</span>}
                            <span>{r.teacher.name}</span>
                          </td>
                          <td className="p-3">
                            <Badge variant={isVp ? 'brand' : 'neutral'} size="sm">
                              {r.teacher.role}
                            </Badge>
                          </td>
                          <td className="p-3 font-mono text-slate-600">{r.teacher.nationalId || '-'}</td>
                          <td className="p-3 text-slate-500">{r.teacher.branch}</td>
                          <td className="p-3 font-medium text-slate-700">{r.teacher.sinifSube || '-'}</td>
                          <td className="p-3 text-center font-bold text-slate-800">{r.totalDuties}</td>
                          <td className="p-3 text-center text-slate-500">{r.pastDuties > 0 ? r.pastDuties : '-'}</td>
                          <td className="p-3 text-center font-black text-indigo-700 bg-indigo-50/40">{r.semesterTotal}</td>
                          <td className="p-3 text-center font-black text-slate-900">{r.dutyWeeks}</td>
                          <td className="p-3 text-center text-slate-500">{puantajHours}</td>
                          <td className="p-3 text-center font-black text-emerald-700">{r.ekDersHours}</td>
                          <td className="p-3" />
                        </tr>
                      );
                    })}
                    {paidRows.length === 0 && (
                      <tr>
                        <td colSpan={13} className="p-6 text-center text-slate-400 italic">
                          Bu dönem için ücrete esas nöbeti olan öğretmen bulunmuyor.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Ücret Dışı / Muafiyetli Kadro */}
              {unpaidRows.length > 0 && (
                <div className="mt-6">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Ücret Dışı / Muafiyetli Kadro ({unpaidRows.length})
                  </h4>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                        <tr>
                          <th className="p-2.5">No</th>
                          <th className="p-2.5">Ad Soyad</th>
                          <th className="p-2.5">Rol</th>
                          <th className="p-2.5">Branş</th>
                          <th className="p-2.5 text-center">Nöbetli Hafta</th>
                          <th className="p-2.5 text-center">Toplam Nöbet Günü</th>
                          <th className="p-2.5">Durum / Açıklama</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium text-slate-500">
                        {unpaidRows.map((r, idx) => (
                          <tr key={r.teacher.id}>
                            <td className="p-2.5 text-slate-400 font-bold">{idx + 1}</td>
                            <td className="p-2.5 font-semibold text-slate-700">{r.teacher.name}</td>
                            <td className="p-2.5">{r.teacher.role}</td>
                            <td className="p-2.5">{r.teacher.branch}</td>
                            <td className="p-2.5 text-center">{r.dutyWeeks}</td>
                            <td className="p-2.5 text-center">{r.totalDuties}</td>
                            <td className="p-2.5 italic">{unpaidReason(r)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-2 leading-relaxed">
                    * Müdür yardımcısı nöbetinin ek ders olarak ödenip ödenmeyeceği il/ilçe uygulamasına göre değişir;
                    yukarıdaki anahtarla puantaja dahil edebilirsiniz. Muafiyetli personelin (süt izni, sağlık vb.) kısmi
                    muafiyetleri puantajda ayrıca değerlendirilmelidir.
                  </p>
                </div>
              )}

              <p className="text-[11px] text-slate-400 mt-4 leading-relaxed">
                📌 <b>Hesaplama yöntemi:</b> Bir haftada en az 1 nöbet tutan öğretmene, tuttuğu her hafta için{' '}
                <b>{puantajHours} saat</b> ek ders ücreti hesaplanır. Resmî puantaj onayı öncesinde değerleri il/ilçe
                millî eğitim müdürlüğünüzün güncel mevzuatı ile teyit ediniz.
              </p>
            </CardContent>
          </Card>
        </>
      )}
      <DoubleDutyAuditModal
        isOpen={isDoubleDutyAuditOpen}
        onClose={() => setIsDoubleDutyAuditOpen(false)}
        plan={plan}
        savedPlans={savedPlans}
        teachers={teachers}
        areas={areas}
      />
    </div>
  );
};
