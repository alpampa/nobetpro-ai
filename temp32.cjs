const fs = require('fs');
let code = fs.readFileSync('src/lib/navigation.ts', 'utf8');

const oldGroups = `export const ADMIN_NAV_GROUPS: NavGroupMeta[] = [
  {
    title: 'Planlama',
    items: [
      { id: 'dashboard', label: 'Kontrol Paneli', icon: LayoutDashboard },
      { id: 'dutyPlans', label: 'Nöbet Çizelgesi', icon: CalendarDays },
      { id: 'substitutions', label: 'Yedek & Değişim', icon: UserCheck },
    ],
  },
  {
    title: 'Tanımlar',
    items: [
      { id: 'teachers', label: 'Öğretmenler', icon: Users },
      { id: 'dutyAreas', label: 'Nöbet Alanları', icon: MapPin },
      { id: 'calendar', label: 'Takvim & Tatil', icon: CalendarCheck },
    ],
  },
  {
    title: 'Çıktı',
    items: [
      { id: 'reports', label: 'Adalet & Puantaj', icon: BarChart3 },
      { id: 'exportHub', label: 'Baskı & Çıktı', icon: Printer },
    ],
  },
  {
    title: 'Sistem',
    items: [
      { id: 'rules', label: 'Kural & Kısıtlar', icon: Scale },
      { id: 'settings', label: 'Okul Ayarları', icon: Settings },
    ],
  },
];`;

const newGroups = `export const ADMIN_NAV_GROUPS: NavGroupMeta[] = [
  {
    title: 'Planlama',
    items: [
      { id: 'dashboard', label: 'Ana Ekran', icon: LayoutDashboard },
      { id: 'dutyPlans', label: 'Nöbet Çizelgesi', icon: CalendarDays },
    ],
  },
  {
    title: 'Tanımlar',
    items: [
      { id: 'teachers', label: 'Öğretmenler', icon: Users },
      { id: 'dutyAreas', label: 'Nöbet Alanları', icon: MapPin },
      { id: 'calendar', label: 'Takvim', icon: CalendarCheck },
    ],
  },
  {
    title: 'Çıktı & Rapor',
    items: [
      { id: 'exportHub', label: 'Baskı & İlan', icon: Printer },
      { id: 'reports', label: 'İstatistik', icon: BarChart3 },
    ],
  },
  {
    title: 'Sistem',
    items: [
      { id: 'settings', label: 'Ayarlar', icon: Settings },
    ],
  },
];`;

code = code.replace(oldGroups, newGroups);

fs.writeFileSync('src/lib/navigation.ts', code);
