import React, { useState } from 'react';
import {
  Mail,
  Send,
  CheckCircle2,
  AlertCircle,
  Eye,
  Sparkles,
  ExternalLink,
  Users,
  Copy,
  Check,
  Calendar,
  Share2,
} from 'lucide-react';
import { DutyPlan, Teacher, DutyArea, SchoolProfile } from '../../types';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { formatDateTR, getDayNameTR } from '../../lib/utils';

interface EmailDispatchModalProps {
  isOpen: boolean;
  onClose: () => void;
  school: SchoolProfile;
  plan: DutyPlan;
  teachers: Teacher[];
  areas: DutyArea[];
  onEmailsSent: (sentCount: number, recipientNames: string[]) => void;
}

export const EmailDispatchModal: React.FC<EmailDispatchModalProps> = ({
  isOpen,
  onClose,
  school,
  plan,
  teachers,
  areas,
  onEmailsSent,
}) => {
  const [sendType, setSendType] = useState<'personalized' | 'full'>('personalized');
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<string[]>(
    teachers.filter((t) => t.active && (t.email || '').includes('@')).map((t) => t.id)
  );
  const [previewTeacherId, setPreviewTeacherId] = useState<string>(
    selectedTeacherIds[0] || teachers[0]?.id || ''
  );
  const [copied, setCopied] = useState(false);
  const [completed, setCompleted] = useState(false);

  // Bu çizelgede nöbeti olan öğretmenler
  const teachersWithDuties = teachers.filter((t) =>
    plan.assignments.some((a) => a.teacherId === t.id)
  );

  const previewTeacher =
    teachers.find((t) => t.id === previewTeacherId) || teachers[0];
  const previewDuties = previewTeacher
    ? plan.assignments.filter((a) => a.teacherId === previewTeacher.id)
    : [];

  const handleToggleTeacher = (id: string) => {
    if (selectedTeacherIds.includes(id)) {
      setSelectedTeacherIds(selectedTeacherIds.filter((x) => x !== id));
    } else {
      setSelectedTeacherIds([...selectedTeacherIds, id]);
    }
  };

  const handleSelectAll = () => {
    const validTeacherIds = teachers
      .filter((t) => t.active && (t.email || '').includes('@'))
      .map((t) => t.id);

    if (selectedTeacherIds.length === validTeacherIds.length) {
      setSelectedTeacherIds([]);
    } else {
      setSelectedTeacherIds(validTeacherIds);
    }
  };

  // Seçili öğretmenlerin e-postalarını kopyala
  const handleCopyEmails = () => {
    const emails = teachers
      .filter((t) => selectedTeacherIds.includes(t.id) && t.email)
      .map((t) => t.email)
      .join('; ');

    if (!emails) {
      alert('Kopyalanacak geçerli e-posta adresi bulunamadı.');
      return;
    }

    navigator.clipboard.writeText(emails);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Kişiye Özel Mailto Linki
  const generateMailtoUrl = (teacher: Teacher) => {
    const duties = plan.assignments.filter((a) => a.teacherId === teacher.id);
    const subject = encodeURIComponent(
      `[${school.okulAdi}] ${plan.title} — Kişisel Nöbet Görev Bildirimi`
    );

    const dutiesText = duties.length > 0
      ? duties
          .map((d) => `• ${formatDateTR(d.date)} (${d.dayName}) - ${d.areaName} (${d.areaBlock})`)
          .join('\n')
      : '• Bu dönemde adınıza kayıtlı nöbet görevi bulunmamaktadır.';

    const bodyText =
      `Sayın ${teacher.name},\n\n` +
      `${school.okulAdi} bünyesinde hazırlanan "${plan.title}" (${formatDateTR(plan.startDate)} - ${formatDateTR(plan.endDate)}) nöbet çizelgeniz aşağıdadır:\n\n` +
      `GÖREV BİLGİLERİNİZ:\n${dutiesText}\n\n` +
      `📌 Nöbet görev saatinden 15 dakika önce görev yerinizde hazır bulunmanız rica olunur.\n\n` +
      `İyi çalışmalar dileriz.\n${school.okulAdi} Müdürlüğü\n${school.mudurAdi} (${school.mudurUnvan})`;

    return `mailto:${teacher.email || ''}?subject=${subject}&body=${encodeURIComponent(bodyText)}`;
  };

  // Toplu BCC Mailto Linki (Genel Çizelge / Duyuru İçin)
  const generateBccMailtoUrl = () => {
    const emails = teachers
      .filter((t) => selectedTeacherIds.includes(t.id) && t.email)
      .map((t) => t.email)
      .join(',');

    const subject = encodeURIComponent(
      `[${school.okulAdi}] ${plan.title} — Nöbet Görev Çizelgesi Yayınlandı`
    );

    const bodyText =
      `Değerli Öğretmenlerimiz,\n\n` +
      `${school.okulAdi} bünyesinde ${formatDateTR(plan.startDate)} - ${formatDateTR(plan.endDate)} tarihleri arasında geçerli olan "${plan.title}" hazırlanmış ve onaylanmıştır.\n\n` +
      `Nöbet görev yerlerinizi ve günlerinizi inceleyerek belirtilen saatlerde görev yerlerinizde hazır bulunmanızı rica ederiz.\n\n` +
      `İyi çalışmalar dileriz.\n${school.okulAdi} Müdürlüğü\n${school.mudurAdi}`;

    return `mailto:?bcc=${encodeURIComponent(emails)}&subject=${subject}&body=${encodeURIComponent(bodyText)}`;
  };

  const getBccPayload = () => {
    const emails = teachers
      .filter((t) => selectedTeacherIds.includes(t.id) && t.email)
      .map((t) => t.email)
      .join(',');
    const subject = `[${school.okulAdi}] ${plan.title} — Nöbet Görev Çizelgesi Yayınlandı`;
    const bodyText =
      `Değerli Öğretmenlerimiz,\n\n` +
      `${school.okulAdi} bünyesinde ${formatDateTR(plan.startDate)} - ${formatDateTR(plan.endDate)} tarihleri arasında geçerli olan "${plan.title}" hazırlanmış ve onaylanmıştır.\n\n` +
      `Nöbet görev yerlerinizi ve günlerinizi inceleyerek belirtilen saatlerde görev yerlerinizde hazır bulunmanızı rica ederiz.\n\n` +
      `İyi çalışmalar dileriz.\n${school.okulAdi} Müdürlüğü\n${school.mudurAdi}`;
    return { emails, subject, bodyText };
  };

  const generateGmailUrl = () => {
    const { emails, subject, bodyText } = getBccPayload();
    return `https://mail.google.com/mail/?view=cm&fs=1&bcc=${encodeURIComponent(emails)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyText)}`;
  };

  const generateOutlookWebUrl = () => {
    const { emails, subject, bodyText } = getBccPayload();
    return `https://outlook.office.com/mail/deeplink/compose?bcc=${encodeURIComponent(emails)}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(bodyText)}`;
  };

  const handleCopyMessageBody = () => {
    const { bodyText } = getBccPayload();
    navigator.clipboard.writeText(bodyText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCompleteDispatch = () => {
    const sentNames = teachers
      .filter((t) => selectedTeacherIds.includes(t.id))
      .map((t) => t.name);

    onEmailsSent(selectedTeacherIds.length, sentNames);
    setCompleted(true);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Öğretmenlere E-Posta ile Nöbet Bildirimi"
      description={`${plan.title} • Kayıtlı öğretmen e-postalarına kişisel veya toplu bildirim gönderin.`}
      maxWidth="4xl"
    >
      <div className="space-y-6">
        {completed ? (
          <div className="text-center py-10 space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-sm">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-slate-900">
                E-Posta Dağıtım İşlemi Kaydedildi
              </h3>
              <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto leading-relaxed">
                Toplam <b>{selectedTeacherIds.length} öğretmen</b> için nöbet bildirim gönderimi tamamlandı olarak işaretlendi ve işlem günlüğüne kaydedildi.
              </p>
            </div>
            <Button
              onClick={() => {
                setCompleted(false);
                onClose();
              }}
              variant="primary"
              size="md"
            >
              Tamam
            </Button>
          </div>
        ) : (
          <>
            {/* Gönderim Modeli Seçimi */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                onClick={() => setSendType('personalized')}
                className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                  sendType === 'personalized'
                    ? 'border-indigo-600 bg-indigo-50/50 shadow-sm'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-extrabold text-xs text-slate-900">
                    Kişiye Özel Görev Bildirimi (Önerilen)
                  </span>
                  <Badge variant="brand" size="sm">
                    Akıllı
                  </Badge>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Her öğretmenin kendi adına görev günleri ve nöbet yeri detaylarını içeren kişiselleştirilmiş şablon.
                </p>
              </div>

              <div
                onClick={() => setSendType('full')}
                className={`p-3.5 rounded-2xl border cursor-pointer transition-all ${
                  sendType === 'full'
                    ? 'border-indigo-600 bg-indigo-50/50 shadow-sm'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-extrabold text-xs text-slate-900">
                    Toplu BCC Bildirimi (Outlook / Webmail)
                  </span>
                  <Badge variant="neutral" size="sm">
                    Toplu Mail
                  </Badge>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Tüm öğretmenlerin e-postalarını tek seferde Gizli Alıcı (BCC) olarak açar, tek tıkla toplu gönderim sağlar.
                </p>
              </div>
            </div>

            {/* İki Kolonlu Panel: Sol Alıcı Listesi, Sağ Canlı E-Posta Önizleme */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* SOL: Alıcı Öğretmenler Listesi */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-slate-500 tracking-wider">
                    Alıcılar ({selectedTeacherIds.length} / {teachers.length})
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleCopyEmails}
                      className="text-xs font-bold text-slate-600 hover:text-indigo-600 flex items-center gap-1"
                      title="Seçili e-postaları panoya kopyala"
                    >
                      {copied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-600">Kopyalandı</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Kopyala</span>
                        </>
                      )}
                    </button>
                    <span className="text-slate-300">|</span>
                    <button
                      onClick={handleSelectAll}
                      className="text-xs font-bold text-indigo-600 hover:underline"
                    >
                      {selectedTeacherIds.length === teachers.filter(t => t.email).length ? 'Kaldır' : 'Tümünü Seç'}
                    </button>
                  </div>
                </div>

                <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1 border border-slate-200 rounded-2xl p-2 bg-slate-50/50">
                  {teachers.map((t) => {
                    const isSelected = selectedTeacherIds.includes(t.id);
                    const hasEmail = !!t.email && t.email.includes('@');
                    const dutiesCount = plan.assignments.filter((a) => a.teacherId === t.id).length;

                    return (
                      <div
                        key={t.id}
                        className={`p-2 rounded-xl border flex items-center justify-between text-xs transition-all ${
                          !hasEmail
                            ? 'bg-rose-50/40 border-rose-100 opacity-70'
                            : isSelected
                            ? 'bg-white border-indigo-200 shadow-subtle'
                            : 'bg-slate-100/50 border-transparent text-slate-400'
                        }`}
                      >
                        <label className="flex items-center gap-2 cursor-pointer truncate flex-1">
                          <input
                            type="checkbox"
                            disabled={!hasEmail}
                            checked={isSelected}
                            onChange={() => handleToggleTeacher(t.id)}
                            className="w-3.5 h-3.5 text-indigo-600 rounded"
                          />
                          <div className="truncate">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-slate-900 block truncate">{t.name}</span>
                              <Badge variant={dutiesCount > 0 ? 'brand' : 'neutral'} size="sm">
                                {dutiesCount} Nöbet
                              </Badge>
                            </div>
                            <span className="text-[10px] text-slate-400 block truncate">
                              {t.email || '⚠️ E-posta tanımlanmamış'}
                            </span>
                          </div>
                        </label>

                        {hasEmail && (
                          <div className="flex items-center gap-1 shrink-0 ml-2">
                            <button
                              onClick={() => setPreviewTeacherId(t.id)}
                              className="text-[10px] text-indigo-600 font-bold px-1.5 py-0.5 hover:bg-indigo-50 rounded"
                              title="Bu öğretmenin e-posta önizlemesini aç"
                            >
                              Önizle
                            </button>
                            <a
                              href={generateMailtoUrl(t)}
                              className="p-1 text-slate-400 hover:text-indigo-600"
                              title="Tekil olarak Mail uygulamasında aç"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* SAĞ: Canlı E-Posta Önizlemesi */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase text-slate-500 tracking-wider">
                    E-Posta Canlı Önizlemesi
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Kime: <b>{previewTeacher?.name}</b>
                  </span>
                </div>

                <div className="border border-slate-200 rounded-2xl p-4 bg-white shadow-subtle text-xs space-y-3 max-h-72 overflow-y-auto">
                  <div className="border-b border-slate-100 pb-2 space-y-1">
                    <p className="text-slate-400">
                      <b>Kimden:</b> {school.okulAdi} Müdürlüğü
                    </p>
                    <p className="text-slate-400 truncate">
                      <b>Kime:</b> {previewTeacher?.email || '—'}
                    </p>
                    <p className="text-slate-800 font-bold">
                      <b>Konu:</b> [{school.okulAdi}] {plan.title} — Kişisel Nöbet Görev Bildirimi
                    </p>
                  </div>

                  <div className="space-y-2 text-slate-700 leading-relaxed font-sans">
                    <p>Sayın <b>{previewTeacher?.name}</b>,</p>
                    <p>
                      {school.okulAdi} bünyesinde <b>{formatDateTR(plan.startDate)} — {formatDateTR(plan.endDate)}</b> tarihleri arasında görevlendirildiğiniz nöbet çizelgeniz aşağıda belirtilmiştir:
                    </p>

                    {/* Görev Tablosu */}
                    <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                      <table className="w-full text-left text-[11px]">
                        <thead>
                          <tr className="text-slate-400 font-bold border-b border-slate-200 pb-1">
                            <th>Tarih</th>
                            <th>Gün</th>
                            <th>Nöbet Alanı</th>
                            <th>Blok</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-medium">
                          {previewDuties.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="py-2 text-center text-slate-400 italic">
                                Bu dönemde adınıza kayıtlı nöbet görevi bulunmamaktadır.
                              </td>
                            </tr>
                          ) : (
                            previewDuties.map((d) => (
                              <tr key={d.id} className="py-1">
                                <td className="font-bold text-slate-900">{formatDateTR(d.date)}</td>
                                <td>{d.dayName}</td>
                                <td className="font-semibold text-indigo-700">{d.areaName}</td>
                                <td className="text-slate-500">{d.areaBlock}</td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>

                    <p className="text-[11px] text-slate-500">
                      📌 <i>Nöbet görev saatinden 15 dakika önce görev yerinizde hazır bulunmanız rica olunur.</i>
                    </p>
                    <p className="text-[11px] font-semibold text-slate-800">
                      {school.okulAdi} Müdürlüğü<br />
                      <span className="text-slate-500 font-normal">{school.mudurAdi} — {school.mudurUnvan}</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Alt Butonlar */}
            <div className="pt-3 border-t border-slate-100 space-y-2.5">
              <p className="text-[11px] text-slate-500">
                ℹ️ Tarayıcıdan doğrudan e-posta çıkışı yapılmaz; aşağıdaki butonlar seçili alıcıları ve mesajı hazır doldurarak posta servisinizi açar. Bilgisayarınızda masaüstü posta uygulaması yoksa <b>Gmail</b> veya <b>Outlook Web</b> kullanın.
              </p>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-xs text-slate-400">
                  {selectedTeacherIds.length} öğretmen seçili
                </span>

                <div className="flex items-center gap-2 flex-wrap">
                  <Button variant="outline" size="sm" onClick={onClose}>
                    Kapat
                  </Button>
                  <Button variant="outline" size="sm" onClick={handleCopyMessageBody}>
                    📋 Metni Kopyala
                  </Button>
                  <a
                    href={generateGmailUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs px-3.5 py-2 rounded-xl transition-all shadow-sm"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Gmail&apos;de Aç</span>
                  </a>
                  <a
                    href={generateOutlookWebUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs px-3.5 py-2 rounded-xl transition-all shadow-sm"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Outlook Web</span>
                  </a>
                  <a
                    href={generateBccMailtoUrl()}
                    onClick={handleCompleteDispatch}
                    className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs px-3.5 py-2 rounded-xl transition-all shadow-sm"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Mail Uygulaması (BCC)</span>
                  </a>
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
