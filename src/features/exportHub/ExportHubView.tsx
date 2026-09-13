import React, { useRef, useState } from 'react';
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
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { DutyPlan, SchoolProfile, Teacher, DutyArea, CalendarEvent } from '../../types';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import {
  formatDateTR,
  getDayNameTR,
  getDutyVicePrincipalName,
  groupDatesByWeek,
  getWeeklyTeacherDutyCounts,
  copyShareableLink,
  formatDistrictLine,
  sortTeachersForReport,
  toLocalDateISO,
  planTitleForMonth,
} from '../../lib/utils';
import { EmailDispatchModal } from './EmailDispatchModal';
import { DirectiveModal } from './DirectiveModal';

interface ExportHubViewProps {
  school: SchoolProfile;
  plan: DutyPlan | null;
  teachers: Teacher[];
  areas: DutyArea[];
  calendar?: CalendarEvent[];
  /**
   * ÖĞRETMEN GÖRÜNÜMÜ
   * -----------------
   * Paylaşılan izleme linkiyle (#cizelge=plan-id) açılan ekranda `true` olur.
   * Bu modda YÖNETİCİ araç çubuğu (link kopyala, talimatname, e-posta gönder,
   * Excel indir, başlık bloğu) hiç render edilmez; öğretmen yalnızca resmî
   * A4 çizelgesini ve özet raporu görür. Yazdırma düğmesi üst çubukta yer alır.
   */
  teacherView?: boolean;
}

/**
 * İMZA & MÜHÜR BLOĞU
 * ------------------
 * İmza/mühür görseli **arka katmandadır** (metinlerin arkasında). Bu sayede tarih ile
 * ad soyad arasındaki boşluk kapanır ve ıslak imza/mühür görünümü gerçekçi olur.
 * Görsel büyütülmüştür; metinler onun üzerine biner.
 */
const SignatureBlock: React.FC<{
  date: string;
  name: string;
  title: string;
  signature?: string;
  compact: boolean;
}> = ({ date, name, title, signature, compact }) => (
  <div
    className={`relative text-center flex flex-col justify-end overflow-hidden ${
      compact ? 'w-56 h-[30mm]' : 'w-64 h-[40mm]'
    }`}
  >
    {/* ARKA KATMAN — İMZA & MÜHÜR */}
    {signature && (
      <img
        src={signature}
        alt=""
        aria-hidden="true"
        className={`absolute left-1/2 -translate-x-1/2 bottom-0 object-contain mix-blend-multiply contrast-[1.15] brightness-[1.02] pointer-events-none select-none ${
          compact ? 'h-[28mm] max-w-[240px]' : 'h-[38mm] max-w-[330px]'
        }`}
      />
    )}

    {/* ÖN KATMAN — TARİH / AD SOYAD / UNVAN (boşluklar daraltıldı) */}
    <div className="relative z-10 w-full leading-[1.15]">
      <p className="text-[9.5pt] font-bold text-slate-800">{date}</p>
      <p className="font-bold text-xs">{name}</p>
      <p className="text-[9.5pt]">{title}</p>
    </div>
  </div>
);

