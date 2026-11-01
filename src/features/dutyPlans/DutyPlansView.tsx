import React, { useState, useMemo } from 'react';
import {
  CalendarDays,
  Sparkles,
  Lock,
  Unlock,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  ChevronLeft,
  ChevronRight,
  Filter,
  Eye,
  Edit2,
  Send,
  Printer,
  Calendar,
  Layers,
  User,
  Users,
  Mail,
  Link,
  RefreshCw,
  Eraser,
  RotateCcw,
  ShieldAlert,
  Repeat,
  MessageSquare,
} from 'lucide-react';
import { AssignmentOptimizer, computePlanSignature } from '../../engine/scheduling/AssignmentOptimizer';
import { repairPlanRotations } from '../../engine/scheduling/RotationRepair';
import { SwapRequestsCard } from './SwapRequestsCard';
import { WhatsAppDeskModal } from './WhatsAppDeskModal';
import type { SwapRequest } from '../../lib/swapRequests';
import {
  DutyPlan,
  DutyAssignment,
  Teacher,
  DutyArea,
  HardConstraints,
  SchoolProfile,
  CalendarEvent,
  SchoolTimetable,
} from '../../types';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { EmptyState } from '../../components/ui/EmptyState';
import {
  formatDateTR,
  formatDateTimeTR,
  getDayNameTR,
  getDutyVicePrincipalName,
  getWeekNumber,
  groupDatesByWeek,
  getWeeklyTeacherDutyCounts,
  copyShareableLink,
  copyShareMessage,
  buildShareMessage,
  getShareUrl,
    generatePermanentShareId,
  getShortShareUrl,
  shareTitleForPlan,
  planTitleForMonth,
  sortTeachersForReport,
} from '../../lib/utils';
import { publishSharedPlan } from '../../services/shareService';
import { ConflictDetector } from '../../engine/scheduling/ConflictDetector';
import { ViolationEngine, ViolationCategory } from '../../engine/scheduling/ViolationEngine';
import { ViolationReportModal } from './ViolationReportModal';
import { hasFullWeekExemption } from '../../lib/exemption';
import { downloadExcel } from '../../lib/excelExport';

interface DutyPlansViewProps {
  school: SchoolProfile;
  plan: DutyPlan | null;
  teachers: Teacher[];
  areas: DutyArea[];
  calendar?: CalendarEvent[];
  savedPlans?: DutyPlan[];
  hardRules: HardConstraints;
  timetable?: SchoolTimetable;
  onUpdateTeacher?: (teacher: Teacher) => void;
  onOpenScheduler: () => void;
  onOpenStaffChangeScheduler?: () => void;
  onUpdatePlan: (plan: DutyPlan) => void;
  onSelectPlanFromArchive?: (planId: string) => void;
  /** Arşivden bir ayı açıp çıktı merkezine (yazdır / PDF) yönlendirir */
  onOpenExportForPlan?: (planId: string) => void;
  /**
   * İdare onaylı takası çizelgeye işler (algoritma ÇALIŞMAZ; iki hücre yer değiştirir
   * ve kilitlenir) + denetim kaydı yazar.
   */
  onApplySwap?: (req: SwapRequest, updatedPlan: DutyPlan) => void;
  onArchivePlan?: (planId: string) => void;
  onDeletePlan?: (planId: string) => void;
  onClearAllPlans?: () => void;
  onNavigateToExport: () => void;
  onNavigateToApprovedPlans?: () => void;
}

export type ViewTab = 'week' | 'day' | 'month' | 'area' | 'teacher';

/** Gün kısaltmaları (çift nöbet rozetinde gün çiftini göstermek için) */
const DAYS_TR_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

