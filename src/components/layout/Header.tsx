import React, { useState } from 'react';
import {
  Bell,
  School,
  User,
  CheckCircle2,
  Calendar,
  Sparkles,
  ChevronDown,
  RotateCcw,
} from 'lucide-react';
import { SchoolProfile, UserRole, Teacher, AppNotification } from '../../types';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

interface HeaderProps {
  school: SchoolProfile;
  currentUserRole: UserRole;
  setCurrentUserRole: (role: UserRole) => void;
  currentTeacherId?: string;
  setCurrentTeacherId: (id: string) => void;
  teachers: Teacher[];
  notifications: AppNotification[];
  onOpenScheduler: () => void;
  onResetDemo: () => void;
  onMarkNotificationRead: (id: string) => void;
  onDeleteNotification?: (id: string) => void;
  onClearAllNotifications?: () => void;
  onNotificationClick?: (n: AppNotification) => void;
  onOpenNotificationCenter?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  school,
  currentUserRole,
  setCurrentUserRole,
  currentTeacherId,
  setCurrentTeacherId,
  teachers,
  notifications,
  onOpenScheduler,
  onResetDemo,
  onMarkNotificationRead,
  onDeleteNotification,
  onClearAllNotifications,
  onNotificationClick,
  onOpenNotificationCenter,
}) => {
  const [showRoleDropdown, setShowRoleDropdown] = useState(false);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);

  const unreadNotifs = notifications.filter((n) => !n.read);
  const currentTeacher = teachers.find((t) => t.id === currentTeacherId);

  const todayText = new Date().toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    weekday: 'long',
  });

  return (
    <header className="h-20 bg-white border-b border-slate-200/80 px-8 flex items-center justify-between z-20 shrink-0">
      {/* School Info & Breadcrumb */}
      <div className="flex items-center gap-4">
        <div className="w-11 h-11 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-subtle shrink-0">
          <School className="w-6 h-6" />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-extrabold text-slate-900 tracking-tight">
              {school.okulAdi}
            </h2>
            <Badge variant="brand" size="sm">
              {school.okulTuru}
            </Badge>
            <Badge variant="neutral" size="sm">
              {school.ogretimSekli}
            </Badge>
          </div>
          <p className="text-xs font-medium text-slate-400">
            {school.ilce} / {school.il} • <span className="text-slate-500 font-semibold">{todayText}</span>
          </p>
        </div>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-3">
        {/* Fabrika Ayarlarına Dön */}
        <button
          onClick={() => {
            if (confirm('Tüm veriler tanımladığınız varsayılan Fabrika Ayarlarınıza döndürülsün mü?')) {
              onResetDemo();
            }
          }}
          className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors"
          title="Varsayılan Fabrika Ayarlarına Dön"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Fabrika Ayarları</span>
        </button>

        {/* Yeni Plan Sihirbazı Butonu */}
        {currentUserRole !== 'teacher' && (
          <Button
            onClick={onOpenScheduler}
            variant="primary"
            size="md"
            icon={<Sparkles className="w-4 h-4 text-indigo-200" />}
          >
            Otomatik Nöbet Planla
          </Button>
        )}

        {/* Notifications */}
        <div className="relative">
          <button
            onClick={() => setShowNotifDropdown(!showNotifDropdown)}
            className="w-10 h-10 rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-600 transition-colors relative"
            title="Bildirimler"
          >
            <Bell className="w-5 h-5" />
            {unreadNotifs.length > 0 && (
              <span className="absolute -top-1 -right-1 w-5 h-5 bg-rose-500 text-white rounded-full text-[11px] font-extrabold flex items-center justify-center border-2 border-white shadow-sm">
                {unreadNotifs.length}
              </span>
            )}
          </button>

          {/* Notifications Dropdown */}
          {showNotifDropdown && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowNotifDropdown(false)}
              />
              <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-elevated border border-slate-200/80 p-3 z-50 animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 px-2">
                  <span className="text-xs font-bold text-slate-900">Bildirim Merkezi</span>
                  <div className="flex items-center gap-2">
                    {notifications.length > 0 && onClearAllNotifications && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onClearAllNotifications();
                        }}
                        className="text-[10px] font-semibold text-rose-600 hover:underline"
                      >
                        Tümünü Temizle
                      </button>
                    )}
                    <span className="text-[11px] text-slate-400">{notifications.length} Bildirim</span>
                  </div>
                </div>
                <div className="max-h-64 overflow-y-auto space-y-1.5">
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-4">Bildirim bulunmuyor.</p>
                  ) : (
                    notifications.map((n) => (
                      <div
                        key={n.id}
                        onClick={() => {
                          onMarkNotificationRead(n.id);
                          if (onNotificationClick) {
                            onNotificationClick(n);
                          }
                          setShowNotifDropdown(false);
                        }}
                        className={`p-2.5 rounded-xl text-xs transition-colors cursor-pointer relative group ${
                          n.read ? 'bg-white text-slate-500' : 'bg-indigo-50/60 text-slate-900 font-medium'
                        } hover:bg-slate-50`}
                      >
                        <div className="flex items-center justify-between mb-1 pr-4">
                          <span className="font-bold text-[11px] text-indigo-700">{n.title}</span>
                          {!n.read && <span className="w-2 h-2 rounded-full bg-indigo-600" />}
                        </div>
                        <p className="text-[11px] leading-relaxed text-slate-600 pr-4">{n.message}</p>
                        {onDeleteNotification && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteNotification(n.id);
                            }}
                            className="absolute top-2 right-2 p-1 text-slate-400 hover:text-rose-600 opacity-0 group-hover:opacity-100 transition-opacity"
                            title="Bildirimi Sil"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Bildirim Merkezi'ne git */}
                {onOpenNotificationCenter && (
                  <button
                    onClick={() => {
                      setShowNotifDropdown(false);
                      onOpenNotificationCenter();
                    }}
                    className="w-full mt-2 pt-2 border-t border-slate-100 flex items-center justify-center gap-1.5 text-[11px] font-bold text-indigo-600 hover:text-indigo-800 transition-colors"
                  >
                    <span>Bildirim Merkezi'ni Aç</span>
                    <span aria-hidden="true">→</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        <div className="h-6 w-px bg-slate-200 mx-1" />

        {/* Role Switcher */}
        <div className="relative">
          <button
            onClick={() => setShowRoleDropdown(!showRoleDropdown)}
            className="flex items-center gap-2.5 p-1.5 pl-3 pr-2 rounded-xl border border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50 transition-all text-left"
          >
            <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
              {currentUserRole === 'teacher' ? 'Ö' : 'Y'}
            </div>
            <div className="hidden sm:block">
              <p className="text-xs font-bold text-slate-900 leading-tight">
                {currentUserRole === 'teacher'
                  ? currentTeacher?.name || 'Öğretmen'
                  : school.mudurAdi}
              </p>
              <p className="text-[10px] text-slate-400 font-medium leading-tight">
                {currentUserRole === 'teacher' ? 'Öğretmen Portalı' : 'Okul Müdürü (Yönetici)'}
              </p>
            </div>
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </button>

          {/* Role Dropdown */}
          {showRoleDropdown && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setShowRoleDropdown(false)}
              />
              <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-elevated border border-slate-200/80 p-3 z-50 animate-in fade-in zoom-in-95 duration-150">
                <p className="text-[11px] font-bold text-slate-400 uppercase px-2 mb-2">
                  Kullanıcı Rolü Simülasyonu
                </p>

                {/* Okul Müdürü */}
                <button
                  onClick={() => {
                    setCurrentUserRole('principal');
                    setShowRoleDropdown(false);
                  }}
                  className={`w-full flex items-center justify-between p-2.5 rounded-xl text-left text-xs font-semibold mb-1 transition-colors ${
                    currentUserRole === 'principal'
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-indigo-600" />
                    <div>
                      <p className="font-bold">{school.mudurAdi}</p>
                      <p className="text-[10px] text-slate-400 font-normal">Okul Müdürü (Tam Yetki)</p>
                    </div>
                  </div>
                  {currentUserRole === 'principal' && <CheckCircle2 className="w-4 h-4 text-indigo-600" />}
                </button>

                <div className="my-2 border-t border-slate-100" />

                {/* Öğretmen Seçimi */}
                <p className="text-[10px] font-bold text-slate-400 uppercase px-2 mb-1">
                  Öğretmen Portalı Olarak Gör
                </p>
                <div className="max-h-48 overflow-y-auto space-y-1">
                  {teachers.slice(0, 10).map((t) => (
                    <button
                      key={t.id}
                      onClick={() => {
                        setCurrentUserRole('teacher');
                        setCurrentTeacherId(t.id);
                        setShowRoleDropdown(false);
                      }}
                      className={`w-full flex items-center justify-between p-2 rounded-lg text-left text-xs transition-colors ${
                        currentUserRole === 'teacher' && currentTeacherId === t.id
                          ? 'bg-indigo-50 text-indigo-700 font-bold'
                          : 'text-slate-600 hover:bg-slate-50 font-medium'
                      }`}
                    >
                      <span className="truncate">{t.name}</span>
                      <span className="text-[10px] text-slate-400 shrink-0">{t.branch}</span>
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
};
