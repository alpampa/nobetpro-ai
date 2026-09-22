import React, { useState, useRef } from 'react';
import {
  Users,
  Search,
  Filter,
  Plus,
  FileSpreadsheet,
  Download,
  Upload,
  MoreHorizontal,
  Edit2,
  Trash2,
  Calendar,
  ShieldAlert,
  CheckCircle2,
  Grid,
  List,
  Mail,
  RotateCcw,
} from 'lucide-react';
import { downloadExcel } from '../../lib/excelExport';
import { Teacher, DutyArea, SchoolProfile } from '../../types';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { TeacherDetailModal } from './TeacherDetailModal';
import { TeacherEmailAnnouncementModal } from './TeacherEmailAnnouncementModal';
import { generateId, generateTeacherEmail, toLocalDateISO, formatDateTR } from '../../lib/utils';
import { DEFAULT_SCHOOL_PROFILE } from '../../lib/constants';

/** Uygunluk matrisi anahtarları (1: Pzt ... 6: Cmt, 0: Paz) → Türkçe gün adı */
const WEEKDAY_LABELS: Record<number, string> = {
  1: 'Pazartesi',
  2: 'Salı',
  3: 'Çarşamba',
  4: 'Perşembe',
  5: 'Cuma',
  6: 'Cumartesi',
  0: 'Pazar',
};

interface TeachersViewProps {
  school?: SchoolProfile;
  teachers: Teacher[];
  areas: DutyArea[];
  onUpdateTeachers: (teachers: Teacher[]) => void;
  onEmailsSent?: (count: number, recipientNames: string[]) => void;
}

