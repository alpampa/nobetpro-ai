import React, { useState, useMemo } from 'react';
import { Clock, Plus, Trash2, Edit2, Save, X, RefreshCw, CheckCircle, Bell, Shield, MessageSquare, LogOut } from 'lucide-react';
import { SchoolTimetable, BellTime } from '../../types';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import {
  DEFAULT_PRIMARY_MORNING_PERIODS,
  DEFAULT_PRIMARY_AFTERNOON_PERIODS,
  DEFAULT_PRESCHOOL_MORNING_PERIODS,
  DEFAULT_PRESCHOOL_AFTERNOON_PERIODS,
} from '../../services/storageService';
import { subtractMinutesFromTime, addMinutesToTime } from '../../lib/notificationText';

interface TimetableEditorCardProps {
  timetable?: SchoolTimetable;
  onUpdate: (timetable: SchoolTimetable) => void;
}

type TimetableGroup = 'primary_morning' | 'primary_afternoon' | 'preschool_morning' | 'preschool_afternoon';

interface GroupMeta {
  id: TimetableGroup;
  title: string;
  shortTitle: string;
  badge: string;
  key: keyof SchoolTimetable;
  defaults: BellTime[];
}

const GROUPS: GroupMeta[] = [
  {
    id: 'primary_morning',
    title: 'İlkokul / Ortaokul — Sabah Grubu (veya Normal Öğretim)',
    shortTitle: '🏫 İlkokul (Sabah)',
    badge: '09:00 - 14:40',
    key: 'periods',
    defaults: DEFAULT_PRIMARY_MORNING_PERIODS,
  },
  {
    id: 'primary_afternoon',
    title: 'İlkokul / Ortaokul — Öğle Grubu',
    shortTitle: '🏫 İlkokul (Öğle)',
    badge: '13:10 - 18:25',
    key: 'primaryAfternoonPeriods',
    defaults: DEFAULT_PRIMARY_AFTERNOON_PERIODS,
  },
  {
    id: 'preschool_morning',
    title: 'Anasınıfı / Okul Öncesi — Sabah Grubu',
    shortTitle: '👶 Anasınıfı (Sabah)',
    badge: '08:00 - 13:00',
    key: 'preschoolPeriods',
    defaults: DEFAULT_PRESCHOOL_MORNING_PERIODS,
  },
  {
    id: 'preschool_afternoon',
    title: 'Anasınıfı / Okul Öncesi — Öğle Grubu',
    shortTitle: '👶 Anasınıfı (Öğle)',
    badge: '13:10 - 18:10',
    key: 'preschoolAfternoonPeriods',
    defaults: DEFAULT_PRESCHOOL_AFTERNOON_PERIODS,
  },
];

