import React, { useState } from 'react';
import {
  MapPin,
  Plus,
  Edit2,
  Trash2,
  Layers,
  Sparkles,
  Info,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import { DutyArea } from '../../types';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { generateId } from '../../lib/utils';

interface DutyAreasViewProps {
  areas: DutyArea[];
  onUpdateAreas: (areas: DutyArea[]) => void;
}

export const DutyAreasView: React.FC<DutyAreasViewProps> = ({ areas, onUpdateAreas }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingArea, setEditingArea] = useState<DutyArea | null>(null);

  const [formData, setFormData] = useState<Omit<DutyArea, 'id'>>({
    block: 'İlkokul',
    name: '',
    description: '',
    requiredTeachers: 1,
    difficultyWeight: 3,
    activeDays: [1, 2, 3, 4, 5],
    slotType: 'full_day',
    color: '#3b82f6',
  });

  const handleOpenAdd = () => {
    setEditingArea(null);
    setFormData({
      block: 'İlkokul',
      name: '',
      description: '',
      requiredTeachers: 1,
      difficultyWeight: 3,
      activeDays: [1, 2, 3, 4, 5],
      slotType: 'full_day',
      color: '#3b82f6',
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (area: DutyArea) => {
    setEditingArea(area);
    setFormData({
      block: area.block,
      name: area.name,
      description: area.description || '',
      requiredTeachers: area.requiredTeachers,
      difficultyWeight: area.difficultyWeight,
      activeDays: area.activeDays,
      slotType: area.slotType,
      color: area.color || '#3b82f6',
    });
    setIsModalOpen(true);
  };

  const handleSave = () => {
    if (!formData.name || !formData.block) {
      return alert('Lütfen Alan Adı ve Blok alanlarını doldurunuz.');
    }

    if (editingArea) {
      const updated = areas.map((a) =>
        a.id === editingArea.id ? { ...a, ...formData } : a
      );
      onUpdateAreas(updated);
    } else {
      const newArea: DutyArea = {
        id: generateId(),
        ...formData,
      };
      onUpdateAreas([...areas, newArea]);
    }

    setIsModalOpen(false);
  };

  const handleDelete = (id: string, name: string) => {
    if (confirm(`'${name}' alanı nöbet listesinden silinsin mi?`)) {
      onUpdateAreas(areas.filter((a) => a.id !== id));
    }
  };

  const difficultyLabels: Record<number, { label: string; color: string }> = {
    1: { label: '1 - Çok Hafif', color: 'bg-slate-100 text-slate-700' },
    2: { label: '2 - Hafif', color: 'bg-sky-50 text-sky-700' },
    3: { label: '3 - Standart', color: 'bg-blue-50 text-blue-700' },
    4: { label: '4 - Zor (Yemekhane/Kantin)', color: 'bg-amber-50 text-amber-800' },
    5: { label: '5 - Çok Zor (Bahçe/Ana Giriş)', color: 'bg-rose-50 text-rose-800' },
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            <MapPin className="w-7 h-7 text-indigo-600" />
            <span>Nöbet Alanları ve Zorluk Puanları</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Toplam {areas.length} nöbet konumu • Alan zorluk ağırlıkları adalet algoritmasına doğrudan etki eder.
          </p>
        </div>

        <Button onClick={handleOpenAdd} variant="primary" size="sm" icon={<Plus className="w-4 h-4" />}>
          Yeni Nöbet Alanı Tanımla
        </Button>
      </div>

      {/* Info Notice about Weights */}
      <div className="p-4 bg-indigo-50/60 rounded-2xl border border-indigo-100/80 flex items-start gap-3">
        <Sparkles className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
        <div className="text-xs text-indigo-950 leading-relaxed">
          <span className="font-bold">Ağırlıklı Adalet İlkesi: </span>
          Her nöbet alanı eşit zorlukta değildir. Örneğin, <b>Bahçe ve Ana Giriş (Zorluk: 5)</b> nöbeti tutan bir öğretmen ile <b>Kat (Zorluk: 2)</b> nöbeti tutan öğretmenin yükü sistem tarafından farklı hesaplanır ve dönem boyunca zor alanların sürekli aynı kişilere verilmesi engellenir.
        </div>
      </div>

      {/* Areas Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {areas.map((area) => (
          <Card key={area.id} hoverable className="p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-start justify-between gap-2 mb-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className="w-4 h-10 rounded-full shrink-0"
                    style={{ backgroundColor: area.color || '#6366f1' }}
                  />
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                      {area.block}
                    </span>
                    <h3 className="text-sm font-extrabold text-slate-900">{area.name}</h3>
                  </div>
                </div>
                <Badge
                  variant={area.difficultyWeight >= 4 ? 'warning' : 'neutral'}
                  size="sm"
                >
                  Ağırlık: {area.difficultyWeight} / 5
                </Badge>
              </div>

              {area.description && (
                <p className="text-xs text-slate-500 mb-3 line-clamp-2 leading-relaxed">
                  {area.description}
                </p>
              )}

              <div className="space-y-1.5 py-2 border-t border-slate-100 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span className="text-slate-400">Zaman Modeli:</span>
                  <span className="font-semibold text-slate-800">
                    {area.slotType === 'full_day' ? 'Tam Gün Nöbet' : 'Parçalı Saatler'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Günlük İhtiyaç:</span>
                  <span className="font-bold text-slate-900">{area.requiredTeachers} Öğretmen</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Aktif Günler:</span>
                  <span className="font-semibold text-indigo-600">Hafta İçi (5 Gün)</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 mt-3">
              <Button
                onClick={() => handleOpenEdit(area)}
                variant="outline"
                size="sm"
                icon={<Edit2 className="w-3.5 h-3.5" />}
              >
                Düzenle
              </Button>
              <button
                onClick={() => handleDelete(area.id, area.name)}
                className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors"
                title="Sil"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </Card>
        ))}
      </div>

      {/* Add / Edit Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingArea ? 'Nöbet Alanını Düzenle' : 'Yeni Nöbet Alanı Tanımla'}
        description="Alan bilgileri ve zorluk puanını belirleyin."
        maxWidth="lg"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Blok / Bölüm</label>
              <input
                type="text"
                placeholder="Örn: İlkokul, A Blok, Anaokulu"
                value={formData.block}
                onChange={(e) => setFormData({ ...formData, block: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Alan Rengi</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={formData.color || '#3b82f6'}
                  onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                  className="w-10 h-10 p-1 border border-slate-300 rounded-xl cursor-pointer"
                />
                <span className="text-xs text-slate-500 font-mono">{formData.color}</span>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Alan / Görev Yeri Adı</label>
            <input
              type="text"
              placeholder="Örn: Bahçe ve Ana Giriş Kapısı"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl outline-none font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
              Zorluk Seviyesi (1: Çok Hafif — 5: Çok Zor)
            </label>
            <div className="flex items-center gap-2 pt-1">
              {[1, 2, 3, 4, 5].map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setFormData({ ...formData, difficultyWeight: level })}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all ${
                    formData.difficultyWeight === level
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {level} {level === 5 ? '🔥' : level === 1 ? '☕' : ''}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 mt-1.5">
              Seçili Seviye: <b>{difficultyLabels[formData.difficultyWeight]?.label}</b>
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-slate-500 mb-1">Açıklama & Yönergeler</label>
            <textarea
              rows={2}
              placeholder="Nöbetçinin dikkat etmesi gereken özel noktalar..."
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
            <Button variant="outline" onClick={() => setIsModalOpen(false)}>
              Vazgeç
            </Button>
            <Button variant="primary" onClick={handleSave}>
              Kaydet
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};
