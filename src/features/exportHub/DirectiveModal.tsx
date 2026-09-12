import React from 'react';
import { createPortal } from 'react-dom';
import { Printer, FileSpreadsheet, X } from 'lucide-react';
import { DutyPlan, SchoolProfile, Teacher, DutyArea, CalendarEvent } from '../../types';
import { buildDutyDirective, exportDirectiveExcel } from './dutyDirective';
import { Button } from '../../components/ui/Button';

interface DirectiveModalProps {
  school: SchoolProfile;
  plan: DutyPlan;
  teachers: Teacher[];
  areas: DutyArea[];
  calendar?: CalendarEvent[];
  onClose: () => void;
}

/** Yazdırma sırasında uygulamayı gizleyip yalnızca A4 talimatnameyi çıkartır. */
const PRINT_STYLES = `
@media print {
  #root { display: none !important; }
  .directive-print-layer {
    position: static !important;
    inset: auto !important;
    overflow: visible !important;
    background: #fff !important;
    backdrop-filter: none !important;
  }
  .directive-print-layer .no-print { display: none !important; }
  .directive-a4 {
    width: 100% !important;
    min-height: auto !important;
    margin: 0 !important;
    box-shadow: none !important;
    border-radius: 0 !important;
    padding: 8mm 14mm !important;
  }
  .directive-a4 table { page-break-inside: auto; }
  .directive-a4 tr { page-break-inside: avoid; }
}
`;

/**
 * Nöbet Talimatnamesi — resmi A4 formatında önizleme, yazdırma/PDF ve Excel çıktısı.
 */
export const DirectiveModal: React.FC<DirectiveModalProps> = ({
  school,
  plan,
  teachers,
  areas,
  calendar = [],
  onClose,
}) => {
  const directive = buildDutyDirective(school, plan, teachers, areas, calendar);

  const content = (
    <>
      <style>{PRINT_STYLES}</style>
      <div className="directive-print-layer fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
        <div className="min-h-full flex flex-col items-center gap-4 p-4 md:p-8">
          {/* Araç çubuğu */}
          <div className="no-print w-full max-w-[210mm] flex items-center justify-between gap-3 bg-white rounded-2xl px-4 py-3 shadow-lg">
            <div>
              <h2 className="font-extrabold text-slate-900 text-sm">Nöbet Talimatnamesi (Resmi A4)</h2>
              <p className="text-[11px] text-slate-500">
                {directive.subtitle} • {directive.periodLine}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                onClick={() => exportDirectiveExcel(school, plan, teachers, areas, calendar)}
                variant="outline"
                size="sm"
                icon={<FileSpreadsheet className="w-4 h-4 text-emerald-600" />}
              >
                Excel Olarak Kaydet
              </Button>
              <Button
                onClick={() => window.print()}
                variant="primary"
                size="sm"
                icon={<Printer className="w-4 h-4" />}
              >
                Yazdır / PDF
              </Button>
              <button
                onClick={onClose}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                title="Kapat"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* A4 SAYFA */}
          <div className="directive-a4 w-[210mm] min-h-[297mm] bg-white shadow-2xl rounded-sm px-[14mm] py-[12mm] text-slate-900">
            {/* Başlık bloğu */}
            <div className="text-center leading-snug">
              {directive.schoolLine && (
                <p className="text-[11px] font-bold uppercase tracking-wide">{directive.schoolLine}</p>
              )}
              <p className="text-[13px] font-extrabold uppercase mt-0.5">{directive.subtitle}</p>
              <div className="mt-3 border-y-2 border-slate-900 py-2">
                <h1 className="text-[17px] font-black tracking-[0.18em]">{directive.title}</h1>
              </div>
              <p className="text-[11px] font-semibold mt-2">{directive.periodLine}</p>
              {directive.vpRotation.length > 0 && (
                <p className="text-[11px] mt-1">
                  <b>Nöbetçi Müdür Yardımcısı Rotasyonu:</b> {directive.vpRotation.join(' • ')}
                </p>
              )}
            </div>

            {/* Bölümler */}
            <div className="mt-5 space-y-3.5">
              {directive.sections.map((section) => (
                <div key={section.heading}>
                  <h2 className="text-[12px] font-extrabold uppercase border-b border-slate-300 pb-1 mb-1.5">
                    {section.heading}
                  </h2>
                  {section.paragraphs?.map((p, i) => (
                    <p key={i} className="text-[11px] leading-[1.65] text-justify">
                      {p}
                    </p>
                  ))}
                  {section.items && (
                    <ol className="space-y-1 list-decimal list-outside pl-5">
                      {section.items.map((item, i) => (
                        <li key={i} className="text-[11px] leading-[1.6] text-justify">
                          {item}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              ))}
            </div>

            {/* Nöbet yerleri tablosu */}
            <div className="mt-5">
              <h2 className="text-[12px] font-extrabold uppercase border-b border-slate-300 pb-1 mb-1.5">
                9. NÖBET YERLERİ VE GÖREV GÜNLERİ
              </h2>
              <table className="w-full border-collapse text-[10px]">
                <thead>
                  <tr className="bg-slate-100">
                    <th className="border border-slate-400 px-2 py-1 text-left">Nöbet Yeri</th>
                    <th className="border border-slate-400 px-2 py-1 text-left">Kademe</th>
                    <th className="border border-slate-400 px-2 py-1 text-left">Nöbet Günleri</th>
                    <th className="border border-slate-400 px-2 py-1 text-center">Görev Günü</th>
                  </tr>
                </thead>
                <tbody>
                  {directive.areaRows.map((r, i) => (
                    <tr key={i}>
                      <td className="border border-slate-400 px-2 py-1 font-semibold">{r.area}</td>
                      <td className="border border-slate-400 px-2 py-1">{r.block}</td>
                      <td className="border border-slate-400 px-2 py-1">{r.days}</td>
                      <td className="border border-slate-400 px-2 py-1 text-center">{r.dutyDays}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Dipnotlar */}
            <div className="mt-4 space-y-0.5">
              {directive.footnotes.map((f, i) => (
                <p key={i} className="text-[9.5px] text-slate-600 italic leading-snug">
                  • {f}
                </p>
              ))}
            </div>

            {/* İmza bloğu */}
            <div className="mt-8">
              <p className="text-[10px] text-right mb-6">{directive.documentDate}</p>
              <div className="flex justify-between gap-10">
                {directive.signatories.map((s, i) => (
                  <div key={i} className="text-center flex-1">
                    <div className="h-14 flex items-end justify-center">
                      <span className="text-[11px] font-extrabold">{s.name}</span>
                    </div>
                    <div className="border-t border-slate-500 mt-1 pt-1">
                      <span className="text-[10px] font-semibold">{s.title}</span>
                    </div>
                    <span className="text-[9px] text-slate-500 block mt-0.5">İmza &amp; Mühür</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );

  // body seviyesine render edilir ki yazdırmada #root gizlenirken bu katman tek başına kalsın.
  return createPortal(content, document.body);
};
