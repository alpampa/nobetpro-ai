import {
  LayoutDashboard,
  CalendarDays,
  Users,
  MapPin,
  CalendarCheck,
  Scale,
  UserCheck,
  BarChart3,
  Printer,
  Settings,
  GraduationCap,
  Bell,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';

/**
 * Uygulama gezinme modeli — TEK DOĞRULUK KAYNAĞI.
 * Hem kenar menüsü (Sidebar) hem üst başlık (Header) buradan beslenir;
 * böylece menü adı ile sayfa başlığı hiçbir zaman ayrışmaz.
 */
export type NavTabId =
  | 'dashboard'
  | 'notifications'
  | 'dutyPlans'
  | 'approvedPlans'
  | 'teachers'
  | 'dutyAreas'
  | 'calendar'
  | 'rules'
  | 'substitutions'
  | 'teacherPortal'
  | 'reports'
  | 'exportHub'
  | 'settings';

export interface NavItemMeta {
  id: NavTabId;
  label: string;
  icon: LucideIcon;
}

export interface NavGroupMeta {
  title: string;
  items: NavItemMeta[];
}

/** Yönetici (okul müdürü) menüsü — 4 başlık altında toplanmıştır. */
export const ADMIN_NAV_GROUPS: NavGroupMeta[] = [
  {
    title: 'Planlama',
    items: [
      { id: 'dashboard', label: 'Ana Ekran', icon: LayoutDashboard },
      { id: 'dutyPlans', label: 'Nöbet Çizelgesi', icon: CalendarDays },
      { id: 'approvedPlans', label: 'Onaylı Çizelgeler', icon: ShieldCheck },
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
];

/** Öğretmen portalı menüsü. */
export const TEACHER_NAV_GROUPS: NavGroupMeta[] = [
  {
    title: 'Menü',
    items: [
      { id: 'teacherPortal', label: 'Nöbetlerim & Durum', icon: GraduationCap },
      { id: 'dutyPlans', label: 'Genel Çizelge', icon: CalendarDays },
      { id: 'approvedPlans', label: 'Onaylı Çizelgeler', icon: ShieldCheck },
      { id: 'exportHub', label: 'Yazdır / İndir', icon: Printer },
    ],
  },
];

/** Üst başlıkta gösterilen sayfa adı ve açıklaması. */
export const PAGE_META: Record<NavTabId, { title: string; description: string; icon: LucideIcon }> = {
  dashboard: {
    title: 'Kontrol Paneli',
    description: 'Nöbet durumu, adalet skoru ve canlı kural denetimi',
    icon: LayoutDashboard,
  },
  notifications: {
    title: 'Bildirim Merkezi',
    description: 'Plan uyarıları, kural ihlalleri ve sistem olayları',
    icon: Bell,
  },
  dutyPlans: {
    title: 'Nöbet Çizelgesi',
    description: 'Dönemlik plan oluşturma, düzenleme ve yayınlama',
    icon: CalendarDays,
  },
  approvedPlans: {
    title: 'Onaylı Çizelgeler Arşivi',
    description: 'Mevcut ve önceki resmî onaylı nöbet çizelgeleri ve okul e-posta gönderimi',
    icon: ShieldCheck,
  },
  teachers: {
    title: 'Öğretmenler',
    description: 'Kadro, sınıf/şube, branş, izin ve iletişim bilgileri',
    icon: Users,
  },
  dutyAreas: {
    title: 'Nöbet Alanları',
    description: 'Nöbet tutulacak alanlar, günler ve zorluk puanları',
    icon: MapPin,
  },
  calendar: {
    title: 'Takvim & Tatil',
    description: 'Resmî tatiller ve nöbet yazılmayacak günler',
    icon: CalendarCheck,
  },
  rules: {
    title: 'Kural & Kısıtlar',
    description: 'Adalet ağırlıkları ve zorunlu planlama kuralları',
    icon: Scale,
  },
  substitutions: {
    title: 'Yedek & Değişim',
    description: 'Boş veya kritik nöbetler için yedek atama',
    icon: UserCheck,
  },
  teacherPortal: {
    title: 'Nöbetlerim & Durum',
    description: 'Kişisel nöbet görevleriniz ve çizelge onayı',
    icon: GraduationCap,
  },
  reports: {
    title: 'Adalet & Puantaj',
    description: 'Nöbet dağılımı, adalet ölçümü ve ek ders puantajı',
    icon: BarChart3,
  },
  exportHub: {
    title: 'Baskı & Çıktı',
    description: 'Resmî evrak, Excel çıktısı ve öğretmen bildirimi',
    icon: Printer,
  },
  settings: {
    title: 'Okul Ayarları',
    description: 'Okul bilgileri, imza, yedekleme ve veri yönetimi',
    icon: Settings,
  },
};