export const ExportHubView: React.FC<ExportHubViewProps> = ({
  school,
  plan,
  teachers,
  areas,
  calendar = [],
  teacherView = false,
}) => {
  // ÖNEMLİ: Hook'lar koşullu return'den ÖNCE çağrılmalıdır (React hooks kuralı).
  const [isEmailModalOpen, setIsEmailModalOpen] = useState(false);
  const [isDirectiveOpen, setIsDirectiveOpen] = useState(false);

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

  // Excel Dışa Aktarımı
  const handleExportExcel = () => {
    // 1. Çizelge Sayfası
    const headerRow = [
      'Tarih',
      'Gün',
      ...(hasMultipleVps ? ['Nöbetçi Müdür Yardımcısı'] : []),
      ...areas.map((a) => `${a.name} (${a.block})`),
    ];

    const dataRows: any[] = [];

    weekGroups.forEach((group) => {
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
              const teacherObj = teachers.find((t) => t.id === assignment.teacherId);
              const isSpecial = teacherObj
                ? (teacherObj.fixedBlock || '') === 'Okul Öncesi' ||
                  (teacherObj.fixedBlock || '') === 'Anaokulu' ||
                  (teacherObj.fixedBlock || '') === 'Özel Eğitim' ||
                  (teacherObj.branch || '').toLowerCase().includes('anasınıfı') ||
                  (teacherObj.branch || '').toLowerCase().includes('okul öncesi') ||
                  (teacherObj.branch || '').toLowerCase().includes('özel eğitim')
                : false;
              const isDouble = (weeklyCounts[assignment.teacherId] || 0) > 1 && !isSpecial;
              row.push(`${assignment.teacherName}${isDouble ? ' ⚡ (Çift Nöbet)' : ''}`);
            } else {
              row.push('-');
            }
          }
        });
        dataRows.push(row);
      });
    });

    const wb = XLSX.utils.book_new();
    const ws1 = XLSX.utils.aoa_to_sheet([
      [`T.C. ${formatDistrictLine(school.ilce)}`],
      [`${school.okulAdi}`],
      [`${documentTitle}`],
      [],
      headerRow,
      ...dataRows,
    ]);
    XLSX.utils.book_append_sheet(wb, ws1, 'Nöbet Çizelgesi');

    // 2. İstatistik Sayfası — sıra: İlkokul (sınıf/şube, branş en altta) → Okul Öncesi → Özel Eğitim → İdare
    const statHeaders = ['No', 'Ad Soyad', 'Branş', 'Rol', 'Nöbet Sayısı'];
    const statRows = sortTeachersForReport(teachers.filter((t) => t.active)).map((t, idx) => {
      const duties = plan.assignments.filter((a) => a.teacherId === t.id);
      return [idx + 1, t.name, t.branch, t.role, duties.length];
    });

    const ws2 = XLSX.utils.aoa_to_sheet([
      [`${school.okulAdi} Nöbet Dağılım İstatistikleri`],
      [],
      statHeaders,
      ...statRows,
    ]);
    XLSX.utils.book_append_sheet(wb, ws2, 'İstatistikler');

    XLSX.writeFile(
      wb,
      `${school.okulAdi.replace(/\s+/g, '_')}_Nobet_Cizelgesi_${plan.startDate}.xlsx`
    );
  };

  const handlePrint = () => {
    window.print();
  };

  let globalDayCounter = 0;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Action Bar — öğretmen görünümünde hiç gösterilmez */}
      <div
        className={`${
          teacherView ? 'hidden' : 'flex'
        } flex-col sm:flex-row sm:items-center justify-between gap-4 no-print`}
      >
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Printer className="w-7 h-7 text-indigo-600" />
            <span>Çıktı & Resmi Baskı Merkezi</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            MEB resmi standartlarında A4 ıslak imzalı baskı, PDF kaydetme ve Excel formatında dışa aktarma.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            onClick={() => {
              const url = copyShareableLink(plan.id);
              alert(`Öğretmen özel izleme linki panoya kopyalandı!\n\nLink: ${url}\n\nBu linke tıklayan öğretmenler yalnızca çizelgeyi ve raporu görür, yönetim panelini göremez.`);
            }}
            variant="outline"
            size="sm"
            icon={<Link className="w-4 h-4 text-indigo-600" />}
          >
            Öğretmen İzleme Linki
          </Button>
          <Button
            onClick={() => setIsDirectiveOpen(true)}
            variant="outline"
            size="sm"
            icon={<FileText className="w-4 h-4 text-indigo-600" />}
          >
            Talimatname &amp; Excel
          </Button>
          <Button
            onClick={() => setIsEmailModalOpen(true)}
            variant="primary"
            size="sm"
            icon={<Mail className="w-4 h-4" />}
          >
            Öğretmenlere E-Postayla Gönder
          </Button>
          <Button
            onClick={handleExportExcel}
            variant="outline"
            size="sm"
            icon={<FileSpreadsheet className="w-4 h-4 text-emerald-600" />}
          >
            Excel İndir (.xlsx)
          </Button>
          <Button
            onClick={handlePrint}
            variant="outline"
            size="sm"
            icon={<Printer className="w-4 h-4" />}
          >
            Yazdır / PDF
          </Button>
        </div>
      </div>

      {/* A4 PRINT PREVIEW CONTAINER */}
      <div className="bg-slate-200/70 p-4 md:p-8 rounded-3xl overflow-x-auto flex flex-col items-center gap-8">
        {/* SAYFA 1: RESMİ MEB NÖBET ÇİZELGESİ */}
        <div
          className={`w-[210mm] ${
            isCompact ? 'min-h-0 p-[8mm]' : 'min-h-[297mm] p-[12mm]'
          } bg-white shadow-2xl rounded-sm text-black flex flex-col justify-between font-serif print-page`}
        >
          <div>
            {/* Header / Antet */}
            <div className={`text-center font-serif ${isCompact ? 'mb-2' : 'mb-4'} leading-tight`}>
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
                  <th className={`border border-black px-1 w-8 ${isCompact ? 'py-0.5' : 'py-1.5'}`}>No</th>
                  <th className={`border border-black px-1 w-16 ${isCompact ? 'py-0.5' : 'py-1.5'}`}>Tarih</th>
                  <th className={`border border-black px-1 w-16 ${isCompact ? 'py-0.5' : 'py-1.5'}`}>Gün</th>
                  {hasMultipleVps && (
                    <th className={`border border-black px-1 bg-slate-200 w-28 ${isCompact ? 'py-0.5' : 'py-1.5'}`}>
                      <div className="text-[7pt] font-normal leading-none">Yönetim</div>
                      <div className="text-[8.5pt] font-bold leading-tight">Nöbetçi Md. Yrd.</div>
                    </th>
                  )}
                  {areas.map((area) => (
                    <th key={area.id} className={`border border-black px-1 ${isCompact ? 'py-0.5' : 'py-1'}`}>
                      <div className="text-[7pt] font-normal leading-none">{area.block}</div>
                      <div className="text-[8.5pt] font-bold leading-tight max-h-[2.4em] overflow-hidden">
                        {area.name}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weekGroups.map((group) => {
                  const weeklyCounts = getWeeklyTeacherDutyCounts(plan.assignments, group.dates);

                  return (
                    <React.Fragment key={`week-group-${group.weekIndex}`}>
                      {/* HAFTA AYRIM BAŞLIĞI */}
                      <tr className="bg-slate-200 font-bold text-black border-t-2 border-b-2 border-black">
                        <td
                          colSpan={areas.length + (hasMultipleVps ? 4 : 3)}
                          className={`${
                            isCompact ? 'py-0.5 px-2 text-[8pt]' : 'py-1 px-2 text-[8.5pt]'
                          } text-left bg-slate-200 font-black uppercase tracking-wider border border-black`}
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
                              <td className={`border border-black px-1 ${isCompact ? 'py-0.5' : 'py-1'}`}>
                                {currentDayNum}
                              </td>
                              <td className={`border border-black px-1 ${isCompact ? 'py-0.5' : 'py-1'}`}>
                                {formatDateTR(dStr)}
                              </td>
                              <td className={`border border-black px-1 ${isCompact ? 'py-0.5' : 'py-1'}`}>
                                {dayName}
                              </td>
                              <td
                                colSpan={areas.length + (hasMultipleVps ? 1 : 0)}
                                className={`border border-black px-1 text-center font-extrabold ${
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
                            <td className={`border border-black px-1 ${isCompact ? 'py-0.5' : 'py-1'}`}>
                              {currentDayNum}
                            </td>
                            <td className={`border border-black px-1 ${isCompact ? 'py-0.5' : 'py-1'}`}>
                              {formatDateTR(dStr)}
                            </td>
                            <td className={`border border-black px-1 font-semibold ${isCompact ? 'py-0.5' : 'py-1'}`}>
                              {dayName}
                            </td>
                            {hasMultipleVps && (
                              <td className={`border border-black px-1 font-bold bg-slate-50 ${isCompact ? 'py-0.5 text-[7.5pt]' : 'py-1 text-[8.5pt]'}`}>
                                {vpName}
                              </td>
                            )}
                            {areas.map((area) => {
                              const assignment = plan.assignments.find(
                                (a) => a.date === dStr && a.areaId === area.id
                              );
                              const teacherObj = assignment?.teacherId ? teachers.find((t) => t.id === assignment.teacherId) : null;
                              const isSpecial = teacherObj
                                ? (teacherObj.fixedBlock || '') === 'Okul Öncesi' ||
                                  (teacherObj.fixedBlock || '') === 'Anaokulu' ||
                                  (teacherObj.fixedBlock || '') === 'Özel Eğitim' ||
                                  (teacherObj.branch || '').toLowerCase().includes('anasınıfı') ||
                                  (teacherObj.branch || '').toLowerCase().includes('okul öncesi') ||
                                  (teacherObj.branch || '').toLowerCase().includes('özel eğitim')
                                : false;

                              let isDoubleDuty = false;
                              if (assignment?.teacherId && !isSpecial) {
                                const teacherWeekAssignments = plan.assignments.filter(
                                  (a) => a.teacherId === assignment.teacherId && group.dates.includes(a.date)
                                );
                                isDoubleDuty = teacherWeekAssignments.length > 1;
                              }

                              return (
                                <td
                                  key={area.id}
                                  className={`border border-black px-1 ${
                                    isCompact ? 'py-0.5 text-[7.5pt]' : 'py-1 text-[8.5pt]'
                                  }`}
                                >
                                  {assignment?.teacherName ? (
                                    <div className="flex items-center justify-center gap-0.5 flex-wrap">
                                      <span className="font-semibold">{assignment.teacherName}</span>
                                      {isDoubleDuty && (
                                        <sup
                                          className="text-[6.5pt] font-black text-amber-800 bg-amber-100 px-0.5 py-0.2 rounded border border-amber-300 ml-0.5 select-none"
                                          title="Çift Nöbet (Bu haftalık 2. nöbet)"
                                        >
                                          ⚡²
                                        </sup>
                                      )}
                                    </div>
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
            <div className="mt-1 text-[7.5pt] font-serif text-slate-600 border-t border-slate-300 pt-1">
              <span>
                📌 <b>Dipnot:</b> <sup className="font-extrabold text-amber-800 bg-amber-100 px-0.5 border border-amber-300 rounded">⚡²</sup> ibaresi bulunan öğretmenler o hafta rotasyon gereği <b>ikinci (çift) nöbetini</b> tutmaktadır.
              </span>
            </div>
          </div>

          {/* Signature Block (Sayfa 1 Altı) */}
          <div className={`flex justify-between items-end ${isCompact ? 'pt-2' : 'pt-5'} font-serif`}>
            {/* Hazırlayan — rapor sayfasıyla AYNI boyut (mühür büyütüldü) */}
            <SignatureBlock
              date={documentDate}
              name={singleVpName}
              title={school.mudurYrdUnvan}
              signature={school.mudurYrdImza}
              compact={false}
            />

            {/* Onaylayan (Okul Müdürü) */}
            <SignatureBlock
              date={documentDate}
              name={school.mudurAdi}
              title={school.mudurUnvan}
              signature={school.mudurImza}
              compact={false}
            />
          </div>
        </div>

        {/* SAYFA 2: NÖBET İSTATİSTİK VE ALAN ÖZET RAPORU */}
        <div className="w-[210mm] min-h-[297mm] bg-white p-[15mm] shadow-2xl rounded-sm text-black flex flex-col justify-between font-serif print-page">
          <div>
            {/* Header */}
            <div className="text-center font-serif mb-4 leading-tight">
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
                  <th className="border border-black py-1.5 px-1 w-8">No</th>
                  <th className="border border-black py-1.5 px-2 text-left">Ad Soyad</th>
                  <th className="border border-black py-1.5 px-1 text-left">Branş / Rol</th>
                  <th className="border border-black py-1.5 px-1">Sabit Konum</th>
                  {areas.map((area) => (
                    <th key={area.id} className="border border-black py-1 px-1 text-[7.5pt] leading-tight break-words">
                      {area.name}
                    </th>
                  ))}
                  <th className="border border-black py-1.5 px-1 w-16 font-extrabold">Toplam</th>
                </tr>
              </thead>
              <tbody>
                {sortTeachersForReport(teachers.filter((t) => t.active)).map((t, idx) => {
                    const duties = plan.assignments.filter((a) => a.teacherId === t.id);
                    return (
                      <tr key={t.id}>
                        <td className="border border-black py-1 px-1">{idx + 1}</td>
                        <td className="border border-black py-1 px-2 text-left font-bold">
                          {t.name}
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
                        <td className="border border-black py-1 px-1 font-black bg-slate-50">
                          {duties.length}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>

          {/* Signature Block (Sayfa 2 Altı) */}
          <div className="flex justify-between items-end pt-6 font-serif">
            <SignatureBlock
              date={documentDate}
              name={singleVpName}
              title={school.mudurYrdUnvan}
              signature={school.mudurYrdImza}
              compact={false}
            />
            <SignatureBlock
              date={documentDate}
              name={school.mudurAdi}
              title={school.mudurUnvan}
              signature={school.mudurImza}
              compact={false}
            />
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
    </div>
  );
};