export const TeachersView: React.FC<TeachersViewProps> = ({
  school = DEFAULT_SCHOOL_PROFILE,
  teachers,
  areas,
  onUpdateTeachers,
  onEmailsSent,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'Öğretmen' | 'Müdür Yardımcısı'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'passive' | 'exempt' | 'leave'>('active');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [selectedTeacher, setSelectedTeacher] = useState<Teacher | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isAnnouncementModalOpen, setIsAnnouncementModalOpen] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Filtreleme mantığı
  const filteredTeachers = teachers.filter((t) => {
    const matchesSearch =
      t.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.branch.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (t.sinifSube && t.sinifSube.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesRole = roleFilter === 'all' || t.role === roleFilter;

    let matchesStatus = true;
    if (statusFilter === 'active') matchesStatus = t.active;
    if (statusFilter === 'passive') matchesStatus = !t.active;
    if (statusFilter === 'exempt') matchesStatus = t.exemptions?.some((e) => e.active);
    if (statusFilter === 'leave') matchesStatus = t.leaves?.length > 0;

    return matchesSearch && matchesRole && matchesStatus;
  });

  // Sıralama Mantığı:
  // 1. İdareciler (Müdür Yardımcısı) en üstte yer alır.
  // 2. Diğer öğretmenler Sınıf / Şube sırasına göre (1/A, 1/B, 2/A, 9/A...) sıralanır.
  // 3. Şubesi aynı olanlar veya şubesiz öğretmenler isme göre alfabetik dizilir.
  const sortedTeachers = [...filteredTeachers].sort((a, b) => {
    const aIsVp = a.role === 'Müdür Yardımcısı';
    const bIsVp = b.role === 'Müdür Yardımcısı';
    if (aIsVp && !bIsVp) return -1;
    if (!aIsVp && bIsVp) return 1;

    const aSube = a.sinifSube || '';
    const bSube = b.sinifSube || '';

    if (aSube && !bSube) return -1;
    if (!aSube && bSube) return 1;

    if (aSube && bSube && aSube !== bSube) {
      return aSube.localeCompare(bSube, 'tr', { numeric: true, sensitivity: 'base' });
    }

    return a.name.localeCompare(b.name, 'tr');
  });

  const handleCreateNewTeacher = () => {
    const newT: Teacher = {
      id: generateId(),
      name: 'Yeni Öğretmen',
      email: generateTeacherEmail('Yeni Öğretmen'),
      branch: 'Sınıf Öğretmeni',
      role: 'Öğretmen',
      active: true,
      weeklyLimit: 1,
      availability: {
        1: 'available',
        2: 'available',
        3: 'available',
        4: 'available',
        5: 'available',
        6: 'unavailable',
        0: 'unavailable',
      },
      leaves: [],
      exemptions: [],
      totalPastDuties: 0,
      totalDifficultyScore: 0,
    };
    setSelectedTeacher(newT);
    setIsDetailModalOpen(true);
  };

  const handleSaveTeacher = (updated: Teacher) => {
    const existingIdx = teachers.findIndex((t) => t.id === updated.id);
    if (existingIdx !== -1) {
      const updatedList = [...teachers];
      updatedList[existingIdx] = updated;
      onUpdateTeachers(updatedList);
    } else {
      onUpdateTeachers([updated, ...teachers]);
    }
  };

  const handleDeleteTeacher = (id: string, name: string) => {
    if (confirm(`'${name}' kadrodan silinsin mi?`)) {
      onUpdateTeachers(teachers.filter((t) => t.id !== id));
    }
  };

  // Excel Şablon İndirme
  const downloadExcelTemplate = async () => {
    await downloadExcel(
      [
        {
          name: 'Öğretmenler',
          data: [
            ['Ad Soyad', 'E-posta', 'Branş', 'Sınıf / Şube', 'Rol (Öğretmen / Müdür Yardımcısı)', 'Sabit Blok', 'Haftalık Limit'],
            ['Ahmet Yılmaz', 'ahmet.yilmaz@meb.k12.tr', 'Matematik', '9/A', 'Öğretmen', 'İlkokul', 1],
            ['Ayşe Kaya', 'ayse.kaya@meb.k12.tr', 'İngilizce', '10/B', 'Öğretmen', 'İlkokul', 1],
            ['Funda Fidan', 'funda.fidan@meb.k12.tr', 'Müdür Yardımcısı', 'İdare', 'Müdür Yardımcısı', 'İdare', 2],
          ],
        },
      ],
      'NobetPro_Ogretmen_Sablonu.xlsx'
    );
  };

  // Mevcut Kadroyu Excel'e Aktarma (ekranda uygulanan filtre ve sıralama korunur)
  const handleExportTeacherList = async () => {
    const list = filteredTeachers.length > 0 ? sortedTeachers : teachers;
    const todayIso = toLocalDateISO(new Date());

    const header = [
      'Adı Soyadı',
      'Branşı',
      'Rolü',
      'Sınıf / Şube',
      'Sabit Blok',
      'Haftalık Nöbet Limiti',
      'E-posta',
      'Telefon',
      'TC Kimlik No',
      'Aktif',
      'Toplam Geçmiş Nöbet',
      'Toplam Zorluk Puanı',
      'Muafiyetler',
      'Nöbete Kapalı Günler',
      'Çift Nöbetten Muaf',
    ];

    const rows = list.map((t) => {
      const exemptions =
        (t.exemptions || [])
          .filter((e) => e.active)
          .map((e) => e.type)
          .join(', ') || '-';

      const unavailableDays =
        [1, 2, 3, 4, 5, 6, 0]
          .filter((d) => t.availability?.[d] === 'unavailable')
          .map((d) => WEEKDAY_LABELS[d] ?? String(d))
          .join(', ') || 'Yok';

      return [
        t.name,
        t.branch,
        t.role,
        t.sinifSube || '-',
        t.fixedBlock || '-',
        t.weeklyLimit,
        t.email || '-',
        t.phone || '-',
        t.nationalId || '-',
        t.active ? 'Evet' : 'Hayır',
        t.totalPastDuties,
        t.totalDifficultyScore,
        exemptions,
        unavailableDays,
        t.doubleDutyExempt ? 'Evet' : 'Hayır',
      ];
    });

    await downloadExcel(
      [
        {
          name: 'Öğretmen Listesi',
          data: [
            [`${school.okulAdi} — Öğretmen Kadro Listesi`],
            [`Rapor Tarihi: ${formatDateTR(todayIso)}  •  Listelenen Öğretmen: ${list.length}`],
            [],
            header,
            ...rows,
          ],
          cols: [
            { wch: 26 },
            { wch: 20 },
            { wch: 16 },
            { wch: 14 },
            { wch: 16 },
            { wch: 12 },
            { wch: 30 },
            { wch: 16 },
            { wch: 14 },
            { wch: 8 },
            { wch: 12 },
            { wch: 12 },
            { wch: 34 },
            { wch: 32 },
            { wch: 12 },
          ],
        },
      ],
      `Nobet_Ogretmen_Listesi_${todayIso}.xlsx`
    );
  };

  // Excel'den İçe Aktarma
  const handleExcelUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        // XLSX kütüphanesi yalnızca içe aktarma sırasında yüklenir (lazy load)
        const XLSX = await import('xlsx');
        const wb = XLSX.read(evt.target?.result, { type: 'binary' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows: any[] = XLSX.utils.sheet_to_json(ws);

        const newTeachers: Teacher[] = rows.map((r, idx) => {
          const teacherName = r['Ad Soyad'] || `Öğretmen ${idx + 1}`;
          const teacherEmail =
            r['E-posta'] ||
            r['Eposta'] ||
            r['Email'] ||
            r['E-Posta'] ||
            generateTeacherEmail(teacherName);

          return {
            id: generateId(),
            name: teacherName,
            email: teacherEmail,
            branch: r['Branş'] || 'Genel',
            sinifSube: r['Sınıf / Şube'] || r['Sınıf'] || r['Şube'] || undefined,
            role: r['Rol'] === 'Müdür Yardımcısı' ? 'Müdür Yardımcısı' : 'Öğretmen',
            active: true,
            fixedBlock: r['Sabit Blok'] || undefined,
            weeklyLimit: parseInt(r['Haftalık Limit']) || 1,
            availability: {
              1: 'available',
              2: 'available',
              3: 'available',
              4: 'available',
              5: 'available',
              6: 'unavailable',
              0: 'unavailable',
            },
            leaves: [],
            exemptions: [],
            totalPastDuties: 0,
            totalDifficultyScore: 0,
          };
        });

        if (newTeachers.length > 0) {
          onUpdateTeachers([...newTeachers, ...teachers]);
          alert(`${newTeachers.length} öğretmen başarıyla sisteme aktarıldı.`);
        }
      } catch (err) {
        alert('Excel dosyası okunurken hata oluştu. Lütfen şablon biçimine uygun dosya seçiniz.');
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleResetDutyScores = () => {
    if (
      confirm(
        'TÜM ÖĞRETMENLERİN NÖBET YÜKLERİ SIFIRLANSIN MI?\n\nYeni Eğitim-Öğretim Yılı / Dönem başlangıcı için tüm öğretmenlerin geçmiş nöbet sayıları ve zorluk puanları 0 yapılacaktır.'
      )
    ) {
      const resetList = teachers.map((t) => ({
        ...t,
        totalPastDuties: 0,
        totalDifficultyScore: 0,
      }));
      onUpdateTeachers(resetList);
      alert('Tüm öğretmenlerin geçmiş nöbet sayıları ve zorluk puanları 0 olarak sıfırlandı.');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2.5">
            <Users className="w-7 h-7 text-indigo-600" />
            <span>Öğretmen Kadro Yönetimi</span>
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Toplam {teachers.length} öğretmen • {teachers.filter((t) => t.active).length} aktif nöbetçi
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleExcelUpload}
            accept=".xlsx, .xls"
            className="hidden"
          />
          <Button
            onClick={handleResetDutyScores}
            variant="outline"
            size="sm"
            icon={<RotateCcw className="w-4 h-4 text-rose-600" />}
            title="Yeni dönem veya eğitim yılı için tüm geçmiş nöbet yüklerini sıfırlar"
          >
            Yılı / Dönemi Sıfırla (0 Puan)
          </Button>
          <Button
            onClick={() => setIsAnnouncementModalOpen(true)}
            variant="outline"
            size="sm"
            icon={<Mail className="w-4 h-4 text-indigo-600" />}
          >
            Toplu E-Posta / Duyuru
          </Button>
          <Button
            onClick={downloadExcelTemplate}
            variant="outline"
            size="sm"
            icon={<Download className="w-4 h-4" />}
          >
            Excel Şablonu
          </Button>
          <Button
            onClick={handleExportTeacherList}
            variant="outline"
            size="sm"
            icon={<FileSpreadsheet className="w-4 h-4 text-emerald-600" />}
            title="Ekrandaki filtrelenmiş kadroyu Excel dosyası olarak indirir"
          >
            Listeyi Excel'e Aktar
          </Button>
          <Button
            onClick={() => fileInputRef.current?.click()}
            variant="outline"
            size="sm"
            icon={<Upload className="w-4 h-4" />}
          >
            Excel'den Yükle
          </Button>
          <Button
            onClick={handleCreateNewTeacher}
            variant="primary"
            size="sm"
            icon={<Plus className="w-4 h-4" />}
          >
            Yeni Öğretmen Ekle
          </Button>
        </div>
      </div>

      {/* Filter and Search Controls */}
      <Card className="p-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3 flex-1">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Öğretmen adı veya branş ara..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as any)}
              className="text-xs px-3 py-2 border border-slate-200 rounded-xl bg-white outline-none"
            >
              <option value="all">Tüm Roller</option>
              <option value="Öğretmen">Sadece Öğretmenler</option>
              <option value="Müdür Yardımcısı">Müdür Yardımcıları</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="text-xs px-3 py-2 border border-slate-200 rounded-xl bg-white outline-none"
            >
              <option value="all">Tüm Durumlar</option>
              <option value="active">Sadece Aktifler</option>
              <option value="exempt">Muafiyeti Olanlar</option>
              <option value="leave">İzin / Raporlular</option>
            </select>
          </div>

          <div className="flex items-center gap-1 border border-slate-200 rounded-xl p-1 bg-slate-50 shrink-0">
            <button
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === 'table' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-400'
              }`}
              title="Tablo Görünümü"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              onClick={() => setViewMode('cards')}
              className={`p-1.5 rounded-lg transition-colors ${
                viewMode === 'cards' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-400'
              }`}
              title="Kart Görünümü"
            >
              <Grid className="w-4 h-4" />
            </button>
          </div>
        </div>
      </Card>

      {/* Teachers List */}
      {filteredTeachers.length === 0 ? (
        <EmptyState
          icon={<Users className="w-8 h-8" />}
          title="Öğretmen Bulunamadı"
          description="Arama kriterlerinize uygun öğretmen kaydı bulunamadı veya henüz kadro eklenmedi."
          actionText="Yeni Öğretmen Ekle"
          onAction={handleCreateNewTeacher}
        />
      ) : viewMode === 'table' ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200/80 text-slate-500 uppercase font-bold tracking-wider">
                <tr>
                  <th className="py-3.5 px-4">No</th>
                  <th className="py-3.5 px-4">Öğretmen Adı</th>
                  <th className="py-3.5 px-4">Branş</th>
                  <th className="py-3.5 px-4">Sınıf / Şube</th>
                  <th className="py-3.5 px-4">Rol</th>
                  <th className="py-3.5 px-4 text-center">Sabit Blok</th>
                  <th className="py-3.5 px-4 text-center">Nöbet Sayısı</th>
                  <th className="py-3.5 px-4 text-center">Durum</th>
                  <th className="py-3.5 px-4 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                {sortedTeachers.map((t, idx) => {
                  const hasExemption = t.exemptions?.some((e) => e.active);
                  const hasLeave = t.leaves?.length > 0;
                  const isVp = t.role === 'Müdür Yardımcısı';
                  return (
                    <tr key={t.id} className={`hover:bg-slate-50/70 transition-colors ${isVp ? 'bg-indigo-50/30 font-semibold' : ''}`}>
                      <td className="py-3.5 px-4 text-slate-400 font-bold">{idx + 1}</td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-full bg-indigo-50 border border-indigo-100 text-indigo-700 font-bold text-xs flex items-center justify-center shrink-0">
                            {isVp ? '👔' : t.name.charAt(0)}
                          </div>
                          <div>
                            <span className="font-bold text-slate-900 flex items-center gap-1.5">
                              <span>{t.name}</span>
                              {isVp && <span className="text-[10px] bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded font-bold">İdare</span>}
                            </span>
                            <span className="text-[11px] text-slate-400 font-normal flex items-center gap-1">
                              <Mail className="w-3 h-3 text-slate-400 shrink-0" />
                              <span className="truncate max-w-[170px]">{t.email || '-'}</span>
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">{t.branch}</td>
                      <td className="py-3.5 px-4 font-semibold text-slate-700">
                        {t.sinifSube ? (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold text-[11px] border border-slate-200">
                            {t.sinifSube}
                          </span>
                        ) : (
                          <span className="text-slate-300">-</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <Badge
                          variant={t.role === 'Müdür Yardımcısı' ? 'brand' : 'neutral'}
                          size="sm"
                        >
                          {t.role}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        {t.fixedBlock ? (
                          <Badge variant="neutral" size="sm">
                            {t.fixedBlock}
                          </Badge>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center font-bold text-slate-900">
                        {t.totalPastDuties}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        {hasExemption ? (
                          <Badge variant="warning" size="sm">
                            Muaf
                          </Badge>
                        ) : hasLeave ? (
                          <Badge variant="danger" size="sm">
                            İzinli
                          </Badge>
                        ) : t.active ? (
                          <Badge variant="success" size="sm">
                            Aktif
                          </Badge>
                        ) : (
                          <Badge variant="neutral" size="sm">
                            Pasif
                          </Badge>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => {
                              setSelectedTeacher(t);
                              setIsDetailModalOpen(true);
                            }}
                            className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                            title="Düzenle / Profili Aç"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDeleteTeacher(t.id, t.name)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Sil"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sortedTeachers.map((t) => (
            <Card key={t.id} hoverable className="p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-700 font-extrabold text-sm flex items-center justify-center shrink-0">
                      {t.name.charAt(0)}
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{t.name}</h3>
                      <p className="text-xs text-slate-500">{t.branch}</p>
                      <p className="text-[11px] text-indigo-600 font-medium truncate flex items-center gap-1 mt-0.5">
                        <Mail className="w-3 h-3 text-indigo-400 shrink-0" />
                        <span>{t.email || '-'}</span>
                      </p>
                    </div>
                  </div>
                  <Badge variant={t.role === 'Müdür Yardımcısı' ? 'brand' : 'neutral'} size="sm">
                    {t.role}
                  </Badge>
                </div>

                <div className="space-y-1.5 py-2 border-t border-slate-100 text-xs text-slate-600">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Sınıf / Şube:</span>
                    <span className="font-semibold text-slate-800">{t.sinifSube || '-'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Sabit Konum:</span>
                    <span className="font-semibold text-slate-800">{t.fixedBlock || 'Tüm Alanlar'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Toplam Nöbet:</span>
                    <span className="font-bold text-slate-900">{t.totalPastDuties} Nöbet</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Zorluk Yükü:</span>
                    <span className="font-bold text-indigo-600">{t.totalDifficultyScore} Puan</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 mt-2">
                <Button
                  onClick={() => {
                    setSelectedTeacher(t);
                    setIsDetailModalOpen(true);
                  }}
                  variant="outline"
                  size="sm"
                  className="w-full"
                  icon={<Edit2 className="w-3.5 h-3.5" />}
                >
                  Profili & Kısıtları Yönet
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Teacher Detail & Edit Modal */}
      {selectedTeacher && (
        <TeacherDetailModal
          isOpen={isDetailModalOpen}
          onClose={() => {
            setIsDetailModalOpen(false);
            setSelectedTeacher(null);
          }}
          teacher={selectedTeacher}
          areas={areas}
          onSaveTeacher={handleSaveTeacher}
        />
      )}

      {/* Toplu E-Posta / Duyuru Modal */}
      <TeacherEmailAnnouncementModal
        isOpen={isAnnouncementModalOpen}
        onClose={() => setIsAnnouncementModalOpen(false)}
        school={school}
        teachers={teachers}
        onEmailsSent={onEmailsSent}
      />
    </div>
  );
};
