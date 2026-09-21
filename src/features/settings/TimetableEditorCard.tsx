import React, { useState } from 'react';
import { Clock, Plus, Trash2, Edit2, Save, X } from 'lucide-react';
import { SchoolTimetable, BellTime } from '../../types';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';

interface TimetableEditorCardProps {
  timetable?: SchoolTimetable;
  onUpdate: (timetable: SchoolTimetable) => void;
}

export const TimetableEditorCard: React.FC<TimetableEditorCardProps> = ({ timetable, onUpdate }) => {
  const [activeTab, setActiveTab] = useState<'primary' | 'preschool'>('primary');
  
  const currentPeriods = activeTab === 'primary' 
    ? (timetable?.periods || []) 
    : (timetable?.preschoolPeriods || []);
    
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
        isRecess: !!editForm.isRecess
      });
    } else {
      newPeriods = newPeriods.map(p => p.id === editingId ? { ...p, ...editForm } as BellTime : p);
    }
    
    newPeriods.sort((a, b) => a.startTime.localeCompare(b.startTime));
    
    const updatedTimetable = {
      ...(timetable || { periods: [] }),
      [activeTab === 'primary' ? 'periods' : 'preschoolPeriods']: newPeriods
    };
    
    onUpdate(updatedTimetable);
    setEditingId(null);
  };

  const deletePeriod = (id: string) => {
    if (!confirm('Bu saati silmek istediğinize emin misiniz?')) return;
    const newPeriods = currentPeriods.filter(p => p.id !== id);
    
    const updatedTimetable = {
      ...(timetable || { periods: [] }),
      [activeTab === 'primary' ? 'periods' : 'preschoolPeriods']: newPeriods
    };
    
    onUpdate(updatedTimetable);
  };

  return (
    <Card className="border-indigo-100 shadow-sm">
      <CardHeader className="bg-indigo-50/50 pb-4 border-b border-indigo-100/50 flex flex-row items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center text-indigo-600">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <CardTitle className="text-lg text-indigo-950">Zaman Çizelgesi (Ders Saatleri)</CardTitle>
            <p className="text-sm text-indigo-600/80 mt-1">Okulun zil saatlerini buradan düzenleyebilirsiniz.</p>
          </div>
        </div>
        <Button onClick={() => {
          setEditingId('new');
          setEditForm({ name: '', startTime: '09:00', endTime: '09:40', isRecess: false });
        }} size="sm" variant="outline" className="border-indigo-200 text-indigo-700">
          <Plus className="w-4 h-4 mr-2" />
          Yeni Ekle
        </Button>
      </CardHeader>

      <div className="flex border-b border-slate-200 px-4 pt-3 bg-white">
        <button 
          onClick={() => setActiveTab('primary')}
          className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors \${activeTab === 'primary' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
        >
          İlkokul / Ortaokul
        </button>
        <button 
          onClick={() => setActiveTab('preschool')}
          className={`px-4 py-2 text-sm font-semibold border-b-2 transition-colors \${activeTab === 'preschool' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700'}`}
        >
          Anasınıfı / Okul Öncesi
        </button>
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
              {currentPeriods.map(period => (
                <tr key={period.id} className="hover:bg-slate-50/50 transition-colors">
                  <td className="px-4 py-3">
                    {period.isRecess ? (
                      <span className="px-2 py-1 rounded-md bg-amber-100 text-amber-700 text-xs font-bold">Teneffüs</span>
                    ) : (
                      <span className="px-2 py-1 rounded-md bg-emerald-100 text-emerald-700 text-xs font-bold">Ders</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-medium text-slate-900">{period.name}</td>
                  <td className="px-4 py-3 text-slate-600">{period.startTime}</td>
                  <td className="px-4 py-3 text-slate-600">{period.endTime}</td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => { setEditingId(period.id); setEditForm(period); }} className="p-1.5 text-slate-400 hover:text-indigo-600 transition-colors">
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button onClick={() => deletePeriod(period.id)} className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors ml-1">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
              {currentPeriods.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                    Henüz {activeTab === 'primary' ? 'ilkokul' : 'anasınıfı'} için saat eklenmemiş.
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
              <button onClick={() => setEditingId(null)} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200 transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Kayıt Türü</label>
                <div className="flex gap-2">
                  <button onClick={() => setEditForm(prev => ({ ...prev, isRecess: false }))} className={`flex-1 py-2 rounded-xl text-sm font-bold transition-colors \${!editForm.isRecess ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
                    Ders Saati
                  </button>
                  <button onClick={() => setEditForm(prev => ({ ...prev, isRecess: true }))} className={`flex-1 py-2 rounded-xl text-sm font-bold transition-colors \${editForm.isRecess ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
                    Teneffüs / Ara
                  </button>
                </div>
              </div>
              
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">İsim (Örn: 1. Ders)</label>
                <input type="text" value={editForm.name || ''} onChange={(e) => setEditForm(prev => ({ ...prev, name: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all" />
              </div>

              <div className="flex gap-4">
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Başlangıç</label>
                  <input type="time" value={editForm.startTime || ''} onChange={(e) => setEditForm(prev => ({ ...prev, startTime: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all" />
                </div>
                <div className="flex-1">
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Bitiş</label>
                  <input type="time" value={editForm.endTime || ''} onChange={(e) => setEditForm(prev => ({ ...prev, endTime: e.target.value }))} className="w-full px-3 py-2 rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all" />
                </div>
              </div>
            </div>
            
            <div className="p-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEditingId(null)} className="text-slate-600 hover:bg-slate-200">
                İptal
              </Button>
              <Button onClick={handleSavePeriod} className="bg-indigo-600 hover:bg-indigo-700 text-white shadow-md shadow-indigo-200">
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
