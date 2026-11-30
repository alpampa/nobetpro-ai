import { DutyAssistant } from '../dutyAssistant/DutyAssistant';
import { getInitialState, getPermanentSignatures } from '../../services/storageService';
import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  Printer,
  FileSpreadsheet,
  Download,
  Share2,
  CheckCircle2,
  FileText,
  School,
  Building2,
  Mail,
  Link,
  Sparkles,
  Wand2,
  RefreshCw,
  ChevronRight,
  Presentation,
  X,
  Copy,
  MessageSquare,
  Lock,
  Calendar,
  ChevronDown,
  ChevronUp,
  Layers,
  Eye,
  EyeOff,
} from 'lucide-react';
import { DutyPlan, SchoolProfile, Teacher, DutyArea, CalendarEvent, SchoolTimetable } from '../../types';
import { WhatsAppDeskModal } from '../dutyPlans/WhatsAppDeskModal';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { ActionMenu, type ActionMenuItem } from '../../components/ui/ActionMenu';
import { generateSmartMarkdownReport } from '../../lib/reportGenerator';
import { downloadExcel } from '../../lib/excelExport';
import {
  formatDateTR,
  formatDateTimeTR,
  getDayNameTR,
  getDutyVicePrincipalName,
  groupDatesByWeek,
  getWeeklyTeacherDutyCounts,
  copyShareableLink,
  copyShareMessage,
  buildShareMessage,
  getShareUrl,
    generatePermanentShareId,
  getShortShareUrl,
  shareTitleForPlan,
  formatDistrictLine,
  sortTeachersForReport,
  toLocalDateISO,
  planTitleForMonth,
  teacherBlock,
  getActiveCalculatedPlan,
  getWeekNumber,
} from '../../lib/utils';

const weekKeyOfDate = (d: string) => {
  const dt = new Date(d + 'T00:00:00');
  return `${dt.getFullYear()}-${String(getWeekNumber(dt)).padStart(2, '0')}`;
};
import { EmailDispatchModal } from './EmailDispatchModal';
import { DirectiveModal } from './DirectiveModal';
import { SwapRequestPanel } from './SwapRequestPanel';
import { publishSharedPlan } from '../../services/shareService';
import {
  isChimeMuted,
  playChimeOncePerDay,
  setChimeMuted,
} from '../../lib/chime';
import {
  dutiesOnDateFor,
  dutyOrdinalFor,
  findAssignment,
  monthCalendarCells,
  shortAreaLabel,
  teacherDutySummary,
  weeklyDutyOrdinals,
} from '../../lib/dutyViews';
import { downloadPrintablePagesAsPdf, safePdfFileName } from '../../lib/pdfExport';
import { formatTeacherHonorific } from '../../lib/notificationText';

/** Öğretmen görünüm modları — SIRA: Benim → Gün → Hafta → Ay → A4 (kullanıcı isteği). */
type TeacherViewMode = 'mine' | 'daily' | 'weekly' | 'monthly' | 'a4';

/** "Ben kimim?" seçiminin oturum anahtarı (cihazda kalıcı veri tutmaz). */
const VIEWER_TEACHER_KEY = 'nobetpro_ai_viewer_teacher_v1';

/** A4 sayfa genişliği: 210 mm ≈ 794 px (96 dpi). Telefonda ekrana sığdırmak için kullanılır. */
const A4_PAGE_WIDTH_PX = 794;

const getTeacherViewTabs = (isAdmin: boolean): {
  id: TeacherViewMode;
  icon: string;
  short: string;
  label: string;
}[] => [
  { id: 'mine', icon: isAdmin ? '🏛️' : '👤', short: isAdmin ? 'İdare' : 'Benim', label: isAdmin ? '🏛️ İdare Masası' : '👤 Benim' },
  { id: 'daily', icon: '📋', short: 'Gün', label: '📋 Günlük' },
  { id: 'weekly', icon: '🗓️', short: 'Hafta', label: '🗓️ Haftalık' },
  { id: 'monthly', icon: '📅', short: 'Ay', label: '📅 Aylık' },
  { id: 'a4', icon: '📄', short: 'A4', label: '📄 Resmî A4' },
];

/**
 * ÇİFT NÖBET ROZETİ — KESİN KURAL
 * -------------------------------
 * Öğretmen adının SAĞ ÜST KÖŞESİNDE küçük kırmızı sayı (karesi/küpü gibi üst simge).
 * Sayı, o haftanın kaçıncı nöbeti olduğunu gösterir (1, 2, 3 …).
 * - Tek nöbeti olanlara YAZILMAZ (yalnızca haftada 2+ nöbeti olanlar işaret alır).
 * - Anasınıfı / Özel Eğitim dahil TÜM birimlerde gösterilir.
 * - Emoji/kutu DEĞİL, sade sayı: eski yazıcı ve fotokopide bozulmaz, göze batmaz.
 */
const DutyOrdinalBadge: React.FC<{ n: number; className?: string }> = ({ n, className = '' }) => (
  <span
    title={`Bu haftanın ${n}. nöbeti`}
    aria-label={`Bu haftanın ${n}. nöbeti`}
    className={`inline-block font-black text-red-600 select-none align-super leading-none ${className}`}
    style={{ fontSize: '0.68em', verticalAlign: 'super', marginLeft: '1px' }}
  >
    {n}
  </span>
);

/**
 * İDARE ONAYLI NÖBET DEĞİŞİMİ İŞARETİ (🔄)
 * --------------------------------------
 * Takas talebiyle değiştirilmiş hücrelerde (öğretmen adının yanında) görünür;
 * resmî A4 çizelgede de bulunur ve dipnotta açıklanır.
 */
const SwapApprovedMark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span
    title="İdare onaylı nöbet değişimi"
    aria-label="İdare onaylı nöbet değişimi"
    className={`select-none leading-none ${className}`}
  >
    🔄
  </span>
);

interface ExportHubViewProps {
  school: SchoolProfile;
  plan: DutyPlan | null;
  teachers: Teacher[];
  areas: DutyArea[];
  calendar?: CalendarEvent[];
  savedPlans?: DutyPlan[];
  /**
   * ÖĞRETMEN GÖRÜNÜMÜ
   * -----------------
   * Paylaşılan izleme linkiyle (#cizelge=plan-id) açılan ekranda `true` olur.
   * Bu modda YÖNETİCİ araç çubuğu (link kopyala, talimatname, e-posta gönder,
   * Excel indir, başlık bloğu) hiç render edilmez; öğretmen yalnızca resmî
   * A4 çizelgesini ve özet raporu görür. Yazdırma düğmesi üst çubukta yer alır.
   */
  teacherView?: boolean;
  /**
   * İDARE ONAY LİNKİ: WhatsApp mesajındaki `?talep={id}` ile gelindiğinde dolar.
   * Öğretmen ekranında okul idaresi onay kartı (onay kodu) açılır.
   */
  adminRequestId?: string;
  /** KİŞİSEL GÖRÜNÜM — Paylaşılan bağlantıda `#cizelge=<planId>&t=<teacherId>` varsa dolar. */
  focusTeacherId?: string;
  timetable?: SchoolTimetable;
  onUpdateTeacher?: (teacher: Teacher) => void;
  /** Yeniden planlama sihirbazını doğrudan açar */
  onOpenScheduler?: () => void;
  /** Çıktı/Rapor ekranındayken anında farklı bir adil senaryo/alternatif çizelge hesaplar */
  onRegenerateAlternative?: () => void;
}

/**
 * İMZA & MÜHÜR BLOĞU
 * ------------------
 * İmza/mühür görseli **arka katmandadır** (metinlerin arkasında). Bu sayede tarih ile
 * ad soyad arasındaki boşluk kapanır ve ıslak imza/mühür görünümü gerçekçi olur.
 * Görsel üst çizginin altına, tarih ve unvanın arkasına ortalanır; dipnota taşmaz.
 */
const SignatureBlock: React.FC<{
  date: string;
  name: string;
  title: string;
  signature?: string;
  compact: boolean;
}> = ({ date, name, title, signature, compact }) => (
  <div
    className={`relative text-center border-t border-black ${
      compact ? 'w-44 pt-1.5' : 'w-52 pt-2'
    }`}
  >
    {/* ARKA KATMAN — İMZA / MÜHÜR GÖRSELİ */}
    {signature && (
      <img
        src={signature}
        alt="İmza"
        aria-hidden="true"
        className={`absolute left-1/2 -translate-x-1/2 top-1/2 -translate-y-1/2 object-contain mix-blend-multiply pointer-events-none select-none z-0 ${
          compact ? 'max-h-[22mm] max-w-[150px]' : 'max-h-[26mm] max-w-[180px]'
        }`}
      />
    )}

    {/* ÖN KATMAN — TARİH / AD SOYAD / UNVAN */}
    <div className="relative z-10 w-full leading-[1.2]">
      <p className="text-[8.5pt] font-bold text-slate-800">{date}</p>
      <p className="font-bold text-xs">{name}</p>
      <p className="text-[8.5pt]">{title}</p>
    </div>
  </div>
);

