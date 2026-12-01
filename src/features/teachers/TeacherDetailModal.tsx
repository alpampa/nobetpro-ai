import React, { useState } from 'react';
import {
  Teacher,
  DutyArea,
  TeacherLeave,
  TeacherExemption,
  DayAvailability,
} from '../../types';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { generateId, formatDateTR, toLocalDateISO } from '../../lib/utils';
import { Plus, Trash2, Calendar, ShieldCheck, HeartPulse } from 'lucide-react';

interface TeacherDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  teacher: Teacher | null;
  areas: DutyArea[];
  onSaveTeacher: (updated: Teacher) => void;
}

interface TeacherDetailModalInnerProps extends Omit<TeacherDetailModalProps, 'teacher'> {
  teacher: Teacher;
}

/**
 * Öğretmen düzenleme formu.
 *
 * ÖNEMLİ: Bu bileşen `key={teacher.id}` ile çağrılır (aşağıdaki sarmalayıcıya bakın).
 * Böylece her öğretmen seçiminde form SIFIRDAN kurulur.
 *
 * Neden: form verisi `useState` ile yalnızca ilk render'da kurulur. Bileşen aynı kalıp
 * başka bir öğretmen seçilirse, ilk öğretmenin BAYAT verisi kaydedilir ve seçilen
 * öğretmenin sınıf/şube gibi alanları yanlışlıkla ezilirdi.
 */
