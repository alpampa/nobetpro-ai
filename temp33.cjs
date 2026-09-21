const fs = require('fs');
let code = fs.readFileSync('src/lib/navigation.ts', 'utf8');

const regex = /export const ADMIN_NAV_GROUPS: NavGroupMeta\[\] = \[[\s\S]*?\];/;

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

code = code.replace(regex, newGroups);
fs.writeFileSync('src/lib/navigation.ts', code);
