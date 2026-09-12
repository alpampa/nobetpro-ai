import React, { useState } from 'react';
import {
  CalendarCheck,
  Plus,
  Trash2,
  Pencil,
  Sparkles,
  Calendar,
  AlertCircle,
  GraduationCap,
} from 'lucide-react';
import { CalendarEvent } from '../../types';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import {
  generateId,
  formatDateTR,
  toLocalDateISO,
  getCurrentAcademicYear,
  getAcademicYearsList,
} from '../../lib/utils';
import { getMebHolidaysForAcademicYear } from '../../lib/constants';

interface CalendarViewProps {
  events: CalendarEvent[];
  onUpdateEvents: (events: CalendarEvent[]) => void;
}

export const CalendarView: React.FC<CalendarViewProps> = ({ events, onUpdateEvents }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [selectedAcademicYear, setSelectedAcademicYear] = useState<string>(getCurrentAcademicYear());

  const [formData, setFormData] = useState<Omit<CalendarEvent, 'id'>>({
    title: '',
    startDate: toLocalDateISO(new Date()),
    endDate: toLocalDateISO(new Date()),
    type: 'holiday',
    isNoDutyDay: true,
    halfDay: false,
  });

  const startYear = parseInt(selectedAcademicYear.split('-')[0], 10) || 2026;
  const endYear = startYear + 1;

  const handleOpenNew = () => {
    setEditingEvent(null);
    setFormData({
      title: '',
      startDate: toLocalDateISO(new Date()),
      endDate: toLocalDateISO(new Date()),
      type: 'holiday',
      isNoDutyDay: true,
      halfDay: false,
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (event: CalendarEvent) => {
    setEditingEvent(event);
    setFormData({
      title: event.title,
      startDate: event.startDate,
      endDate: event.endDate,
      type: event.type,
      isNoDutyDay: event.isNoDutyDay,
      halfDay: event.halfDay ?? false,
    });
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingEvent(null);
  };

  // Upsert: editingEvent varsa mevcut kaydı günceller, yoksa yeni kayıt ekler.
  const handleSave = () => {
    if (!formData.title) return alert('Lütfen etkinlik / tatil başlığı giriniz.');
    if (formData.endDate < formData.startDate) {
      return alert('Bitiş tarihi başlangıç tarihinden önce olamaz.');
    }

    const payload: Omit<CalendarEvent, 'id'> = { ...formData };
    if (!payload.halfDay) delete payload.halfDay;

    if (editingEvent) {
      onUpdateEvents(events.map((e) => (e.id === editingEvent.id ? { ...payload, id: e.id } : e)));
    } else {
      onUpdateEvents([...events, { id: generateId(), ...payload }]);
    }
    handleCloseModal();
  };

  const handleDelete = (id: string) => {
    onUpdateEvents(events.filter((e) => e.id !== id));
  };

  const handleLoadMebHolidays = () => {
    const mebHolidays = getMebHolidaysForAcademicYear(selectedAcademicYear);

    if (mebHolidays.length === 0) {
      alert(
        `${selectedAcademicYear} eğitim-öğretim yılı için tanımlı resmî MEB çalışma takvimi bulunmuyor.\n\n` +
          `Tatil ve resmî günleri "Yeni Tatil / Özel Gün Ekle" ile elle girebilirsiniz.`
      );
      return;
    }

    const existingKeys = new Set(events.map((e) => `${e.title}_${e.startDate}`));
    const toAdd = mebHolidays.filter((h) => !existingKeys.has(`${h.title}_${h.startDate}`));

    if (toAdd.length === 0) {
      alert(`MEB ${selectedAcademicYear} Eğitim-Öğretim Yılı resmî tatillerinin tamamı zaten takvimde tanımlı.`);
      return;
    }
    onUpdateEvents([...events, ...toAdd]);
    alert(`${toAdd.length} MEB resmî tatili (${selectedAcademicYear}) takvime başarıyla eklendi.`);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            <CalendarCheck className="w-7 h-7 text-indigo-600" />
            <span>Okul Takvimi & Resmî Tatiller</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Aktif eğitim-öğretim yılı kapsamındaki MEB resmî tatilleri otomatik dikkate alınır. Kullanıcılar özel tatil ekleyebilir.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
            <GraduationCap className="w-4 h-4 text-indigo-600 ml-1.5" />
            <select
              value={selectedAcademicYear}
              onChange={(e) => setSelectedAcademicYear(e.target.value)}
              className="bg-transparent text-xs font-bold text-slate-800 outline-none pr-2 cursor-pointer"
            >
              {getAcademicYearsList().map((y) => (
                <option key={y} value={y}>
                  {y} Eğitim Yılı
                </option>
              ))}
            </select>
          </div>

          <Button
            onClick={handleLoadMebHolidays}
            variant="outline"
            size="sm"
            icon={<Sparkles className="w-4 h-4 text-indigo-600" />}
          >
            MEB {selectedAcademicYear} Tatillerini Yükle
          </Button>

          <Button
            onClick={handleOpenNew}
            variant="primary"
            size="sm"
            icon={<Plus className="w-4 h-4" />}
          >
            Yeni Tatil / Özel Gün Ekle
          </Button>
        </div>
      </div>

      {/* MEB Bakanlık Resmi Takvim Özeti */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-red-700 via-rose-800 to-amber-700 text-white shadow-md space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-black text-sm uppercase tracking-wider">
            <span>🏛️ T.C. Millî Eğitim Bakanlığı {selectedAcademicYear} Çalışma Takvimi</span>
          </div>
          <Badge variant="neutral" size="sm">
            01.09.{startYear} — 30.06.{endYear}
          </Badge>
        </div>
        <p className="text-xs text-rose-100 leading-relaxed">
          Aktif eğitim-öğretim yılı (**1 Eylül {startYear} — 30 Haziran {endYear}**) kapsındaki yarıyıl tatili (Sömestr), ara tatiller ve millî/resmî bayramlarda nöbet planlama motoru **otomatik olarak nöbet yazmaz**. Çizelgelerde bu günler "MEB RESMİ TATİL" olarak işaretlenir. Kullanıcı olarak harici tatil durumlarını da dilediğiniz gibi ekleyip çıkarabilirsiniz.
        </p>
      </div>

      {/* Events List */}
      <Card>
        <CardHeader>
          <CardTitle>Tanımlı Tatil ve Etkinlik Günleri ({events.length})</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="divide-y divide-slate-100">
            {events.map((e) => (
              <div
                key={e.id}
                className="py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/50 px-2 rounded-xl transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-rose-50 text-rose-600 border border-rose-100 flex items-center justify-center shrink-0">
                    <Calendar className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{e.title}</span>
                      <Badge variant={e.isNoDutyDay ? 'danger' : 'info'} size="sm">
                        {e.isNoDutyDay ? 'Nöbet Yok' : 'Özel Gün'}
                      </Badge>
                      {e.halfDay && (
                        <Badge variant="warning" size="sm">
                          Yarım Gün
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {formatDateTR(e.startDate)}
                      {e.startDate !== e.endDate && ` — ${formatDateTR(e.endDate)}`}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleOpenEdit(e)}
                    className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                    title="Düzenle"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(e.id)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                    title="Sil"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        title={editingEvent ? 'Tatil / Özel Gün Düzenle' : 'Yeni Tatil / Özel Gün Tanımla'}
        description={
          editingEvent
            ? 'Mevcut kaydı güncelleyin. Değişiklikler kaydedildiğinde takvime anında yansır.'
            : 'Nöbet yazılmayacak resmî tatil veya özel okul etkinliği ekleyin.'
        }
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Tatil / Gün Adı</label>
            <input
              type="text"
              placeholder="Örn: 29 Ekim Cumhuriyet Bayramı, Kar Tatili..."
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl outline-none font-bold"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Başlangıç Tarihi</label>
              <input
                type="date"
                value={formData.startDate}
                onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Bitiş Tarihi</label>
              <input
                type="date"
                value={formData.endDate}
                onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl outline-none"
              />
            </div>
          </div>

          <div>
            <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700">
              <input
                type="checkbox"
                checked={formData.isNoDutyDay}
                onChange={(e) => setFormData({ ...formData, isNoDutyDay: e.target.checked })}
                className="w-4 h-4 text-indigo-600 rounded"
              />
              <span>Bu tarihte nöbet yazılmasın (Okul Kapalı)</span>
            </label>
          </div>

          <div>
            <label className="flex items-center gap-2 cursor-pointer text-xs font-bold text-slate-700">
              <input
                type="checkbox"
                checked={!!formData.halfDay}
                onChange={(e) => setFormData({ ...formData, halfDay: e.target.checked })}
                className="w-4 h-4 text-indigo-600 rounded"
              />
              <span>Yarım Gün</span>
            </label>
            <p className="text-[11px] text-slate-500 mt-1 ml-6">
              Nöbet planını engellemez, bilgilendirme amaçlıdır (örn. 28 Ekim, arefe günü).
            </p>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <Button variant="outline" onClick={handleCloseModal}>
              {editingEvent ? 'Vazgeç' : 'İptal'}
            </Button>
            <Button variant="primary" onClick={handleSave}>
              {editingEvent ? 'Güncelle' : 'Kaydet'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