export const TimetableEditorCard: React.FC<TimetableEditorCardProps> = ({ timetable, onUpdate }) => {
  const [activeTab, setActiveTab] = useState<TimetableGroup>('primary_morning');

  const currentGroupMeta = useMemo(() => {
    return GROUPS.find((g) => g.id === activeTab) || GROUPS[0];
  }, [activeTab]);

  const currentPeriods: BellTime[] = useMemo(() => {
    if (!timetable) return currentGroupMeta.defaults;
    const list = timetable[currentGroupMeta.key] as BellTime[] | undefined;
    return Array.isArray(list) && list.length > 0 ? list : currentGroupMeta.defaults;
  }, [timetable, currentGroupMeta]);

  // Canlı Nöbet ve Zil İstatistikleri
  const liveShiftStats = useMemo(() => {
    const nonRecess = currentPeriods.filter((p) => !p.isRecess);
    if (nonRecess.length === 0) {
      return {
        lessonStart: '09:00',
        dutyReady: '08:45',
        reminderTime: '08:30',
        lessonEnd: '14:40',
        dutyEnd: '14:55',
      };
    }
    const lessonStart = nonRecess[0].startTime;
    const lessonEnd = nonRecess[nonRecess.length - 1].endTime;
    return {
      lessonStart,
      dutyReady: subtractMinutesFromTime(lessonStart, 15),
      reminderTime: subtractMinutesFromTime(lessonStart, 30),
      lessonEnd,
      dutyEnd: addMinutesToTime(lessonEnd, 15),
    };
  }, [currentPeriods]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<Partial<BellTime>>({});

  const handleSavePeriod = () => {
    if (!editForm.name || !editForm.startTime || !editForm.endTime) return;

    let newPeriods = [...currentPeriods];
    if (editingId === 'new') {
      newPeriods.push({
        id: Math.random().toString(36).substr(2, 9),
        name: editForm.name,
        startTime: editForm.startTime,
        endTime: editForm.endTime,
        isRecess: !!editForm.isRecess,
      });
    } else {
      newPeriods = newPeriods.map((p) =>
        p.id === editingId ? ({ ...p, ...editForm } as BellTime) : p
      );
    }

    newPeriods.sort((a, b) => a.startTime.localeCompare(b.startTime));

    const updatedTimetable: SchoolTimetable = {
      ...(timetable || {
        periods: DEFAULT_PRIMARY_MORNING_PERIODS,
        primaryAfternoonPeriods: DEFAULT_PRIMARY_AFTERNOON_PERIODS,
        preschoolPeriods: DEFAULT_PRESCHOOL_MORNING_PERIODS,
        preschoolAfternoonPeriods: DEFAULT_PRESCHOOL_AFTERNOON_PERIODS,
      }),
      [currentGroupMeta.key]: newPeriods,
    };

    onUpdate(updatedTimetable);
    setEditingId(null);
  };

  const deletePeriod = (id: string) => {
    if (!confirm('Bu ders/teneffüs saatini silmek istediğinize emin misiniz?')) return;
    const newPeriods = currentPeriods.filter((p) => p.id !== id);

    const updatedTimetable: SchoolTimetable = {
      ...(timetable || {
        periods: DEFAULT_PRIMARY_MORNING_PERIODS,
        primaryAfternoonPeriods: DEFAULT_PRIMARY_AFTERNOON_PERIODS,
        preschoolPeriods: DEFAULT_PRESCHOOL_MORNING_PERIODS,
        preschoolAfternoonPeriods: DEFAULT_PRESCHOOL_AFTERNOON_PERIODS,
      }),
      [currentGroupMeta.key]: newPeriods,
    };

    onUpdate(updatedTimetable);
  };

  const handleResetToDefaults = () => {
    if (
      !confirm(
        `"${currentGroupMeta.title}" için MEB standart ders saatleri yüklenecektir. Onaylıyor musunuz?`
      )
    )
      return;

    const updatedTimetable: SchoolTimetable = {
      ...(timetable || {
        periods: DEFAULT_PRIMARY_MORNING_PERIODS,
        primaryAfternoonPeriods: DEFAULT_PRIMARY_AFTERNOON_PERIODS,
        preschoolPeriods: DEFAULT_PRESCHOOL_MORNING_PERIODS,
        preschoolAfternoonPeriods: DEFAULT_PRESCHOOL_AFTERNOON_PERIODS,
      }),
      [currentGroupMeta.key]: currentGroupMeta.defaults,
    };

    onUpdate(updatedTimetable);
  };

  return (
    <Card className="border-indigo-100 shadow-sm">
      <CardHeader className="bg-indigo-50/50 pb-4 border-b border-indigo-100/50 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center text-indigo-600">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <CardTitle className="text-lg text-indigo-950">Zaman Çizelgesi & Ders Saatleri</CardTitle>
            <p className="text-xs text-indigo-700/80 mt-0.5">
              İlkokul ve Anasınıfı sabah ve öğle grupları için ayrı ders/etkinlik saatlerini belirleyin.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            onClick={handleResetToDefaults}
            size="sm"
            variant="ghost"
            className="text-slate-600 hover:text-indigo-700 hover:bg-indigo-100/50 text-xs"
            title="Bu kademe için standart MEB saatlerini yükle"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1" />
            Varsayılan Şablon
          </Button>
          <Button
            onClick={() => {
              setEditingId('new');
              setEditForm({ name: '', startTime: '09:00', endTime: '09:40', isRecess: false });
            }}
            size="sm"
            variant="outline"
            className="border-indigo-200 text-indigo-700 hover:bg-indigo-50 text-xs font-bold"
          >
            <Plus className="w-3.5 h-3.5 mr-1.5" />
            Yeni Saat Ekle
          </Button>
        </div>
      </CardHeader>

      {/* 4 AYRI GRUP SEÇİCİ SEKMELERİ */}
      <div className="grid grid-cols-2 md:grid-cols-4 border-b border-slate-200 bg-slate-50/60 p-1.5 gap-1.5">
        {GROUPS.map((group) => {
          const isActive = activeTab === group.id;
          return (
            <button
              key={group.id}
              onClick={() => setActiveTab(group.id)}
              className={`px-3 py-2 rounded-xl text-xs font-bold transition-all text-left flex flex-col justify-between ${
                isActive
                  ? 'bg-white text-indigo-700 shadow-sm border border-indigo-200 ring-2 ring-indigo-500/20'
                  : 'text-slate-600 hover:bg-white/80 hover:text-slate-900 border border-transparent'
              }`}
            >
              <span>{group.shortTitle}</span>
              <span
                className={`text-[10px] font-semibold mt-0.5 ${
                  isActive ? 'text-indigo-500' : 'text-slate-400'
                }`}
              >
                {group.badge}
              </span>
            </button>
          );
        })}
      </div>

      {/* CANLI HESAPLANAN DERS & NÖBET SAATLERİ KONTROL KARTI */}
      <div className="p-4 bg-gradient-to-r from-indigo-50/70 via-white to-indigo-50/50 border-b border-indigo-100">
        <div className="flex items-center gap-2 mb-2">
          <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
          <h4 className="text-xs font-bold text-slate-800">
            {currentGroupMeta.title} — Aktif Nöbet Zaman Parametreleri:
          </h4>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-xs">
          <div className="bg-white p-2 rounded-xl border border-indigo-100 shadow-xs">
            <span className="text-[10px] font-bold text-slate-400 block uppercase">1. Ders Başlangıcı</span>
            <span className="text-sm font-black text-indigo-900 flex items-center justify-center gap-1 mt-0.5">
              <Bell className="w-3.5 h-3.5 text-indigo-600" />
              {liveShiftStats.lessonStart}
            </span>
          </div>

          <div className="bg-amber-50/80 p-2 rounded-xl border border-amber-200 shadow-xs">
            <span className="text-[10px] font-bold text-amber-700 block uppercase">Nöbet Hazır Olma (-15 dk)</span>
            <span className="text-sm font-black text-amber-900 flex items-center justify-center gap-1 mt-0.5">
              <Shield className="w-3.5 h-3.5 text-amber-600" />
              {liveShiftStats.dutyReady}
            </span>
          </div>

          <div className="bg-emerald-50/80 p-2 rounded-xl border border-emerald-200 shadow-xs">
            <span className="text-[10px] font-bold text-emerald-700 block uppercase">WhatsApp Hatırlatma (-30 dk)</span>
            <span className="text-sm font-black text-emerald-900 flex items-center justify-center gap-1 mt-0.5">
              <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
              {liveShiftStats.reminderTime}
            </span>
          </div>

          <div className="bg-white p-2 rounded-xl border border-indigo-100 shadow-xs">
            <span className="text-[10px] font-bold text-slate-400 block uppercase">Son Ders Bitişi</span>
            <span className="text-sm font-black text-slate-800 block mt-0.5">
              {liveShiftStats.lessonEnd}
            </span>
          </div>

          <div className="bg-blue-50/80 p-2 rounded-xl border border-blue-200 shadow-xs col-span-2 sm:col-span-1">
            <span className="text-[10px] font-bold text-blue-700 block uppercase">Çıkış & İmza (+15 dk)</span>
            <span className="text-sm font-black text-blue-900 flex items-center justify-center gap-1 mt-0.5">
              <LogOut className="w-3.5 h-3.5 text-blue-600" />
              {liveShiftStats.dutyEnd}
            </span>
          </div>
        </div>
      </div>

      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-500 font-medium border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Tür</th>
                <th className="px-4 py-3">İsim</th>
                <th className="px-4 py-3">Başlangıç</th>
                <th className="px-4 py-3">Bitiş</th>
                <th className="px-4 py-3 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {currentPeriods.map((period) => (
                <tr key={period.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="px-4 py-3">
                    {period.isRecess ? (
                      <span className="px-2 py-1 rounded-md bg-amber-100 text-amber-700 text-xs font-bold">
                        Teneffüs / Ara
                      </span>
                    ) : (
                      <span className="px-2 py-1 rounded-md bg-emerald-100 text-emerald-700 text-xs font-bold">
                        Ders / Etkinlik
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">{period.name}</td>
                  <td className="px-4 py-3 text-slate-600 font-mono font-semibold">{period.startTime}</td>
                  <td className="px-4 py-3 text-slate-600 font-mono font-semibold">{period.endTime}</td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => {
                        setEditingId(period.id);
                        setEditForm(period);
                      }}
                      className="p-1.5 text-slate-400 hover:text-indigo-600 transition-colors"
                      title="Düzenle"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => deletePeriod(period.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors ml-1"
                      title="Sil"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {currentPeriods.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Henüz saat eklenmemiş. Yukarıdaki <b>"Varsayılan Şablon"</b> veya <b>"Yeni Saat Ekle"</b> butonunu kullanabilirsiniz.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </CardContent>

      {/* Editor Modal */}
      {editingId && (
        <div className="fixed inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <h3 className="font-bold text-slate-800 flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-500" />
                {editingId === 'new' ? 'Yeni Saat Ekle' : 'Saati Düzenle'}
              </h3>
              <button
                onClick={() => setEditingId(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                  Kayıt Türü
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setEditForm((prev) => ({ ...prev, isRecess: false }))}
                    className={`flex-1 py-2 rounded-xl text-sm font-bold transition-colors ${
                      !editForm.isRecess
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                    }`}
                  >
                    Ders / Etkinlik
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditForm((prev) => ({ ...prev, isRecess: true }))}
                    className={`flex-1 py-2 rounded-xl text-sm font-bold transition-colors ${
                      editForm.isRecess
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                    }`}
                  >
                    Teneffüs / Ara
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                  İsim (Örn: 1. Ders veya 1. Etkinlik)
                </label>
                <input
                  type="text"
                  value={editForm.name || ''}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all text-sm"
                  placeholder="1. Ders"
                />
              </div>

              <div className="flex gap-4">
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                    Başlangıç
                  </label>
                  <input
                    type="time"
                    value={editForm.startTime || ''}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, startTime: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-mono"
                  />
                </div>
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">
                    Bitiş
                  </label>
                  <input
                    type="time"
                    value={editForm.endTime || ''}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, endTime: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <Button
                variant="ghost"
                onClick={() => setEditingId(null)}
                className="text-slate-600 hover:bg-slate-200"
              >
                İptal
              </Button>
              <Button
                onClick={handleSavePeriod}
                className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-200"
              >
                <Save className="w-4 h-4 mr-2" />
                Kaydet
              </Button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
};