export const DutyPlansView: React.FC<DutyPlansViewProps> = ({
  school,
  plan,
  teachers,
  areas,
  calendar = [],
  savedPlans = [],
  hardRules,
  timetable,
  onUpdateTeacher,
  onOpenScheduler,
  onOpenStaffChangeScheduler,
  onUpdatePlan,
  onSelectPlanFromArchive,
  onOpenExportForPlan,
  onApplySwap,
  onArchivePlan,
  onDeletePlan,
  onClearAllPlans,
  onNavigateToExport,
  onNavigateToApprovedPlans,
}) => {
  const [activeViewTab, setActiveViewTab] = useState<ViewTab>('week');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [explanationAssignment, setExplanationAssignment] = useState<DutyAssignment | null>(null);
  const [isArchiveModalOpen, setIsArchiveModalOpen] = useState(false);
  const [isViolationModalOpen, setIsViolationModalOpen] = useState(false);
  const [isDoubleDutyModalOpen, setIsDoubleDutyModalOpen] = useState(false);
  const [isWhatsAppDeskOpen, setIsWhatsAppDeskOpen] = useState(false);
  const [isApprovalModalOpen, setIsApprovalModalOpen] = useState(false);
  const [isApprovedCheck, setIsApprovedCheck] = useState(false);
  /** Paylaşım bağlantısı hazırlanırken (çizelge sunucuya yüklenirken) düğme kilitlenir. */
  const [isSharePublishing, setIsSharePublishing] = useState(false);

  // Düzenleme Modalı State'i
  const [editingAssignment, setEditingAssignment] = useState<DutyAssignment | null>(null);
  const [selectedTeacherForEdit, setSelectedTeacherForEdit] = useState<string>('');

  // Alternatif Çizelge Üretimi Transient State
  const [draftSignatures, setDraftSignatures] = useState<string[]>([]);
  const [isGeneratingAlternative, setIsGeneratingAlternative] = useState(false);

  const handleRegenerateAlternative = () => {
    if (!plan) return;
    if (plan.status === 'published' && isTableLocked) {
      alert(
        '⚠️ Bu çizelge resmî olarak ONAYLANMIŞ ve KİLİTLENMİŞTİR.\n\n' +
        'Onaylı çizelge üzerinde doğrudan alternatif üretilemez. Değişiklik yapmak için önce "Tablo Kilidini Aç" veya "Yayından Kaldır" butonunu kullanınız.'
      );
      return;
    }
    setIsGeneratingAlternative(true);
    setTimeout(() => {
      try {
        const currentSig = plan.signature || computePlanSignature(plan);
        const existingSignatures = draftSignatures.includes(currentSig)
          ? draftSignatures
          : [...draftSignatures, currentSig];

        const earlierPlans = (savedPlans || []).filter((p) => p.id !== plan.id && p.status === 'published');
        const syncedTeachers = teachers.map((t) => {
          const earlierDates = new Set<string>();
          earlierPlans.forEach((p) => {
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
          const pastWeeks = new Map<string, number>();
          earlierDates.forEach((date) => {
            const d = new Date(date + 'T00:00:00');
            const dStr = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().split('T')[0];
            // Get week number helper
            const d2 = new Date(date + 'T00:00:00');
            d2.setUTCDate(d2.getUTCDate() + 4 - (d2.getUTCDay() || 7));
            const yearStart = new Date(Date.UTC(d2.getUTCFullYear(), 0, 1));
            const weekNo = Math.ceil(((d2.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
            const wk = `${d2.getUTCFullYear()}-${weekNo}`;
            pastWeeks.set(wk, (pastWeeks.get(wk) || 0) + 1);
          });
          let pastDouble = 0;
          pastWeeks.forEach(count => { if (count >= 2) pastDouble++; });
          const pastCount = earlierDates.size;
          const finalPastDouble = pastDouble;
          return {
            ...t,
            totalPastDuties: pastCount,
            totalPastDoubleDuties: finalPastDouble,
          };
        });

        const alternativePlan = AssignmentOptimizer.generateAlternativePlan(
          {
            title: plan.title,
            startDate: plan.startDate,
            endDate: plan.endDate,
            includeWeekends: plan.includeWeekends,
            selectedAreaIds: areas.map((a) => a.id),
            savedPlans: earlierPlans,
            preserveLockedAssignments: (plan.assignments || []).filter((a) => a.isLocked),
          },
          syncedTeachers,
          areas,
          calendar,
          { hard: hardRules, soft: { balanceTotalDutiesWeight: 9, balanceDifficultyWeight: 8, balanceAreaRotationWeight: 7, balanceDayDistributionWeight: 7, balanceFridayFairnessWeight: 8, balanceMondayFairnessWeight: 6, prioritizeLongestRest: true } },
          existingSignatures
        );

        alternativePlan.academicYear = plan.academicYear;
        alternativePlan.semester = plan.semester;
        alternativePlan.status = 'draft';

        const newSig = alternativePlan.signature || computePlanSignature(alternativePlan);
        setDraftSignatures([...existingSignatures, newSig]);

        onUpdatePlan(alternativePlan);
        setIsGeneratingAlternative(false);
      } catch (err) {
        setIsGeneratingAlternative(false);
        alert('Alternatif çizelge üretilirken bir sorun oluştu.');
      }
    }, 400);
  };

  // Sürükle-Bırak State'i
  const [dragFromId, setDragFromId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  // ÖNEMLİ: Hook'lar koşullu return'den ÖNCE çağrılmalıdır (React hooks kuralı).
  const [selectedWeekIdx, setSelectedWeekIdx] = useState<number>(0);

  // Plan yoksa veya çizelge boşsa kural/ihlal paneli GÖSTERİLMEZ:
  // kullanıcı hesaplama yapmadan hiçbir uyarı üretilmez.
  if (!plan || plan.assignments.length === 0) {
    return (
      <EmptyState
        icon={<CalendarDays className="w-8 h-8" />}
        title={plan ? 'Çizelge Boş' : 'Henüz Bir Nöbet Planı Bulunmuyor'}
        description={
          plan
            ? 'Bu dönem için hiç nöbet yuvası oluşmadı (günler tatil olabilir). Yeni bir dönem planlayabilirsiniz.'
            : 'Okulunuz için otomatik kısıt tabanlı adalet motorunu çalıştırarak dakikalar içinde dengeli bir nöbet çizelgesi oluşturun.'
        }
        actionText="Akıllı Nöbet Planı Oluştur"
        onAction={onOpenScheduler}
      />
    );
  }

  // Benzersiz tarihler ve Hafta Grupları
  const uniqueDates = Array.from(new Set(plan.assignments.map((a) => a.date))).sort();
  const currentDate = selectedDate || uniqueDates[0] || '';

  const weekGroups = groupDatesByWeek(uniqueDates);

  const activeWeekGroup = weekGroups[selectedWeekIdx] || weekGroups[0] || {
    weekIndex: 1,
    dates: uniqueDates.slice(0, 5),
    startDate: uniqueDates[0] || '',
    endDate: uniqueDates[4] || '',
  };
  const weekDates = activeWeekGroup.dates;

  // Seçili haftadaki öğretmen nöbet sayıları ve Çift Nöbetçiler
  const weeklyTeacherDutyCounts = getWeeklyTeacherDutyCounts(
    plan.assignments.filter((a) => !a.manualDoubleDutyOff),
    weekDates
  );
  const doubleDutyTeachers = Object.entries(weeklyTeacherDutyCounts)
    .filter(([_, count]) => count > 1)
    .map(([tId, count]) => {
      const teacherObj = teachers.find((t) => t.id === tId);
      return { teacher: teacherObj, count };
    })
    .filter((d) => {
      if (!d.teacher) return false;
      const b = d.teacher.fixedBlock || '';
      const br = d.teacher.branch || '';
      const isSpecial =
        b === 'Okul Öncesi' ||
        b === 'Anaokulu' ||
        b === 'Özel Eğitim' ||
        br.toLowerCase().includes('anasınıfı') ||
        br.toLowerCase().includes('okul öncesi') ||
        br.toLowerCase().includes('özel eğitim');
      return !isSpecial;
    });

  // ---- ÇİZELGE KİLİDİ (tüm tabloyu dondurma) ----
  // Onaylanmış (yayında) çizelgeler kilit açıkça kaldırılmadığı sürece KİLİTLİDİR.
  const isTableLocked = plan.isTableLocked !== false && (plan.status === 'published' || !!plan.isTableLocked);
  const requireUnlocked = (): boolean => {
    if (!isTableLocked) return true;
    alert(
      '⚠️ Nöbet tablosu kilitli!\n\n' +
      (plan.status === 'published'
        ? 'Bu çizelge resmî olarak ONAYLANMIŞ ve KİLİTLENMİŞTİR. Yetkisiz veya kazara değişiklik yapılmaması için koruma altındadır.\n\nDeğişiklik yapmak için önce "Tablo Kilidini Aç" düğmesini kullanınız.'
        : 'Hücrelerin yanlışlıkla değiştirilmesini engellemek için kilit kapatılmıştır.\n\nDüzenleme yapmak için önce "Kilidi Aç" düğmesini kullanınız.')
    );
    return false;
  };

  const handleToggleTableLock = () => {
    const next = !isTableLocked;
    const confirmMsg = next
      ? 'Nöbet tablosunun tamamı kilitlenecek.\n\nKilitliyken hücrelerde sürükle-bırak, öğretmen değiştirme ve hücre temizleme yapılamaz. Onaylıyor musunuz?'
      : plan.status === 'published'
      ? '⚠️ DİKKAT: Bu çizelge resmî olarak ONAYLANMIŞTIR.\n\nTablo kilidini açarak hücrelerde değişiklik yapılmasına izin vermek istiyor musunuz?'
      : 'Nöbet tablosunun kilidi açılacak ve hücreler yeniden düzenlenebilir hale gelecek. Onaylıyor musunuz?';

    if (!confirm(confirmMsg)) return;
    onUpdatePlan({
      ...plan,
      isTableLocked: next,
      tableLockedAt: next ? new Date().toISOString() : undefined,
    });
  };

  /** Arşivden bir planın paylaşım bağlantısını hazırlar ve kopyalar. */
  const copyShareLinkForPlan = async (target: DutyPlan) => {
    if (target.status !== 'published') {
      alert('⚠️ Yalnızca onaylanmış çizelgeler için öğretmen izleme bağlantısı paylaşılabilir.');
      return;
    }
    const fullTitle = shareTitleForPlan(school.okulAdi, target.startDate);
    setIsSharePublishing(true);
    const result = await publishSharedPlan({ school, teachers, areas, calendar }, target);
    setIsSharePublishing(false);
    const url = getShareUrl(generatePermanentShareId(school.okulAdi));
    const message = buildShareMessage(fullTitle, url);
    copyShareMessage(fullTitle, url);
    alert(
      result.ok
        ? `✅ Paylaşım bağlantısı kopyalandı ve çizelge sunucuya yüklendi.\n\n${message}\n\nBu bağlantı HER CİHAZDA açılır.`
        : `⚠️ Çizelge sunucuya yüklenemedi: ${result.error || 'bilinmeyen hata'}\n\nBağlantı yine de kopyalandı (yalnızca bu cihazda açılır).`
    );
  };

  /**
   * ÖĞRETMEN İZLEME BAĞLANTISI
   * --------------------------
   * Onaylama ve kilitleme yapılmadan bağlantı verilmez.
   */
  const handleCopyShareLink = async () => {
    if (!plan) return;
    if (plan.status !== 'published') {
      alert(
        '⚠️ Öğretmen İzleme Listesi Aktif Değil!\n\n' +
        'Öğretmen izleme bağlantısı yalnızca resmî olarak ONAYLANMIŞ ve KİLİTLENMİŞ çizelgeler için kullanılabilir.\n\n' +
        'Lütfen önce "İncele & Onayla" düğmesine basarak çizelgeyi onaylayınız.'
      );
      return;
    }
    if (!isTableLocked) {
      alert(
        '⚠️ Çizelge Kilitli Değil!\n\n' +
        'Öğretmenlerin kesinleşmiş nöbet listesini görmesi için çizelgenin kilitli olması gerekmektedir.\n\n' +
        'Lütfen önce "Çizelgeyi Kilitle" düğmesine basarak kilidi kapatınız.'
      );
      return;
    }
    const fullTitle = shareTitleForPlan(school.okulAdi, plan.startDate);
    setIsSharePublishing(true);
    const result = await publishSharedPlan({ school, teachers, areas, calendar }, plan);
    setIsSharePublishing(false);

    const message = buildShareMessage(fullTitle, getShareUrl(generatePermanentShareId(school.okulAdi)));
    copyShareMessage(fullTitle, getShareUrl(generatePermanentShareId(school.okulAdi)));

    if (result.ok) {
      alert(
        `✅ Çizelge mobil cihazlara başarıyla yayınlandı ve öğretmen izleme linki panoya kopyalandı.\n\n${message}\n\n` +
          'Bu bağlantı HER CİHAZDA açılır: öğretmenler yalnızca çizelgeyi ve özet raporu görür, yönetim panelini göremez.'
      );
    } else {
      const fallbackTitle = fullTitle;
      const fallbackUrl = getShortShareUrl(generatePermanentShareId(school.okulAdi), school.okulAdi, plan.startDate);
      alert(
        `⚠️ Çizelge sunucuya yüklenemedi: ${result.error || 'bilinmeyen hata'}\n\n` +
          `Bağlantı yine de kopyalandı; ancak yalnızca bu cihazda açılır.\n\n${buildShareMessage(fallbackTitle, fallbackUrl)}`
      );
    }
  };

  // Kilit Aç / Kapat (elle boşaltılmış hücrenin kilidi açılırsa yeniden planlanabilir hale döner)
  const handleToggleLock = (assignmentId: string) => {
    if (!requireUnlocked()) return;
    const updatedAssignments = plan.assignments.map((a) => {
      if (a.id !== assignmentId) return a;
      if (a.manuallyCleared && a.isLocked) {
        return { ...a, isLocked: false, manuallyCleared: false };
      }
      return { ...a, isLocked: !a.isLocked };
    });
    onUpdatePlan({ ...plan, assignments: updatedAssignments });
  };

  // Çift Nöbet Olarak İşaretle / İşareti Kaldır (elle yönetim)
  const handleToggleManualDoubleDuty = (assignmentId: string) => {
    if (!requireUnlocked()) return;
    const target = plan.assignments.find((a) => a.id === assignmentId);
    if (!target) return;
    if (!target.teacherId) {
      alert('Boş bir hücre çift nöbet olarak işaretlenemez. Önce bir öğretmen atayın.');
      return;
    }
    const updatedAssignments = plan.assignments.map((a) => {
      if (a.id !== assignmentId) return a;
      if (a.manualDoubleDuty) {
        // İşareti kaldır → bu hücre otomatik çift nöbet tespitinden de düşülür
        return { ...a, manualDoubleDuty: false, manualDoubleDutyOff: true };
      }
      return { ...a, manualDoubleDuty: true, manualDoubleDutyOff: false };
    });
    onUpdatePlan({ ...plan, assignments: updatedAssignments });
  };

  // Otomatik çift nöbet tespitini bu hücre için geri aç
  const handleResetDoubleDutyFlag = (assignmentId: string) => {
    if (!requireUnlocked()) return;
    const updatedAssignments = plan.assignments.map((a) =>
      a.id === assignmentId ? { ...a, manualDoubleDuty: false, manualDoubleDutyOff: false } : a
    );
    onUpdatePlan({ ...plan, assignments: updatedAssignments });
  };

  // ---- JOKER NÖBETİ: hafta bazında elle seçim ----
  // Birim izolasyonu gereği joker yalnızca kendi birimi kadro fazlası veriyorsa uygulanabilir.
  const blockKeyOfTeacherLocal = (t: Teacher): string => {
    if (
      t.fixedBlock === 'Okul Öncesi' ||
      t.fixedBlock === 'Anaokulu' ||
      t.branch.toLowerCase().includes('anasınıfı') ||
      t.branch.toLowerCase().includes('okul öncesi')
    )
      return 'Okul Öncesi';
    if (t.fixedBlock === 'Özel Eğitim' || t.branch.toLowerCase().includes('özel eğitim'))
      return 'Özel Eğitim';
    return 'İlkokul';
  };
  const jokerFeasibility = (weekKey: string, teacherId: string) => {
    const t = teachers.find((x) => x.id === teacherId);
    if (!t) return { ok: false, reason: 'Öğretmen bulunamadı.', block: '', slots: 0, staff: 0 };
    const block = blockKeyOfTeacherLocal(t);
    const blockSlots = plan.assignments.filter((a) => {
      if (weekKeyOfDate(a.date) !== weekKey) return false;
      const area = areas.find((x) => x.id === a.areaId);
      const ab = (area?.block || 'İlkokul') === 'Anaokulu' ? 'Okul Öncesi' : area?.block || 'İlkokul';
      return ab === block;
    }).length;
    const blockStaff = teachers.filter(
      (x) => x.active && !hasFullWeekExemption(x).exempt && blockKeyOfTeacherLocal(x) === block
    ).length;
    return { ok: blockStaff - 1 >= blockSlots, reason: '', block, slots: blockSlots, staff: blockStaff };
  };

  const handleSetJoker = (weekKey: string, teacherId: string) => {
    if (!requireUnlocked()) return;
    const nextJoker = { ...(plan.jokerByWeek || {}) };
    if (!teacherId) {
      delete nextJoker[weekKey];
    } else {
      const t = teachers.find((x) => x.id === teacherId);
      if (!t) return;
      // BİRİM İZOLASYONU: joker ayrıldığında birimin yuvaları boşta kalmamalı
      const feasible = jokerFeasibility(weekKey, teacherId);
      if (!feasible.ok) {
        alert(
          `Bu hafta joker uygulanamaz.\n\n${feasible.block} biriminde bu hafta ${feasible.slots} nöbet yuvası var ve ${feasible.staff} öğretmen bulunuyor.\n\n` +
            `Birim kendi içinde nöbet tuttuğu için ${t.name} joker (dinlenme) olursa bir nöbet yuvası boş kalır — bu kabul edilemez.\n\n` +
            `Çözüm: o hafta bir alanı "Ortak Alan" yapın veya nöbetçi sayısını azaltın.`
        );
        return;
      }
      const ok = confirm(
        `${t.name} bu haftanın jokeri (destek/dinlenme) olarak belirlenecek.\n\nJoker öğretmen o hafta normal nöbete yazılmaz. Onaylıyor musunuz?`
      );
      if (!ok) return;
      nextJoker[weekKey] = teacherId;
    }
    onUpdatePlan({ ...plan, jokerByWeek: nextJoker });
  };

  // Hücreyi Temizle (Nöbeti Boşalt) — boşaltılan hücre kilitlenir ve yeniden planlamada korunur
  const handleClearAssignment = (assignmentId: string) => {
    if (!requireUnlocked()) return;
    const target = plan.assignments.find((a) => a.id === assignmentId);
    if (!target) return;
    const message = target.teacherId
      ? `"${target.teacherName}" adlı öğretmenin ${formatDateTR(target.date)} tarihli "${target.areaName}" nöbeti boşaltılsın mı?\n\nHücre kilitlenecek ve yeniden planlama sırasında boş kalacaktır.`
      : `${formatDateTR(target.date)} tarihli "${target.areaName}" hücresi boşaltılsın mı?`;
    if (!confirm(message)) return;

    const updatedAssignments = plan.assignments.map((a) =>
      a.id === assignmentId
        ? {
            ...a,
            teacherId: null,
            teacherName: '',
            teacherRole: 'Öğretmen' as const,
            isLocked: true,
            manuallyCleared: true,
            manualDoubleDuty: false,
            conflictLevel: 'none' as const,
            conflictReason: undefined,
            explanation: `Hücreyi Temizle (${schoolAdminUser}): Bu nöbet elle boşaltıldı ve kilitlendi. Yeniden planlamada korunur.`,
          }
        : a
    );
    onUpdatePlan({ ...plan, assignments: updatedAssignments });
  };

  // Elle boşaltılmış tüm hücrelerin kilidini topluca kaldır (yeniden doldurulabilir hale getir)
  const clearedAssignments = plan.assignments.filter((a) => a.manuallyCleared);
  const lockedAssignments = plan.assignments.filter((a) => a.isLocked);

  // Tek bir elle boşaltılmış hücreyi geri aç (yeniden planlanabilir)
  const handleRestoreCleared = (assignmentId: string) => {
    if (!requireUnlocked()) return;
    const updatedAssignments = plan.assignments.map((a) =>
      a.id === assignmentId ? { ...a, isLocked: false, manuallyCleared: false } : a
    );
    onUpdatePlan({ ...plan, assignments: updatedAssignments });
  };

  const handleReleaseAllCleared = () => {
    if (!requireUnlocked()) return;
    if (clearedAssignments.length === 0) return;
    if (
      !confirm(
        `${clearedAssignments.length} adet elle boşaltılmış hücre yeniden doldurulabilir hale getirilsin mi?`
      )
    )
      return;
    const updatedAssignments = plan.assignments.map((a) =>
      a.manuallyCleared ? { ...a, isLocked: false, manuallyCleared: false } : a
    );
    onUpdatePlan({ ...plan, assignments: updatedAssignments });
  };

  // Kilitli tüm hücrelerin kilidini kaldır
  const handleUnlockAllAssignments = () => {
    if (!requireUnlocked()) return;
    if (lockedAssignments.length === 0) return;
    if (
      !confirm(
        `${lockedAssignments.length} adet kilitli hücrenin kilidi açılsın mı? Bu işlem sonrası Yeniden Hesapla tüm kadroyu serbestçe dağıtabilir.`
      )
    )
      return;
    const updatedAssignments = plan.assignments.map((a) =>
      a.isLocked ? { ...a, isLocked: false, manuallyCleared: false } : a
    );
    onUpdatePlan({ ...plan, assignments: updatedAssignments });
  };

  // Sürükle-Bırak ile Nöbetçi Değişimi / Yer Değiştirme
  const handleSwapTeachers = (fromId: string, toId: string) => {
    if (!fromId || !toId || fromId === toId) return;
    if (!requireUnlocked()) return;

    const from = plan.assignments.find((a) => a.id === fromId);
    const to = plan.assignments.find((a) => a.id === toId);
    if (!from || !to) return;

    if (to.isLocked) {
      alert(`"${to.teacherName || 'Boş görev'}" kilitli. Değişim için önce kilidi açın.`);
      return;
    }

    const fromTeacherObj = teachers.find((t) => t.id === from.teacherId);
    const toTeacherObj = teachers.find((t) => t.id === to.teacherId);

    const fromArea = areas.find((a) => a.id === from.areaId);
    const toArea = areas.find((a) => a.id === to.areaId);

    const checkFrom = toTeacherObj && fromArea
      ? ConflictDetector.checkAssignment(from.date, fromArea, toTeacherObj, plan.assignments, hardRules, from.id)
      : { level: 'none' as const, message: undefined };

    const checkTo = fromTeacherObj && toArea
      ? ConflictDetector.checkAssignment(to.date, toArea, fromTeacherObj, plan.assignments, hardRules, to.id)
      : { level: 'none' as const, message: undefined };

    const updatedAssignments = plan.assignments.map((a) => {
      if (a.id === from.id) {
        if (toTeacherObj) {
          return {
            ...a,
            teacherId: toTeacherObj.id,
            teacherName: toTeacherObj.name,
            teacherRole: toTeacherObj.role,
            conflictLevel: checkFrom.level,
            conflictReason: checkFrom.message,
            explanation: `Sürükle-bırak ile ${toTeacherObj.name} ile yer değiştirildi.`,
          };
        }
        return { ...a, teacherId: null, teacherName: '', teacherRole: 'Öğretmen' as const, conflictLevel: 'none' as const, conflictReason: undefined, explanation: 'Öğretmen başka bir göreve sürüklendi (bu görev boşaltıldı).' };
      }
      if (a.id === to.id && fromTeacherObj) {
        return {
          ...a,
          teacherId: fromTeacherObj.id,
          teacherName: fromTeacherObj.name,
          teacherRole: fromTeacherObj.role,
          manuallyCleared: false,
          conflictLevel: checkTo.level,
          conflictReason: checkTo.message,
          explanation: `Sürükle-bırak ile ${fromTeacherObj.name} görevlendirildi.`,
        };
      }
      return a;
    });

    onUpdatePlan({ ...plan, assignments: updatedAssignments });
    setDragFromId(null);
    setDragOverId(null);
  };

  // Manuel Öğretmen Değiştirme
  const handleSaveManualAssignment = () => {
    if (!editingAssignment || !selectedTeacherForEdit) return;
    if (!requireUnlocked()) return;

    const teacherObj = teachers.find((t) => t.id === selectedTeacherForEdit);
    if (!teacherObj) return;

    const targetArea = areas.find((a) => a.id === editingAssignment.areaId);
    if (!targetArea) return;

    const check = ConflictDetector.checkAssignment(
      editingAssignment.date,
      targetArea,
      teacherObj,
      plan.assignments,
      hardRules,
      editingAssignment.id
    );

    if (check.level === 'critical') {
      const proceed = confirm(
        `${check.message}\n\nYine de bu atamayı zorla kaydetmek istiyor musunuz?`
      );
      if (!proceed) return;
    }

    const updatedAssignments = plan.assignments.map((a) =>
      a.id === editingAssignment.id
        ? {
            ...a,
            teacherId: teacherObj.id,
            teacherName: teacherObj.name,
            teacherRole: teacherObj.role,
            isLocked: true, // Manuel düzenlenen görev otomatik kilitlenir
            manuallyCleared: false,
            explanation: `Manuel Düzenleme (${schoolAdminUser}): ${teacherObj.name} bu göreve yönetici tarafından manuel atandı.`,
            conflictLevel: check.level,
            conflictReason: check.level !== 'none' ? check.message : undefined,
          }
        : a
    );

    onUpdatePlan({ ...plan, assignments: updatedAssignments });
    setEditingAssignment(null);
  };

  // ---- Kural Uyumluluk Denetimi ----
  // Hafta anahtarı/etiketi yardımcıları; kural denetimi ve rozetler ViolationEngine'den beslenir.
  const weekKeyOfDate = (d: string) => {
    const dt = new Date(d + 'T00:00:00');
    return `${dt.getFullYear()}-${getWeekNumber(dt)}`;
  };
  const weekLabelOf = (key: string) => {
    const [y, w] = key.split('-');
    return `${w}. hafta (${y})`;
  };

  // ---- JOKER NÖBETİ (haftanın destek/dinlenme öğretmeni) ----
  const jokerWeeks = Object.entries(plan.jokerByWeek || {}).sort((a, b) => a[0].localeCompare(b[0]));
  const jokerNameOf = (id: string) => teachers.find((t) => t.id === id)?.name || '-';
  const jokerCounts: Record<string, number> = {};
  jokerWeeks.forEach(([, id]) => {
    jokerCounts[id] = (jokerCounts[id] || 0) + 1;
  });
  const activeWeekKey = weekDates.length > 0 ? weekKeyOfDate(weekDates[0]) : '';
  const activeJokerId = activeWeekKey ? plan.jokerByWeek?.[activeWeekKey] : undefined;

  // ---- İHLAL & UYARI MOTORU (tek doğruluk kaynağı) ----
  // Panel rozetleri, kural denetimi ve detaylı rapor aynı motordan beslenir.
  const violationReport = ViolationEngine.analyze(plan, teachers, areas, hardRules, calendar);
  const rulesSatisfied = violationReport.criticalCount === 0;
  const emptySlotCount = plan.assignments.filter((a) => !a.teacherId).length;

  const violationOfCategory = (category: ViolationCategory) =>
    violationReport.violations.filter((v) => v.category === category);

  /** Tek tıkla nöbet yeri rotasyonunu (A-B-A-B) onarır. */
  const handleAutoRepairRotations = () => {
    if (!plan) return;
    if (!requireUnlocked()) return;
    try {
      const repaired = repairPlanRotations(
        plan,
        teachers,
        areas,
        {
          hard: hardRules,
          soft: {
            balanceTotalDutiesWeight: 9,
            balanceDifficultyWeight: 8,
            balanceAreaRotationWeight: 7,
            balanceDayDistributionWeight: 7,
            balanceFridayFairnessWeight: 8,
            balanceMondayFairnessWeight: 6,
            prioritizeLongestRest: true,
          },
        },
        savedPlans
      );
      const newReport = ViolationEngine.analyze(repaired, teachers, areas, hardRules, calendar);
      onUpdatePlan(repaired);
      if (newReport.criticalCount === 0) {
        alert('✅ Nöbet yeri rotasyonları (A-B-A-B) başarıyla onarıldı ve tüm kritik ihlaller giderildi!');
      } else {
        alert(`Rotasyon onarımı uygulandı. Kalan kritik ihlal: ${newReport.criticalCount}`);
      }
    } catch {
      alert('Onarım sırasında bir sorun oluştu.');
    }
  };

  /**
   * YAYIN KİLİDİ (KESİN KURAL KORUMASI)
   * ----------------------------------
   * Yönetici her seferinde tek tek kontrol etmek zorunda kalmasın: yayın/onay anında kesin
   * kurallar otomatik denetlenir. KRİTİK ihlal varsa ihlaller tek tek listelenir ve yayın
   * yalnızca açık onayla yapılır (yanlışlıkla hatalı çizelge yayınlanmasın).
   */
  const confirmPublishIfClean = (targetPlan: DutyPlan): boolean => {
    const report = ViolationEngine.analyze(targetPlan, teachers, areas, hardRules, calendar);
    if (report.criticalCount === 0) return true;
    const lines = report.violations
      .filter((v) => v.severity === 'critical')
      .slice(0, 8)
      .map((v, i) => `${i + 1}. ${v.title}\n   ${v.detail}`);
    return window.confirm(
      `⛔ KESİN KURAL İHLALİ: ${report.criticalCount} kritik sorun bulundu.\n\n` +
        `${lines.join('\n\n')}\n\n` +
        (report.criticalCount > 8 ? `… ve ${report.criticalCount - 8} ihlal daha.\n\n` : '') +
        `Bu çizelge kesin kurallara göre yayınlanmamalıdır.\n` +
        `Yine de yayınlamak istiyor musunuz?`
    );
  };

  const weeklyMisses = violationOfCategory('coverage').map((v) => ({
    teacherName: v.scope.teacherName || '-',
    week: v.scope.week || '-',
  }));

  const doubleIssues = [
    ...violationOfCategory('forbidden-pair').map((v) => ({
      teacherName: v.scope.teacherName || '-',
      week: v.scope.week || '-',
      type: 'Pazartesi + Cuma yasağı',
      days: v.scope.dayName || '',
    })),
    ...violationOfCategory('rest')
      .filter((v) => v.id.startsWith('rest-'))
      .map((v) => ({
        teacherName: v.scope.teacherName || '-',
        week: v.scope.week || '-',
        type: 'Ardışık gün yasağı (en az 1 gün boşluk)',
        days: v.scope.dayName || '',
      })),
  ];

  const unavoidableDoubles = violationOfCategory('staffing').map((v) => ({
    teacherName: v.scope.teacherName || '-',
    week: v.scope.week || '-',
    days: v.scope.dayName || '',
    block: v.detail.match(/(.+?) bloğunda/)?.[1] || 'Kademe',
  }));

  // ---- ÇİFT NÖBET ROZETLERİ + SAYAÇ/PUAN MODÜLÜ ----
  // Aynı haftada 2+ nöbeti olan öğretmenin HER iki nöbeti de turuncu rozetle işaretlenir.
  interface DoubleStat {
    count: number;
    points: number;
    weeks: string[];
    exempt: boolean;
    name: string;
    branch: string;
    role: string;
  }
  const doubleDutyInfo: Record<string, { count: number; index: number; manual: boolean; pair: string }> = {};
  const doubleStats: Record<string, DoubleStat> = {};
  {
    const byKey: Record<string, DutyAssignment[]> = {};
    plan.assignments.forEach((a) => {
      if (!a.teacherId) return;
      const k = `${weekKeyOfDate(a.date)}|${a.teacherId}`;
      if (!byKey[k]) byKey[k] = [];
      byKey[k].push(a);
    });
    // Elle "çift nöbet" işaretlenen haftalar (haftada tek nöbet olsa bile rozet gösterilir)
    const manualDoubleKeys = new Set(
      plan.assignments
        .filter((a) => a.manualDoubleDuty && a.teacherId)
        .map((a) => `${weekKeyOfDate(a.date)}|${a.teacherId}`)
    );
    Object.entries(byKey).forEach(([key, list]) => {
      const teacherId = key.split('|')[1];
      const t = teachers.find((x) => x.id === teacherId);
      if (!doubleStats[teacherId]) {
        doubleStats[teacherId] = {
          count: 0,
          points: 0,
          weeks: [],
          exempt: !!t?.doubleDutyExempt,
          name: t?.name || list[0]?.teacherName || '-',
          branch: t?.branch || '-',
          role: t?.role || 'Öğretmen',
        };
      }
      // Elle kapatılan hücreler çift nöbet sayımından düşülür
      const counted = list.filter((a) => !a.manualDoubleDutyOff);
      const isDoubleWeek = counted.length >= 2 || manualDoubleKeys.has(key);
      if (!isDoubleWeek) return;

      const ordered = [...list].sort((x, y) => x.date.localeCompare(y.date));
      const isManualOnly = counted.length < 2;
      const dayAbbr = (d: number) => DAYS_TR_SHORT[d] || '';
      ordered.forEach((a) => {
        if (a.manualDoubleDutyOff) return;
        // Aynı haftadaki diğer nöbet günleri → rozette "Pzt + Per" olarak gösterilir
        const others = ordered
          .filter((x) => x.id !== a.id && !x.manualDoubleDutyOff)
          .map((x) => dayAbbr(x.dayOfWeek))
          .join(' + ');
        doubleDutyInfo[a.id] = {
          count: counted.length,
          index: ordered.indexOf(a) + 1,
          manual: isManualOnly || !!a.manualDoubleDuty,
          pair: others,
        };
      });
      const st = doubleStats[teacherId];
      st.count += 1; // 1 çift nöbet turu
      st.points += counted.reduce((s, a) => s + (a.areaDifficulty || 1), 0);
      const wk = weekKeyOfDate(list[0].date);
      if (!st.weeks.includes(wk)) st.weeks.push(wk);
    });
  }
  const doubleDutyRoster = Object.entries(doubleStats)
    .filter(([, s]) => s.count > 0)
    .sort((a, b) => b[1].points - a[1].points);
  const totalDoublePoints = doubleDutyRoster.reduce((s, [, v]) => s + v.points, 0);
  const doubleDutyExemptTeachers = teachers.filter((t) => t.doubleDutyExempt);

  // Çift Nöbet Listesi → Excel (turuncu vurgulu çizelgeyle uyumlu)
  const handleExportDoubleDutyExcel = async () => {
    const header = [
      'Sıra',
      'Ad Soyad',
      'Branş',
      'Rol',
      'Çift Nöbet Sayısı',
      'Çift Nöbet Puanı',
      'Muaf mı?',
      'Çift Nöbet Haftaları',
    ];
    const rows = doubleDutyRoster.map(([, s], i) => [
      i + 1,
      s.name,
      s.branch,
      s.role,
      s.count,
      s.points,
      s.exempt ? 'MUAF' : '-',
      s.weeks.join(', '),
    ]);
    const doubleDutyData = [
      ['ÇİFT NÖBET EK GÖREV LİSTESİ'],
      [`${plan.title} (${formatDateTR(plan.startDate)} - ${formatDateTR(plan.endDate)})`],
      [],
      header,
      ...rows,
      [],
      [`TOPLAM: ${doubleDutyRoster.length} öğretmen • ${totalDoublePoints} çift nöbet puanı`],
      [`Muaf tutulan öğretmen sayısı: ${doubleDutyExemptTeachers.length}`],
    ];

    // Joker listesi sayfası (varsa)
    const sheets: any[] = [
      { name: 'Çift Nöbet', data: doubleDutyData, cols: header.map(() => ({ wch: 22 })) },
    ];
    if (jokerWeeks.length > 0) {
      const jHeader = ['Sıra', 'Hafta', 'Joker Öğretmen', 'Branş', 'Rol', 'Kaç Kez Joker Oldu?'];
      const jRows = jokerWeeks.map(([wk, id], i) => {
        const t = teachers.find((x) => x.id === id);
        return [i + 1, weekLabelOf(wk), t?.name || '-', t?.branch || '-', t?.role || '-', jokerCounts[id] || 0];
      });
      sheets.push({
        name: 'Joker',
        data: [
          ['JOKER NÖBETİ LİSTESİ (Destek / Dinlenme)'],
          [`${plan.title} (${formatDateTR(plan.startDate)} - ${formatDateTR(plan.endDate)})`],
          [],
          jHeader,
          ...jRows,
        ],
        cols: jHeader.map(() => ({ wch: 22 })),
      });
    }
    await downloadExcel(sheets, `Cift_Nobet_Listesi_${plan.startDate}.xlsx`);
  };

  const schoolAdminUser = 'Okul Müdürü';

  // Mevcut çizelge ile arşivdeki önceki ONAYLI planı birleştir (yalnızca bu plandan önceki görev yapılan süreyi alır)
  const candidateEarlierPlans = (savedPlans || []).filter(
    (p) =>
      p.id !== plan?.id &&
      p.status === 'published' &&
      p.assignments.some(
        (a) =>
          a.date < (plan?.startDate || '') &&
          !plan?.assignments.some((pa) => pa.date === a.date)
      )
  );

  const handleMergeWithEarlierPlan = (earlierPlan: DutyPlan) => {
    if (!plan) return;
    const ok = confirm(
      `"${earlierPlan.title}" onaylı çizelgesindeki görev yapılan geçmiş günler (${formatDateTR(plan.startDate)} öncesi) mevcut çizelgenizle birleştirilecektir.\n\n` +
        `Böylece geçmiş haftalar ve güncel haftalar tek bir eksiksiz aylık çizelgede toplanacaktır.\n\nOnaylıyor musunuz?`
    );
    if (!ok) return;

    const currentDates = new Set(plan.assignments.map((a) => a.date));
    // SADECE mevcut plandan önceki (görev yapılmış olan) günleri aktar
    const earlierUnique = earlierPlan.assignments.filter(
      (a) => a.date < plan.startDate && !currentDates.has(a.date)
    );

    if (earlierUnique.length === 0) {
      alert('Seçilen çizelgede mevcut planınızdan öncesine ait birleştirilecek yeni bir görev bulunamadı.');
      return;
    }

    const allAssignments = [...earlierUnique, ...plan.assignments].sort(
      (a, b) => a.date.localeCompare(b.date) || a.areaName.localeCompare(b.areaName)
    );

    const minDate = allAssignments[0]?.date || plan.startDate;
    const maxDate = allAssignments[allAssignments.length - 1]?.date || plan.endDate;

    const merged: DutyPlan = {
      ...plan,
      startDate: minDate < plan.startDate ? minDate : plan.startDate,
      endDate: maxDate > plan.endDate ? maxDate : plan.endDate,
      assignments: allAssignments,
      updatedAt: new Date().toISOString(),
    };

    onUpdatePlan(merged);
    alert('Çizelgeler başarıyla birleştirildi! Artık tüm haftalar tek bir çizelgede eksiksiz yer almaktadır.');
  };

  // Tüm onaylanmış resmî çizelgeler (mevcut plan ve geçmiş planlar)
  const allPublishedPlans = useMemo(() => {
    const map = new Map<string, DutyPlan>();
    if (plan && plan.status === 'published') {
      map.set(plan.id, plan);
    }
    (savedPlans || []).forEach((p) => {
      if (p.status === 'published') {
        map.set(p.id, p);
      }
    });
    return Array.from(map.values()).sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  }, [plan, savedPlans]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              {plan.title}
            </h1>
            <Badge variant={plan.status === 'published' ? 'success' : 'warning'} size="sm">
              {plan.status === 'published' ? 'Yayında' : 'Taslak (Onay Bekliyor)'}
            </Badge>
            {isTableLocked && (
              <Badge variant="brand" size="sm">
                🔒 Tablo Kilitli (Düzenlemeye Kapalı)
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            📅 Hesaplama Zamanı: <b className="text-slate-700">{formatDateTimeTR(plan.createdAt)}</b> • {formatDateTR(plan.startDate)} — {formatDateTR(plan.endDate)} • {plan.assignments.length} toplam görev • Adalet Skoru:{' '}
            <b className="text-indigo-600">{plan.fairnessScore?.overallScore ?? '—'}/100</b>
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            onClick={handleToggleTableLock}
            variant={isTableLocked ? 'secondary' : 'outline'}
            size="sm"
            icon={
              isTableLocked ? (
                <Lock className="w-4 h-4 text-amber-600" />
              ) : (
                <Unlock className="w-4 h-4 text-slate-500" />
              )
            }
          >
            {isTableLocked ? 'Tablo Kilidini Aç' : 'Çizelgeyi Kilitle'}
          </Button>
          <Button
            onClick={handleCopyShareLink}
            disabled={isSharePublishing}
            variant={plan.status === 'published' ? 'outline' : 'secondary'}
            size="sm"
            icon={
              plan.status === 'published' ? (
                <Link className="w-4 h-4 text-indigo-600" />
              ) : (
                <Lock className="w-4 h-4 text-slate-400" />
              )
            }
            title={
              plan.status === 'published'
                ? 'Öğretmen izleme bağlantısını kopyalar'
                : 'Çizelge henüz onaylanmadığı için izleme bağlantısı aktif değildir (tıklayınca uyarı verir)'
            }
          >
            {isSharePublishing
              ? 'Paylaşıma hazırlanıyor…'
              : plan.status === 'published'
              ? 'Öğretmen İzleme Linki'
              : '🔒 Öğretmen İzleme Linki (Onay Bekliyor)'}
          </Button>
          <Button
            onClick={() => setIsWhatsAppDeskOpen(true)}
            variant="outline"
            size="sm"
            icon={<MessageSquare className="w-4 h-4 text-emerald-600" />}
            className="border-emerald-300 text-emerald-800 bg-emerald-50/70 hover:bg-emerald-100 font-bold"
          >
            📲 WhatsApp Masası
          </Button>
          <Button
            onClick={() => setIsDoubleDutyModalOpen(true)}
            variant="outline"
            size="sm"
            icon={<AlertTriangle className="w-4 h-4 text-orange-500" />}
          >
            🔁 Çift Nöbet Listesi ({doubleDutyRoster.length})
          </Button>
          <Button
            onClick={() => setIsArchiveModalOpen(true)}
            variant="outline"
            size="sm"
            icon={<Filter className="w-4 h-4 text-indigo-600" />}
          >
            Plan Arşivi & Geçmiş ({savedPlans.length})
          </Button>
          <Button
            onClick={onNavigateToExport}
            variant="outline"
            size="sm"
            icon={<Printer className="w-4 h-4" />}
          >
            Yazdır / PDF / Excel
          </Button>
          <Button
            onClick={handleRegenerateAlternative}
            disabled={isGeneratingAlternative}
            variant="outline"
            size="sm"
            icon={<RefreshCw className={`w-4 h-4 text-indigo-600 ${isGeneratingAlternative ? 'animate-spin' : ''}`} />}
          >
            {isGeneratingAlternative ? 'Alternatif Üretiliyor...' : 'Alternatif Çizelge Üret'}
          </Button>
          {lockedAssignments.length > 0 && (
            <Button
              onClick={handleUnlockAllAssignments}
              variant="outline"
              size="sm"
              icon={<Unlock className="w-4 h-4 text-amber-600" />}
              className="border-amber-300 text-amber-800 bg-amber-50/70 hover:bg-amber-100 font-bold"
              title="Tüm kilitli hücrelerin kilidini açar, serbest dağıtıma izin verir"
            >
              🔓 Tüm Kilitleri Aç ({lockedAssignments.length})
            </Button>
          )}
          {candidateEarlierPlans.length > 0 && (
            <Button
              onClick={() => handleMergeWithEarlierPlan(candidateEarlierPlans[0])}
              variant="outline"
              size="sm"
              icon={<Sparkles className="w-4 h-4 text-emerald-600" />}
              className="border-emerald-300 text-emerald-800 bg-emerald-50/70 hover:bg-emerald-100 font-bold"
              title="Arşivdeki önceki haftaları bu çizelgeye katar ve tek bir tam aylık çizelge yapar"
            >
              🔗 Önceki Çizelgeyle Birleştir
            </Button>
          )}
          <Button
            onClick={onOpenStaffChangeScheduler || onOpenScheduler}
            variant="outline"
            size="sm"
            icon={<RefreshCw className="w-4 h-4 text-indigo-600" />}
            title="Geçmiş haftaları kilitler, seçilen tarihten itibaren kalan haftaları güncel kadroya göre yeniden dağıtır"
          >
            🔄 Kadro Değişimi: Kalanı Planla
          </Button>
          <Button
            onClick={onOpenScheduler}
            variant="outline"
            size="sm"
            icon={<Sparkles className="w-4 h-4 text-indigo-600" />}
          >
            Yeniden Planla
          </Button>
          <Button
            onClick={() => {
              if (plan.status === 'published') {
                onUpdatePlan({ ...plan, status: 'draft' });
                alert('Çizelge taslak durumuna alındı.');
              } else {
                setIsApprovalModalOpen(true);
              }
            }}
            variant={plan.status === 'published' ? 'secondary' : 'success'}
            size="sm"
            icon={<Send className="w-4 h-4" />}
          >
            {plan.status === 'published' ? 'Yayından Kaldır' : 'İncele & Onayla'}
          </Button>
        </div>
      </div>

      {isTableLocked && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2 text-amber-900 text-xs font-bold shadow-sm">
          <Lock className="w-4 h-4 text-amber-600 flex-shrink-0" />
          <span>
            Nöbet tablosu kilitlendi. Hücrelerin yanlışlıkla değiştirilmesini engeller (düzenlemeye kapalı).
            {plan.tableLockedAt ? ` Kilit zamanı: ${formatDateTimeTR(plan.tableLockedAt)}` : ''}
          </span>
        </div>
      )}

      {plan.alternativeWarning && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2 text-amber-900 text-xs font-bold shadow-sm">
          <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
          <span>{plan.alternativeWarning}</span>
        </div>
      )}

      {/* 📋 TÜM ONAYLANMIŞ RESMÎ NÖBET ÇİZELGELERİ LİSTESİ */}
      <div className="bg-white rounded-2xl border border-indigo-100 p-4 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 text-sm font-bold">
              📋
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Onaylanmış Resmî Nöbet Çizelgeleri ({allPublishedPlans.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Okul idaresi tarafından onaylanıp kilitlenmiş mevcut ve geçmiş tüm nöbet dönemleri.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onNavigateToApprovedPlans && (
              <Button
                onClick={onNavigateToApprovedPlans}
                size="sm"
                variant="outline"
                className="text-xs font-bold text-emerald-700 border-emerald-300 bg-emerald-50/70 hover:bg-emerald-100"
                icon={<ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />}
              >
                📂 Onaylı Çizelgeler & E-Posta Modülü
              </Button>
            )}
            {allPublishedPlans.length > 0 && (
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 w-fit">
                🛡️ Resmî ve Korumalı
              </span>
            )}
          </div>
        </div>

        {allPublishedPlans.length === 0 ? (
          <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-800 flex flex-col sm:flex-row items-center justify-between gap-2">
            <span>Henüz resmî olarak onaylanmış bir çizelge bulunmamaktadır. Şu anki planı inceleyip onaylayabilirsiniz.</span>
            <Button onClick={() => setIsApprovalModalOpen(true)} size="sm" variant="success" className="shrink-0 text-xs">
              İncele & Onayla
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {allPublishedPlans.map((p: DutyPlan) => {
              const isCurrent = p.id === plan.id;
              return (
                <div
                  key={p.id}
                  onClick={() => onSelectPlanFromArchive && onSelectPlanFromArchive(p.id)}
                  className={`p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between ${
                    isCurrent
                      ? 'bg-indigo-50/70 border-indigo-400 ring-2 ring-indigo-300 shadow-xs'
                      : 'bg-slate-50/60 border-slate-200 hover:bg-slate-100/70'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1 mb-1">
                    <div>
                      <span className="font-bold text-xs text-slate-900 block">
                        📅 {planTitleForMonth(p.startDate)}
                      </span>
                      <span className="text-[10px] text-slate-500 block">
                        {formatDateTR(p.startDate)} — {formatDateTR(p.endDate)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Badge variant="success" size="sm">
                        🔒 Onaylı
                      </Badge>
                      {isCurrent && (
                        <Badge variant="brand" size="sm">
                          Görüntülenen
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200/60 mt-1 text-[11px]">
                    <span className="text-slate-600 font-medium">
                      {p.assignments.length} görev
                    </span>
                    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <a
                        href={`mailto:zeynepkamililkokulu@gmail.com?subject=${encodeURIComponent(
                          `[${school.okulAdi || 'Örnek İlkokulu'}] ${planTitleForMonth(p.startDate)} — Resmî Onaylı Nöbet Çizelgesi`
                        )}&body=${encodeURIComponent(
                          `Sayın Okul Müdürlüğü,\n\n${school.okulAdi} ${planTitleForMonth(p.startDate)} (${formatDateTR(p.startDate)} — ${formatDateTR(p.endDate)}) resmî nöbet çizelgesi hazırlanmış ve onaylanmıştır.\n\nİzleme Bağlantısı: https://nobetpro-ai.vercel.app/p/${p.id}\n\nİyi çalışmalar dileriz.`
                        )}`}
                        className="text-[10px] font-bold text-emerald-700 hover:underline px-2 py-1 rounded bg-emerald-50 border border-emerald-200"
                        title="Okul Hesabına Gönder (zeynepkamililkokulu@gmail.com)"
                      >
                        📧 Okula Gönder
                      </a>
                      {onOpenExportForPlan && (
                        <button
                          type="button"
                          onClick={() => onOpenExportForPlan(p.id)}
                          className="text-[10px] font-bold text-indigo-600 hover:underline px-2 py-1 rounded bg-white border border-indigo-200"
                          title="Resmî A4 Çıktı / PDF İndir"
                        >
                          📄 A4 / PDF
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectPlanFromArchive && onSelectPlanFromArchive(p.id)}
                        className={`text-[10px] font-bold px-2.5 py-1 rounded ${
                          isCurrent
                            ? 'bg-indigo-600 text-white'
                            : 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {isCurrent ? 'Seçili' : 'Görüntüle'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* View Switcher Tabs */}
      <div className="flex items-center justify-between border-b border-slate-200">
        <div className="flex gap-2">
          <button
            onClick={() => setActiveViewTab('week')}
            className={`pb-3 px-3 text-xs font-bold transition-all border-b-2 flex items-center gap-1.5 ${
              activeViewTab === 'week'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>Hafta Görünümü</span>
          </button>
          <button
            onClick={() => setActiveViewTab('day')}
            className={`pb-3 px-3 text-xs font-bold transition-all border-b-2 flex items-center gap-1.5 ${
              activeViewTab === 'day'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <CalendarDays className="w-4 h-4" />
            <span>Gün Görünümü</span>
          </button>
          <button
            onClick={() => setActiveViewTab('area')}
            className={`pb-3 px-3 text-xs font-bold transition-all border-b-2 flex items-center gap-1.5 ${
              activeViewTab === 'area'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>Alan Bazlı</span>
          </button>
          <button
            onClick={() => setActiveViewTab('teacher')}
            className={`pb-3 px-3 text-xs font-bold transition-all border-b-2 flex items-center gap-1.5 ${
              activeViewTab === 'teacher'
                ? 'border-indigo-600 text-indigo-600'
                : 'border-transparent text-slate-500 hover:text-slate-900'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Öğretmen Bazlı</span>
          </button>
        </div>
      </div>

      {/* ═══ KESİN KURAL KARARI (VAZGEÇİLMEZ BANT) ═══
          Yönetici her seferinde tek tek kontrol etmesin diye tüm kesin kurallar tek bakışta
          karara bağlanır: TEMİZ ise yayınlanabilir; KRİTİK ihlal varsa yayın engellenir. */}
      <div
        className={`no-print rounded-2xl border-2 px-4 py-3 ${
          violationReport.criticalCount === 0
            ? 'border-emerald-300 bg-emerald-50'
            : 'border-rose-300 bg-rose-50'
        }`}
      >
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-start gap-3">
            <span className="text-2xl leading-none mt-0.5">
              {violationReport.criticalCount === 0 ? '✅' : '⛔'}
            </span>
            <div>
              <p
                className={`text-sm font-black tracking-tight ${
                  violationReport.criticalCount === 0 ? 'text-emerald-800' : 'text-rose-800'
                }`}
              >
                {violationReport.criticalCount === 0
                  ? 'KURAL DENETİMİ: TEMİZ — çizelge yayınlanabilir'
                  : `KURAL DENETİMİ: ${violationReport.criticalCount} KRİTİK İHLAL — yayınlanmamalı`}
              </p>
              <p className="text-[11px] font-semibold text-slate-600 mt-0.5">
                Boş yuva yok • her öğretmen her hafta en az 1 nöbet • nöbet yeri rotasyonu (A-B-A-B) •
                çift nöbet rotasyonu • ardışık gün ve Pazartesi+Cuma yasağı • birim izolasyonu
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {violationReport.criticalCount > 0 && (
              <Badge variant="danger" size="sm">
                {violationReport.criticalCount} kritik
              </Badge>
            )}
            {violationReport.warningCount > 0 && (
              <Badge variant="warning" size="sm">
                {violationReport.warningCount} uyarı
              </Badge>
            )}
            {violationReport.criticalCount === 0 && violationReport.warningCount === 0 && (
              <Badge variant="success" size="sm">
                İhlal yok
              </Badge>
            )}
            <Button
              onClick={() => setIsViolationModalOpen(true)}
              variant={violationReport.criticalCount === 0 ? 'outline' : 'primary'}
              size="sm"
              icon={<ShieldAlert className="w-3.5 h-3.5" />}
            >
              Denetim Raporu
            </Button>
            {violationReport.criticalCount > 0 && (
              <Button
                onClick={handleAutoRepairRotations}
                variant="primary"
                size="sm"
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                icon={<Sparkles className="w-3.5 h-3.5" />}
              >
                Rotasyonu Otomatik Onar
              </Button>
            )}
          </div>
        </div>

        {violationReport.criticalCount > 0 && (
          <div className="mt-3 space-y-1.5">
            {violationReport.violations
              .filter((v) => v.severity === 'critical')
              .slice(0, 6)
              .map((v) => (
                <p key={v.id} className="text-[11px] text-rose-900 leading-snug">
                  ⛔ <b>{v.title}</b> — {v.detail}
                </p>
              ))}
            {violationReport.criticalCount > 6 && (
              <p className="text-[11px] text-rose-700 italic">
                … ve {violationReport.criticalCount - 6} kritik ihlal daha (Denetim Raporu).
              </p>
            )}
          </div>
        )}
      </div>

      {/* Kural Uyumluluk Denetimi: Haftada 1 nöbet zorunluluğu & çift nöbet aralığı */}
      <Card
        className={`no-print border ${
          rulesSatisfied ? 'border-emerald-200 bg-emerald-50/40' : 'border-amber-200 bg-amber-50/40'
        }`}
      >
        <CardContent className="py-4">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
                {rulesSatisfied ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                )}
                <span>Kural Uyumluluk Denetimi</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Her öğretmen her hafta 1 nöbet • çift nöbetler arası en az 1 gün boşluk • Pazartesi+Cuma yasağı
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <Badge variant={weeklyMisses.length === 0 ? 'success' : 'warning'} size="sm">
                Haftalık nöbet: {weeklyMisses.length === 0 ? 'Tam' : `${weeklyMisses.length} eksik`}
              </Badge>
              <Badge variant={doubleIssues.length === 0 ? 'success' : 'warning'} size="sm">
                Çift nöbet aralığı: {doubleIssues.length === 0 ? 'Uygun' : `${doubleIssues.length} ihlal`}
              </Badge>
              {unavoidableDoubles.length > 0 && (
                <Badge variant="info" size="sm">
                  Kadro zorunlu çift: {unavoidableDoubles.length}
                </Badge>
              )}
              <Badge variant={clearedAssignments.length > 0 ? 'warning' : 'neutral'} size="sm">
                🧹 Elle boş: {clearedAssignments.length}
              </Badge>
              <Badge variant={lockedAssignments.length > 0 ? 'brand' : 'neutral'} size="sm">
                🔒 Kilitli hücre: {lockedAssignments.length}
              </Badge>
              {clearedAssignments.length > 0 && (
                <button
                  onClick={handleReleaseAllCleared}
                  className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 hover:underline"
                  title="Elle boşaltılan hücreleri yeniden doldurulabilir hale getir"
                >
                  Boşaltmaları geri al
                </button>
              )}
              <Badge variant={jokerWeeks.length > 0 ? 'brand' : 'neutral'} size="sm">
                🃏 Joker: {jokerWeeks.length > 0 ? `${jokerWeeks.length} hafta` : 'Kapalı'}
              </Badge>
              <Badge variant={doubleDutyRoster.length === 0 ? 'success' : 'brand'} size="sm">
                {doubleDutyRoster.length === 0
                  ? 'Kadro Tam Dengeli (Çift Nöbete Gerek Yok)'
                  : `Çift nöbet: ${doubleDutyRoster.length} öğretmen • ${totalDoublePoints} puan`}
              </Badge>
              <Badge
                variant={
                  violationReport.criticalCount > 0
                    ? 'danger'
                    : violationReport.warningCount > 0
                    ? 'warning'
                    : 'success'
                }
                size="sm"
              >
                Uyumluluk: %{violationReport.complianceScore}
              </Badge>
              <Button
                onClick={() => setIsViolationModalOpen(true)}
                variant="outline"
                size="sm"
                icon={<ShieldAlert className="w-3.5 h-3.5 text-rose-600" />}
              >
                Detaylı İhlal Raporu
                {violationReport.criticalCount + violationReport.warningCount > 0
                  ? ` (${violationReport.criticalCount + violationReport.warningCount})`
                  : ''}
              </Button>
            </div>
          </div>

          {!rulesSatisfied && (
            <div className="mt-3 space-y-1.5">
              {weeklyMisses.slice(0, 6).map((m, i) => (
                <p key={`wm-${i}`} className="text-[11px] text-amber-900">
                  ⚠️ <b>{m.teacherName}</b> — {m.week} haftasında nöbet almamış (haftada 1 nöbet zorunlu).
                </p>
              ))}
              {weeklyMisses.length > 6 && (
                <p className="text-[11px] text-amber-700 italic">
                  … ve {weeklyMisses.length - 6} eksik kayıt daha.
                </p>
              )}
              {doubleIssues.slice(0, 6).map((v, i) => (
                <p key={`di-${i}`} className="text-[11px] text-rose-900">
                  ⛔ <b>{v.teacherName}</b> — {v.week}: {v.type} ({v.days}).
                </p>
              ))}
              {doubleIssues.length > 6 && (
                <p className="text-[11px] text-rose-700 italic">
                  … ve {doubleIssues.length - 6} ihlal daha.
                </p>
              )}
              {unavoidableDoubles.slice(0, 6).map((v, i) => (
                <p key={`ud-${i}`} className="text-[11px] text-sky-900">
                  ℹ️ <b>{v.teacherName}</b> — {v.week}: {v.days} (kadro zorunluluğu: {v.block} bloğunda
                  haftalık nöbet sayısı öğretmen sayısından fazla olduğu için çift nöbet kaçınılmaz).
                </p>
              ))}
              {unavoidableDoubles.length > 6 && (
                <p className="text-[11px] text-sky-700 italic">
                  … ve {unavoidableDoubles.length - 6} kadro zorunlu çift nöbet daha.
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 1. HAFTA GÖRÜNÜMÜ */}
      {plan && onApplySwap && (
        <SwapRequestsCard plan={plan} teachers={teachers} onApplySwap={onApplySwap} />
      )}

      {activeViewTab === 'week' && (
        <div className="space-y-4">
          {/* Hafta Seçim Navigasyonu & Çift Nöbet Vurgulama Barı */}
          <Card className="p-4 bg-gradient-to-r from-slate-50 via-white to-slate-50 border-slate-200">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              {/* Hafta Seçici Düğmeler */}
              <div className="flex items-center gap-2 overflow-x-auto py-1">
                <span className="text-xs font-bold text-slate-500 uppercase shrink-0">Hafta Seçiniz:</span>
                {weekGroups.map((group, idx) => (
                  <button
                    key={group.weekIndex}
                    onClick={() => setSelectedWeekIdx(idx)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-all flex items-center gap-1.5 shrink-0 ${
                      selectedWeekIdx === idx
                        ? 'bg-indigo-600 text-white shadow-md ring-2 ring-indigo-200'
                        : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <span>📌 {group.weekIndex}. Hafta</span>
                    <span className="text-[10px] opacity-80 font-normal">
                      ({formatDateTR(group.startDate)} — {formatDateTR(group.endDate)})
                    </span>
                  </button>
                ))}
              </div>

              {/* Çift Nöbetçi İkaz Kartı */}
              {doubleDutyTeachers.length > 0 ? (
                <div className="flex items-center gap-2 px-3.5 py-2 bg-amber-50 border border-amber-200 rounded-2xl text-xs shrink-0">
                  <span className="text-amber-800 font-extrabold flex items-center gap-1">
                    ⚡ Bu Haftanın Çift Nöbetçileri ({doubleDutyTeachers.length} Kişi):
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {doubleDutyTeachers.map((d) => (
                      <span key={d.teacher?.id} className="bg-amber-100 text-amber-900 border border-amber-300 font-bold px-2 py-0.5 rounded-lg text-[11px]">
                        {d.teacher?.name} (2 Nöbet)
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1 bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-100">
                  ✓ Bu hafta tüm öğretmenler tek nöbet tutmaktadır.
                </div>
              )}

              {activeJokerId && (
                <div className="text-[11px] text-purple-800 font-bold flex items-center gap-1.5 bg-purple-50 px-3 py-1.5 rounded-xl border border-purple-200">
                  🃏 Bu Haftanın Jokeri: <b>{jokerNameOf(activeJokerId)}</b>
                  <span className="font-normal text-purple-700">(destek/dinlenme — normal nöbete yazılmadı)</span>
                </div>
              )}
              {!isTableLocked && activeWeekKey && (
                <label className="text-[11px] font-bold text-purple-900 flex items-center gap-1.5 bg-white border border-purple-200 px-2.5 py-1.5 rounded-xl">
                  🃏 Joker Seç:
                  <select
                    value={activeJokerId || ''}
                    onChange={(e) => handleSetJoker(activeWeekKey, e.target.value)}
                    className="bg-transparent text-[11px] font-bold text-purple-900 outline-none cursor-pointer max-w-[190px]"
                    title="Bu haftanın joker (destek/dinlenme) öğretmenini elle seç"
                  >
                    <option value="">Joker yok</option>
                    {teachers
                      .filter(
                        (t) =>
                          t.active && !hasFullWeekExemption(t).exempt && t.role !== 'Müdür Yardımcısı'
                      )
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                  </select>
                </label>
              )}
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="px-4 pt-3 pb-1 flex items-center justify-between gap-2 flex-wrap">
              <p className="text-[11px] text-slate-400">
                💡 <b>İpucu:</b> Bir öğretmeni sürükleyip başka bir nöbet hücresinin üzerine bırakarak yer değiştirebilirsiniz (kilitli görevler sürüklenemez).
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse min-w-[800px]">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase">
                  <tr>
                    <th className="p-3.5 w-48 border-r border-slate-200">Nöbet Alanı</th>
                    {weekDates.map((dStr) => (
                      <th key={dStr} className="p-3.5 text-center border-r border-slate-200 last:border-r-0">
                        <div>{getDayNameTR(dStr)}</div>
                        <div className="text-[10px] font-normal text-slate-400">{formatDateTR(dStr)}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
                  {/* Nöbetçi Müdür Yardımcısı Satırı */}
                  <tr className="bg-indigo-50/70 border-b-2 border-indigo-200">
                    <td className="p-3.5 border-r border-indigo-200 bg-indigo-100/50">
                      <div className="font-extrabold text-indigo-950 text-xs flex items-center gap-1.5">
                        <span>👔 Nöbetçi Müdür Yrd.</span>
                      </div>
                      <div className="text-[10px] text-indigo-700 font-semibold mt-0.5">Yönetim & Denetim</div>
                    </td>
                    {weekDates.map((dStr) => {
                      const mebHoliday = calendar.find((h) => dStr >= h.startDate && dStr <= h.endDate && h.isNoDutyDay);
                      if (mebHoliday) {
                        return (
                          <td key={dStr} className="p-2 border-r border-indigo-200 text-center text-rose-700 font-bold text-xs bg-rose-50/60 align-middle">
                            — Resmi Tatil —
                          </td>
                        );
                      }
                      const vpName = getDutyVicePrincipalName(dStr, teachers, plan?.assignments, school?.mudurYrdAdi);
                      return (
                        <td key={dStr} className="p-2 border-r border-indigo-200 text-center align-middle">
                          <div className="p-2 rounded-xl bg-white border border-indigo-200 shadow-sm">
                            <span className="font-extrabold text-indigo-950 text-xs block truncate">{vpName}</span>
                            <span className="text-[10px] text-indigo-600 font-semibold block">Müdür Yardımcısı</span>
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  {areas.map((area) => (
                    <tr key={area.id} className="hover:bg-slate-50/50 transition-colors">
                      <td className="p-3.5 border-r border-slate-100 bg-slate-50/30">
                        <div className="font-bold text-slate-900">{area.name}</div>
                        <div className="text-[10px] text-slate-400 font-semibold mt-0.5">
                          <span>{area.block}</span>
                        </div>
                      </td>

                      {weekDates.map((dStr) => {
                        const mebHoliday = calendar.find(
                          (h) => dStr >= h.startDate && dStr <= h.endDate && h.isNoDutyDay
                        );

                        if (mebHoliday) {
                          return (
                            <td key={dStr} className="p-2 border-r border-slate-100 last:border-r-0 bg-rose-50/40 align-middle">
                              <div className="p-2.5 rounded-xl border border-rose-200 bg-rose-50 text-center">
                                <span className="text-[10px] font-extrabold text-rose-700 block uppercase tracking-wider">
                                  🏛️ MEB RESMİ TATİL
                                </span>
                                <span className="text-[11px] font-bold text-rose-900 block truncate mt-0.5">
                                  {mebHoliday.title}
                                </span>
                                <span className="text-[10px] text-rose-600 italic block mt-0.5">
                                  Nöbet Verilmez
                                </span>
                              </div>
                            </td>
                          );
                        }

                        const assignment = plan.assignments.find(
                          (a) => a.date === dStr && a.areaId === area.id
                        );

                        if (!assignment) {
                          return (
                            <td key={dStr} className="p-3 text-center border-r border-slate-100 text-slate-300">
                              -
                            </td>
                          );
                        }

                        const teacherObj = assignment.teacherId ? teachers.find((t) => t.id === assignment.teacherId) : null;
                        const isSpecialBlock = teacherObj
                          ? teacherObj.fixedBlock === 'Okul Öncesi' ||
                            teacherObj.fixedBlock === 'Anaokulu' ||
                            teacherObj.fixedBlock === 'Özel Eğitim' ||
                            teacherObj.branch.toLowerCase().includes('anasınıfı') ||
                            teacherObj.branch.toLowerCase().includes('okul öncesi') ||
                            teacherObj.branch.toLowerCase().includes('özel eğitim')
                          : false;

                        const isDoubleDutyInWeek =
                          assignment.teacherId &&
                          (weeklyTeacherDutyCounts[assignment.teacherId] || 0) > 1 &&
                          !isSpecialBlock;

                        return (
                          <td
                            key={dStr}
                            className={`p-2 border-r border-slate-100 last:border-r-0 align-top ${
                              dragOverId === assignment.id ? 'bg-indigo-50/70' : ''
                            }`}
                          >
                            <div
                              draggable={!!assignment.teacherId && !assignment.isLocked && !isTableLocked}
                              onDragStart={(e) => {
                                setDragFromId(assignment.id);
                                e.dataTransfer.effectAllowed = 'move';
                                try {
                                  e.dataTransfer.setData('text/plain', assignment.id);
                                } catch {
                                  /* IE/Edge uyumu */
                                }
                              }}
                              onDragEnd={() => {
                                setDragFromId(null);
                                setDragOverId(null);
                              }}
                              onDragOver={(e) => {
                                if (!dragFromId || dragFromId === assignment.id) return;
                                e.preventDefault();
                                e.dataTransfer.dropEffect = 'move';
                                setDragOverId(assignment.id);
                              }}
                              onDragLeave={() => {
                                if (dragOverId === assignment.id) setDragOverId(null);
                              }}
                              onDrop={(e) => {
                                e.preventDefault();
                                if (dragFromId) handleSwapTeachers(dragFromId, assignment.id);
                              }}
                              className={`p-2.5 rounded-xl border transition-all flex flex-col justify-between h-full group ${
                                assignment.manuallyCleared
                                  ? 'bg-slate-50 border-dashed border-slate-300'
                                  : assignment.isLocked
                                  ? 'bg-amber-50/60 border-amber-200'
                                  : assignment.conflictLevel === 'critical'
                                  ? 'bg-rose-50 border-rose-200'
                                  : dragOverId === assignment.id
                                  ? 'bg-indigo-50 border-indigo-400 ring-2 ring-indigo-200'
                                  : dragFromId === assignment.id
                                  ? 'bg-indigo-50/60 border-indigo-300 opacity-70 cursor-grabbing'
                                  : 'bg-white border-slate-200/80 hover:border-indigo-300 hover:shadow-subtle'
                              } ${!!assignment.teacherId && !assignment.isLocked && !isTableLocked ? 'cursor-grab' : ''}`}
                            >
                              <div className="flex items-start justify-between gap-1 mb-1.5">
                                <div>
                                  <span
                                    className={`font-bold text-xs truncate block ${
                                      assignment.manuallyCleared ? 'text-slate-400 italic' : 'text-slate-900'
                                    }`}
                                  >
                                    {assignment.manuallyCleared
                                      ? '🧹 Elle Boşaltıldı'
                                      : assignment.teacherName || '— Boş —'}
                                  </span>
                                  {assignment.manuallyCleared && (
                                    <span className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded-md bg-slate-200 text-slate-700 text-[9px] font-black tracking-wide border border-slate-300">
                                      BOŞ BIRAKILDI 🔒
                                    </span>
                                  )}
                                  {doubleDutyInfo[assignment.id] && (
                                    <span
                                      title={
                                        doubleDutyInfo[assignment.id].pair
                                          ? `Bu öğretmenin bu haftaki diğer nöbeti: ${doubleDutyInfo[assignment.id].pair}${
                                              assignment.teacherId && doubleStats[assignment.teacherId]
                                                ? ` • Toplam çift nöbet puanı: ${doubleStats[assignment.teacherId].points}`
                                                : ''
                                            }`
                                          : 'Yönetici tarafından çift nöbet olarak işaretlendi'
                                      }
                                      className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded-md bg-gradient-to-r from-orange-500 to-amber-500 text-white text-[9px] font-black tracking-wide shadow-sm"
                                    >
                                      <span className="bg-white/30 rounded px-1 leading-none py-0.5">⚡²</span>
                                      <span>
                                        ÇİFT NÖBET{' '}
                                        {doubleDutyInfo[assignment.id].count >= 2
                                          ? `${doubleDutyInfo[assignment.id].index}/${doubleDutyInfo[assignment.id].count}`
                                          : '(elle)'}
                                      </span>
                                      {doubleDutyInfo[assignment.id].pair && (
                                        <span className="font-bold opacity-95">
                                          · {doubleDutyInfo[assignment.id].pair}
                                        </span>
                                      )}
                                    </span>
                                  )}
                                  {assignment.manualDoubleDutyOff && (
                                    <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-slate-500 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded-md mt-1">
                                      Çift nöbet sayılmadı
                                    </span>
                                  )}
                                  {isDoubleDutyInWeek && !doubleDutyInfo[assignment.id] && (
                                    <span className="inline-flex items-center gap-0.5 text-[9px] font-black text-orange-900 bg-orange-100 border border-orange-300 px-1.5 py-0.5 rounded-md mt-1">
                                      ⚡² Çift Nöbet (2. Görev)
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    onClick={() =>
                                      assignment.manuallyCleared
                                        ? handleRestoreCleared(assignment.id)
                                        : handleClearAssignment(assignment.id)
                                    }
                                    className={`transition-colors ${
                                      assignment.manuallyCleared
                                        ? 'text-slate-500 hover:text-indigo-600'
                                        : 'text-slate-400 hover:text-rose-600'
                                    }`}
                                    title={
                                      assignment.manuallyCleared
                                        ? 'Boşaltmayı Geri Al (Yeniden Planlanabilir)'
                                        : 'Hücreyi Temizle (Nöbeti Boşalt)'
                                    }
                                  >
                                    {assignment.manuallyCleared ? (
                                      <RotateCcw className="w-3.5 h-3.5" />
                                    ) : (
                                      <Eraser className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100" />
                                    )}
                                  </button>
                                  <button
                                    onClick={() =>
                                      assignment.manualDoubleDutyOff
                                        ? handleResetDoubleDutyFlag(assignment.id)
                                        : handleToggleManualDoubleDuty(assignment.id)
                                    }
                                    className={`transition-colors ${
                                      assignment.manualDoubleDuty
                                        ? 'text-orange-500'
                                        : assignment.manualDoubleDutyOff
                                        ? 'text-slate-500 hover:text-orange-500'
                                        : 'text-slate-400 hover:text-orange-500'
                                    }`}
                                    title={
                                      assignment.manualDoubleDuty
                                        ? 'Çift Nöbet İşaretini Kaldır (Sayaçtan Düş)'
                                        : assignment.manualDoubleDutyOff
                                        ? 'Otomatik Çift Nöbet Tespitini Geri Aç'
                                        : 'Çift Nöbet Olarak İşaretle'
                                    }
                                  >
                                    <Repeat
                                      className={`w-3.5 h-3.5 ${
                                        assignment.manualDoubleDuty
                                          ? ''
                                          : 'opacity-0 group-hover:opacity-100'
                                      }`}
                                    />
                                  </button>
                                  <button
                                    onClick={() => handleToggleLock(assignment.id)}
                                    className="text-slate-400 hover:text-amber-600 transition-colors"
                                    title={assignment.isLocked ? 'Kilidi Aç' : 'Görevi Kilitle'}
                                  >
                                    {assignment.isLocked ? (
                                      <Lock className="w-3.5 h-3.5 text-amber-600" />
                                    ) : (
                                      <Unlock className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100" />
                                    )}
                                  </button>
                                  {assignment.explanation && (
                                    <button
                                      onClick={() => setExplanationAssignment(assignment)}
                                      className="text-indigo-400 hover:text-indigo-700 transition-colors"
                                      title="Atama Nedenini Gör"
                                    >
                                      <HelpCircle className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center justify-between text-[10px] pt-1 border-t border-slate-100 text-slate-400">
                                <span>{assignment.teacherRole}</span>
                                <button
                                  onClick={() => {
                                    setEditingAssignment(assignment);
                                    setSelectedTeacherForEdit(assignment.teacherId || '');
                                  }}
                                  className="text-indigo-600 hover:underline font-bold"
                                >
                                  Değiştir
                                </button>
                              </div>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* 2. GÜN GÖRÜNÜMÜ */}
      {activeViewTab === 'day' && (
        <div className="space-y-4">
          {/* Day Selector */}
          <div className="flex items-center justify-between p-3 bg-white border border-slate-200 rounded-2xl">
            <div className="flex items-center gap-2 overflow-x-auto py-1">
              {uniqueDates.map((dStr) => (
                <button
                  key={dStr}
                  onClick={() => setSelectedDate(dStr)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 ${
                    currentDate === dStr
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {formatDateTR(dStr)} ({getDayNameTR(dStr).slice(0, 3)})
                </button>
              ))}
            </div>
          </div>

          {/* Nöbetçi Müdür Yardımcısı Card */}
          <div className="p-4 rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-lg">
                👔
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700 block">
                  Günün Nöbetçi Müdür Yardımcısı
                </span>
                <span className="text-sm font-extrabold text-indigo-950 block">
                  {getDutyVicePrincipalName(currentDate, teachers, plan?.assignments, school?.mudurYrdAdi)}
                </span>
              </div>
            </div>
            <Badge variant="brand" size="sm">
              Nöbet İdare & Denetim
            </Badge>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {plan.assignments
              .filter((a) => a.date === currentDate)
              .map((assignment) => (
                <Card
                  key={assignment.id}
                  className={`p-4 flex items-center justify-between ${
                    assignment.manuallyCleared ? 'border-dashed border-slate-300 bg-slate-50' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-slate-900">{assignment.areaName}</span>
                      {assignment.manuallyCleared && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-200 border border-slate-300 text-slate-700 text-[10px] font-black">
                          🧹 BOŞ BIRAKILDI 🔒
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Nöbetçi:{' '}
                      {assignment.manuallyCleared ? (
                        <b className="text-slate-400 font-bold italic">Elle boşaltıldı (nöbet yok)</b>
                      ) : (
                        <b className="text-indigo-900 font-bold">{assignment.teacherName}</b>
                      )}{' '}
                      {!assignment.manuallyCleared && <span>({assignment.teacherRole})</span>}
                      {doubleDutyInfo[assignment.id] && (
                        <span className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-gradient-to-r from-orange-500 to-amber-500 text-white text-[10px] font-black">
                          <span className="bg-white/30 rounded px-1 leading-none py-0.5">⚡²</span>
                          ÇİFT NÖBET{' '}
                          {doubleDutyInfo[assignment.id].count >= 2
                            ? `${doubleDutyInfo[assignment.id].index}/${doubleDutyInfo[assignment.id].count}`
                            : '(elle)'}
                          {doubleDutyInfo[assignment.id].pair && (
                            <span className="opacity-95">· {doubleDutyInfo[assignment.id].pair}</span>
                          )}
                        </span>
                      )}
                    </p>
                    {assignment.explanation && (
                      <p className="text-[11px] text-slate-400 mt-1 italic">
                        "{assignment.explanation}"
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() =>
                        assignment.manuallyCleared
                          ? handleRestoreCleared(assignment.id)
                          : handleClearAssignment(assignment.id)
                      }
                      className={`p-2 rounded-xl ${
                        assignment.manuallyCleared
                          ? 'text-slate-500 hover:text-indigo-600'
                          : 'text-slate-400 hover:text-rose-600'
                      }`}
                      title={
                        assignment.manuallyCleared
                          ? 'Boşaltmayı Geri Al'
                          : 'Hücreyi Temizle (Nöbeti Boşalt)'
                      }
                    >
                      {assignment.manuallyCleared ? (
                        <RotateCcw className="w-4 h-4" />
                      ) : (
                        <Eraser className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      onClick={() => handleToggleLock(assignment.id)}
                      className="p-2 text-slate-400 hover:text-amber-600 rounded-xl"
                      title={assignment.isLocked ? 'Kilidi Aç' : 'Kilitle'}
                    >
                      {assignment.isLocked ? (
                        <Lock className="w-4 h-4 text-amber-600" />
                      ) : (
                        <Unlock className="w-4 h-4" />
                      )}
                    </button>
                    <Button
                      onClick={() => {
                        setEditingAssignment(assignment);
                        setSelectedTeacherForEdit(assignment.teacherId || '');
                      }}
                      variant="outline"
                      size="sm"
                    >
                      Değiştir
                    </Button>
                  </div>
                </Card>
              ))}
          </div>
        </div>
      )}

      {/* 3. ALAN BAZLI GÖRÜNÜM */}
      {activeViewTab === 'area' && (
        <div className="space-y-6">
          {areas.map((area) => {
            const areaDuties = plan.assignments.filter((a) => a.areaId === area.id);
            return (
              <Card key={area.id} className="p-5">
                <div className="flex items-center justify-between mb-3 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="font-extrabold text-slate-900 text-sm">{area.name}</h3>
                    <p className="text-xs text-slate-400">{area.block}</p>
                  </div>
                  <Badge variant="neutral" size="sm">
                    Toplam {areaDuties.length} Nöbet
                  </Badge>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                  {areaDuties.map((d) => (
                    <div
                      key={d.id}
                      className="p-2.5 bg-slate-50 rounded-xl border border-slate-200/80 text-xs"
                    >
                      <span className="text-[10px] text-slate-400 font-bold block">
                        {formatDateTR(d.date)} ({getDayNameTR(d.date).slice(0, 3)})
                      </span>
                      <span className="font-bold text-slate-900 block truncate mt-0.5">
                        {d.teacherName}
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* 4. ÖĞRETMEN BAZLI GÖRÜNÜM — sıra: İlkokul (şube), branş altta, Okul Öncesi, Özel Eğitim, İdare */}
      {activeViewTab === 'teacher' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sortTeachersForReport(teachers.filter((t) => t.active)).map((t) => {
            const teacherDuties = plan.assignments.filter((a) => a.teacherId === t.id);
            return (
              <Card key={t.id} className="p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="min-w-0">
                    <h4 className="font-bold text-sm text-slate-900 truncate">{t.name}</h4>
                    <p className="text-[11px] text-slate-400 truncate">
                      {t.sinifSube ? `${t.sinifSube} • ` : ''}
                      {t.branch}
                    </p>
                  </div>
                  <Badge variant={teacherDuties.length === 0 ? 'danger' : 'brand'} size="sm">
                    {teacherDuties.length === 0 ? '0 Nöbet' : `${teacherDuties.length} Nöbet`}
                  </Badge>
                </div>

                  <div className="space-y-1 mt-3">
                    {teacherDuties.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">Bu dönemde nöbet atanmadı.</p>
                    ) : (
                      teacherDuties.map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center justify-between p-2 rounded-lg bg-slate-50 text-xs"
                        >
                          <span>{formatDateTR(d.date)} ({getDayNameTR(d.date).slice(0, 3)})</span>
                          <span className="font-bold text-slate-700 truncate max-w-[140px]">
                            {d.areaName}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </Card>
              );
            })}
        </div>
      )}

      {/* ÇİFT NÖBET LİSTESİ MODALI */}
      <Modal
        isOpen={isDoubleDutyModalOpen}
        onClose={() => setIsDoubleDutyModalOpen(false)}
        title="Çift Nöbet (Ek Görev) Listesi"
        description={`${plan.title} • Çift nöbetler ana çizelgede TURUNCU renkle işaretlenir.`}
        maxWidth="4xl"
      >
        <div className="space-y-4">
          <div
            className={`p-4 rounded-2xl border ${
              doubleDutyRoster.length === 0
                ? 'bg-emerald-50 border-emerald-200'
                : 'bg-orange-50 border-orange-200'
            }`}
          >
            <p className="text-sm font-extrabold text-slate-900">
              {doubleDutyRoster.length === 0
                ? '✅ Kadro Tam Dengeli (Çift Nöbete Gerek Yok)'
                : `🔁 ${doubleDutyRoster.length} öğretmen çift nöbet tutuyor • Toplam ${totalDoublePoints} çift nöbet puanı`}
            </p>
            <p className="text-[11px] text-slate-600 mt-1">
              Çift nöbetten muaf tutulan öğretmen: <b>{doubleDutyExemptTeachers.length} kişi</b>. Muafiyet, öğretmen kartındaki
              “Çift Nöbetten Muaf” anahtarı ile verilir ve bu öğretmenlere aynı hafta ikinci nöbet yazılmaz.
            </p>
            <p className="text-[11px] text-slate-600 mt-1">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-gradient-to-r from-orange-500 to-amber-500 text-white text-[9px] font-black mr-1">
                <span className="bg-white/30 rounded px-1 leading-none py-0.5">⚡²</span>
                ÇİFT NÖBET 1/2 · Pzt + Per
              </span>
              rozeti, o hafta <b>iki nöbeti</b> olan öğretmenin <b>her iki nöbetinde</b> görünür. Rozetteki <b>1/2</b>
              kaçıncı nöbet olduğunu, <b>Pzt + Per</b> ise o haftaki nöbet günlerini gösterir. Fare ile üzerine
              gelindiğinde öğretmenin toplam çift nöbet puanı görünür.
            </p>
          </div>

          {doubleDutyRoster.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-6">
              Bu planda hiç çift nöbet yok — kadro tam dengeli çalıştı.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase">
                  <tr>
                    <th className="p-3">Sıra</th>
                    <th className="p-3">Ad Soyad</th>
                    <th className="p-3">Branş</th>
                    <th className="p-3">Rol</th>
                    <th className="p-3 text-center">Çift Nöbet</th>
                    <th className="p-3 text-center">Puan</th>
                    <th className="p-3">Muaf mı?</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                  {doubleDutyRoster.map(([id, s], idx) => (
                    <tr key={id} className="hover:bg-slate-50 transition-colors">
                      <td className="p-3 text-slate-400 font-bold">{idx + 1}</td>
                      <td className="p-3 font-bold text-slate-900">{s.name}</td>
                      <td className="p-3 text-slate-500">{s.branch}</td>
                      <td className="p-3">{s.role}</td>
                      <td className="p-3 text-center">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-orange-500 text-white text-[10px] font-black">
                          {s.count}x
                        </span>
                      </td>
                      <td className="p-3 text-center font-black text-orange-700">{s.points}</td>
                      <td className="p-3">
                        {s.exempt ? (
                          <Badge variant="warning" size="sm">Muaf</Badge>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {jokerWeeks.length > 0 && (
            <div className="pt-3 border-t border-slate-100">
              <h4 className="text-xs font-bold uppercase tracking-wider text-purple-700 mb-2">
                🃏 Joker Nöbeti (Destek / Dinlenme)
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-purple-50 border-b border-purple-200 text-purple-700 font-bold uppercase">
                    <tr>
                      <th className="p-2.5">Sıra</th>
                      <th className="p-2.5">Hafta</th>
                      <th className="p-2.5">Joker Öğretmen</th>
                      <th className="p-2.5">Branş</th>
                      <th className="p-2.5 text-center">Kaç Kez Joker?</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                    {jokerWeeks.map(([wk, id], idx) => {
                      const t = teachers.find((x) => x.id === id);
                      return (
                        <tr key={wk}>
                          <td className="p-2.5 text-slate-400 font-bold">{idx + 1}</td>
                          <td className="p-2.5">{weekLabelOf(wk)}</td>
                          <td className="p-2.5 font-bold text-purple-900">{t?.name || '-'}</td>
                          <td className="p-2.5 text-slate-500">{t?.branch || '-'}</td>
                          <td className="p-2.5 text-center font-black text-purple-700">{jokerCounts[id] || 0}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-3 border-t border-slate-100">
            <span className="text-[11px] text-slate-400">
              Puan = nöbet alanı zorluk ağırlığı toplamı (çift nöbet turu başına)
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={handleExportDoubleDutyExcel}>
                Excel Olarak Kaydet
              </Button>
              <Button variant="primary" size="sm" onClick={() => setIsDoubleDutyModalOpen(false)}>
                Kapat
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Explanation Modal ("Neden bu öğretmen atandı?") */}
      {explanationAssignment && (
        <Modal
          isOpen={!!explanationAssignment}
          onClose={() => setExplanationAssignment(null)}
          title="Yapay Zeka Atama Gerekçesi"
          description={`${explanationAssignment.teacherName} • ${explanationAssignment.areaName} (${formatDateTR(explanationAssignment.date)})`}
        >
          <div className="space-y-4">
            <div className="p-4 bg-indigo-50/70 border border-indigo-100 rounded-2xl text-xs text-indigo-950 leading-relaxed space-y-2">
              <p className="font-semibold text-indigo-900 text-sm">
                🤖 Algoritma Açıklaması:
              </p>
              <p className="italic">{explanationAssignment.explanation}</p>
            </div>

            <div className="space-y-1.5 text-xs text-slate-600">
              <p>• <b>Tarih & Gün:</b> {formatDateTR(explanationAssignment.date)} - {explanationAssignment.dayName}</p>
              <p>• <b>Görev Yeri:</b> {explanationAssignment.areaName} (Zorluk: {explanationAssignment.areaDifficulty}/5)</p>
              <p>• <b>Kilit Durumu:</b> {explanationAssignment.isLocked ? 'Kilitli Görev 🔒' : 'Açık / Optimize Edilebilir 🔓'}</p>
            </div>

            <div className="text-right pt-2">
              <Button onClick={() => setExplanationAssignment(null)} variant="primary" size="sm">
                Anladım
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Manual Edit Assignment Modal */}
      {editingAssignment && (
        <Modal
          isOpen={!!editingAssignment}
          onClose={() => setEditingAssignment(null)}
          title="Nöbetçiyi Manuel Değiştir"
          description={`${editingAssignment.areaName} — ${formatDateTR(editingAssignment.date)} (${editingAssignment.dayName})`}
        >
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                Atanacak Öğretmen Seçin
              </label>
              <select
                value={selectedTeacherForEdit}
                onChange={(e) => setSelectedTeacherForEdit(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl outline-none font-bold bg-white"
              >
                <option value="">Öğretmen Seçiniz...</option>
                {teachers
                  .filter((t) => t.active)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.branch} - {t.role})
                    </option>
                  ))}
              </select>
            </div>

            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 leading-relaxed">
              ℹ️ <b>Bilgi:</b> Manuel yapılan değişiklikler otomatik olarak kilitlenir (🔒) ve yeniden optimizasyonda korunur.
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
              <Button onClick={() => setEditingAssignment(null)} variant="outline" size="sm">
                Vazgeç
              </Button>
              <Button onClick={handleSaveManualAssignment} variant="primary" size="sm">
                Değişikliği Kaydet
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Plan Arşivi ve Geçmiş Hesaplamalar Modalı */}
      <Modal
        isOpen={isArchiveModalOpen}
        onClose={() => setIsArchiveModalOpen(false)}
        title="Nöbet Plan Arşivi ve Geçmiş Hesaplama Merkezi"
        maxWidth="4xl"
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-500">
              Okulunuz için daha önce hesaplanmış ve kaydedilmiş tüm nöbet planları. İşlem yapmak istediğiniz planı seçebilir, onaylayabilir veya kalıcı olarak silebilirsiniz.
            </p>
            {savedPlans.length > 0 && onClearAllPlans && (
              <button
                onClick={() => {
                  if (confirm('Tüm arşivlenmiş ve kaydedilmiş planlar kalıcı olarak silinecektir. Emin misiniz?')) {
                    onClearAllPlans();
                  }
                }}
                className="text-xs font-bold text-rose-600 hover:underline shrink-0"
              >
                🗑️ Tüm Arşivi Temizle
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto space-y-2.5 pr-1">
            {savedPlans.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                Arşivlenmiş veya kaydedilmiş geçmiş plan bulunmuyor.
              </p>
            ) : (
              [...savedPlans]
                .sort((a, b) => b.startDate.localeCompare(a.startDate))
                .map((p) => {
                const isActive = plan?.id === p.id;
                return (
                  <div
                    key={p.id}
                    className={`p-3.5 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isActive
                        ? 'border-indigo-600 bg-indigo-50/60 ring-2 ring-indigo-200'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-slate-900">
                          📅 {planTitleForMonth(p.startDate)}
                        </span>
                        <Badge
                          variant={
                            p.status === 'published'
                              ? 'success'
                              : p.status === 'archived'
                              ? 'neutral'
                              : 'warning'
                          }
                          size="sm"
                        >
                          {p.status === 'published'
                            ? 'Yayında'
                            : p.status === 'archived'
                            ? 'Arşivlendi'
                            : 'Taslak (Onay Bekliyor)'}
                        </Badge>
                        {isActive && (
                          <Badge variant="brand" size="sm">
                            Aktif Ekran
                          </Badge>
                        )}
                      </div>

                      <div className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-semibold text-slate-700">
                          🕒 Hesaplama: {formatDateTimeTR(p.createdAt)}
                        </span>
                        <span>
                          🗓️ {formatDateTR(p.startDate)} — {formatDateTR(p.endDate)}
                        </span>
                        <span className="font-bold text-indigo-600">
                          • {p.assignments.length} nöbet
                        </span>
                        <span className="font-bold text-indigo-600">
                          • Adalet Skoru: %{p.fairnessScore?.overallScore ?? '—'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      {onOpenExportForPlan && (
                        <Button
                          onClick={() => {
                            onOpenExportForPlan(p.id);
                            setIsArchiveModalOpen(false);
                          }}
                          variant="outline"
                          size="sm"
                        >
                          📄 Yazdır / PDF
                        </Button>
                      )}
                      <Button
                        onClick={() => void copyShareLinkForPlan(p)}
                        disabled={isSharePublishing}
                        variant="outline"
                        size="sm"
                      >
                        🔗 Linki Kopyala
                      </Button>
                      {!isActive && onSelectPlanFromArchive && (
                        <Button
                          onClick={() => {
                            onSelectPlanFromArchive(p.id);
                            setIsArchiveModalOpen(false);
                          }}
                          variant="outline"
                          size="sm"
                        >
                          Görüntüle & Yükle
                        </Button>
                      )}
                      {!isActive &&
                        plan &&
                        p.status === 'published' &&
                        p.assignments.some(
                          (a) => a.date < plan.startDate && !plan.assignments.some((pa) => pa.date === a.date)
                        ) && (
                        <Button
                          onClick={() => {
                            handleMergeWithEarlierPlan(p);
                            setIsArchiveModalOpen(false);
                          }}
                          variant="outline"
                          size="sm"
                          className="border-emerald-300 text-emerald-800 bg-emerald-50 hover:bg-emerald-100"
                          title="Bu plandaki görevleri mevcut açık çizelgeyle birleştirir"
                        >
                          🔗 Mevcut Çizelgeyle Birleştir
                        </Button>
                      )}
                      {p.status === 'draft' && (
                        <Button
                          onClick={() => {
                            if (!confirmPublishIfClean(p)) return;
                            onUpdatePlan({ ...p, status: 'published' });
                            alert(`"${p.title}" başarıyla onaylandı ve yayınlandı!`);
                          }}
                          variant="success"
                          size="sm"
                        >
                          İncele & Onayla
                        </Button>
                      )}
                      {onArchivePlan && (
                        <button
                          onClick={() => onArchivePlan(p.id)}
                          className="text-xs text-slate-500 hover:text-slate-900 underline font-semibold px-1"
                        >
                          {p.status === 'archived' ? 'Arşivden Çıkar' : 'Arşive Kaldır'}
                        </button>
                      )}
                      {onDeletePlan && (
                        <button
                          onClick={() => {
                            if (confirm(`"${p.title}" planını kalıcı olarak silmek istediğinizden emin misiniz? Bu işlem geri alınamaz.`)) {
                              onDeletePlan(p.id);
                            }
                          }}
                          className="text-xs text-rose-600 hover:text-rose-800 font-bold underline px-1"
                          title="Kalıcı Olarak Sil"
                        >
                          Sil
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="text-right pt-3 border-t border-slate-100">
            <Button onClick={() => setIsArchiveModalOpen(false)} variant="primary" size="sm">
              Kapat
            </Button>
          </div>
        </div>
      </Modal>

      {/* Plan İnceleme ve Onay Modalı */}
      <Modal
        isOpen={isApprovalModalOpen}
        onClose={() => setIsApprovalModalOpen(false)}
        title="Nöbet Çizelgesi Resmi İnceleme ve Onay Ekranı"
        maxWidth="2xl"
      >
        <div className="space-y-4">
          <div className="p-4 bg-indigo-50/70 rounded-2xl border border-indigo-100 space-y-2">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-indigo-900 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-indigo-600" />
              <span>Resmi Onay Özeti</span>
            </h4>
            <div className="text-xs text-indigo-950 space-y-1.5 leading-relaxed">
              <p>• <b>Çizelge Başlığı:</b> {plan.title}</p>
              <p>• <b>Hesaplama Tarihi & Saati:</b> {formatDateTimeTR(plan.createdAt)}</p>
              <p>• <b>Tarih Aralığı:</b> {formatDateTR(plan.startDate)} — {formatDateTR(plan.endDate)}</p>
              <p>• <b>Atanan Toplam Görev:</b> {plan.assignments.length} Nöbet Görevi ({emptySlotCount} boş yuva)</p>
              <p>• <b>Adalet ve Eşitlik Skoru:</b> %{plan.fairnessScore?.overallScore ?? '—'} ({rulesSatisfied ? 'Kurallara uygun' : `${violationReport.criticalCount} kritik ihlal`})</p>
            </div>
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer hover:bg-slate-100/70 transition-colors">
            <input
              type="checkbox"
              checked={isApprovedCheck}
              onChange={(e) => setIsApprovedCheck(e.target.checked)}
              className="w-4 h-4 text-indigo-600 rounded mt-0.5"
            />
            <span className="text-xs font-semibold text-slate-800 leading-relaxed">
              Nöbet çizelgesini detaylıca inceledim. Öğretmen dağılımını, çift nöbet döngüsünü ve dönerli rotasyonu (Bahçe-Kat) uygun buluyorum. Çizelgeyi resmi olarak onaylıyor ve öğretmen panellerinde yayınlıyorum.
            </span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <Button onClick={() => setIsApprovalModalOpen(false)} variant="outline" size="sm">
              Vazgeç
            </Button>
            <Button
              disabled={!isApprovedCheck}
              onClick={() => {
                if (!confirmPublishIfClean(plan)) return;
                onUpdatePlan({ ...plan, status: 'published' });
                setIsApprovalModalOpen(false);
                setIsApprovedCheck(false);
                alert('🎉 Nöbet çizelgesi resmi olarak onaylandı ve başarıyla yayınlandı!');
              }}
              variant="success"
              size="sm"
              icon={<Send className="w-4 h-4" />}
            >
              Planı İnceledim, Onayla ve Yayınla
            </Button>
          </div>
        </div>
      </Modal>

      {/* İhlal & Uyarı Raporu */}
      {isViolationModalOpen && (
        <ViolationReportModal
          plan={plan}
          teachers={teachers}
          areas={areas}
          hardRules={hardRules}
          calendar={calendar}
          onClose={() => setIsViolationModalOpen(false)}
        />
      )}

      {/* WhatsApp Nöbet Masası */}
      <WhatsAppDeskModal
        isOpen={isWhatsAppDeskOpen}
        onClose={() => setIsWhatsAppDeskOpen(false)}
        plan={plan}
        teachers={teachers}
        areas={areas}
        timetable={timetable}
        school={school}
        onUpdateTeacher={onUpdateTeacher}
      />
    </div>
  );
};
