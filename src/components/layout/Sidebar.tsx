import React from 'react';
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
  Sparkles,
  ChevronLeft,
  ChevronRight,
  GraduationCap,
  ShieldCheck,
  Bell,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { Badge } from '../ui/Badge';

export type NavTabId =
  | 'dashboard'
  | 'notifications'
  | 'dutyPlans'
  | 'teachers'
  | 'dutyAreas'
  | 'calendar'
  | 'rules'
  | 'substitutions'
  | 'teacherPortal'
  | 'reports'
  | 'exportHub'
  | 'settings';

interface NavItem {
  id: string;
  label: string;
  icon: any;
  badge?: string;
  countBadge?: number;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

interface SidebarProps {
  activeTab: NavTabId;
  setActiveTab: (tab: NavTabId) => void;
  isCollapsed: boolean;
  setIsCollapsed: (c: boolean) => void;
  isTeacherMode: boolean;
  pendingSubstitutionCount?: number;
  unreadNotificationCount?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  isCollapsed,
  setIsCollapsed,
  isTeacherMode,
  pendingSubstitutionCount = 0,
  unreadNotificationCount = 0,
}) => {
  const notificationBadge =
    unreadNotificationCount > 0 ? unreadNotificationCount : undefined;

  // Sadeleştirilmiş menü: 4 başlık altında toplanmıştır.
  // "Bildirim Merkezi" ayrı sekme olarak YOK; üst çubuktaki zil düğmesinden açılır.
  const adminNavGroups: NavGroup[] = [
    {
      title: 'Planlama',
      items: [
        { id: 'dashboard', label: 'Kontrol Paneli', icon: LayoutDashboard },
        { id: 'dutyPlans', label: 'Nöbet Çizelgesi', icon: CalendarDays },
        {
          id: 'substitutions',
          label: 'Yedek & Değişim',
          icon: UserCheck,
          countBadge: pendingSubstitutionCount > 0 ? pendingSubstitutionCount : undefined,
        },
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
  ];

  const teacherNavGroups: NavGroup[] = [
    {
      title: 'Menü',
      items: [
        { id: 'teacherPortal', label: 'Nöbetlerim & Durum', icon: GraduationCap },
        { id: 'dutyPlans', label: 'Genel Çizelge', icon: CalendarDays },
        { id: 'exportHub', label: 'Yazdır / İndir', icon: Printer },
      ],
    },
  ];

  const navGroups = isTeacherMode ? teacherNavGroups : adminNavGroups;

  return (
    <aside
      className={cn(
        'relative bg-white border-r border-slate-200/80 flex flex-col transition-all duration-300 select-none z-30',
        isCollapsed ? 'w-20' : 'w-64'
      )}
    >
      {/* Brand Header */}
      <div className="h-20 flex items-center px-5 border-b border-slate-100 gap-3">
        <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-indigo-600 to-indigo-700 flex items-center justify-center text-white shadow-md shadow-indigo-200 shrink-0">
          <ShieldCheck className="w-6 h-6" />
        </div>
        {!isCollapsed && (
          <div className="overflow-hidden">
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-base tracking-tight text-slate-900">NÖBETPRO</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-black bg-indigo-50 text-indigo-600 border border-indigo-200 uppercase">
                AI
              </span>
            </div>
            <p className="text-[11px] font-medium text-slate-400 truncate">Akıllı Nöbet Platformu</p>
          </div>
        )}
      </div>

      {/* Navigation List */}
      <div className="flex-1 overflow-y-auto px-3 py-3">
        {navGroups.map((group) => (
          <div key={group.title} className="pb-1">
            {!isCollapsed ? (
              <div className="px-3 pt-3 pb-1.5 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                {group.title}
              </div>
            ) : (
              <div className="my-2 mx-2 border-t border-slate-100" />
            )}
            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => setActiveTab(item.id as NavTabId)}
                    className={cn(
                      'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-all duration-150 group relative',
                      isActive
                        ? 'bg-indigo-50 text-indigo-700 shadow-sm shadow-indigo-100/50'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    )}
                    title={isCollapsed ? item.label : undefined}
                  >
                    {/* Active Indicator Bar */}
                    {isActive && (
                      <span className="absolute left-0 top-2 bottom-2 w-1 bg-indigo-600 rounded-r-full" />
                    )}
                    <Icon
                      className={cn(
                        'w-5 h-5 shrink-0 transition-colors',
                        isActive ? 'text-indigo-600' : 'text-slate-400 group-hover:text-slate-600'
                      )}
                    />
                    {!isCollapsed && <span className="truncate flex-1 text-left">{item.label}</span>}
                    {!isCollapsed && item.badge && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                        {item.badge}
                      </span>
                    )}
                    {!isCollapsed && item.countBadge && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500 text-white">
                        {item.countBadge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Collapse Toggle Button */}
      <div className="p-3 border-t border-slate-100 flex items-center justify-between">
        {!isCollapsed && (
          <div className="flex items-center gap-2 text-xs text-slate-400 font-medium px-2">
            <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
            <span>v1.0 Pro Edition</span>
          </div>
        )}
        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          className="p-2 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors mx-auto"
          title={isCollapsed ? 'Menüyü Genişlet' : 'Menüyü Daralt'}
        >
          {isCollapsed ? <ChevronRight className="w-5 h-5" /> : <ChevronLeft className="w-5 h-5" />}
        </button>
      </div>
    </aside>
  );
};