export const ExportHubView: React.FC<ExportHubViewProps> = (props) => {
  const { school, plan: inputPlan, focusTeacherId, adminRequestId, timetable, onUpdateTeacher, onOpenScheduler, onRegenerateAlternative } = props;
  const teacherView = props.teacherView || false;
  const teachers = Array.isArray(props.teachers) ? props.teachers : [];
  const areas = Array.isArray(props.areas) ? props.areas : [];
  const calendar = Array.isArray(props.calendar) ? props.calendar : [];
  const savedPlans = Array.isArray(props.savedPlans) ? props.savedPlans : [];

  // Tüm mevcut planları topla (inputPlan + savedPlans tekilleştirilmiş)
  const availablePlans = useMemo(() => {
    const map = new Map<string, DutyPlan>();
    if (inputPlan) map.set(inputPlan.id, inputPlan);
    savedPlans.forEach((p: DutyPlan) => {
      if (p && p.id && !map.has(p.id)) map.set(p.id, p);
    });
    return Array.from(map.values()).sort(
      (a: DutyPlan, b: DutyPlan) => (b.startDate || '').localeCompare(a.startDate || '') || (b.createdAt || '').localeCompare(a.createdAt || '')
    );
  }, [inputPlan, savedPlans]);

  // En güncel hesaplanan aktif plan:
  const activeCalculatedPlan = useMemo(() => {
    return getActiveCalculatedPlan(inputPlan, savedPlans);
  }, [inputPlan, savedPlans]);

  // En son onaylanmış yayınlanmış plan (yalnızca öğretmen izleme linki için yedek):
  const latestPublished = useMemo(() => {
    return availablePlans.find((p: DutyPlan) => p.status === 'published') || null;
  }, [availablePlans]);

  // Kullanıcının seçtiği plan id'si (varsayılan: her zaman en güncel hesaplanan aktif plan!)
  const [selectedPlanId, setSelectedPlanId] = useState<string>(() => {
    if (teacherView && latestPublished) return latestPublished.id;
    return activeCalculatedPlan?.id || inputPlan?.id || availablePlans[0]?.id || '';
  });

  // Seçili planı belirle: öğretmen izleme linkinde onaylı plan, idarede ise her zaman aktif seçilen plan
  const plan: DutyPlan | null = useMemo(() => {
    if (teacherView && latestPublished && (!inputPlan || inputPlan.status !== 'published')) {
      return latestPublished;
    }
    const found = availablePlans.find((p: DutyPlan) => p.id === selectedPlanId);
    return found || activeCalculatedPlan || inputPlan || availablePlans[0] || null;
  }, [teacherView, latestPublished, availablePlans, selectedPlanId, activeCalculatedPlan, inputPlan]);

  if (plan && !Array.isArray(plan.assignments)) {
    plan.assignments = [];
  }
  // ÖNEMLİ: Hook'lar koşullu return'den ÖNCE çağrılmalıdır (React hooks kuralı).: Hook'lar koşullu return'den ÖNCE çağrılmalıdır (React hooks kuralı).
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [isWhatsAppDeskOpen, setIsWhatsAppDeskOpen] = useState(false);
  const [isDirectiveOpen, setIsDirectiveOpen] = useState(false);
  /** Paylaşılacak kişisel izleme bağlantısı için seçilen öğretmen ("" = genel link). */
  const [linkTeacherId, setLinkTeacherId] = useState('');
  /** Paylaşım bağlantısı hazırlanırken (çizelge sunucuya yüklenirken) düğme kilitlenir. */
  const [sharePublishing, setSharePublishing] = useState(false);
  /** Tek dokunuşla PDF indirme sürerken düğme kilitlenir. */
  const [exportingPdf, setExportingPdf] = useState(false);
  const [isMarkdownModalOpen, setIsMarkdownModalOpen] = useState(false);
  const [markdownContent, setMarkdownContent] = useState('');
  /**
   * ÖĞRETMEN GÖRÜNÜM MODU
   * ---------------------
   * Öğretmenler çizelgeyi GÜNLÜK / HAFTALIK / AYLIK / BENİM olarak görebilir.
   * Varsayılan: telefonda Haftalık (en okunur), bilgisayarda Aylık.
   */
    const [teacherViewMode, setTeacherViewMode] = useState<TeacherViewMode>(() => {
    if (typeof window === 'undefined') return 'monthly';
    return 'mine';
  });
  /** "Ben kimim?" seçimi — genel bağlantıda da kişisel nöbetleri vurgular.
      CİHAZDA KALICI saklanır (localStorage); öğretmen istediği an değiştirebilir. */
  const [selfTeacherId, setSelfTeacherId] = useState<string>(() => {
    try {
      return localStorage.getItem(VIEWER_TEACHER_KEY) || '';
    } catch {
      return '';
    }
  });
  /** Kişisel Odak: 'true' ise yalnızca öğretmenin kendi nöbetleri gösterilir, 'false' ise tüm okul gösterilir. */
  const [focusTeacherOnly, setFocusTeacherOnly] = useState<boolean>(true);
  /** Diğer birimlerin (Okul Öncesi, Özel Eğitim vb.) nöbetleri gösterilsin mi? (Öğretmen ekranında varsayılan: false) */
  const [showOtherUnits, setShowOtherUnits] = useState<boolean>(() => {
    try {
      return localStorage.getItem('nobetpro_show_other_units_v1') === 'true';
    } catch {
      return false;
    }
  });
  /** Telefonda resmî A4'ü ekrana sığdır (varsayılan); kapatınca tam boyut + yana kaydırma. */
  const [a4Fit, setA4Fit] = useState(true);
  /** Ekran genişliği: A4 küçültme oranını hesaplamak için (yeniden boyutlandırmada güncellenir). */
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window === 'undefined' ? 1024 : window.innerWidth
  );
  /** Bildirim sesi kapalı mı? (cihazda saklanır) */
  const [chimeMuted, setChimeMutedState] = useState<boolean>(() => isChimeMuted());

  /** Bugünün tarihi (TR) — nöbet uyarısı ve bildirim sesi için (guard'dan ÖNCE gerekir). */
  const todayIso = toLocalDateISO(new Date());

  /**
   * NÖBET SABAHI SESLİ BİLDİRİM
   * --------------------------
   * Seçili öğretmenin BUGÜN nöbeti varsa kısa ve tatlı bir çan sesi çalar.
   * Günde bir kez çalar ve ses kapalıysa susar (bkz. src/lib/chime.ts).
   */
  useEffect(() => {
    if (!teacherView || !plan) return;
    const teacherId = selfTeacherId || focusTeacherId || '';
    if (!teacherId) return;
    const hasDutyToday = plan.assignments.some(
      (a) => a.date === todayIso && a.teacherId === teacherId
    );
    if (!hasDutyToday) return;
    playChimeOncePerDay(teacherId, todayIso);
  }, [teacherView, plan, selfTeacherId, focusTeacherId, todayIso]);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  if (!plan) {
    return (
      <EmptyState
        icon={<Printer className="w-8 h-8" />}
        title="Çıktı Almak İçin Plan Gereklidir"
        description="Lütfen önce bir nöbet çizelgesi oluşturunuz."
      />
    );
  }

  // Resmî evrak başlığı — İLGİLİ AYA göre üretilir (ör. "EYLÜL ÖĞRETMEN NÖBET ÇİZELGESİ").
  // Böylece kayıtlı plan eski bir başlık taşısa bile çıktı her zaman doğru ayı yazar.
  const documentTitle = planTitleForMonth(plan.startDate);

  // Benzersiz tarihler ve Hafta Grupları
  //
  // ÖNEMLİ: Tatil günleri nöbet ÜRETMEDİĞİ için eskiden çizelgede hiç görünmüyordu;
  // kullanıcı "29 Ekim nerede?" diye soruyordu. Artık aralıktaki resmî tatil günleri de
  // listeye eklenir ve tabloda "MEB RESMİ TATİL — NÖBET VERİLMEZ" satırı olarak gösterilir.
  const dutyDates = Array.from(new Set(plan.assignments.map((a) => a.date)));
  const dutyDateSet = new Set(dutyDates);
  const holidayDates: string[] = [];
  {
    const start = new Date(plan.startDate + 'T00:00:00');
    const end = new Date(plan.endDate + 'T00:00:00');
    const cursor = new Date(start);
    while (cursor.getTime() <= end.getTime()) {
      const dow = cursor.getDay();
      const iso = toLocalDateISO(cursor);
      if (dow >= 1 && dow <= 5 && !dutyDateSet.has(iso)) {
        const holiday = calendar.find(
          (h) => h.isNoDutyDay && iso >= h.startDate && iso <= h.endDate
        );
        if (holiday) holidayDates.push(iso);
      }
      cursor.setDate(cursor.getDate() + 1);
    }
  }
  const uniqueDates = Array.from(new Set([...dutyDates, ...holidayDates])).sort();
  const weekGroups = groupDatesByWeek(uniqueDates);

  // Aktif Müdür Yardımcıları ve Tek/Çoklu Md Yrd Tespiti
  const activeVps = teachers.filter(
    (t) => t.active && (t.role === 'Müdür Yardımcısı' || t.branch.toLowerCase().includes('müdür yardımcısı'))
  );
  const hasMultipleVps = activeVps.length > 1;
  const singleVpName = activeVps.length === 1 ? activeVps[0].name : school.mudurYrdAdi;

  // 4 Haftalık / Aylık Çizelge Sığdırma Tespiti (12 günden fazla ise compact mod)
  const totalDays = uniqueDates.length;
  const isCompact = totalDays > 12;

  // Evrak / Onay Tarihi (Ad Soyad Üst Ortasına Eklenecek)
  const documentDate = formatDateTR(plan.startDate || new Date().toISOString().split('T')[0]);

  // ── ÖĞRETMEN KİŞİSEL GÖRÜNÜMÜ ────────────────────────────────────────
  // Kişisel bağlantıdaki `t=<teacherId>` önceliklidir; "Ben kimim?" seçimi de dikkate alınır.
  const myTeacherId = selfTeacherId || focusTeacherId || '';
  const isAdminViewer = myTeacherId === 'okul-idaresi';
  const focusTeacher = myTeacherId && !isAdminViewer ? teachers.find((t) => t.id === myTeacherId) : undefined;

  // ── BİRİM İZOLASYONU VE AÇILIR MENÜ HESABI ──
  // Öğretmenin kademesi (İlkokul, Okul Öncesi, Özel Eğitim) belirlenir.
  // İdareci modunda veya genel izlemede birim kısıtı yoktur.
  const viewerBlock = focusTeacher ? teacherBlock(focusTeacher) : null;
  const availableBlocks = Array.from(new Set(areas.map((a) => a.block).filter(Boolean)));
  const otherBlockLabels = viewerBlock
    ? availableBlocks.filter((b) => b !== viewerBlock && b !== 'İdare')
    : [];

  const primaryAreas = areas.filter(
    (a) => !viewerBlock || a.block === viewerBlock || a.block === 'İdare'
  );
  const otherAreas = areas.filter(
    (a) => viewerBlock && a.block !== viewerBlock && a.block !== 'İdare'
  );

  // Öğretmen ekranında kendi birimi varsayılan olarak gösterilir; isteğe bağlı olarak diğer birimler açılır.
  // İdareci modunda veya A4 modunda tüm alanlar eksiksiz gösterilir.
  const displayAreas = (!teacherView || isAdminViewer || showOtherUnits || !viewerBlock)
    ? areas
    : primaryAreas;

  /** Diğer birimleri isteğe bağlı açıp kapatan akordiyon başlık çubuğu */
  const renderUnitAccordionBar = () => {
    if (!teacherView || !viewerBlock || isAdminViewer || otherAreas.length === 0) return null;
    return (
      <div className="no-print mb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl bg-white border border-slate-200 p-2.5 sm:p-3 shadow-xs">
        <div className="flex items-center justify-between sm:justify-start gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-black bg-indigo-100 text-indigo-800 border border-indigo-200">
            <School className="w-3.5 h-3.5 text-indigo-600" />
            Biriminiz: {viewerBlock}
          </span>
          <span className="text-[10px] sm:text-[11px] text-slate-500">
            {showOtherUnits
              ? 'Tüm birimler açık'
              : `Yalnızca ${viewerBlock}`}
          </span>
        </div>
        <button
          type="button"
          onClick={() => {
            const next = !showOtherUnits;
            setShowOtherUnits(next);
            try {
              localStorage.setItem('nobetpro_show_other_units_v1', String(next));
            } catch {}
          }}
          className={`w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 rounded-xl text-xs font-bold transition-all shadow-xs ${
            showOtherUnits
              ? 'bg-slate-800 text-white hover:bg-slate-700'
              : 'bg-indigo-50 border border-indigo-200 text-indigo-700 hover:bg-indigo-100'
          }`}
          title="Diğer birimlerin (anasınıfı, özel eğitim vb.) nöbetlerini göster veya gizle"
        >
          {showOtherUnits ? (
            <>
              <EyeOff className="w-3.5 h-3.5" />
              <span>Diğer Birimleri Gizle</span>
              <ChevronUp className="w-3.5 h-3.5 ml-0.5" />
            </>
          ) : (
            <>
              <Eye className="w-3.5 h-3.5" />
              <span className="sm:hidden">Diğer Birimler ({otherBlockLabels.join(', ')})</span>
              <span className="hidden sm:inline">Diğer Birimlerin Nöbetleri ({otherBlockLabels.join(', ')})</span>
              <ChevronDown className="w-3.5 h-3.5 ml-0.5" />
            </>
          )}
        </button>
      </div>
    );
  };

  /** Ekran A4 kâğıt genişliğinden (~820px) dar mı? (A4 sığdırma ve masaüstü tablosu ayrımı) */
  const isNarrowScreen = viewportWidth < (A4_PAGE_WIDTH_PX + 40);
  /** A4'ü ekrana sığdıran küçültme oranı (0.28 altına inmez; okunamayacak kadar küçültmez). */
  const a4Scale = Math.min(1, Math.max(0.28, (viewportWidth - 32) / A4_PAGE_WIDTH_PX));
  const a4ZoomStyle: React.CSSProperties | undefined =
    teacherView && isNarrowScreen && a4Fit ? { zoom: a4Scale } : undefined;

  /** Tarih → hafta numarası eşlemesi (çift nöbet rozetini hafta bazında belirlemek için). */
  const weekIndexByDate = new Map<string, number>();
  weekGroups.forEach((g) => g.dates.forEach((d) => weekIndexByDate.set(d, g.weekIndex)));

  const focusDuties: {
    date: string;
    areaName: string;
    block: string;
    weekIndex: number;
    isDouble: boolean;
    /** O haftanın kaçıncı nöbeti (kırmızı rozette yazan sayı) */
    ordinal: number;
    /** O hafta toplam nöbeti (rozet yalnızca 2+ olanda gösterilir) */
    weekTotal: number;
    /** İdare onaylı nöbet değişimi (🔄) */
    swapApproved: boolean;
  }[] = [];
  if (focusTeacher) {
    const own = plan.assignments
      .filter((a) => a.teacherId === focusTeacher.id)
      .sort((a, b) => a.date.localeCompare(b.date) || a.areaId.localeCompare(b.areaId));
    const weekTotals = new Map<number, number>();
    own.forEach((a) => {
      const wi = weekIndexByDate.get(a.date) ?? 0;
      weekTotals.set(wi, (weekTotals.get(wi) ?? 0) + 1);
    });
    const seenPerWeek = new Map<number, number>();
    own.forEach((a) => {
      const wi = weekIndexByDate.get(a.date) ?? 0;
      const n = (seenPerWeek.get(wi) ?? 0) + 1;
      seenPerWeek.set(wi, n);
      focusDuties.push({
        date: a.date,
        areaName: a.areaName,
        block: a.areaBlock,
        weekIndex: wi,
        isDouble: n > 1,
        ordinal: n,
        weekTotal: weekTotals.get(wi) ?? 1,
        swapApproved: !!a.swapApproved,
      });
    });
  }

  const handleExportIcs = () => {
    if (!focusTeacher || focusDuties.length === 0) return;
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//NöbetAsistan//TR',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
    ];

    focusDuties.forEach((d, idx) => {
      const cleanDate = d.date.replace(/-/g, '');
      const dtStart = `${cleanDate}T083000`;
      const dtEnd = `${cleanDate}T150000`;
      lines.push(
        'BEGIN:VEVENT',
        `UID:nobet-${d.date}-${focusTeacher.id}-${idx}@nobetpro.meb`,
        `DTSTAMP:${cleanDate}T000000Z`,
        `DTSTART:${dtStart}`,
        `DTEND:${dtEnd}`,
        `SUMMARY:Nöbet Görevi: ${d.areaName}`,
        `DESCRIPTION:${focusTeacher.name} - ${d.areaName} (${d.block}) nöbet görevi. İyi nöbetler dileriz.`,
        `LOCATION:${d.areaName} - ${school.okulAdi || 'Okul'}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT15M',
        'ACTION:DISPLAY',
        'DESCRIPTION:Nöbet göreviniz 15 dakika sonra başlıyor.',
        'END:VALARM',
        'END:VEVENT'
      );
    });

    lines.push('END:VCALENDAR');
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safePdfFileName(focusTeacher.name)}-nobet-takvimi.ics`;
    a.click();
    URL.revokeObjectURL(url);
  };

  /** Paylaşılan bağlantı ile birlikte gösterilecek "son güncelleme" bilgisi. */
  const lastUpdatedLabel = formatDateTimeTR(plan.updatedAt || plan.createdAt);

  /** Seçili öğretmenin BUGÜNKÜ nöbetleri — "bugün nöbet göreviniz var" uyarısı. */
  const todayDuties = dutiesOnDateFor(plan.assignments, focusTeacher?.id, todayIso);

  // Excel Dışa Aktarımı
  const handleExportExcel = async () => {
    // 1. Çizelge Sayfası
    const headerRow = [
      'Tarih',
      'Gün',
      ...(hasMultipleVps ? ['Nöbetçi Müdür Yardımcısı'] : []),
      ...areas.map((a) => `${a.name} (${a.block})`),
    ];

    const dataRows: any[] = [];

    weekGroups.forEach((group) => {
      const ordinals = weeklyDutyOrdinals(plan.assignments, group.dates);
      // Hafta Ayrım Başlığı
      dataRows.push([
        `📌 ${group.weekIndex}. HAFTA (${formatDateTR(group.startDate)} — ${formatDateTR(group.endDate)})` +
          (!hasMultipleVps ? ` • Nöbetçi Md. Yrd: ${singleVpName}` : ''),
        '---',
        ...(hasMultipleVps ? ['---'] : []),
        ...areas.map(() => '---'),
      ]);

      const weeklyCounts = getWeeklyTeacherDutyCounts(plan.assignments, group.dates);

      group.dates.forEach((dStr) => {
        const dayName = getDayNameTR(dStr);
        const mebHoliday = calendar.find(
          (h) => dStr >= h.startDate && dStr <= h.endDate && h.isNoDutyDay
        );
        const vpName = mebHoliday
          ? 'Resmi Tatil'
          : getDutyVicePrincipalName(dStr, teachers, plan.assignments, school.mudurYrdAdi);

        const row = [formatDateTR(dStr), dayName];
        if (hasMultipleVps) {
          row.push(vpName);
        }

        areas.forEach((area) => {
          if (mebHoliday) {
            row.push(`MEB RESMİ TATİL (${mebHoliday.title})`);
          } else {
            const assignment = plan.assignments.find((a) => a.date === dStr && a.areaId === area.id);
            if (assignment && assignment.teacherId) {
              // Kırmızı rozet kuralı: haftada 2+ nöbeti olanlarda sıra yazılır
              const ord = dutyOrdinalFor(ordinals, assignment.teacherId, dStr, area.id);
              row.push(
                `${assignment.teacherName}${ord ? ` (${ord}. nöbet)` : ''}${
                  (assignment as { swapApproved?: boolean }).swapApproved ? ' (🔄 idare onaylı değişim)' : ''
                }`
              );
            } else {
              row.push('-');
            }
          }
        });
        dataRows.push(row);
      });
    });

    const sheet1Data = [
      [`T.C. ${formatDistrictLine(school.ilce)}`],
      [`${school.okulAdi}`],
      [`${documentTitle}`],
      [],
      headerRow,
      ...dataRows,
    ];

    // 2. İstatistik Sayfası — sıra: İlkokul (sınıf/şube, branş en altta) → Okul Öncesi → Özel Eğitim → İdare
    const statHeaders = ['No', 'Ad Soyad', 'Sınıf / Şube', 'Branş', 'Rol', 'Bu Plandaki Nöbet', 'Geçmiş Nöbetler', 'Dönem Toplam Nöbet'];
    const statRows = sortTeachersForReport(teachers.filter((t) => t.active)).map((t, idx) => {
      const duties = plan.assignments.filter((a) => a.teacherId === t.id);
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
      const past = earlierDates.size;
      return [idx + 1, t.name, t.sinifSube || '-', t.branch, t.role, duties.length, past, duties.length + past];
    });

    const sheet2Data = [
      [`${school.okulAdi} Nöbet Dağılım İstatistikleri`],
      [],
      statHeaders,
      ...statRows,
    ];

    await downloadExcel(
      [
        { name: 'Nöbet Çizelgesi', data: sheet1Data },
        { name: 'İstatistikler', data: sheet2Data },
      ],
      `${school.okulAdi.replace(/\s+/g, '_')}_Nobet_Cizelgesi_${plan.startDate}.xlsx`
    );
  };

  const handlePrint = () => {
    window.print();
  };

  /** Tek dokunuşla PDF indirme (resmî A4 çizelge + özet rapor). */
  const handleDownloadPdf = async () => {
    setExportingPdf(true);
    const result = await downloadPrintablePagesAsPdf(
      safePdfFileName(`${school.okulAdi}_Nobet_Cizelgesi_${plan.startDate}`)
    );
    setExportingPdf(false);
    if (!result.ok) {
      alert(
        `PDF dosyası oluşturulamadı: ${result.error || 'bilinmeyen hata'}\n\n` +
          'Yazdırma penceresinden "PDF olarak kaydet" seçeneğini kullanabilirsiniz.'
      );
      window.print();
    }
  };

  // ── GÖRÜNÜM: HAFTALIK ──────────────────────────────────────────────────────
  const renderWeeklyView = () => (
    <div className="no-print w-full space-y-3 font-sans">
      {renderUnitAccordionBar()}
      {weekGroups.map((group) => {
        const ordinals = weeklyDutyOrdinals(plan.assignments, group.dates);
        const doubleDutyCount = Object.values(ordinals).filter((o) => o.total > 1).length;
        const dutyDayCount = group.dates.filter((d) =>
          plan.assignments.some((a) => a.date === d && a.teacherId)
        ).length;
        const isCurrentWeek = group.dates.includes(todayIso);
        return (
          <div
            key={`week-${group.weekIndex}`}
            className={`rounded-2xl bg-white border overflow-hidden ${
              isCurrentWeek ? 'border-indigo-400 ring-2 ring-indigo-300 shadow-md' : 'border-slate-200'
            }`}
          >
            <div className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${
              isCurrentWeek ? 'bg-indigo-100/70 border-indigo-200' : 'bg-indigo-50 border-indigo-100'
            }`}>
              <p className="text-[11px] font-black uppercase tracking-wider text-indigo-800 flex items-center gap-1.5">
                📌 {group.weekIndex}. Hafta ({formatDateTR(group.startDate)} —{' '}
                {formatDateTR(group.endDate)})
                {isCurrentWeek && (
                  <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-[9px] font-extrabold text-white tracking-normal">
                    BU HAFTA
                  </span>
                )}
              </p>
              <p className="text-[10px] font-semibold text-slate-500">
                Nöbetçi Md. Yrd:{' '}
                {hasMultipleVps ? 'haftalık dönerli (aşağıda günlük)' : singleVpName}
              </p>
            </div>

            {/* KİŞİSEL HAFTALIK ÖZET BANDI */}
            {focusTeacher && (() => {
              const myDutiesInGroup = plan.assignments.filter(
                (a) => a.teacherId === focusTeacher.id && group.dates.includes(a.date)
              );
              if (myDutiesInGroup.length === 0) {
                if (focusTeacherOnly) {
                  return (
                    <div className="px-4 py-2 bg-slate-50 border-b border-slate-100 text-xs text-slate-500 flex items-center gap-2">
                      <span>☕ Bu hafta adınıza kayıtlı nöbet görevi bulunmamaktadır. İyi dinlenmeler dileriz.</span>
                    </div>
                  );
                }
                return null;
              }
              return (
                <div className="px-4 py-2 bg-gradient-to-r from-indigo-50/90 via-emerald-50/80 to-white border-b border-indigo-200/60 text-xs text-indigo-950 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    <span className="font-extrabold">
                      🎯 Sayın {focusTeacher.name}, bu hafta {myDutiesInGroup.length} nöbet göreviniz var:
                    </span>
                    <span className="font-bold text-emerald-800">
                      {myDutiesInGroup.map((d) => `${getDayNameTR(d.date)} (${d.areaName})`).join(' • ')}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* TELEFON: alt alta gün listesi — yana kaydırma GEREKMEZ, adlar tam yazılır */}
            <div className="divide-y divide-slate-100 sm:hidden">
              {group.dates.map((dStr) => {
                const mebHoliday = calendar.find(
                  (h) => dStr >= h.startDate && dStr <= h.endDate && h.isNoDutyDay
                );
                const hasMyDuty = focusTeacher
                  ? plan.assignments.some((a) => a.date === dStr && a.teacherId === focusTeacher.id)
                  : false;
                if (focusTeacher && focusTeacherOnly && !hasMyDuty && !mebHoliday) return null;
                return (
                  <div key={`wm-${dStr}`} className={`px-3 py-2.5 ${mebHoliday ? 'bg-rose-50' : ''}`}>
                    {/* Gün başlığı — koyu şerit */}
                    <div className="mb-1.5 flex items-center gap-2 rounded-lg border-l-4 border-indigo-500 bg-slate-100 px-2.5 py-1">
                      <p className="text-[11px] font-black text-slate-900">
                        {getDayNameTR(dStr)}{' '}
                        <span className="font-bold text-slate-500">
                          {formatDateTR(dStr).slice(0, 5)}
                        </span>
                      </p>
                    </div>
                    {mebHoliday ? (
                      <p className="mt-1 text-[11px] font-bold text-rose-700">
                        🏛️ MEB RESMİ TATİL — {mebHoliday.title}
                      </p>
                    ) : (
                      <div className="mt-1.5 space-y-1">
                        {displayAreas.map((area) => {
                          const a = findAssignment(plan.assignments, dStr, area.id);
                          const mine = !!focusTeacher && a?.teacherId === focusTeacher.id;
                          const ord = dutyOrdinalFor(ordinals, a?.teacherId, dStr, area.id);
                          return (
                            <div
                              key={`wmc-${dStr}-${area.id}`}
                              className={`flex items-start justify-between gap-2 rounded-lg border px-2.5 py-2 ${
                                mine
                                  ? 'border-indigo-300 bg-indigo-50'
                                  : 'border-slate-200 bg-white'
                              }`}
                            >
                              <span
                                title={area.name}
                                className="w-[74px] shrink-0 text-[10px] font-semibold text-slate-500"
                              >
                                {shortAreaLabel(area.name)}
                              </span>
                              <span className="flex flex-1 items-center justify-end gap-1 text-right text-[11px] font-bold text-slate-800">
                                {a?.swapApproved && <SwapApprovedMark className="text-[11px]" />}
                                {a?.teacherName || '-'}
                                {ord !== null && <DutyOrdinalBadge n={ord} className="text-[10px]" />}
                                {mine && (
                                  <span className="text-[9px] font-black text-indigo-700">SİZ</span>
                                )}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* MASAÜSTÜ: gün × nöbet yeri tablosu */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full min-w-[620px] text-[10px] border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-slate-600">
                    <th className="border border-slate-200 px-2 py-1.5 text-left w-24">Gün</th>
                    {displayAreas.map((area) => (
                      <th
                        key={`wh-${area.id}`}
                        title={area.name}
                        className="border border-slate-200 px-2 py-1.5 text-center"
                      >
                        <span className="block text-[8px] font-semibold uppercase text-slate-400">
                          {area.block}
                        </span>
                        {shortAreaLabel(area.name)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {group.dates.map((dStr) => {
                    const mebHoliday = calendar.find(
                      (h) => dStr >= h.startDate && dStr <= h.endDate && h.isNoDutyDay
                    );
                    return (
                      <tr key={`wr-${dStr}`} className={mebHoliday ? 'bg-rose-50' : ''}>
                        <td className="border border-slate-200 px-2 py-1.5 font-bold text-slate-700 whitespace-nowrap">
                          {formatDateTR(dStr).slice(0, 5)}
                          <span className="block text-[9px] font-semibold text-slate-400">
                            {getDayNameTR(dStr)}
                          </span>
                        </td>
                        {mebHoliday ? (
                          <td
                            colSpan={displayAreas.length}
                            className="border border-slate-200 px-2 py-1.5 text-rose-700 font-bold"
                          >
                            🏛️ MEB RESMİ TATİL — {mebHoliday.title}
                          </td>
                        ) : (
                          displayAreas.map((area) => {
                            const a = findAssignment(plan.assignments, dStr, area.id);
                            const mine = !!focusTeacher && a?.teacherId === focusTeacher.id;
                            const ord = dutyOrdinalFor(ordinals, a?.teacherId, dStr, area.id);
                            return (
                              <td
                                key={`wc-${dStr}-${area.id}`}
                                className={`border border-slate-200 px-2 py-1.5 text-center font-semibold ${
                                  mine ? 'bg-indigo-50 text-indigo-900' : 'text-slate-700'
                                }`}
                              >
                                {a?.swapApproved && <SwapApprovedMark className="ml-1 text-[10px]" />}
                                {a?.teacherName || '-'}
                                {ord !== null && (
                                  <DutyOrdinalBadge n={ord} className="text-[9px]" />
                                )}
                                {mine && (
                                  <span className="ml-1 text-[8px] font-black text-indigo-700">
                                    SİZ
                                  </span>
                                )}
                              </td>
                            );
                          })
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!showOtherUnits && otherAreas.length > 0 && teacherView && viewerBlock && (
                <div className="p-2 bg-slate-50 border-t border-slate-200 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setShowOtherUnits(true);
                      try {
                        localStorage.setItem('nobetpro_show_other_units_v1', 'true');
                      } catch {}
                    }}
                    className="text-xs font-bold text-indigo-700 hover:text-indigo-900 inline-flex items-center gap-1.5 py-1 px-3 rounded-lg hover:bg-indigo-50"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>Diğer birimlerin ({otherBlockLabels.join(', ')}) nöbet sütunlarını göster</span>
                  </button>
                </div>
              )}
            </div>
            <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 text-[10px] text-slate-500 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                Bu hafta <b>{dutyDayCount}</b> nöbet günü
              </span>
              <span>
                Çift nöbet: <b>{doubleDutyCount}</b> öğretmen
              </span>
              <span className="text-slate-400">
                sağ üstteki kırmızı sayı = o haftanın kaçıncı nöbeti (tek nöbette yazılmaz)
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );

  // ── GÖRÜNÜM: AYLIK (Ay takvimi + öğretmen bazlı liste) ─────────────────────
  const renderMonthlyView = () => {
    const rows = teacherDutySummary(teachers, plan.assignments);
    const cells = monthCalendarCells(uniqueDates);
    return (
      <div className="no-print w-full space-y-3 font-sans">
        {renderUnitAccordionBar()}
        {/* KİŞİSEL AYLIK NÖBET KARNESİ VE TAKVİM BUTONU */}
        {focusTeacher && (
          <div className="p-4 rounded-2xl bg-gradient-to-r from-indigo-50 via-white to-emerald-50 border border-indigo-200 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-indigo-600 text-white uppercase">
                  Aylık Nöbet Karneniz
                </span>
                <span className="text-xs font-black text-slate-900">{focusTeacher.name}</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-700">
                <span>Toplam Nöbet: <b>{focusDuties.length} gün</b></span>
                <span>•</span>
                <span>
                  Alan Dağılımı: <b>{Array.from(new Set(focusDuties.map((d) => d.areaName))).map((name) => `${focusDuties.filter((d) => d.areaName === name).length} ${name}`).join(', ') || '-'}</b>
                </span>
                <span>•</span>
                <span className="text-emerald-700 font-bold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Dönerli Alan Rotasyonu Tam
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleExportIcs}
                className="px-3 py-2 rounded-xl bg-white border border-indigo-300 text-indigo-700 hover:bg-indigo-50 font-bold text-xs flex items-center gap-1.5 shadow-xs"
                title="Tüm ayın nöbetlerini telefon takviminize kaydedin"
              >
                <Calendar className="w-4 h-4 text-indigo-600" />
                <span>📅 Telefon Takvimine Ekle (.ics)</span>
              </button>
            </div>
          </div>
        )}

        <div className="hidden md:block rounded-2xl bg-white border border-slate-200 p-3">
          <p className="mb-2 text-[11px] font-black uppercase tracking-wider text-slate-700">
            🗓️ Ay Takvimi
          </p>
          <div className="overflow-x-auto">
            <div className="min-w-[820px]">
              <div className="mb-1 grid grid-cols-5 gap-1">
                {['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma'].map((d) => (
                  <div
                    key={d}
                    className="text-center text-[10px] font-black uppercase text-slate-500"
                  >
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-5 gap-1">
                {cells.map((dStr, i) => {
                  if (!dStr) {
                    return (
                      <div key={`empty-${i}`} className="min-h-[92px] rounded-lg bg-slate-50/60" />
                    );
                  }
                  const mebHoliday = calendar.find(
                    (h) => dStr >= h.startDate && dStr <= h.endDate && h.isNoDutyDay
                  );
                  const isToday = dStr === todayIso;
                  return (
                    <div
                      key={`cell-${dStr}`}
                      className={`min-h-[92px] rounded-lg border p-1.5 ${
                        mebHoliday
                          ? 'border-rose-200 bg-rose-50'
                          : isToday
                          ? 'border-indigo-400 ring-2 ring-indigo-300 bg-indigo-50/40'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <p className={`text-[10px] font-black ${isToday ? 'text-indigo-800' : 'text-slate-700'}`}>
                          {formatDateTR(dStr).slice(0, 5)}
                          <span className={`ml-1 font-semibold ${isToday ? 'text-indigo-500' : 'text-slate-400'}`}>
                            {getDayNameTR(dStr).slice(0, 3)}
                          </span>
                        </p>
                        {isToday && (
                          <span className="rounded bg-indigo-600 px-1 py-0.2 text-[8px] font-black text-white">
                            BUGÜN
                          </span>
                        )}
                      </div>
                      {mebHoliday ? (
                        <p className="mt-1 text-[9px] font-bold leading-tight text-rose-700">
                          🏛️ {mebHoliday.title}
                        </p>
                      ) : (
                        <div className="mt-1 space-y-0.5">
                          {displayAreas.map((area) => {
                            const a = findAssignment(plan.assignments, dStr, area.id);
                            const mine = !!focusTeacher && a?.teacherId === focusTeacher.id;
                            return (
                              <p
                                key={`mc-${dStr}-${area.id}`}
                                title={`${area.name}: ${a?.teacherName || '-'}`}
                                className={`truncate text-[9px] leading-tight ${
                                  mine ? 'font-black text-indigo-700' : 'text-slate-600'
                                }`}
                              >
                                <span className="text-slate-400">
                                  {shortAreaLabel(area.name)}:
                                </span>{' '}
                                {a?.teacherName || '-'}
                              </p>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
          <div className="bg-slate-100 px-4 py-2.5 border-b border-slate-200">
            <p className="text-[11px] font-black uppercase tracking-wider text-slate-700">
              👥 Öğretmen Bazlı Aylık Liste
            </p>
            <p className="text-[10px] text-slate-500">Kim hangi gün nöbetçi (tüm kadro).</p>
          </div>
          {(() => {
            const isFiltered = !!viewerBlock && !isAdminViewer && teacherView;
            const primaryRows = rows.filter(
              ({ teacher }) => !isFiltered || teacherBlock(teacher) === viewerBlock || teacherBlock(teacher) === 'İdare'
            );
            const otherRows = rows.filter(
              ({ teacher }) => isFiltered && teacherBlock(teacher) !== viewerBlock && teacherBlock(teacher) !== 'İdare'
            );

            const renderedPrimary = focusTeacher && focusTeacherOnly
              ? primaryRows.filter(({ teacher }) => teacher.id === focusTeacher.id)
              : primaryRows;

            const renderTeacherRow = ({ teacher, duties }: (typeof rows)[0]) => (
              <div
                key={`mt-${teacher.id}`}
                className={`border-l-4 px-4 py-3 ${
                  focusTeacher?.id === teacher.id
                    ? 'border-indigo-500 bg-indigo-50/70'
                    : 'border-slate-200'
                }`}
              >
                <p className="text-[12px] font-black text-slate-900">
                  {teacher.name}
                  <span className="ml-2 text-[10px] font-semibold text-slate-500">
                    {teacher.branch}
                    {teacher.sinifSube ? ` • ${teacher.sinifSube}` : ''} •{' '}
                    {teacher.fixedBlock || teacher.role}
                  </span>
                  <span className="ml-2 text-[10px] font-black text-indigo-700">
                    {duties.length} nöbet
                  </span>
                </p>
                {duties.length === 0 ? (
                  <p className="mt-1 text-[10px] text-slate-400">Bu ay nöbet yok.</p>
                ) : (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {duties.map((d, i) => (
                      <span
                        key={`md-${teacher.id}-${i}`}
                        className={`rounded-lg border px-2 py-1 text-[10px] font-semibold ${
                          d.weekTotal > 1
                            ? 'border-red-300 bg-red-50 text-slate-800'
                            : 'border-slate-300 bg-white text-slate-700'
                        }`}
                      >
                        <b>{formatDateTR(d.date).slice(0, 5)}</b>{' '}
                        {getDayNameTR(d.date).slice(0, 3)} · {shortAreaLabel(d.areaName)}
                        {d.weekTotal > 1 && (
                          <DutyOrdinalBadge n={d.ordinal} className="text-[9px]" />
                        )}
                        {d.swapApproved && <SwapApprovedMark className="ml-1 text-[9px]" />}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );

            return (
              <>
                <div className="divide-y-2 divide-slate-200">
                  {renderedPrimary.map(renderTeacherRow)}
                </div>

                {/* DİĞER BİRİMLERİN ÖĞRETMENLERİ (AÇILIR MENÜ / AKORDİYON) */}
                {otherRows.length > 0 && !focusTeacherOnly && (
                  <div className="border-t-2 border-slate-200 bg-slate-50/60">
                    <div className="p-3">
                      <button
                        type="button"
                        onClick={() => {
                          const next = !showOtherUnits;
                          setShowOtherUnits(next);
                          try {
                            localStorage.setItem('nobetpro_show_other_units_v1', String(next));
                          } catch {}
                        }}
                        className="w-full flex items-center justify-between p-3 rounded-xl border border-indigo-200 bg-white hover:bg-indigo-50/70 transition-colors shadow-xs"
                      >
                        <div className="flex items-center gap-2">
                          <Layers className="w-4 h-4 text-indigo-600" />
                          <span className="text-xs font-bold text-slate-800">
                            Diğer Birimlerin Öğretmenleri ({otherBlockLabels.join(', ')}) — {otherRows.length} Öğretmen
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-600">
                          <span>{showOtherUnits ? 'Gizle' : 'Listeyi Aç'}</span>
                          {showOtherUnits ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </div>
                      </button>
                    </div>
                    {showOtherUnits && (
                      <div className="divide-y-2 divide-slate-200 border-t border-slate-200 bg-white">
                        {otherRows.map(renderTeacherRow)}
                      </div>
                    )}
                  </div>
                )}
              </>
            );
          })()}
        </div>
      </div>
    );
  };

  // ── GÖRÜNÜM: OKUL İDARESİ ÖZEL YÖNETİM & DENETİM MASASI ───────────────────────
  const renderAdminManagementView = () => {
    const todayAssignments = plan.assignments.filter((a) => a.date === todayIso);
    const todayVpName = getDutyVicePrincipalName(
      todayIso,
      teachers,
      plan.assignments,
      school.mudurYrdAdi
    );
    const activeTeachers = teachers.filter((t) => t.active);

    return (
      <div className="no-print w-full max-w-full min-w-0 overflow-hidden space-y-3 sm:space-y-4 font-sans animate-in fade-in duration-200">
        {/* İdare Başlık Kartı */}
        <div className="w-full max-w-full rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950 to-indigo-900 text-white p-3.5 sm:p-5 shadow-xl border border-indigo-500/30">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
            <div className="space-y-1 min-w-0">
              <div className="inline-flex max-w-full items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-indigo-500/30 text-indigo-200 text-[9px] sm:text-[10px] font-black tracking-wider uppercase border border-indigo-400/40">
                <span className="shrink-0">🏛️</span>
                <span className="truncate">Okul İdaresi Nöbet Denetim Masası</span>
              </div>
              <h2 className="text-base sm:text-xl font-black text-white tracking-tight break-words leading-snug">
                {school.okulAdi}
              </h2>
              <p className="text-[11px] sm:text-xs text-indigo-200 font-medium break-words">
                {plan.title} • {formatDateTR(plan.startDate)} – {formatDateTR(plan.endDate)}
              </p>
            </div>
            <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0 w-full sm:w-auto">
              <button
                onClick={() => setTeacherViewMode('a4')}
                className="justify-center px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-[11px] sm:text-xs font-bold transition-all border border-white/20 flex items-center gap-1.5 shadow-sm active:scale-95"
              >
                <span>📄</span>
                <span className="truncate">Resmî A4 Çizelge</span>
              </button>
              <button
                onClick={handlePrint}
                className="justify-center px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] sm:text-xs font-bold transition-all shadow-md flex items-center gap-1.5 active:scale-95"
              >
                <span>🖨️</span>
                <span className="truncate">Yazdır / PDF</span>
              </button>
            </div>
          </div>

          {/* İdare KPI Kartları */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 mt-3.5 sm:mt-5 pt-3 sm:pt-4 border-t border-indigo-800/60">
            <div className="bg-white/10 rounded-xl p-2.5 sm:p-3 border border-white/10 backdrop-blur-sm min-w-0">
              <span className="text-[9px] sm:text-[10px] font-bold text-indigo-300 uppercase tracking-wider block truncate">Bugünkü Nöbetçi Md. Yrd.</span>
              <p className="text-xs sm:text-sm font-black text-white mt-0.5 sm:mt-1 truncate">
                👔 {todayVpName || school.mudurYrdAdi || 'Belirtilmedi'}
              </p>
            </div>
            <div className="bg-white/10 rounded-xl p-2.5 sm:p-3 border border-white/10 backdrop-blur-sm min-w-0">
              <span className="text-[9px] sm:text-[10px] font-bold text-indigo-300 uppercase tracking-wider block truncate">Bugün Nöbetçi Öğretmen</span>
              <p className="text-xs sm:text-sm font-black text-white mt-0.5 sm:mt-1 truncate">
                🛡️ {todayAssignments.length} Personel
              </p>
            </div>
            <div className="bg-white/10 rounded-xl p-2.5 sm:p-3 border border-white/10 backdrop-blur-sm min-w-0">
              <span className="text-[9px] sm:text-[10px] font-bold text-indigo-300 uppercase tracking-wider block truncate">Aktif Nöbet Kadrosu</span>
              <p className="text-xs sm:text-sm font-black text-white mt-0.5 sm:mt-1 truncate">
                👥 {activeTeachers.length} Öğretmen
              </p>
            </div>
            <div className="bg-white/10 rounded-xl p-2.5 sm:p-3 border border-white/10 backdrop-blur-sm min-w-0">
              <span className="text-[9px] sm:text-[10px] font-bold text-indigo-300 uppercase tracking-wider block truncate">Planlanan Görev / Alan</span>
              <p className="text-xs sm:text-sm font-black text-white mt-0.5 sm:mt-1 truncate">
                📊 {plan.assignments.length} Görev / {areas.length} Alan
              </p>
            </div>
          </div>
        </div>

        {/* Canlı Nöbet Denetimi (Bugünün Nöbetçileri) */}
        <div className="w-full max-w-full rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm">
          <div className="bg-slate-50 px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <h3 className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-slate-800 truncate">
                Bugünün Canlı Nöbet Denetimi ({formatDateTR(todayIso)} • {getDayNameTR(todayIso)})
              </h3>
            </div>
            <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 shrink-0">
              {todayAssignments.length > 0
                ? `${todayAssignments.length} Görevli`
                : [0, 6].includes(new Date().getDay()) && !plan.includeWeekends
                  ? '☕ Hafta Sonu Tatili'
                  : 'Bugün nöbet görevi yok'}
            </span>
          </div>

          <div className="divide-y divide-slate-100">
            {todayAssignments.length === 0 ? (
              <div className="p-4 sm:p-6 text-center text-xs text-slate-400 italic">
                Bugün için planlanmış nöbet görevi bulunmuyor veya hafta sonu / resmî tatil.
              </div>
            ) : (
              todayAssignments.map((a) => (
                <div key={a.id} className="p-3 sm:p-3.5 flex items-center justify-between gap-2 sm:gap-3 hover:bg-slate-50 transition-colors">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-black text-slate-900 flex items-center gap-1.5 flex-wrap">
                      <span className="truncate">{a.teacherName}</span>
                      {a.teacherRole && a.teacherRole !== 'Öğretmen' && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold border border-indigo-100 shrink-0">
                          {a.teacherRole}
                        </span>
                      )}
                    </p>
                    <p className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 truncate">
                      {a.areaBlock ? `${a.areaBlock} • ` : ''}{a.areaName}
                    </p>
                  </div>
                  <div className="shrink-0 flex items-center gap-1.5">
                    <span className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[9px] sm:text-[10px] font-black whitespace-nowrap">
                      ✓ Nöbet Yerinde
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* İdareye Özel: Kadro Dağılımı ve Nöbet Yükü (Mobil Kart + Masaüstü Tablo) */}
        <div className="w-full max-w-full rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm">
          <div className="bg-slate-50 px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <h3 className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-slate-800 truncate">
              📊 Kadro Nöbet Dağılımı &amp; İcmal
            </h3>
            <span className="text-[10px] sm:text-[11px] font-bold text-indigo-600 shrink-0">
              {activeTeachers.length} Personel
            </span>
          </div>

          {/* TELEFON: Alt alta personel kartları — yana kaydırma veya taşma YOK */}
          <div className="divide-y divide-slate-100 sm:hidden">
            {sortTeachersForReport(activeTeachers).map((t, idx) => {
              const duties = plan.assignments.filter((a) => a.teacherId === t.id);
              const isVp = t.role === 'Müdür Yardımcısı';
              return (
                <div
                  key={`adm-mob-${t.id}`}
                  className={`px-3 py-2.5 flex items-center justify-between gap-2 ${
                    isVp ? 'bg-indigo-50/30' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-black text-slate-900 truncate">
                      <span className="text-slate-400 font-bold mr-1">{idx + 1}.</span>
                      {isVp && <span className="mr-1">👔</span>}
                      {t.name}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500 truncate mt-0.5">
                      {t.branch}
                      {t.sinifSube ? ` • ${t.sinifSube}` : ''} •{' '}
                      <span className="text-slate-600">{t.fixedBlock || t.role}</span>
                    </p>
                  </div>
                  <div className="shrink-0 flex items-center gap-1.5">
                    <div className="rounded-lg bg-indigo-50 border border-indigo-200 px-2.5 py-1 text-center min-w-[54px]">
                      <p className="text-xs font-black text-indigo-700 leading-none">{duties.length}</p>
                      <p className="text-[8px] font-bold uppercase text-slate-500 mt-0.5">Nöbet</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* MASAÜSTÜ: Detaylı Tablo */}
          <div
            className="hidden sm:block w-full max-w-full overflow-x-auto"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100/70 border-b border-slate-200 text-slate-500 font-bold uppercase text-[10px]">
                <tr>
                  <th className="py-2.5 px-3 w-8">No</th>
                  <th className="py-2.5 px-3">Ad Soyad</th>
                  <th className="py-2.5 px-3">Sınıf/Şube</th>
                  <th className="py-2.5 px-3">Branş</th>
                  <th className="py-2.5 px-3 text-center">Bu Plandaki Nöbet</th>
                  <th className="py-2.5 px-3 text-center">Geçmiş Nöbet</th>
                  <th className="py-2.5 px-3 text-center">Dönem Toplamı</th>
                  <th className="py-2.5 px-3 text-right">Sabit Konum / Rol</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {sortTeachersForReport(activeTeachers).map((t, idx) => {
                  const duties = plan.assignments.filter((a) => a.teacherId === t.id);
                  const isVp = t.role === 'Müdür Yardımcısı';
                  return (
                    <tr key={t.id} className={`hover:bg-slate-50/70 ${isVp ? 'bg-indigo-50/30' : ''}`}>
                      <td className="py-2.5 px-3 text-slate-400 font-bold">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">
                        {isVp && <span className="mr-1">👔</span>}
                        {t.name}
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-600 whitespace-nowrap">{t.sinifSube || '-'}</td>
                      <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">{t.branch}</td>
                      <td className="py-2.5 px-3 text-center font-bold text-indigo-700">
                        {duties.length}
                      </td>
                      <td className="py-2.5 px-3 text-center font-medium text-slate-400">
                        -
                      </td>
                      <td className="py-2.5 px-3 text-center font-black text-slate-900">
                        {duties.length}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          {t.fixedBlock || t.role}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Haftalık İdareci Rotasyonu */}
        <div className="w-full max-w-full rounded-2xl bg-white border border-slate-200 overflow-hidden shadow-sm">
          <div className="bg-slate-50 px-3 sm:px-4 py-2.5 sm:py-3 border-b border-slate-200">
            <h3 className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-slate-800 truncate">
              👔 Haftalık Nöbetçi İdareci Takvimi
            </h3>
          </div>
          <div className="divide-y divide-slate-100">
            {weekGroups.map((g) => {
              const vpName = getDutyVicePrincipalName(g.startDate, teachers, plan.assignments, school.mudurYrdAdi);
              return (
                <div key={`vp-wk-${g.weekIndex}`} className="p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-3 hover:bg-slate-50 transition-colors">
                  <div className="min-w-0">
                    <p className="text-xs font-black text-slate-900 truncate">
                      📌 {g.weekIndex}. Hafta ({formatDateTR(g.startDate)} – {formatDateTR(g.endDate)})
                    </p>
                    <p className="text-[10px] sm:text-[11px] text-slate-500 mt-0.5 truncate">
                      İdari nöbet ve denetim sorumlusu
                    </p>
                  </div>
                  <div className="sm:text-right shrink-0">
                    <span className="inline-flex max-w-full items-center gap-1.5 px-2.5 py-1 rounded-xl bg-indigo-50 text-indigo-900 font-extrabold text-[11px] sm:text-xs border border-indigo-200 truncate">
                      <span className="shrink-0">👔</span>
                      <span className="truncate">{vpName || singleVpName || '-'}</span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  // ── GÖRÜNÜM: BENİM — CANLI NÖBET EKRANI ────────────────────────────────────
  const renderMyView = () => {
    if (isAdminViewer) {
      return renderAdminManagementView();
    }

    // Zaman gruplama hesaplamaları
    const todayDutiesInMyView = focusDuties.filter((d) => d.date === todayIso);
    const now7 = new Date();
    now7.setDate(now7.getDate() + 7);
    const next7Iso = toLocalDateISO(now7);
    const upcomingDuties = focusDuties.filter((d) => d.date > todayIso && d.date <= next7Iso);
    const thisMonthDuties = focusDuties.filter((d) => d.date > next7Iso);
    const pastDuties = focusDuties.filter((d) => d.date < todayIso);
    const hasDutyToday = todayDutiesInMyView.length > 0;
    const nextDuty = focusDuties.find((d) => d.date >= todayIso);
    const isWeekendDay = [0, 6].includes(new Date().getDay());
    const isWeekendQuiet = !plan.includeWeekends && isWeekendDay;

    const handleExportIcs = () => {
      if (!focusTeacher || focusDuties.length === 0) return;
      const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//NöbetAsistan//TR',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
      ];

      focusDuties.forEach((d, idx) => {
        const cleanDate = d.date.replace(/-/g, '');
        const dtStart = `${cleanDate}T083000`;
        const dtEnd = `${cleanDate}T150000`;
        lines.push(
          'BEGIN:VEVENT',
          `UID:nobet-${d.date}-${focusTeacher.id}-${idx}@nobetpro.meb`,
          `DTSTAMP:${cleanDate}T000000Z`,
          `DTSTART:${dtStart}`,
          `DTEND:${dtEnd}`,
          `SUMMARY:Nöbet Görevi: ${d.areaName}`,
          `DESCRIPTION:${focusTeacher.name} - ${d.areaName} (${d.block}) nöbet görevi. İyi nöbetler dileriz.`,
          `LOCATION:${d.areaName} - ${school.okulAdi || 'Okul'}`,
          'BEGIN:VALARM',
          'TRIGGER:-PT15M',
          'ACTION:DISPLAY',
          'DESCRIPTION:Nöbet göreviniz 15 dakika sonra başlıyor.',
          'END:VALARM',
          'END:VEVENT'
        );
      });

      lines.push('END:VCALENDAR');
      const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safePdfFileName(focusTeacher.name)}-nobet-takvimi.ics`;
      a.click();
      URL.revokeObjectURL(url);
    };

    const handleShareWhatsApp = () => {
      if (!focusTeacher) return;
      const honorific = formatTeacherHonorific(focusTeacher.name);
      const currentOrUpcomingWeek = weekGroups.find((g) => g.dates.some((d) => d >= todayIso)) || weekGroups[0];
      const thisWeekDuties = currentOrUpcomingWeek
        ? focusDuties
            .filter((d) => currentOrUpcomingWeek.dates.includes(d.date))
            .sort((a, b) => a.date.localeCompare(b.date))
        : [];
      const isDouble = thisWeekDuties.length >= 2;

      let text = '';

      if (isWeekendQuiet) {
        text = `☕ *İYİ HAFTA SONLARI*\n\n${honorific}, bu hafta nöbet görevleriniz:\n\n`;
        if (thisWeekDuties.length === 0) {
          text += `• Bu hafta nöbet göreviniz bulunmamaktadır.\n\n`;
        } else {
          thisWeekDuties.forEach((d, idx) => {
            const order = isDouble ? ` (${idx + 1}. Nöbetiniz)` : '';
            text += `📍 *${formatDateTR(d.date)} ${getDayNameTR(d.date)}:* ${d.areaName}${order}\n`;
          });
          text += '\n';
        }
        if (isDouble) {
          text += `🔔 *Not:* Bu hafta toplam ${thisWeekDuties.length} nöbet göreviniz (Çift Nöbet) bulunmaktadır.\n\n`;
        }
        text += `İyi dinlenmeler dileriz. 🌿`;
      } else if (hasDutyToday) {
        text = `🔔 *GÜNLÜK NÖBET BİLGİLENDİRMESİ*\n\n${honorific}, bugün nöbet göreviniz bulunmaktadır:\n\n`;
        todayDutiesInMyView.forEach((d) => {
          text += `📍 *Alan:* ${d.areaName} (${d.block})\n📅 *Tarih:* ${formatDateTR(todayIso)} (${getDayNameTR(todayIso)})\n`;
        });
        text += `\nİyi ve huzurlu nöbetler dileriz.`;
      } else {
        text = `📋 *NÖBET BİLGİLENDİRMESİ*\n\n${honorific}, bu hafta nöbet görevleriniz:\n\n`;
        if (thisWeekDuties.length === 0) {
          text += `• Bu hafta nöbet göreviniz bulunmamaktadır.\n\n`;
        } else {
          thisWeekDuties.forEach((d, idx) => {
            const order = isDouble ? ` (${idx + 1}. Nöbetiniz)` : '';
            text += `📍 *${formatDateTR(d.date)} ${getDayNameTR(d.date)}:* ${d.areaName}${order}\n`;
          });
          text += '\n';
        }
        if (isDouble) {
          text += `🔔 *Not:* Bu hafta toplam ${thisWeekDuties.length} nöbet göreviniz (Çift Nöbet) bulunmaktadır.\n\n`;
        }
        text += `İyi çalışmalar dileriz.`;
      }

      const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
      window.open(url, '_blank');
    };

    return (
      <div className="no-print w-full space-y-3 font-sans">
      {!focusTeacher ? (
        <div className="rounded-2xl bg-white border border-slate-200 p-4 text-center">
          <p className="text-xs font-bold text-slate-700">👤 Adınızı seçin</p>
          <p className="mt-1 text-[11px] text-slate-500">
            Yukarıdaki <b>\u201CBen kimim?\u201D</b> listesinden adınızı seçtiğinizde yalnızca kendi
            nöbetlerinizi görürsünüz.
          </p>
        </div>
      ) : (
        <>
          {/* ──── HERO KART: Hafta Sonu veya Bugün Nöbet Yoksa Önizleme ──── */}
          {!hasDutyToday && (
            <div className={`rounded-2xl ${isWeekendQuiet ? 'bg-gradient-to-br from-amber-500 to-orange-500' : 'bg-gradient-to-br from-emerald-500 to-teal-500'} p-0.5 shadow-sm`}>
              <div className="rounded-[14px] bg-white px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1">
                    <p className={`text-[10px] font-black uppercase tracking-widest ${isWeekendQuiet ? 'text-amber-700' : 'text-emerald-600'}`}>
                      {isWeekendQuiet ? '☕ İYİ HAFTA SONLARI' : '✅ BUGÜN NÖBETİNİZ YOK'}
                    </p>
                    <p className="mt-1.5 text-sm font-extrabold text-slate-900">
                      {isWeekendQuiet
                        ? `${formatTeacherHonorific(focusTeacher.name)}, bu hafta nöbet görevleriniz:`
                        : nextDuty
                          ? `Sonraki nöbetiniz: ${formatDateTR(nextDuty.date)} • ${getDayNameTR(nextDuty.date)}`
                          : 'Bu dönem için başka nöbet göreviniz bulunmuyor.'}
                    </p>
                    {isWeekendQuiet ? (
                      <div className="mt-2.5 space-y-1.5">
                        {(() => {
                          const currentOrUpcomingWeek = weekGroups.find((g) => g.dates.some((d) => d >= todayIso)) || weekGroups[0];
                          const thisWeekDuties = currentOrUpcomingWeek
                            ? focusDuties
                                .filter((d) => currentOrUpcomingWeek.dates.includes(d.date))
                                .sort((a, b) => a.date.localeCompare(b.date))
                            : [];
                          if (thisWeekDuties.length === 0) {
                            return <p className="text-xs text-slate-600">Bu hafta nöbet göreviniz bulunmamaktadır. İyi dinlenmeler dileriz.</p>;
                          }
                          return (
                            <>
                              {thisWeekDuties.map((d, idx) => (
                                <p key={d.date + d.areaName} className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                                  <span>📍</span>
                                  <span><b>{formatDateTR(d.date)} {getDayNameTR(d.date)}:</b> {d.areaName}</span>
                                  {thisWeekDuties.length >= 2 && (
                                    <span className="text-[10px] font-black text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded-md">
                                      {idx + 1}. Nöbet (Çift Nöbet)
                                    </span>
                                  )}
                                </p>
                              ))}
                              {thisWeekDuties.length >= 2 && (
                                <p className="text-[11px] font-bold text-amber-800 mt-1">
                                  🔔 Bu hafta toplam {thisWeekDuties.length} nöbet göreviniz (Çift Nöbet) bulunmaktadır.
                                </p>
                              )}
                              <p className="text-xs text-slate-500 mt-1">İyi dinlenmeler dileriz. 🌿</p>
                            </>
                          );
                        })()}
                      </div>
                    ) : (
                      nextDuty && (
                        <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
                          📍 {nextDuty.areaName} ({nextDuty.block})
                        </p>
                      )
                    )}
                  </div>
                  <div className="text-3xl shrink-0">{isWeekendQuiet ? '☕' : '☀️'}</div>
                </div>
              </div>
            </div>
          )}

          {/* ──── HIZLI EYLEMLER: Paylaş ──── */}
          <div className="flex items-center justify-end">
            <ActionMenu
              label="Paylaş"
              icon={<Share2 className="w-4 h-4" />}
              items={[
                {
                  key: 'ics',
                  label: 'Takvimime Ekle (.ics)',
                  icon: <span>📅</span>,
                  onClick: handleExportIcs,
                  title: 'Nöbetlerinizi telefonunuzun veya bilgisayarınızın takvimine (.ics) ekler',
                },
                {
                  key: 'whatsapp',
                  label: "WhatsApp'ta Paylaş",
                  icon: <span>💬</span>,
                  onClick: handleShareWhatsApp,
                  title: 'Nöbet bilgilerinizi WhatsApp üzerinden paylaşın',
                },
              ] as ActionMenuItem[]}
            />
          </div>

          {/* ──── KİŞİ BİLGİ KARTI ──── */}
          <div className="rounded-2xl bg-white border-2 border-slate-300 px-4 py-3 font-sans">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-black uppercase tracking-wider text-indigo-700">
                  👤 {focusTeacher.name} — Canlı Nöbet Ekranı
                </p>
                <p className="text-[10px] font-semibold text-slate-500 truncate">
                  {focusTeacher.branch}
                  {focusTeacher.sinifSube ? ` • ${focusTeacher.sinifSube}` : ''} •{' '}
                  {focusTeacher.fixedBlock || focusTeacher.role}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-3 py-1.5 text-center">
                  <p className="text-lg font-black text-indigo-700 leading-none">
                    {focusDuties.length}
                  </p>
                  <p className="text-[9px] font-bold uppercase text-slate-500">Bu dönem nöbet</p>
                </div>
                <div className="rounded-xl bg-red-50 border border-red-200 px-3 py-1.5 text-center">
                  <p className="text-lg font-black text-red-700 leading-none">
                    {new Set(focusDuties.filter((d) => (d.weekTotal > 1)).map((d) => d.weekIndex)).size}
                  </p>
                  <p className="text-[9px] font-bold uppercase text-slate-500">Çift nöbetli hafta</p>
                </div>
              </div>
            </div>
          </div>

          {/* ──── 🔴 BUGÜN ──── */}
          {todayDutiesInMyView.length > 0 && (
            <div className="rounded-2xl bg-white border-2 border-red-200 overflow-hidden">
              <div className="bg-red-50 px-4 py-2 border-b border-red-100">
                <p className="text-[11px] font-black uppercase tracking-wider text-red-700 flex items-center gap-1.5">
                  <span className="inline-block w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>
                  🔴 BUGÜN
                </p>
              </div>
              <div className="divide-y-2 divide-slate-200">
                {todayDutiesInMyView.map((d, i) => (
                  <div key={`today-${d.date}-${i}`} className="flex items-center justify-between gap-3 border-l-4 border-red-400 px-4 py-2.5">
                    <div className="min-w-0">
                      <p className="text-[12px] font-black text-slate-900">{formatDateTR(d.date)} • {getDayNameTR(d.date)}</p>
                      <p className="truncate text-[10px] font-semibold text-slate-600">{d.areaName} ({d.block})</p>
                    </div>
                    {d.weekTotal > 1 && (
                      <span className="ml-1 inline-flex items-baseline gap-1 align-middle font-bold text-red-600">
                        <DutyOrdinalBadge n={d.ordinal} className="text-[10px]" />{d.ordinal}. nöbet
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ──── 🟠 YAKLAŞAN + 🔵 BU AY ──── */}
          {(upcomingDuties.length > 0 || thisMonthDuties.length > 0) && (
            <details className="group rounded-2xl bg-white border border-orange-200 overflow-hidden">
              <summary className="cursor-pointer list-none flex items-center justify-between gap-3 bg-orange-50 px-4 py-2.5 border-b border-orange-100">
                <span className="text-[11px] font-black uppercase tracking-wider text-orange-800 inline-flex items-center gap-1.5">
                  <span className="group-open:hidden">▸</span>
                  <span className="hidden group-open:inline">▾</span>
                  🟠 Yaklaşan &amp; Bu Ay ({upcomingDuties.length + thisMonthDuties.length})
                </span>
                <span className="text-[10px] font-bold text-orange-700">
                  {nextDuty ? `sıradaki ${formatDateTR(nextDuty.date)}` : 'Aç'}
                </span>
              </summary>
              <div className="divide-y-2 divide-slate-200">
                {upcomingDuties.length > 0 && (
                  <p className="bg-orange-50/60 px-4 py-1 text-[9px] font-black uppercase tracking-wider text-orange-700">
                    🟠 Yaklaşan (7 gün)
                  </p>
                )}
                {upcomingDuties.map((d, i) => (
                  <div key={`upcoming-${d.date}-${i}`} className="flex items-center justify-between gap-3 border-l-4 border-orange-300 px-4 py-2.5">
                    <div className="min-w-0">
                      <p className="text-[12px] font-black text-slate-900">{formatDateTR(d.date)} • {getDayNameTR(d.date)}</p>
                      <p className="truncate text-[10px] font-semibold text-slate-600">{d.areaName} ({d.block})</p>
                    </div>
                    {d.weekTotal > 1 && (
                      <span className="ml-1 inline-flex items-baseline gap-1 align-middle font-bold text-red-600">
                        <DutyOrdinalBadge n={d.ordinal} className="text-[10px]" />{d.ordinal}. nöbet
                      </span>
                    )}
                    {d.swapApproved && (
                      <span className="ml-1 inline-flex items-center gap-1 align-middle font-bold text-indigo-700">
                        <SwapApprovedMark className="text-[11px]" /> İdare onaylı değişim
                      </span>
                    )}
                  </div>
                ))}
                {thisMonthDuties.length > 0 && (
                  <p className="bg-indigo-50/60 px-4 py-1 text-[9px] font-black uppercase tracking-wider text-indigo-700">
                    🔵 Bu ay (kalan)
                  </p>
                )}
                {thisMonthDuties.map((d, i) => (
                  <div key={`month-${d.date}-${i}`} className="flex items-center justify-between gap-3 border-l-4 border-indigo-200 px-4 py-2.5">
                    <div className="min-w-0">
                      <p className="text-[12px] font-black text-slate-900">{formatDateTR(d.date)} • {getDayNameTR(d.date)}</p>
                      <p className="truncate text-[10px] font-semibold text-slate-600">{d.areaName} ({d.block})</p>
                    </div>
                    {d.weekTotal > 1 && (
                      <span className="ml-1 inline-flex items-baseline gap-1 align-middle font-bold text-red-600">
                        <DutyOrdinalBadge n={d.ordinal} className="text-[10px]" />{d.ordinal}. nöbet
                      </span>
                    )}
                    {d.swapApproved && (
                      <span className="ml-1 inline-flex items-center gap-1 align-middle font-bold text-indigo-700">
                        <SwapApprovedMark className="text-[11px]" /> İdare onaylı değişim
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </details>
          )}

          {/* ──── ⚪ GEÇMİŞ ──── */}
          {pastDuties.length > 0 && (
            <details className="group rounded-2xl bg-white border border-slate-200 overflow-hidden">
              <summary className="cursor-pointer list-none flex items-center justify-between gap-3 bg-slate-50 px-4 py-2.5 border-b border-slate-100">
                <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 inline-flex items-center gap-1.5">
                  <span className="group-open:hidden">▸</span>
                  <span className="hidden group-open:inline">▾</span>
                  ⚪ Geçmiş ({pastDuties.length} nöbet tamamlandı)
                </span>
                <span className="text-[10px] font-bold text-slate-400 group-open:hidden">Aç</span>
              </summary>
              <div className="divide-y divide-slate-100">
                {pastDuties.map((d, i) => (
                  <div key={`past-${d.date}-${i}`} className="flex items-center justify-between gap-3 border-l-4 border-slate-100 px-4 py-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-slate-400">{formatDateTR(d.date)} • {getDayNameTR(d.date)}</p>
                      <p className="truncate text-[10px] text-slate-400">{d.areaName} ({d.block})</p>
                    </div>
                    {d.weekTotal > 1 && (
                      <span className="ml-1 text-[10px] font-bold text-slate-400">{d.ordinal}. nöbet</span>
                    )}
                  </div>
                ))}
              </div>
            </details>
          )}

          {focusDuties.length === 0 && (
            <div className="rounded-2xl bg-white border border-slate-200 p-4 text-center text-[11px] text-slate-500">
              Bu dönem için adınıza kayıtlı nöbet bulunmuyor. (Müdür yardımcıları ayrıca haftalık
              nöbetçi olarak görevlidir.)
            </div>
          )}
        </>
      )}
    </div>
  );
};

  /**
   * ÖĞRETMEN İZLEME BAĞLANTISI
   * --------------------------
   * Bağlantıyı kopyalamadan önce çizelge sunucu deposuna yüklenir; böylece bağlantı
   * öğretmenin telefonunda / WhatsApp tarayıcısında da açılır. Yükleme başarısız olursa
   * (ör. ağ yok) bağlantı yine kopyalanır ve durum açıkça bildirilir.
   */
  const handleCopyShareLink = async () => {
    if (plan.status !== 'published') {
      alert(
        '⚠️ Öğretmen İzleme Ekranı Aktif Değil!\n\n' +
        'Öğretmen izleme bağlantısı yalnızca resmî olarak ONAYLANMIŞ ve KİLİTLENMİŞ çizelgeler için kullanılabilir.\n\n' +
        'Lütfen önce yönetim panelinden çizelgeyi inceleyip onaylayınız.'
      );
      return;
    }
    const fullTitle = shareTitleForPlan(school.okulAdi, plan.startDate);
    setSharePublishing(true);
    const result = await publishSharedPlan({ school, teachers, areas, calendar }, plan);
    setSharePublishing(false);

    const shareId = (result.ok && result.id) || generatePermanentShareId(school.okulAdi);
    const url = getShareUrl(shareId, linkTeacherId || undefined);
    const message = buildShareMessage(fullTitle, url);
    copyShareMessage(fullTitle, url);

    if (result.ok) {
      alert(
        `✅ Çizelge mobil cihazlara başarıyla yayınlandı ve öğretmen izleme linki panoya kopyalandı.\n\n${message}\n\n` +
          'Bu bağlantı HER CİHAZDA açılır: öğretmen yalnızca çizelgeyi ve özet raporu görür, yönetim panelini göremez.'
      );
    } else {
      const fallback = getShortShareUrl(shareId, school.okulAdi, plan.startDate, linkTeacherId || undefined);
      const fallbackMessage = buildShareMessage(fullTitle, fallback);
      copyShareMessage(fullTitle, fallback);
      alert(
        `⚠️ Çizelge sunucuya yüklenemedi: ${result.error || 'bilinmeyen hata'}\n\n` +
          `Bağlantı yine de kopyalandı; ancak yalnızca bu cihazda açılır.\n\n${fallbackMessage}`
      );
    }
  };

  let globalDayCounter = 0;

  if (teacherView && !myTeacherId) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] p-4 text-center font-sans">
        <div className="bg-white rounded-[24px] shadow-2xl p-8 max-w-md w-full border border-slate-100 flex flex-col items-center animate-in zoom-in-95 duration-500">
           <div className="w-16 h-16 bg-indigo-100 text-indigo-600 rounded-2xl flex items-center justify-center text-3xl mb-5 shadow-inner">👋</div>
           <h2 className="text-2xl font-extrabold text-slate-800 mb-2">Hoş Geldiniz</h2>
           <p className="text-sm font-medium text-slate-500 mb-8 px-4">Size özel nöbet programınızı ve bildirimlerinizi ayarlayabilmemiz için lütfen listeden isminizi seçiniz.</p>
           
           <div className="w-full text-left relative">
             <label className="block text-[11px] font-black uppercase tracking-wider text-slate-400 mb-2 pl-1">Adınız Soyadınız</label>
             <select
               className="w-full rounded-xl border-2 border-slate-200 bg-slate-50 py-3.5 px-4 text-base font-bold text-slate-700 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/20 transition-all cursor-pointer appearance-none"
               value=""
               onChange={(e) => {
                 const val = e.target.value;
                 setSelfTeacherId(val);
                 if (val === 'okul-idaresi') { setTeacherViewMode('mine'); }
                 try { localStorage.setItem(VIEWER_TEACHER_KEY, val); } catch {}
               }}
             >
               <option value="" disabled>-- Tıklayıp Seçiniz --</option>
               <option value="okul-idaresi" className="font-extrabold text-indigo-700 bg-indigo-50">
                 🏛️ Okul İdaresi (Yönetim & Denetim Masası)
               </option>
               {sortTeachersForReport(teachers.filter((t) => t.active)).map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
               ))}
             </select>
             {/* Custom arrow for select */}
             <div className="pointer-events-none absolute right-4 top-[38px] text-slate-400">
               <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
             </div>
           </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-full min-w-0 space-y-4 sm:space-y-6 animate-in fade-in duration-200">
      {/* Top Action Bar — öğretmen görünümünde hiç gösterilmez */}
      <div
        className={`${
          teacherView ? 'hidden' : 'flex'
        } flex-col sm:flex-row sm:items-center justify-between gap-4 no-print`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
              <Printer className="w-7 h-7 text-indigo-600" />
              <span>Çıktı & Resmi Baskı Merkezi</span>
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              MEB resmi standartlarında A4 ıslak imzalı baskı, PDF kaydetme ve Excel formatında dışa aktarma.
            </p>
          </div>

          {availablePlans.length > 1 && (
            <div className="flex items-center gap-2 bg-indigo-50/90 border border-indigo-200 rounded-xl px-3 py-1.5 self-start sm:self-auto shadow-xs">
              <Calendar className="w-4 h-4 text-indigo-600 shrink-0" />
              <span className="text-xs font-bold text-indigo-900 shrink-0">Baskı Dönemi:</span>
              <select
                value={plan?.id || ''}
                onChange={(e) => setSelectedPlanId(e.target.value)}
                className="text-xs font-bold text-indigo-950 bg-white border border-indigo-200 rounded-lg px-2.5 py-1 outline-none cursor-pointer hover:border-indigo-400"
              >
                {availablePlans.map((p: DutyPlan) => (
                  <option key={p.id} value={p.id}>
                    {p.id === activeCalculatedPlan?.id ? '🌟 ' : '📁 '}
                    {p.title} ({p.status === 'published' ? 'Onaylı' : 'Aktif Hesaplanan'})
                  </option>
                ))}
              </select>
              {plan?.id !== activeCalculatedPlan?.id && activeCalculatedPlan && (
                <button
                  onClick={() => setSelectedPlanId(activeCalculatedPlan.id)}
                  className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline ml-1"
                  title="En son hesaplanan aktif aya geri dön"
                >
                  Aktif Aya Dön
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Kişisel izleme bağlantısı: öğretmen seçilirse link `&t=<id>` ile üretilir,
              öğretmen açtığında kendi nöbet günlerini en üstte görür. */}
          <select
            value={linkTeacherId}
            onChange={(e) => setLinkTeacherId(e.target.value)}
            title="Kişisel izleme bağlantısı için öğretmen seçin"
            className="h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 max-w-[190px]"
          >
            <option value="">Genel çizelge linki</option>
            {sortTeachersForReport(teachers.filter((t) => t.active)).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} — Kişisel link
              </option>
            ))}
          </select>
          <Button
            onClick={() => setIsEmailModalOpen(true)}
            variant="primary"
            size="sm"
            icon={<Mail className="w-4 h-4" />}
          >
            Öğretmenlere E-Postayla Gönder
          </Button>
          <ActionMenu
            label="Paylaş"
            icon={<Link className="w-4 h-4" />}
            items={
              [
                {
                  key: 'shareLink',
                  label: sharePublishing
                    ? 'Paylaşıma hazırlanıyor…'
                    : plan.status === 'published'
                    ? linkTeacherId
                      ? 'Kişisel Linki Kopyala'
                      : 'Öğretmen İzleme Linki'
                    : '🔒 Öğretmen İzleme Linki (Onay Bekliyor)',
                  icon:
                    plan.status === 'published' ? (
                      <Link className="w-4 h-4 text-indigo-600" />
                    ) : (
                      <Lock className="w-4 h-4 text-slate-400" />
                    ),
                  onClick: handleCopyShareLink,
                  disabled: sharePublishing,
                  title:
                    plan.status === 'published'
                      ? 'Öğretmen izleme bağlantısını kopyalar'
                      : 'Çizelge henüz onaylanmadığı için izleme bağlantısı aktif değildir (tıklayınca uyarı verir)',
                },
                {
                  key: 'whatsapp',
                  label: '📲 WhatsApp Masası',
                  icon: <MessageSquare className="w-4 h-4 text-emerald-600" />,
                  onClick: () => setIsWhatsAppDeskOpen(true),
                },
              ] as ActionMenuItem[]
            }
          />
          <ActionMenu
            label="İndir"
            icon={<Download className="w-4 h-4" />}
            items={
              [
                {
                  key: 'excel',
                  label: 'Excel İndir (.xlsx)',
                  icon: <FileSpreadsheet className="w-4 h-4 text-emerald-600" />,
                  onClick: handleExportExcel,
                },
                {
                  key: 'pdf',
                  label: exportingPdf ? 'PDF hazırlanıyor…' : 'PDF İndir (tek dosya)',
                  icon: <Download className="w-4 h-4 text-indigo-600" />,
                  onClick: handleDownloadPdf,
                  disabled: exportingPdf,
                },
                {
                  key: 'markdown',
                  label: 'Yönetici Özet Raporu',
                  icon: <Presentation className="w-4 h-4 text-purple-600" />,
                  onClick: () => {
                    const md = generateSmartMarkdownReport(plan, teachers, areas, school, savedPlans);
                    setMarkdownContent(md);
                    setIsMarkdownModalOpen(true);
                  },
                  dividerBefore: true,
                },
              ] as ActionMenuItem[]
            }
          />
          <Button
            onClick={handlePrint}
            variant="outline"
            size="sm"
            icon={<Printer className="w-4 h-4" />}
          >
            Yazdır (resmî çıktı)
          </Button>
          <ActionMenu
            label="Diğer"
            items={
              [
                {
                  key: 'directive',
                  label: 'Talimatname & Excel',
                  icon: <FileText className="w-4 h-4 text-indigo-600" />,
                  onClick: () => setIsDirectiveOpen(true),
                },
                ...(onRegenerateAlternative
                  ? [
                      {
                        key: 'alternative',
                        label: '✨ Alternatif Dağıtım Üret',
                        icon: <Sparkles className="w-4 h-4 text-amber-500" />,
                        onClick: onRegenerateAlternative,
                        dividerBefore: true,
                      },
                    ]
                  : []),
                ...(onOpenScheduler
                  ? [
                      {
                        key: 'reschedule',
                        label: '⚡ Yeniden Hesapla (Sihirbaz)',
                        icon: <Wand2 className="w-4 h-4 text-indigo-600" />,
                        onClick: onOpenScheduler,
                      },
                    ]
                  : []),
              ] as ActionMenuItem[]
            }
          />
        </div>
      </div>

      {/* ÖĞRETMEN GÖRÜNÜM SEÇİCİ — Günlük / Haftalık / Aylık / Benim / Resmî A4 */}
      {teacherView && (
        <div className="no-print w-full rounded-2xl bg-white border border-slate-200 p-2.5 sm:p-3 font-sans space-y-2.5 shadow-xs">
          {/* Mobil & Masaüstü Tab Bar */}
          <div className="grid grid-cols-5 gap-1 sm:gap-2">
            {getTeacherViewTabs(isAdminViewer).map((tab) => {
              const active = teacherViewMode === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setTeacherViewMode(tab.id)}
                  aria-pressed={active}
                  title={tab.label}
                  className={`flex flex-col items-center justify-center py-2 px-1 rounded-xl font-bold transition-all min-h-[48px] sm:min-h-[40px] sm:flex-row sm:gap-1.5 ${
                    active
                      ? 'bg-indigo-600 border border-indigo-600 text-white shadow-sm ring-2 ring-indigo-200'
                      : 'bg-slate-50 border border-slate-200/90 text-slate-700 hover:bg-slate-100 active:bg-slate-200'
                  }`}
                >
                  <span className="text-base sm:text-sm leading-none">{tab.icon}</span>
                  <span className="text-[10px] sm:text-xs leading-tight mt-1 sm:mt-0 font-extrabold sm:font-bold">
                    <span className="sm:hidden">{tab.short}</span>
                    <span className="hidden sm:inline">{tab.label.replace(/^[^\s]+\s*/, '')}</span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Kimlik Seçimi ve Odak Butonları */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-2 w-full sm:w-auto min-w-0">
              <label className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                👤 Kimlik:
              </label>
              <select
                value={myTeacherId}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelfTeacherId(val);
                  if (val === 'okul-idaresi') {
                    setTeacherViewMode('mine');
                  }
                  try {
                    localStorage.setItem(VIEWER_TEACHER_KEY, val);
                  } catch {
                    /* yoksay — yalnızca kolaylık */
                  }
                }}
                className="h-9 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-indigo-500/20 sm:max-w-[240px]"
              >
                <option value="">Adınızı seçin (opsiyonel)</option>
                <option value="okul-idaresi" className="font-extrabold text-indigo-700 bg-indigo-50">
                  🏛️ Okul İdaresi
                </option>
                {sortTeachersForReport(teachers.filter((t) => t.active)).map((t) => (
                  <option key={`self-${t.id}`} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            {/* KİŞİSEL ODAK VE FİLTRELEME BUTONLARI (Mobilde tam genişlik 2 eşit sütun) */}
            {focusTeacher && (
              <div className="w-full sm:w-auto grid grid-cols-2 sm:flex sm:items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setFocusTeacherOnly(true)}
                  className={`py-1.5 px-3 rounded-lg text-[10px] sm:text-xs font-black transition-all flex items-center justify-center gap-1 ${
                    focusTeacherOnly
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Sadece adınıza yazılmış olan görevleri gösterir"
                >
                  🎯 Sadece Görevlerim
                </button>
                <button
                  type="button"
                  onClick={() => setFocusTeacherOnly(false)}
                  className={`py-1.5 px-3 rounded-lg text-[10px] sm:text-xs font-black transition-all flex items-center justify-center gap-1 ${
                    !focusTeacherOnly
                      ? 'bg-white text-indigo-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                  title="Tüm personelin görevlerini gösterir ve sizi renklendirir"
                >
                  🏫 Tüm Okul (Vurgula)
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* YENİ NÖBET ASİSTANI — Hem satıriçi (inline) afiş hem de popup uyarılar üretir */}
      {teacherView && (
        <DutyAssistant 
          teacherId={myTeacherId || null}
          teacherName={focusTeacher?.name}
          settings={getInitialState().dutyAssistantSettings}
          timetable={timetable || getInitialState().timetable}
          plan={plan}
          areas={areas}
        />
      )}

      {/* ÖĞRETMEN GÖRÜNÜMLERİ: Haftalık / Aylık / Benim (yönetici görünümünü etkilemez) */}
      {teacherView && teacherViewMode === 'weekly' && renderWeeklyView()}
      {teacherView && teacherViewMode === 'monthly' && renderMonthlyView()}
      {teacherView && teacherViewMode === 'mine' && renderMyView()}

      {/* GÜN GÜN LİSTE — yönetici mobil görünümü + öğretmen "Günlük" sekmesi */}
      {(!teacherView || teacherViewMode === 'daily') && (
      <div className={`no-print w-full space-y-3 font-sans ${teacherView ? '' : 'md:hidden'}`}>
        {teacherView && renderUnitAccordionBar()}
        <div className="rounded-2xl bg-white border border-slate-200 px-4 py-2.5">
          <p className="text-xs font-bold text-slate-700">📱 Gün Gün Nöbet Listesi</p>
          <p className="text-[11px] text-slate-400">
            Küçük ekran görünümü. Resmî A4 çizelge aşağıda yer alır.
          </p>
        </div>
        {weekGroups.map((group) => (
          <div
            key={`mobile-week-${group.weekIndex}`}
            className="rounded-2xl bg-white border border-slate-200 overflow-hidden"
          >
            <div className="bg-slate-100 px-4 py-2 border-b border-slate-200">
              <p className="text-[11px] font-black uppercase tracking-wider text-slate-700">
                📌 {group.weekIndex}. Hafta ({formatDateTR(group.startDate)} —{' '}
                {formatDateTR(group.endDate)})
              </p>
              <p className="text-[10px] text-slate-500">
                Nöbetçi Md. Yrd:{' '}
                {hasMultipleVps ? 'haftalık dönerli (aşağıda günlük)' : singleVpName}
              </p>
            </div>
            <div className="divide-y divide-slate-100">
              {group.dates.map((dStr) => {
                const dayName = getDayNameTR(dStr);
                const mebHoliday = calendar.find(
                  (h) => dStr >= h.startDate && dStr <= h.endDate && h.isNoDutyDay
                );
                const vpName = getDutyVicePrincipalName(
                  dStr,
                  teachers,
                  plan.assignments,
                  school.mudurYrdAdi
                );

                const hasMyDutyOnDate = focusTeacher
                  ? plan.assignments.some((x) => x.date === dStr && x.teacherId === focusTeacher.id)
                  : false;
                if (focusTeacher && focusTeacherOnly && !hasMyDutyOnDate && !mebHoliday) return null;

                return (
                  <div key={`mobile-${dStr}`} className="px-3 py-3">
                    {/* Gün başlığı — koyu şerit (satır ayrımı net olsun) */}
                    <div className="mb-2 flex flex-wrap items-center gap-x-2 rounded-lg border-l-4 border-indigo-500 bg-slate-100 px-2.5 py-1.5">
                      <p className="text-[11px] font-black text-slate-900">
                        {dayName} {formatDateTR(dStr)}
                      </p>
                      {hasMultipleVps && (
                        <span className="text-[10px] font-semibold text-slate-500">
                          Md. Yrd: {vpName}
                        </span>
                      )}
                    </div>

                    {/* KİŞİSEL GÜNÜN NÖBET EKİBİ KARTI */}
                    {hasMyDutyOnDate && focusTeacher && (
                      <div className="mb-2 p-2.5 rounded-xl bg-gradient-to-r from-indigo-50/90 to-emerald-50/90 border border-indigo-200 text-xs text-indigo-950 space-y-1">
                        <div className="flex items-center justify-between font-black">
                          <span className="flex items-center gap-1.5 text-indigo-900">
                            👮 Bugün Nöbet Yeriniz: <b className="text-indigo-700 underline">{plan.assignments.find((x) => x.date === dStr && x.teacherId === focusTeacher.id)?.areaName}</b>
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black border border-emerald-300">
                            ✓ Nöbetçisiniz
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-600 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 pt-1 border-t border-indigo-100/70">
                          <span>Nöbetçi İdareci: <b>{vpName}</b></span>
                          <span>•</span>
                          <span>
                            Nöbet Arkadaşlarınız: {plan.assignments.filter((x) => x.date === dStr && x.teacherId !== focusTeacher.id).map((x) => `${x.teacherName} (${shortAreaLabel(x.areaName)})`).join(' • ') || 'Yalnız'}
                          </span>
                        </div>
                      </div>
                    )}

                    {mebHoliday ? (
                      <p className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700">
                        🏛️ MEB RESMİ TATİL — {mebHoliday.title} (nöbet verilmez)
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {displayAreas.map((area) => {
                          const a = plan.assignments.find(
                            (x) => x.date === dStr && x.areaId === area.id
                          );
                          const mine = !!focusTeacher && a?.teacherId === focusTeacher.id;
                          return (
                            <div
                              key={`mobile-${dStr}-${area.id}`}
                              className={`flex items-center justify-between gap-3 rounded-lg border px-2.5 py-2 ${
                                mine
                                  ? 'border-indigo-300 bg-indigo-50'
                                  : 'border-slate-200 bg-white'
                              }`}
                            >
                              <span className="shrink-0 text-[10px] font-bold text-slate-500">
                                {area.name}
                              </span>
                              <span
                                className={`truncate text-right text-[11px] font-bold ${
                                  mine ? 'text-indigo-900' : 'text-slate-900'
                                }`}
                              >
                                {a?.teacherName || '-'}
                                {mine && (
                                  <span className="ml-1 text-[9px] font-black text-indigo-700">
                                    ← SİZ
                                  </span>
                                )}
                              </span>
                            </div>
                          );
                        })}
                        {!showOtherUnits && otherAreas.length > 0 && teacherView && viewerBlock && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowOtherUnits(true);
                              try {
                                localStorage.setItem('nobetpro_show_other_units_v1', 'true');
                              } catch {}
                            }}
                            className="mt-1 text-[10px] font-semibold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                          >
                            <ChevronDown className="w-3 h-3" />
                            <span>Diğer birimlerin ({otherBlockLabels.join(', ')}) nöbetçilerini göster</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      )}

      {/* ÖĞRETMEN — TELEFONDA A4'E SIĞDIRMA / MOBİL PANEL */}
      {teacherView && teacherViewMode === 'a4' && isNarrowScreen && (
        <div className="no-print w-full rounded-2xl bg-white border border-slate-200 p-3 font-sans space-y-2.5 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-black text-slate-900">📄 Resmî MEB A4 Çizelgesi</p>
              <p className="text-[10px] text-slate-500 font-medium">
                {a4Fit ? 'Ekrana sığdırıldı (özet önizleme)' : 'Orijinal boyut (sağa-sola kaydırarak okuyun)'}
              </p>
            </div>
            <button
              onClick={() => setA4Fit((v) => !v)}
              className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-800 hover:bg-indigo-100 active:scale-95 transition-all shadow-xs"
            >
              {a4Fit ? '↔️ Tam Boyut (Kaydır)' : '🔍 Ekrana Sığdır'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-slate-100">
            <Button
              onClick={handleDownloadPdf}
              disabled={exportingPdf}
              variant="outline"
              size="sm"
              icon={<Download className="w-3.5 h-3.5 text-indigo-600" />}
              className="w-full justify-center text-xs font-bold"
            >
              {exportingPdf ? 'İndiriliyor…' : '📥 PDF İndir'}
            </Button>
            <Button
              onClick={handlePrint}
              variant="outline"
              size="sm"
              icon={<Printer className="w-3.5 h-3.5" />}
              className="w-full justify-center text-xs font-bold"
            >
              🖨️ Yazdır
            </Button>
          </div>
        </div>
      )}

      {/* 🔄 NÖBET TAKAS TALEBİ — öğretmen ekranı (2 aşamalı karşılıklı onay + okul idaresi onayı) */}
      {teacherView && (!isAdminViewer || !!adminRequestId) && (
        <SwapRequestPanel
          plan={plan}
          teachers={teachers}
          school={school}
          focusTeacherId={focusTeacher?.id}
          adminRequestId={adminRequestId}
        />
      )}

      {/* A4 PRINT PREVIEW CONTAINER
          Öğretmen görünümünde küçük ekranda gizlenir (yerine mobil kart listesi gelir);
          yazdırmada A4 olarak aynen basılır. Telefonda `a4-fit-scale` ile ekrana sığdırılır. */}
      <div
        className={`w-full max-w-full rounded-2xl md:rounded-3xl overflow-x-auto p-2 sm:p-4 md:p-8 bg-slate-200/80 ${
          teacherView && teacherViewMode !== 'a4' ? 'teacher-mobile-hide-a4' : ''
        }`}
        style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-x pan-y' }}
      >
        <div
          className="a4-fit-scale mx-auto flex w-fit flex-col items-center gap-6 md:gap-8"
          style={a4ZoomStyle}
        >
        {/* SAYFA 1: RESMİ MEB NÖBET ÇİZELGESİ */}
        <div
          className={`w-[210mm] min-h-[297mm] ${
            isCompact ? 'p-[8mm]' : 'p-[10mm]'
          } bg-white shadow-2xl rounded-sm text-black flex flex-col justify-between font-serif print-page`}
        >
          <div>
            {/* Header / Antet */}
            <div className={`text-center font-serif ${isCompact ? 'mb-2' : 'mb-3'} leading-tight`}>
              <p className="text-xs font-bold">T.C.</p>
              <p className="text-sm font-bold">{formatDistrictLine(school.ilce)}</p>
              <p className="text-sm font-bold">{school.okulAdi}</p>
              <p className={`text-xs font-bold underline ${isCompact ? 'mt-1' : 'mt-2'} uppercase`}>
                {documentTitle}
              </p>
            </div>

            {/* Table */}
            <table
              className={`w-full ${
                isCompact ? 'text-[8pt]' : 'text-[9pt]'
              } border-collapse border border-black font-serif text-center`}
            >
              <thead>
                <tr className="bg-slate-100 font-bold">
                  <th className={`border border-black px-1 w-8 align-middle ${isCompact ? 'py-0.5' : 'py-1.5'}`}>No</th>
                  <th className={`border border-black px-1 w-16 align-middle ${isCompact ? 'py-0.5' : 'py-1.5'}`}>Tarih</th>
                  <th className={`border border-black px-1 w-16 align-middle ${isCompact ? 'py-0.5' : 'py-1.5'}`}>Gün</th>
                  {hasMultipleVps && (
                    <th className={`border border-black px-1 bg-slate-200 w-28 align-middle ${isCompact ? 'py-0.5' : 'py-1.5'}`}>
                      <div className="text-[7pt] font-normal leading-none">Yönetim</div>
                      <div className="text-[8.5pt] font-bold leading-tight">Nöbetçi Md. Yrd.</div>
                    </th>
                  )}
                  {areas.map((area) => (
                    <th key={area.id} className={`border border-black px-1.5 align-middle ${isCompact ? 'py-0.5' : 'py-1'}`}>
                      <div className="text-[7pt] font-semibold text-slate-700 leading-none mb-0.5">{area.block}</div>
                      <div className="text-[8.5pt] font-bold leading-snug">
                        {area.name}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weekGroups.map((group) => {
                  const weeklyCounts = getWeeklyTeacherDutyCounts(plan.assignments, group.dates);
                  /** Kırmızı rozet için bu haftanın nöbet sıraları (tek nöbette rozet yok) */
                  const a4Ordinals = weeklyDutyOrdinals(plan.assignments, group.dates);

                  return (
                    <React.Fragment key={`week-group-${group.weekIndex}`}>
                      {/* HAFTA AYRIM BAŞLIĞI */}
                      <tr className="bg-slate-200 font-bold text-black border-t-2 border-b-2 border-black">
                        <td
                          colSpan={areas.length + (hasMultipleVps ? 4 : 3)}
                          className={`${
                            isCompact ? 'py-0.5 px-2 text-[8pt]' : 'py-1 px-2 text-[8.5pt]'
                          } text-left bg-slate-200 font-black uppercase tracking-wider border border-black align-middle`}
                        >
                          📌 {group.weekIndex}. HAFTA ({formatDateTR(group.startDate)} — {formatDateTR(group.endDate)})
                          {!hasMultipleVps && (
                            <span className="ml-3 font-bold normal-case text-slate-800 border-l border-slate-400 pl-3">
                              Nöbetçi Md. Yrd: <b>{singleVpName}</b>
                            </span>
                          )}
                        </td>
                      </tr>

                      {group.dates.map((dStr) => {
                        globalDayCounter++;
                        const currentDayNum = globalDayCounter;
                        const dayName = getDayNameTR(dStr);
                        const isWeekend = dayName === 'Cumartesi' || dayName === 'Pazar';
                        const mebHoliday = calendar.find(
                          (h) => dStr >= h.startDate && dStr <= h.endDate && h.isNoDutyDay
                        );
                        const vpName = getDutyVicePrincipalName(
                          dStr,
                          teachers,
                          plan.assignments,
                          school.mudurYrdAdi
                        );

                        if (mebHoliday) {
                          return (
                            <tr key={dStr} className="bg-slate-100 font-bold text-rose-800">
                              <td className={`border border-black px-1 align-middle ${isCompact ? 'py-0.5' : 'py-1'}`}>
                                {currentDayNum}
                              </td>
                              <td className={`border border-black px-1 align-middle ${isCompact ? 'py-0.5' : 'py-1'}`}>
                                {formatDateTR(dStr)}
                              </td>
                              <td className={`border border-black px-1 align-middle ${isCompact ? 'py-0.5' : 'py-1'}`}>
                                {dayName}
                              </td>
                              <td
                                colSpan={areas.length + (hasMultipleVps ? 1 : 0)}
                                className={`border border-black px-1 text-center font-extrabold align-middle ${
                                  isCompact ? 'py-0.5 text-[7.5pt]' : 'py-1 text-[8pt]'
                                } uppercase tracking-wide text-rose-800`}
                              >
                                🏛️ MEB RESMİ TATİL — {mebHoliday.title.toUpperCase()} (NÖBET VERİLMEZ)
                              </td>
                            </tr>
                          );
                        }

                        return (
                          <tr key={dStr} className={isWeekend ? 'bg-slate-100 text-rose-700' : ''}>
                            <td className={`border border-black px-1 align-middle ${isCompact ? 'py-0.5' : 'py-1'}`}>
                              {currentDayNum}
                            </td>
                            <td className={`border border-black px-1 align-middle ${isCompact ? 'py-0.5' : 'py-1'}`}>
                              {formatDateTR(dStr)}
                            </td>
                            <td className={`border border-black px-1 font-semibold align-middle ${isCompact ? 'py-0.5' : 'py-1'}`}>
                              {dayName}
                            </td>
                            {hasMultipleVps && (
                              <td className={`border border-black px-1 font-bold bg-slate-50 align-middle ${isCompact ? 'py-0.5 text-[7.5pt]' : 'py-1 text-[8.5pt]'}`}>
                                {vpName}
                              </td>
                            )}
                            {areas.map((area) => {
                              const assignment = plan.assignments.find(
                                (a) => a.date === dStr && a.areaId === area.id
                              );
                              const ord = dutyOrdinalFor(
                                a4Ordinals,
                                assignment?.teacherId,
                                dStr,
                                area.id
                              );

                              return (
                                <td
                                  key={area.id}
                                  className={`border border-black px-1 text-center align-middle ${
                                    isCompact ? 'py-0.5 text-[7.5pt] leading-snug' : 'py-1 text-[8.5pt] leading-snug'
                                  }`}
                                >
                                  {assignment?.teacherName ? (
                                    <span className="inline-block font-semibold">
                                      {assignment.teacherName}
                                      {assignment.swapApproved && (
                                        <SwapApprovedMark className="ml-0.5 text-[7pt]" />
                                      )}
                                      {ord !== null && (
                                        <DutyOrdinalBadge n={ord} className="ml-0.5 text-[6pt]" />
                                      )}
                                    </span>
                                  ) : (
                                    '-'
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>

            {/* Dipnot / Açıklama Notu */}
            <div className="mt-1.5 text-[7.5pt] font-serif text-slate-700 border-t border-slate-300 pt-1 leading-normal">
              <span>
                📌 <b>Dipnot:</b>{' '}
                <DutyOrdinalBadge n={2} className="mx-0.5 text-[6pt]" />{' '}
                kırmızı üst simge ibaresi bulunan öğretmenler o hafta <b>birden fazla nöbet</b>{' '}
                tutmaktadır; sayı, o haftanın <b>kaçıncı nöbeti</b> olduğunu gösterir (2 = çift nöbet).
                Tek nöbeti olanlara yazılmaz.{' '}
                <SwapApprovedMark className="mx-0.5 text-[7pt]" /> işareti ise <b>idare onaylı nöbet
                değişimi</b> yapılan hücreleri gösterir.
              </span>
            </div>
          </div>

          {/* Signature Block (Sayfa 1 Altı) */}
          <div className="flex justify-between items-end pt-3 font-serif">
            {/* Hazırlayan */}
            <SignatureBlock
              date={documentDate}
              name={singleVpName}
              title={school.mudurYrdUnvan}
              signature={school.mudurYrdImza || getPermanentSignatures().mudurYrdImza}
              compact={false}
            />

            {/* Onaylayan (Okul Müdürü) */}
            <SignatureBlock
              date={documentDate}
              name={school.mudurAdi}
              title={school.mudurUnvan}
              signature={school.mudurImza || getPermanentSignatures().mudurImza}
              compact={false}
            />
          </div>
        </div>

        {/* SAYFA 2: NÖBET İSTATİSTİK VE ALAN ÖZET RAPORU */}
        <div className="w-[210mm] min-h-[297mm] bg-white p-[10mm] shadow-2xl rounded-sm text-black flex flex-col justify-between font-serif print-page">
          <div>
            {/* Header */}
            <div className="text-center font-serif mb-3 leading-tight">
              <p className="text-xs font-bold">T.C.</p>
              <p className="text-sm font-bold">{formatDistrictLine(school.ilce)}</p>
              <p className="text-sm font-bold">{school.okulAdi}</p>
              <p className="text-xs font-bold underline mt-2 uppercase">
                NÖBET İSTATİSTİK VE ÖZET RAPORU
              </p>
            </div>

            {/* Stats Table */}
            <table className="w-full text-[8.5pt] border-collapse border border-black font-serif text-center">
              <thead>
                <tr className="bg-slate-100 font-bold">
                  <th className="border border-black py-1.5 px-1 w-8 align-middle">No</th>
                  <th className="border border-black py-1.5 px-2 text-left align-middle">Ad Soyad</th>
                  <th className="border border-black py-1.5 px-1 text-left align-middle">Sınıf / Şube</th>
                  <th className="border border-black py-1.5 px-1 text-left align-middle">Branş / Rol</th>
                  <th className="border border-black py-1.5 px-1 align-middle">Sabit Konum</th>
                  {areas.map((area) => (
                    <th key={area.id} className="border border-black py-1 px-1 text-[7.5pt] leading-tight break-words">
                      {area.name}
                    </th>
                  ))}
                  <th className="border border-black py-1.5 px-1 w-14 font-bold">Bu Plan</th>
                  <th className="border border-black py-1.5 px-1 w-14 font-bold">Geçmiş</th>
                  <th className="border border-black py-1.5 px-1 w-16 font-extrabold bg-slate-100">Dönem Toplamı</th>
                  <th className="border border-black py-1.5 px-1.5 w-28 font-bold">Çift Nöbet (Haftalar)</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const planWeeksSorted = Array.from(
                    new Set(
                      (plan.assignments || [])
                        .map((a) => (a.date ? weekKeyOfDate(a.date) : ''))
                        .filter(Boolean)
                    )
                  ).sort();
                  const weekIndexByKey = new Map<string, number>();
                  planWeeksSorted.forEach((wk, i) => weekIndexByKey.set(wk, i + 1));

                  return sortTeachersForReport(teachers.filter((t) => t.active)).map((t, idx) => {
                    const duties = plan.assignments.filter((a) => a.teacherId === t.id);
                    const wkCounts = new Map<string, number>();
                    duties.forEach((a) => {
                      if (!a.date) return;
                      const wk = weekKeyOfDate(a.date);
                      wkCounts.set(wk, (wkCounts.get(wk) || 0) + 1);
                    });
                    const doubleWeekNums = Array.from(wkCounts.entries())
                      .filter(([, c]) => c >= 2)
                      .map(([wk]) => weekIndexByKey.get(wk) || 0)
                      .filter((n) => n > 0)
                      .sort((a, b) => a - b);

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
                    const past = earlierDates.size;
                    return (
                      <tr key={t.id}>
                        <td className="border border-black py-1 px-1">{idx + 1}</td>
                        <td className="border border-black py-1 px-2 text-left font-bold">
                          {t.name}
                        </td>
                        <td className="border border-black py-1 px-1 text-left whitespace-nowrap">
                          {t.sinifSube || '-'}
                        </td>
                        <td className="border border-black py-1 px-1 text-left">
                          {t.branch}
                        </td>
                        <td className="border border-black py-1 px-1">
                          {t.fixedBlock || '-'}
                        </td>
                        {areas.map((area) => {
                          const count = duties.filter((d) => d.areaId === area.id).length;
                          return (
                            <td key={area.id} className="border border-black py-1 px-1">
                              {count > 0 ? <b>{count}</b> : '-'}
                            </td>
                          );
                        })}
                        <td className="border border-black py-1 px-1 font-semibold">
                          {duties.length}
                        </td>
                        <td className="border border-black py-1 px-1 text-slate-600">
                          {past > 0 ? past : '-'}
                        </td>
                        <td className="border border-black py-1 px-1 font-black bg-slate-100">
                          {duties.length + past}
                        </td>
                        <td className="border border-black py-1 px-1.5 text-[7.5pt]">
                          {doubleWeekNums.length > 0 ? (
                            <span className="font-bold text-rose-700">
                              {doubleWeekNums.length} kez ({doubleWeekNums.map((n) => `${n}.`).join(', ')} Hf)
                            </span>
                          ) : (
                            <span className="text-slate-500">Yok</span>
                          )}
                        </td>
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
            {(() => {
              const planWeeksSorted = Array.from(
                new Set(
                  (plan.assignments || [])
                    .map((a) => (a.date ? weekKeyOfDate(a.date) : ''))
                    .filter(Boolean)
                )
              ).sort();
              if (planWeeksSorted.length === 0) return null;
              const weekSummary = planWeeksSorted.map((wk, i) => {
                const cntByT = new Map<string, number>();
                (plan.assignments || []).forEach((a) => {
                  if (!a.teacherId || !a.date || weekKeyOfDate(a.date) !== wk) return;
                  cntByT.set(a.teacherId, (cntByT.get(a.teacherId) || 0) + 1);
                });
                const doubledNames = Array.from(cntByT.entries())
                  .filter(([, c]) => c >= 2)
                  .map(([id]) => teachers.find((t) => t.id === id)?.name.split(' ')[0] || '')
                  .filter(Boolean);
                return `${i + 1}. Hafta: ${doubledNames.length} kişi (${doubledNames.join(', ') || 'Yok'})`;
              });
              return (
                <div className="mt-2 p-2 border border-black text-[7.5pt] text-left bg-slate-50">
                  <span className="font-bold">Haftalık Çift Nöbet Özeti: </span>
                  {weekSummary.join('  •  ')}
                </div>
              );
            })()}
          </div>

          {/* Signature Block (Sayfa 2 Altı) */}
          <div className="flex justify-between items-end pt-6 font-serif">
            <SignatureBlock
              date={documentDate}
              name={singleVpName}
              title={school.mudurYrdUnvan}
              signature={school.mudurYrdImza || getPermanentSignatures().mudurYrdImza}
              compact={false}
            />
            <SignatureBlock
              date={documentDate}
              name={school.mudurAdi}
              title={school.mudurUnvan}
              signature={school.mudurImza || getPermanentSignatures().mudurImza}
              compact={false}
            />
          </div>
        </div>
        </div>
      </div>

      {/* Email Dispatch Modal — yönetici görünümünde */}
      {!teacherView && (
        <EmailDispatchModal
          isOpen={isEmailModalOpen}
          onClose={() => setIsEmailModalOpen(false)}
          school={school}
          plan={plan}
          teachers={teachers}
          areas={areas}
          onEmailsSent={(count) => {
            alert(`${count} öğretmene nöbet bildirim e-postaları başarıyla iletildi.`);
          }}
        />
      )}

      {/* Nöbet Talimatnamesi (resmi A4) — yönetici görünümünde */}
      {!teacherView && isDirectiveOpen && (
        <DirectiveModal
          school={school}
          plan={plan}
          teachers={teachers}
          areas={areas}
          calendar={calendar}
          onClose={() => setIsDirectiveOpen(false)}
        />
      )}

      {/* Markdown Özet Rapor Modal */}
      {isMarkdownModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-slate-100">
              <h3 className="font-bold text-slate-800 text-lg flex items-center gap-2">
                <Presentation className="w-5 h-5 text-purple-600" />
                Yönetici Özet Raporu (Akıllı Çıktı)
              </h3>
              <div className="flex items-center gap-2">
                <Button
                  onClick={() => {
                    navigator.clipboard.writeText(markdownContent);
                    alert('Rapor panoya kopyalandı! İstediğiniz yere (Word, WhatsApp vb.) yapıştırabilirsiniz.');
                  }}
                  variant="outline"
                  size="sm"
                  icon={<Copy className="w-4 h-4" />}
                >
                  Kopyala
                </Button>
                <button
                  onClick={() => setIsMarkdownModalOpen(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-y-auto flex-1 bg-slate-50">
              <pre className="text-[11px] sm:text-xs text-slate-700 bg-white p-4 rounded-lg border border-slate-200 whitespace-pre-wrap font-mono shadow-sm">
                {markdownContent}
              </pre>
            </div>
          </div>
        </div>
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