const TeacherDetailModalInner: React.FC<TeacherDetailModalInnerProps> = ({
  isOpen,
  onClose,
  teacher,
  areas,
  onSaveTeacher,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'profile' | 'availability' | 'leaves' | 'exemptions'>(
    'profile'
  );

  const [formData, setFormData] = useState<Teacher>({ ...teacher });
  const [newLeave, setNewLeave] = useState<Omit<TeacherLeave, 'id'>>({
    startDate: toLocalDateISO(new Date()),
    endDate: toLocalDateISO(new Date()),
    type: 'Rapor',
    reason: '',
  });

  const [newExemption, setNewExemption] = useState<{
    type: TeacherExemption['type'];
    notes: string;
    appliesToDays: number[];
  }>({
    type: 'Süt İzni',
    notes: '',
    appliesToDays: [],
  });

  const availableBlocks = Array.from(new Set(areas.map((a) => a.block).filter(Boolean)));

  const handleSave = () => {
    onSaveTeacher(formData);
    onClose();
  };

  const handleAddLeave = () => {
    if (!newLeave.reason) return alert('Lütfen izin/rapor gerekçesini yazınız.');
    const updatedLeaves = [...formData.leaves, { id: generateId(), ...newLeave }];
    setFormData({ ...formData, leaves: updatedLeaves });
    setNewLeave({
      startDate: toLocalDateISO(new Date()),
      endDate: toLocalDateISO(new Date()),
      type: 'Rapor',
      reason: '',
    });
  };

  const handleRemoveLeave = (leaveId: string) => {
    const updatedLeaves = formData.leaves.filter((l) => l.id !== leaveId);
    setFormData({ ...formData, leaves: updatedLeaves });
  };

  const handleAddExemption = () => {
    const updatedEx = [
      ...formData.exemptions,
      {
        id: generateId(),
        type: newExemption.type,
        active: true,
        notes: newExemption.notes,
        // Boş dizi = tüm hafta muafiyeti
        appliesToDays: newExemption.appliesToDays.length > 0 ? [...newExemption.appliesToDays].sort() : undefined,
      },
    ];
    setFormData({ ...formData, exemptions: updatedEx });
    setNewExemption({ type: 'Süt İzni', notes: '', appliesToDays: [] });
  };

  const handleToggleExemption = (exId: string) => {
    const updatedEx = formData.exemptions.map((ex) =>
      ex.id === exId ? { ...ex, active: !ex.active } : ex
    );
    setFormData({ ...formData, exemptions: updatedEx });
  };

  const handleRemoveExemption = (exId: string) => {
    const updatedEx = formData.exemptions.filter((ex) => ex.id !== exId);
    setFormData({ ...formData, exemptions: updatedEx });
  };

  const dayNames = [
    { idx: 1, label: 'Pazartesi' },
    { idx: 2, label: 'Salı' },
    { idx: 3, label: 'Çarşamba' },
    { idx: 4, label: 'Perşembe' },
    { idx: 5, label: 'Cuma' },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${teacher.name} — Detaylı Öğretmen Profili`}
      description={`${teacher.branch} • ${teacher.role}`}
      maxWidth="2xl"
    >
      {/* Sub-tabs */}
      <div className="flex border-b border-slate-200 mb-6 gap-2">
        <button
          onClick={() => setActiveSubTab('profile')}
          className={`pb-3 px-3 text-xs font-bold transition-colors border-b-2 ${
            activeSubTab === 'profile'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          Genel Bilgiler
        </button>
        <button
          onClick={() => setActiveSubTab('availability')}
          className={`pb-3 px-3 text-xs font-bold transition-colors border-b-2 ${
            activeSubTab === 'availability'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          Haftalık Müsaitlik Matrisi
        </button>
        <button
          onClick={() => setActiveSubTab('leaves')}
          className={`pb-3 px-3 text-xs font-bold transition-colors border-b-2 ${
            activeSubTab === 'leaves'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          İzin & Raporlar ({formData.leaves.length})
        </button>
        <button
          onClick={() => setActiveSubTab('exemptions')}
          className={`pb-3 px-3 text-xs font-bold transition-colors border-b-2 ${
            activeSubTab === 'exemptions'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-900'
          }`}
        >
          Muafiyet & Özel Durumlar ({formData.exemptions.length})
        </button>
      </div>

      {/* Profile Tab */}
      {activeSubTab === 'profile' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Ad Soyad</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Branş</label>
              <input
                type="text"
                value={formData.branch}
                onChange={(e) => setFormData({ ...formData, branch: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Sınıf / Şube</label>
              <input
                type="text"
                placeholder="Örn: 9/A, 10/B, Anasınıfı-A"
                value={formData.sinifSube || ''}
                onChange={(e) => setFormData({ ...formData, sinifSube: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none font-medium"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                E-Posta Adresi <span className="text-indigo-600 font-normal">(Nöbet Bildirimi İçin)</span>
              </label>
              <input
                type="email"
                placeholder="ornek@meb.k12.tr"
                value={formData.email || ''}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none font-medium"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Telefon Numarası</label>
              <input
                type="tel"
                placeholder="05XX XXX XX XX"
                value={formData.phone || ''}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
              TC Kimlik No <span className="text-indigo-600 font-normal">(KBS Puantajı İçin)</span>
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={11}
              placeholder="11 haneli kimlik numarası"
              value={formData.nationalId || ''}
              onChange={(e) =>
                setFormData({ ...formData, nationalId: e.target.value.replace(/\D/g, '').slice(0, 11) })
              }
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none font-medium tracking-wide"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Rol / Görev</label>
              <select
                value={formData.role}
                onChange={(e) =>
                  setFormData({ ...formData, role: e.target.value as 'Öğretmen' | 'Müdür Yardımcısı' })
                }
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none bg-white font-medium"
              >
                <option value="Öğretmen">Öğretmen</option>
                <option value="Müdür Yardımcısı">Müdür Yardımcısı</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Sabit Blok Ataması</label>
              <select
                value={formData.fixedBlock || ''}
                onChange={(e) => setFormData({ ...formData, fixedBlock: e.target.value })}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none bg-white"
              >
                <option value="">Tüm Bloklar / Serbest</option>
                {availableBlocks.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-xl border border-amber-200 bg-amber-50/60 cursor-pointer">
            <input
              type="checkbox"
              checked={!!formData.doubleDutyExempt}
              onChange={(e) => setFormData({ ...formData, doubleDutyExempt: e.target.checked })}
              className="w-4 h-4 text-amber-600 rounded mt-0.5"
            />
            <div>
              <p className="text-xs font-bold text-amber-950">🔁 Çift Nöbetten Muaf</p>
              <p className="text-[11px] text-amber-900/80 mt-0.5">
                İşaretlenirse bu öğretmene aynı hafta ikinci (çift) nöbet yazılmaz.
              </p>
            </div>
          </label>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Haftalık Nöbet Limiti</label>
              <input
                type="number"
                min="0"
                max="5"
                value={formData.weeklyLimit}
                onChange={(e) => setFormData({ ...formData, weeklyLimit: parseInt(e.target.value) || 1 })}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Rotasyon Sırası</label>
              <input
                type="number"
                min="0"
                value={formData.rotationOrder ?? ''}
                placeholder="Otomatik"
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    rotationOrder: e.target.value === '' ? undefined : parseInt(e.target.value) || 0,
                  })
                }
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none font-bold"
              />
              <p className="text-[10px] text-slate-400 mt-1">Küçük sıra önce gelir. Boş = geçmiş nöbetlere göre otomatik.</p>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Durum</label>
              <div className="flex items-center gap-3 pt-2">
                <label className="flex items-center gap-2 cursor-pointer text-sm font-semibold">
                  <input
                    type="checkbox"
                    checked={formData.active}
                    onChange={(e) => setFormData({ ...formData, active: e.target.checked })}
                    className="w-4 h-4 text-indigo-600 rounded"
                  />
                  <span>Aktif Görevde</span>
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Availability Matrix Tab */}
      {activeSubTab === 'availability' && (
        <div className="space-y-4">
          <p className="text-xs text-slate-500">
            Öğretmenin ders programı ve kısıtlarına göre haftalık nöbet tutma durumunu gün bazında belirleyin.
          </p>

          <div className="space-y-2">
            {dayNames.map((d) => {
              const currentStatus: DayAvailability = formData.availability?.[d.idx] || 'available';
              return (
                <div
                  key={d.idx}
                  className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-slate-50/50"
                >
                  <span className="text-sm font-bold text-slate-900">{d.label}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({
                          ...formData,
                          availability: { ...formData.availability, [d.idx]: 'available' },
                        })
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        currentStatus === 'available'
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Müsait
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({
                          ...formData,
                          availability: { ...formData.availability, [d.idx]: 'restricted' },
                        })
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        currentStatus === 'restricted'
                          ? 'bg-amber-500 text-white shadow-sm'
                          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Kısıtlı
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({
                          ...formData,
                          availability: { ...formData.availability, [d.idx]: 'unavailable' },
                        })
                      }
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        currentStatus === 'unavailable'
                          ? 'bg-rose-600 text-white shadow-sm'
                          : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      Uygun Değil
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Leaves Tab */}
      {activeSubTab === 'leaves' && (
        <div className="space-y-4">
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">Yeni İzin / Rapor Ekle</h4>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-500">Tür</label>
                <select
                  value={newLeave.type}
                  onChange={(e) => setNewLeave({ ...newLeave, type: e.target.value as any })}
                  className="w-full text-xs p-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Rapor">Sağlık Raporu</option>
                  <option value="İzin">Mazeret İzni</option>
                  <option value="Görevlendirme">Dış Görevlendirme</option>
                  <option value="Özel">Özel İzin</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500">Başlangıç</label>
                <input
                  type="date"
                  value={newLeave.startDate}
                  onChange={(e) => setNewLeave({ ...newLeave, startDate: e.target.value })}
                  className="w-full text-xs p-2 border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500">Bitiş</label>
                <input
                  type="date"
                  value={newLeave.endDate}
                  onChange={(e) => setNewLeave({ ...newLeave, endDate: e.target.value })}
                  className="w-full text-xs p-2 border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-500">Açıklama / Gerekçe</label>
              <input
                type="text"
                placeholder="Örn: Grip raporu, 3 günlük idari izin..."
                value={newLeave.reason}
                onChange={(e) => setNewLeave({ ...newLeave, reason: e.target.value })}
                className="w-full text-xs p-2 border border-slate-300 rounded-lg bg-white mt-0.5"
              />
            </div>
            <div className="text-right pt-1">
              <Button onClick={handleAddLeave} variant="primary" size="sm" icon={<Plus className="w-3.5 h-3.5" />}>
                İzni Kaydet
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Kayıtlı İzinler</h4>
            {formData.leaves.length === 0 ? (
              <p className="text-xs text-slate-400 py-3 text-center">Aktif veya geçmiş izin kaydı bulunmuyor.</p>
            ) : (
              formData.leaves.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-white"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="danger" size="sm">
                        {l.type}
                      </Badge>
                      <span className="text-xs font-bold text-slate-900">
                        {formatDateTR(l.startDate)} — {formatDateTR(l.endDate)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{l.reason}</p>
                  </div>
                  <button
                    onClick={() => handleRemoveLeave(l.id)}
                    className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Exemptions Tab */}
      {activeSubTab === 'exemptions' && (
        <div className="space-y-4">
          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600">Muafiyet Tanımla</h4>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold text-slate-500">Muafiyet Türü</label>
                <select
                  value={newExemption.type}
                  onChange={(e) => setNewExemption({ ...newExemption, type: e.target.value as any })}
                  className="w-full text-xs p-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Süt İzni">Süt İzni (1 Yaşından küçük)</option>
                  <option value="Sağlık / Engelli">Sağlık / Engelli Raporu</option>
                  <option value="Hamilelik / Analık İzni">Hamilelik / Analık İzni</option>
                  <option value="Rehberlik / PDR">Rehberlik / PDR</option>
                  <option value="İdari Görev">İdari Görev</option>
                  <option value="Kıdem (20+ Yıl)">Kıdem (20+ Yıl Hizmet)</option>
                  <option value="Yüksek Lisans / Doktora">Yüksek Lisans / Doktora</option>
                  <option value="Okul İçi Uygulama">Okul İçi Uygulama (İsteğe Bağlı)</option>
                  <option value="Diğer">Diğer</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] font-bold text-slate-500">Notlar</label>
                <input
                  type="text"
                  placeholder="Yönetmelik maddesi vb."
                  value={newExemption.notes}
                  onChange={(e) => setNewExemption({ ...newExemption, notes: e.target.value })}
                  className="w-full text-xs p-2 border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>
            <div>
              <label className="text-[11px] font-bold text-slate-500 block mb-1">
                Gün Kısıtı (boş bırakılırsa tüm hafta muaftır)
              </label>
              <div className="flex items-center gap-1.5 flex-wrap">
                {[
                  { v: 1, l: 'Pzt' },
                  { v: 2, l: 'Sal' },
                  { v: 3, l: 'Çar' },
                  { v: 4, l: 'Per' },
                  { v: 5, l: 'Cum' },
                ].map((d) => {
                  const on = newExemption.appliesToDays.includes(d.v);
                  return (
                    <button
                      key={d.v}
                      type="button"
                      onClick={() =>
                        setNewExemption({
                          ...newExemption,
                          appliesToDays: on
                            ? newExemption.appliesToDays.filter((x) => x !== d.v)
                            : [...newExemption.appliesToDays, d.v],
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                        on
                          ? 'bg-amber-100 border-amber-300 text-amber-800'
                          : 'bg-white border-slate-300 text-slate-500 hover:bg-slate-50'
                      }`}
                    >
                      {d.l}
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] text-slate-400 mt-1">
                Örn. süt izninde yalnızca “Cum” seçilirse öğretmen sadece Cuma günleri nöbetten muaf olur.
              </p>
            </div>
            <div className="text-right pt-1">
              <Button onClick={handleAddExemption} variant="primary" size="sm" icon={<Plus className="w-3.5 h-3.5" />}>
                Muafiyet Ekle
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">Kayıtlı Muafiyetler</h4>
            {formData.exemptions.length === 0 ? (
              <p className="text-xs text-slate-400 py-3 text-center">Tanımlanmış özel muafiyet bulunmuyor.</p>
            ) : (
              formData.exemptions.map((ex) => (
                <div
                  key={ex.id}
                  className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-white"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant={ex.active ? 'warning' : 'neutral'} size="sm">
                        {ex.type}
                      </Badge>
                      <span className="text-xs font-bold text-slate-900">
                        {ex.active ? 'Aktif Muafiyet' : 'Pasif'}
                      </span>
                    </div>
                    {ex.notes && <p className="text-xs text-slate-500 mt-1">{ex.notes}</p>}
                    <p className="text-[11px] text-slate-400 mt-1">
                      {ex.appliesToDays && ex.appliesToDays.length > 0
                        ? `Gün kısıtı: ${ex.appliesToDays
                            .map((d) => ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'][d])
                            .join(', ')}`
                        : 'Kapsam: Tüm hafta'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleToggleExemption(ex.id)}
                      className="text-xs font-bold px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded-lg text-slate-700"
                    >
                      {ex.active ? 'Devre Dışı Bırak' : 'Etkinleştir'}
                    </button>
                    <button
                      onClick={() => handleRemoveExemption(ex.id)}
                      className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      <div className="flex items-center justify-end gap-3 mt-8 pt-4 border-t border-slate-100">
        <Button variant="outline" onClick={onClose}>
          Vazgeç
        </Button>
        <Button variant="primary" onClick={handleSave}>
          Değişiklikleri Kaydet
        </Button>
      </div>
    </Modal>
  );
};

/**
 * Hook'suz sarmalayıcı: erken `return` hook sırasını bozmaz ve iç bileşen
 * her öğretmen için yeniden kurulur (bayat form verisi imkânsız).
 */
export const TeacherDetailModal: React.FC<TeacherDetailModalProps> = ({
  isOpen,
  onClose,
  teacher,
  areas,
  onSaveTeacher,
}) => {
  if (!isOpen || !teacher) return null;
  return (
    <TeacherDetailModalInner
      key={teacher.id}
      isOpen={isOpen}
      onClose={onClose}
      teacher={teacher}
      areas={areas}
      onSaveTeacher={onSaveTeacher}
    />
  );
};
