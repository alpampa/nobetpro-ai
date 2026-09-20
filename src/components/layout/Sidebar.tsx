import React from 'react';
import { ChevronLeft, ChevronRight, ShieldCheck, Bell } from 'lucide-react';
import { cn } from '../../lib/utils';
import {
  ADMIN_NAV_GROUPS,
  TEACHER_NAV_GROUPS,
  type NavTabId,
} from '../../lib/navigation';

export type { NavTabId };

interface SidebarProps {
  activeTab: NavTabId;
  setActiveTab: (tab: NavTabId) => void;
  isCollapsed: boolean;
  setIsCollapsed: (c: boolean) => void;
  isTeacherMode: boolean;
  pendingSubstitutionCount?: number;
  unreadNotificationCount?: number;
  /** Marka bloğunda gösterilen okul adı */
  schoolName?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  isCollapsed,
  setIsCollapsed,
  isTeacherMode,
  pendingSubstitutionCount = 0,
  unreadNotificationCount = 0,
  schoolName,
}) => {
  const navGroups = isTeacherMode ? TEACHER_NAV_GROUPS : ADMIN_NAV_GROUPS;

  return (
    <aside
      className={cn(
        'relative bg-white border-r border-slate-200/80 flex flex-col transition-[width] duration-300 ease-out-expo select-none z-30',
        isCollapsed ? 'w-[76px]' : 'w-[264px]'
      )}
    >
      {/* Marka */}
      <div className={cn('h-20 flex items-center border-b border-slate-100 gap-3', isCollapsed ? 'px-4 justify-center' : 'px-5')}>
        <div className="w-10 h-10 rounded-[14px] bg-gradient-to-br from-indigo-500 to-indigo-700 flex items-center justify-center text-white shadow-md shadow-indigo-200/70 shrink-0">
          <ShieldCheck className="w-[22px] h-[22px]" />
        </div>
        {!isCollapsed && (
          <div className="overflow-hidden min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-[15px] tracking-tight text-slate-900">NÖBETPRO</span>
              <span className="px-1.5 py-[1px] rounded-md text-[10px] font-black bg-rose-50 text-rose-600 border border-rose-200 uppercase tracking-wide">
                V2 (YENİ)
              </span>
            </div>
            <p className="text-[11px] font-medium text-slate-400 truncate" title={schoolName}>
              {schoolName || 'Akıllı Nöbet Platformu'}
            </p>
          </div>
        )}
      </div>

      {/* Menü */}
      <nav className="flex-1 overflow-y-auto px-3 py-2" aria-label="Ana menü">
        {navGroups.map((group) => (
          <div key={group.title} className="pt-3 first:pt-1">
            {!isCollapsed ? (
              <p className="px-3 pb-2 text-[10px] font-bold tracking-[0.12em] text-slate-400 uppercase">
                {group.title}
              </p>
            ) : (
              <div className="mx-2 mb-3 border-t border-slate-100" />
            )}

            <div className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                const count =
                  item.id === 'substitutions' && pendingSubstitutionCount > 0
                    ? pendingSubstitutionCount
                    : undefined;

                return (
                  <button
                    key={item.id}
                    onClick={() => setActiveTab(item.id)}
                    aria-current={isActive ? 'page' : undefined}
                    title={isCollapsed ? item.label : undefined}
                    className={cn(
                      'w-full flex items-center gap-3 rounded-xl text-[13px] font-semibold transition-colors duration-150 group relative',
                      isCollapsed ? 'justify-center px-0 py-2.5' : 'px-3 py-2.5',
                      isActive
                        ? 'bg-gradient-to-r from-indigo-50 to-indigo-50/40 text-indigo-700'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    )}
                  >
                    {isActive && !isCollapsed && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 h-6 w-1 rounded-r-full bg-indigo-600" />
                    )}
                    <Icon
                      className={cn(
                        'w-[18px] h-[18px] shrink-0 transition-colors',
                        isActive ? 'text-indigo-600' : 'text-slate-400 group-hover:text-slate-600'
                      )}
                    />
                    {!isCollapsed && (
                      <>
                        <span className="truncate flex-1 text-left">{item.label}</span>
                        {count !== undefined && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500 text-white tabular">
                            {count}
                          </span>
                        )}
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Alt bilgi */}
      <div className="border-t border-slate-100 p-3 space-y-1">
        <button
          onClick={() => setActiveTab('notifications')}
          className={cn(
            'w-full flex items-center gap-3 rounded-xl text-[13px] font-semibold text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors',
            isCollapsed ? 'justify-center px-0 py-2.5' : 'px-3 py-2.5'
          )}
          title="Bildirimler"
        >
          <span className="relative shrink-0">
            <Bell className="w-[18px] h-[18px] text-slate-400" />
            {unreadNotificationCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-white" />
            )}
          </span>
          {!isCollapsed && (
            <>
              <span className="flex-1 text-left">Bildirimler</span>
              {unreadNotificationCount > 0 && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500 text-white tabular">
                  {unreadNotificationCount}
                </span>
              )}
            </>
          )}
        </button>

        <button
          onClick={() => setIsCollapsed(!isCollapsed)}
          className={cn(
            'w-full flex items-center gap-3 rounded-xl text-[12px] font-semibold text-slate-400 hover:text-slate-700 hover:bg-slate-50 transition-colors',
            isCollapsed ? 'justify-center px-0 py-2.5' : 'px-3 py-2.5'
          )}
          title={isCollapsed ? 'Menüyü Genişlet' : 'Menüyü Daralt'}
        >
          {isCollapsed ? <ChevronRight className="w-[18px] h-[18px]" /> : <ChevronLeft className="w-[18px] h-[18px]" />}
          {!isCollapsed && <span>Menüyü Daralt</span>}
        </button>
      </div>
    </aside>
  );
};
