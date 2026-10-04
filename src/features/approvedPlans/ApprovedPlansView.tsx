import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  Mail,
  Send,
  Download,
  Eye,
  ExternalLink,
  Copy,
  CheckCircle2,
  Calendar,
  FileText,
  Lock,
  Sparkles,
  Printer,
  ArrowRight,
  Inbox,
  Clock,
  Building2,
  Check,
} from 'lucide-react';
import { DutyPlan, SchoolProfile, Teacher, DutyArea } from '../../types';
import { formatDateTR, planTitleForMonth, getShareUrl } from '../../lib/utils';
import { downloadPrintablePagesAsPdf, safePdfFileName } from '../../lib/pdfExport';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';

export interface ApprovedPlansViewProps {
  school: SchoolProfile;
  currentPlan: DutyPlan | null;
  savedPlans: DutyPlan[];
  teachers: Teacher[];
  areas: DutyArea[];
  onSelectPlan: (planId: string) => void;
  onOpenExportForPlan: (planId: string) => void;
  onNavigateToDutyPlans: () => void;
  onRecordAuditLog?: (action: string, details: string) => void;
}

const TARGET_SCHOOL_EMAIL = 'zeynepkamililkokulu@gmail.com';

export const ApprovedPlansView: React.FC<ApprovedPlansViewProps> = ({
  school,
  currentPlan,
  savedPlans,
  teachers,
  areas,
  onSelectPlan,
  onOpenExportForPlan,
  onNavigateToDutyPlans,
  onRecordAuditLog,
}) => {
  const [downloadingPlanId, setDownloadingPlanId] = useState<string | null>(null);
  const [copiedLinkPlanId, setCopiedLinkPlanId] = useState<string | null>(null);
  const [copiedEmailPlanId, setCopiedEmailPlanId] = useState<string | null>(null);
  const [sentNotice, setSentNotice] = useState<{ planTitle: string; time: string } | null>(null);

  // Tüm onaylanmış resmî çizelgeleri topla (tekilleştirilmiş ve tarihe göre azalan)
  const allApprovedPlans = useMemo(() => {
    const map = new Map<string, DutyPlan>();
    if (currentPlan && currentPlan.status === 'published') {
      map.set(currentPlan.id, currentPlan);
    }
    (savedPlans || []).forEach((p) => {
      if (p.status === 'published') {
        map.set(p.id, p);
      }
    });
    return Array.from(map.values()).sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''));
  }, [currentPlan, savedPlans]);

  // Mevcut yürürlükteki onaylı plan
  const currentApprovedPlan = useMemo(() => {
    if (currentPlan && currentPlan.status === 'published') return currentPlan;
    return allApprovedPlans[0] || null;
  }, [currentPlan, allApprovedPlans]);

  // Önceki onaylı çizelgeler (mevcut olan hariç diğerleri)
  const previousApprovedPlans = useMemo(() => {
    if (!currentApprovedPlan) return allApprovedPlans;
    return allApprovedPlans.filter((p) => p.id !== currentApprovedPlan.id);
  }, [allApprovedPlans, currentApprovedPlan]);

  // E-posta metnini ve bağlantılarını hazırla
  const createEmailPayload = (plan: DutyPlan) => {
    const planTitle = planTitleForMonth(plan.startDate);
    const subject = `[${school.okulAdi || 'Zeynep Kamil İlkokulu'}] ${planTitle} — Resmî Onaylı Nöbet Çizelgesi`;
    const shareUrl = getShareUrl(plan.id);

    const uniqueTeachersCount = new Set(plan.assignments.map((a) => a.teacherId).filter(Boolean)).size;
    const areasList = areas.map((a) => a.name).join(', ') || 'Belirtilen Nöbet Alanları';

    const body = `T.C.
ÜSKÜDAR KAYMAKAMLIĞI
${school.okulAdi || 'Zeynep Kamil İlkokulu'} Müdürlüğü

Konu: ${planTitle} Resmî Onaylı Nöbet Çizelgesi

Sayın Okul Müdürlüğü / İlgili Makama,

Okulumuz bünyesinde hazırlanan ve okul idaresi tarafından onaylanarak yürürlüğe giren "${planTitle}" (${formatDateTR(
      plan.startDate
    )} — ${formatDateTR(plan.endDate)}) resmî nöbet çizelgesi ekte ve aşağıdaki bağlantıda bilgilerinize arz olunur.

📌 ÇİZELGE BİLGİLERİ:
• Çizelge Adı: ${planTitle}
• Yürürlük Dönemi: ${formatDateTR(plan.startDate)} — ${formatDateTR(plan.endDate)}
• Toplam Görev Sayısı: ${plan.assignments.length} görev
• Görev Alan Öğretmen Sayısı: ${uniqueTeachersCount} öğretmen
• Nöbet Alanları: ${areasList}
• Onay Durumu: Resmî Onaylı ve Korumalı (Kilitli)

🌐 RESMÎ ONLİNE İZLEME BAĞLANTISI:
${shareUrl}

(Tüm öğretmenlerimiz ve idarecilerimiz yukarıdaki bağlantı üzerinden güncel nöbet çizelgesine 7/24 mobil ve masaüstünden ulaşabilmektedir.)

Bilgilerinize arz eder, gereğini rica ederim.

${school.mudurAdi || 'Recep KIZILIRMAK'}
${school.mudurUnvan || 'Okul Müdürü'}
${school.okulAdi || 'Zeynep Kamil İlkokulu'}`;

    const mailtoUrl = `mailto:${TARGET_SCHOOL_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(
      body
    )}`;

    const gmailUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
      TARGET_SCHOOL_EMAIL
    )}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

    return { planTitle, subject, body, shareUrl, mailtoUrl, gmailUrl };
  };

  // Okul hesabına tek buton ile gönderme
  const handleSendToSchoolEmail = (plan: DutyPlan) => {
    const payload = createEmailPayload(plan);

    // Panoya kopyala
    try {
      navigator.clipboard.writeText(payload.body);
    } catch {
      // sessiz geç
    }

    // Denetim kaydı oluştur
    if (onRecordAuditLog) {
      onRecordAuditLog(
        'Okul Hesabına Çizelge Gönderildi',
        `${TARGET_SCHOOL_EMAIL} adresine "${payload.planTitle}" e-posta taslağı yönlendirildi.`
      );
    }

    setSentNotice({
      planTitle: payload.planTitle,
      time: new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }),
    });

    // Mailto ile e-posta istemcisini tetikle
    window.location.href = payload.mailtoUrl;
  };

  // Gmail sekmesinde aç
  const handleOpenGmail = (plan: DutyPlan) => {
    const payload = createEmailPayload(plan);
    window.open(payload.gmailUrl, '_blank');
  };

  // PDF İndirme
  const handleDownloadPdf = async (plan: DutyPlan) => {
    setDownloadingPlanId(plan.id);
    const title = planTitleForMonth(plan.startDate);
    const filename = safePdfFileName(`${school.okulAdi}_${title}`);
    await downloadPrintablePagesAsPdf(filename);
    setDownloadingPlanId(null);
  };

  // İzleme bağlantısını kopyalama
  const handleCopyShareLink = (planId: string) => {
    const url = getShareUrl(planId);
    navigator.clipboard.writeText(url);
    setCopiedLinkPlanId(planId);
    setTimeout(() => setCopiedLinkPlanId(null), 2500);
  };

  // E-posta metnini kopyalama
  const handleCopyEmailText = (plan: DutyPlan) => {
    const payload = createEmailPayload(plan);
    navigator.clipboard.writeText(payload.body);
    setCopiedEmailPlanId(plan.id);
    setTimeout(() => setCopiedEmailPlanId(null), 2500);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Üst Bilgilendirme ve Hızlı İşlem Bandı */}
      <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-700 text-white rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-64 h-64 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/20 backdrop-blur-md rounded-full text-xs font-bold text-white border border-white/20">
              <ShieldCheck className="w-4 h-4 text-emerald-300" />
              <span>Resmî Onaylı Nöbet Arşivi</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Onaylı Nöbet Çizelgeleri
            </h1>
            <p className="text-sm text-emerald-100 max-w-2xl leading-relaxed">
              Okul idaresi tarafından onaylanıp kilitlenmiş mevcut ve önceki dönem çizelgeleri. Tek dokunuşla okul kurumsal e-posta hesabına gönderin, resmî A4 PDF indirin veya öğretmen izleme bağlantısını paylaşın.
            </p>
          </div>

          {/* Kurumsal E-posta Rozeti */}
          <div className="bg-white/15 backdrop-blur-md rounded-2xl p-4 border border-white/20 shrink-0 self-start md:self-auto min-w-[260px]">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-200 mb-1">
              <Building2 className="w-4 h-4" />
              <span>Okul Kurumsal E-Posta</span>
            </div>
            <div className="text-sm font-black text-white font-mono truncate" title={TARGET_SCHOOL_EMAIL}>
              {TARGET_SCHOOL_EMAIL}
            </div>
            <div className="text-[11px] text-emerald-100 mt-1 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Tek Buton İle Gönderime Hazır</span>
            </div>
          </div>
        </div>

        {/* Gönderim Bildirim Mesajı (Toast/Banner) */}
        {sentNotice && (
          <div className="mt-4 p-3.5 bg-emerald-500/30 border border-emerald-300/40 rounded-2xl backdrop-blur-md flex items-center justify-between gap-3 text-xs text-white">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>
                <b>{sentNotice.planTitle}</b> e-posta taslağı hazırlandı ve <b>{TARGET_SCHOOL_EMAIL}</b> adresine yönlendirildi ({sentNotice.time}). E-posta metni panoya da kopyalandı!
              </span>
            </div>
            <button
              onClick={() => setSentNotice(null)}
              className="text-xs text-white/80 hover:text-white px-2 py-1 rounded-lg bg-white/10"
            >
              Kapat
            </button>
          </div>
        )}
      </div>

      {/* İstatistik Özet Kartları */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center gap-4 shadow-xs">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="text-2xl font-black text-slate-900">{allApprovedPlans.length}</div>
            <div className="text-xs font-semibold text-slate-500">Toplam Onaylı Çizelge</div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center gap-4 shadow-xs">
          <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Calendar className="w-6 h-6" />
          </div>
          <div>
            <div className="text-2xl font-black text-slate-900">
              {allApprovedPlans.reduce((sum, p) => sum + p.assignments.length, 0)}
            </div>
            <div className="text-xs font-semibold text-slate-500">Toplam Resmî Görev</div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 p-4 flex items-center gap-4 shadow-xs">
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <div className="text-2xl font-black text-slate-900">
              {currentApprovedPlan ? 'Korumalı' : 'Bekleniyor'}
            </div>
            <div className="text-xs font-semibold text-slate-500">Mevcut Çizelge Durumu</div>
          </div>
        </div>
      </div>

      {/* MEVCUT ONAYLI ÇİZELGE (ÖNE ÇIKARILMIŞ KART) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-emerald-600" />
            <span>Mevcut Resmî Onaylı Çizelge</span>
          </h2>
          {currentApprovedPlan && (
            <Badge variant="success" size="sm">
              🔒 Yürürlükte ve Kilitli
            </Badge>
          )}
        </div>

        {!currentApprovedPlan ? (
          <Card className="border-dashed border-2 border-slate-200 bg-slate-50/60 p-8 text-center">
            <div className="w-14 h-14 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto mb-3 text-2xl">
              📭
            </div>
            <h3 className="text-base font-bold text-slate-900">Henüz Onaylanmış Çizelge Bulunmuyor</h3>
            <p className="text-xs text-slate-600 max-w-md mx-auto mt-1 mb-4 leading-relaxed">
              Nöbet Çizelgesi modülünden planınızı inceleyip okul müdürlüğü onayından geçirdikten sonra bu ekranda listelenecek ve okul e-posta hesabına tek butonla gönderilebilecektir.
            </p>
            <Button onClick={onNavigateToDutyPlans} variant="primary" size="sm" icon={<ArrowRight className="w-4 h-4" />}>
              Nöbet Çizelgesi Modülüne Git
            </Button>
          </Card>
        ) : (
          <Card className="border-2 border-emerald-500/40 bg-white shadow-md overflow-hidden relative">
            <div className="h-2 bg-gradient-to-r from-emerald-500 via-teal-500 to-indigo-600" />
            <CardContent className="p-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-emerald-100 text-emerald-800 border border-emerald-300">
                      🟢 YÜRÜRLÜKTEKİ ÇİZELGE
                    </span>
                    <span className="text-xs font-bold text-slate-500 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {formatDateTR(currentApprovedPlan.startDate)} — {formatDateTR(currentApprovedPlan.endDate)}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-xl sm:text-2xl font-black text-slate-900">
                      {planTitleForMonth(currentApprovedPlan.startDate)}
                    </h3>
                    <p className="text-xs text-slate-600 mt-1">
                      {school.okulAdi} • {currentApprovedPlan.assignments.length} nöbet görevi • {areas.length} nöbet alanı
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 pt-1">
                    <div className="flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      <span>İdare Onaylı</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-indigo-600" />
                      <span>Tablo Korumalı (Değişiklik Kilitli)</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-slate-500" />
                      <span>Resmî MEB A4 Standart Formatı</span>
                    </div>
                  </div>
                </div>

                {/* AKSİYON PANELİ: TEK BUTON İLE OKUL HESABINA GÖNDER */}
                <div className="flex flex-col sm:flex-row lg:flex-col gap-2.5 shrink-0 min-w-[280px]">
                  {/* ANA BUTON: OKUL HESABINA TEK BUTON İLE GÖNDER */}
                  <Button
                    onClick={() => handleSendToSchoolEmail(currentApprovedPlan)}
                    variant="success"
                    size="lg"
                    className="w-full justify-center text-xs font-black shadow-md bg-emerald-600 hover:bg-emerald-700 text-white"
                    icon={<Send className="w-4 h-4" />}
                  >
                    📧 Okul Hesabına Gönder ({TARGET_SCHOOL_EMAIL})
                  </Button>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      onClick={() => handleOpenGmail(currentApprovedPlan)}
                      variant="outline"
                      size="sm"
                      className="text-xs font-bold justify-center"
                      icon={<ExternalLink className="w-3.5 h-3.5 text-rose-600" />}
                      title="Gmail Web Arayüzünde Yeni İleti Aç"
                    >
                      Gmail ile Aç
                    </Button>

                    <Button
                      onClick={() => handleCopyEmailText(currentApprovedPlan)}
                      variant="outline"
                      size="sm"
                      className="text-xs font-bold justify-center"
                      icon={
                        copiedEmailPlanId === currentApprovedPlan.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-600" />
                        )
                      }
                      title="E-posta metnini ve çizelge dökümünü panoya kopyalar"
                    >
                      {copiedEmailPlanId === currentApprovedPlan.id ? 'Kopyalandı!' : 'Metni Kopyala'}
                    </Button>
                  </div>

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-2">
                    <Button
                      onClick={() => handleDownloadPdf(currentApprovedPlan)}
                      disabled={downloadingPlanId === currentApprovedPlan.id}
                      variant="secondary"
                      size="sm"
                      className="flex-1 text-xs justify-center"
                      icon={<Download className="w-3.5 h-3.5 text-indigo-600" />}
                    >
                      {downloadingPlanId === currentApprovedPlan.id ? 'Hazırlanıyor…' : 'A4 PDF İndir'}
                    </Button>

                    <Button
                      onClick={() => handleCopyShareLink(currentApprovedPlan.id)}
                      variant="secondary"
                      size="sm"
                      className="flex-1 text-xs justify-center"
                      icon={
                        copiedLinkPlanId === currentApprovedPlan.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <ExternalLink className="w-3.5 h-3.5 text-indigo-600" />
                        )
                      }
                      title="Öğretmen izleme bağlantısını kopyalar"
                    >
                      {copiedLinkPlanId === currentApprovedPlan.id ? 'Kopyalandı!' : 'İzleme Linki'}
                    </Button>

                    <Button
                      onClick={() => {
                        onSelectPlan(currentApprovedPlan.id);
                        onNavigateToDutyPlans();
                      }}
                      variant="secondary"
                      size="sm"
                      className="text-xs justify-center"
                      icon={<Eye className="w-3.5 h-3.5 text-slate-600" />}
                      title="Nöbet tablosunu açıp inceleyin"
                    >
                      Çizelgeyi Aç
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* ÖNCEKİ ONAYLI ÇİZELGELER (GEÇMİŞ ARŞİV) */}
      <div className="space-y-3 pt-2">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Inbox className="w-5 h-5 text-indigo-600" />
              <span>Önceki Resmî Onaylı Çizelgeler</span>
            </h2>
            <p className="text-xs text-slate-500">
              Geçmiş dönemlerde onaylanıp kilitlenmiş resmî nöbet çizelgeleri arşivi.
            </p>
          </div>
          <span className="text-xs font-bold text-slate-600 bg-slate-100 px-3 py-1 rounded-full">
            {previousApprovedPlans.length} Arşiv Kaydı
          </span>
        </div>

        {previousApprovedPlans.length === 0 ? (
          <div className="p-6 bg-white rounded-2xl border border-slate-200 text-center text-xs text-slate-500">
            Önceki dönemlere ait arşivlenmiş onaylı çizelge bulunmamaktadır.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {previousApprovedPlans.map((plan) => {
              const title = planTitleForMonth(plan.startDate);
              const isDownloading = downloadingPlanId === plan.id;
              const isCopiedLink = copiedLinkPlanId === plan.id;
              const isCopiedEmail = copiedEmailPlanId === plan.id;

              return (
                <Card
                  key={plan.id}
                  className="bg-white border border-slate-200 hover:border-indigo-300 transition-all flex flex-col justify-between shadow-xs hover:shadow-md"
                >
                  <CardContent className="p-5 flex flex-col justify-between h-full space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-extrabold text-sm text-slate-900 block leading-tight">
                          📅 {title}
                        </span>
                        <Badge variant="success" size="sm" className="shrink-0">
                          🔒 Onaylı
                        </Badge>
                      </div>

                      <div className="text-[11px] text-slate-500 space-y-0.5">
                        <div className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-slate-400" />
                          <span>
                            {formatDateTR(plan.startDate)} — {formatDateTR(plan.endDate)}
                          </span>
                        </div>
                        <div className="text-slate-600 font-medium">
                          {plan.assignments.length} görev • {new Set(plan.assignments.map((a) => a.teacherId)).size} öğretmen
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 pt-3 border-t border-slate-100">
                      {/* GEÇMİŞ ÇİZELGE İÇİN DE OKUL HESABINA TEK BUTONLA GÖNDER */}
                      <Button
                        onClick={() => handleSendToSchoolEmail(plan)}
                        variant="success"
                        size="sm"
                        className="w-full text-xs font-bold justify-center bg-emerald-600 hover:bg-emerald-700 text-white"
                        icon={<Send className="w-3.5 h-3.5" />}
                      >
                        📧 Okul Hesabına Gönder
                      </Button>

                      <div className="grid grid-cols-2 gap-1.5">
                        <Button
                          onClick={() => handleDownloadPdf(plan)}
                          disabled={isDownloading}
                          variant="secondary"
                          size="sm"
                          className="text-[11px] justify-center"
                          icon={<Download className="w-3 h-3 text-indigo-600" />}
                        >
                          {isDownloading ? 'İndiriliyor…' : 'A4 PDF'}
                        </Button>

                        <Button
                          onClick={() => handleCopyShareLink(plan.id)}
                          variant="secondary"
                          size="sm"
                          className="text-[11px] justify-center"
                          icon={
                            isCopiedLink ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3 text-slate-600" />
                            )
                          }
                        >
                          {isCopiedLink ? 'Kopyalandı' : 'İzleme Linki'}
                        </Button>
                      </div>

                      <Button
                        onClick={() => {
                          onSelectPlan(plan.id);
                          onNavigateToDutyPlans();
                        }}
                        variant="ghost"
                        size="sm"
                        className="w-full text-xs text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 justify-center"
                        icon={<Eye className="w-3.5 h-3.5" />}
                      >
                        Çizelge Tablosunu Aç
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
