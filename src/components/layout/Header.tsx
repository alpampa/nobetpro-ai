import React, { useState } from 'react';
import { Bell, User, CheckCircle2, Sparkles, ChevronDown, X, LogOut, CloudUpload, CloudOff, RefreshCw } from 'lucide-react';
import { SchoolProfile, UserRole, Teacher, AppNotification } from '../../types';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { PAGE_META, type NavTabId } from '../../lib/navigation';
import { cn } from '../../lib/utils';

interface HeaderProps {
  school: SchoolProfile;
  activeTab: NavTabId;
  currentUserRole: UserRole;
  setCurrentUserRole: (role: UserRole) => void;
  currentTeacherId?: string;
  setCurrentTeacherId: (id: string) => void;
  teachers: Teacher[];
  notifications: AppNotification[];
  onOpenScheduler: () => void;
  onMarkNotificationRead: (id: string) => void;
  onDeleteNotification?: (id: string) => void;
  onClearAllNotifications?: () => void;
  onNotificationClick?: (n: AppNotification) => void;
  onOpenNotificationCenter?: () => void;
  /** Google ile giriş yapan yöneticinin adı (varsa üst çubukta gösterilir). */
  adminName?: string;
  adminTitle?: string;
  adminEmail?: string;
  onSignOut?: () => void;
  cloudSync?: { status: 'idle' | 'syncing' | 'synced' | 'error' | 'offline'; lastTime: string | null; error: string | null };
  onManualSync?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  school,
  activeTab,
  currentUserRole,
  setCurrentUserRole,
  currentTeacherId,
  setCurrentTeacherId,
  teachers,
  notifications,
  onOpenScheduler,
  onMarkNotificationRead,
  onDeleteNotification,
  onClearAllNotifications,
  onNotificationClick,
  onOpenNotificationCenter,
  adminName,
  adminTitle,
  adminEmail,
  onSignOut,
  cloudSync,
  onManualSync,
}) => {
  const [showRoleDropdown, setShowRoleDropdown] = useState(false);
  const [showNotifDropdown, setShowNotifDropdown] = useState(false);

  const unreadNotifs = notifications.filter((n) => !n.read);
  const currentTeacher = teachers.find((t) => t.id === currentTeacherId);
  const page = PAGE_META[activeTab];
  const PageIcon = page.icon;

  const todayText = new Date().toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    weekday: 'long',
  });

  return (
    <header className="relative h-20 bg-white/95 backdrop-blur-md border-b border-slate-200/80 px-6 md:px-8 flex items-center justify-between gap-4 z-40 shrink-0">
      {/* Sayfa kimliği */}
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="w-11 h-11 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
          <PageIcon className="w-[22px] h-[22px]" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-[17px] font-extrabold text-slate-900 tracking-tight truncate">
              {page.title}
            </h1>
            <Badge variant="brand" size="sm" className="hidden sm:inline-flex">
              {school.okulTuru}
            </Badge>
          </div>
          <p className="text-[11.5px] font-medium text-slate-400 truncate">
            {page.description}
            <span className="hidden lg:inline">
              {' '}• {school.ilce}/{school.il} • <span className="text-slate-500 font-semibold">{todayText}</span>
            </span>
          </p>
        </div>
      </div>

      {/* Eylemler */}
      <div className="flex items-center gap-2.5 shrink-0">
        {/* Bulut Senkronizasyon Durumu (Telefon ve Tüm Tarayıcılar Arası Ortak) */}
        {cloudSync && (
          <button
            type="button"
            onClick={onManualSync}
            className={cn(
              "hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-all cursor-pointer select-none",
              cloudSync.status === 'syncing' && "bg-amber-50 border-amber-200 text-amber-700",
              cloudSync.status === 'synced' && "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100",
              cloudSync.status === 'offline' && "bg-slate-100 border-slate-200 text-slate-500",
              cloudSync.status === 'error' && "bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100",
              cloudSync.status === 'idle' && "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
            )}
            title={
              cloudSync.status === 'syncing'
                ? 'Bulut ile senkronize ediliyor...'
                : cloudSync.status === 'synced'
                ? 'Tüm cihazlar ve tarayıcılar eşitlendi. Tıklayarak tekrar kontrol edin.'
                : cloudSync.status === 'offline'
                ? 'İnternet yok. Değişiklikler yerel hafızada güvende.'
                : cloudSync.status === 'error'
                ? `Senkronizasyon: ${cloudSync.error || 'Hata'}. Tıklayarak tekrar deneyin.`
                : 'Bulut Senkronize. Tıklayarak eşitleyin.'
            }
          >
            {cloudSync.status === 'syncing' ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-600" />
            ) : cloudSync.status === 'synced' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            ) : cloudSync.status === 'offline' ? (
              <CloudOff className="w-3.5 h-3.5 text-slate-400" />
            ) : cloudSync.status === 'error' ? (
              <RefreshCw className="w-3.5 h-3.5 text-rose-600" />
            ) : (
              <CloudUpload className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span>
              {cloudSync.status === 'syncing' && 'Eşitleniyor...'}
              {cloudSync.status === 'synced' && 'Bulut Güncel'}
              {cloudSync.status === 'offline' && 'Çevrimdışı'}
              {cloudSync.status === 'error' && 'Tekrar Dene'}
              {cloudSync.status === 'idle' && 'Bulut Senkron'}
            </span>
          </button>
        )}

        {currentUserRole !== 'teacher' && (
          <Button
            onClick={onOpenScheduler}
            variant="primary"
            size="md"
            icon={<Sparkles className="w-4 h-4" />}
          >
            <span className="hidden sm:inline">Yeni Dönem Planla</span>
            <span className="sm:hidden">Planla</span>
          </Button>
        )}

        {/* Bildirimler */}
        <div className="relative">
          <button
            onClick={() => setShowNotifDropdown(!showNotifDropdown)}
            className="w-10 h-10 rounded-xl border border-slate-200 hover:bg-slate-50 hover:border-slate-300 flex items-center justify-center text-slate-600 transition-colors relative"
            title="Bildirimler"
            aria-label="Bildirimler"
          >
            <Bell className="w-[18px] h-[18px]" />
            {unreadNotifs.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 bg-rose-500 text-white rounded-full text-[11px] font-extrabold flex items-center justify-center ring-2 ring-white tabular">
                {unreadNotifs.length > 9 ? '9+' : unreadNotifs.length}
              </span>
            )}
          </button>

          {showNotifDropdown && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowNotifDropdown(false)} />
              <div className="absolute right-0 mt-2 w-[340px] bg-white rounded-2xl shadow-elevated border border-slate-200/80 z-50 animate-in slide-in-from-top-2 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
                  <span className="text-xs font-bold text-slate-900">Bildirimler</span>
                  <div className="flex items-center gap-3">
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
                    <span className="text-[11px] text-slate-400 tabular">{notifications.length}</span>
                  </div>
                </div>

                <div className="max-h-72 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-400 text-center py-8">Bildirim bulunmuyor.</p>
                  ) : (
                    notifications.slice(0, 25).map((n) => (
                      <div
                        key={n.id}
                        onClick={() => {
                          onMarkNotificationRead(n.id);
                          onNotificationClick?.(n);
                          setShowNotifDropdown(false);
                        }}
                        className={cn(
                          'px-4 py-3 text-xs transition-colors cursor-pointer relative group border-b border-slate-50 last:border-0',
                          n.read ? 'bg-white' : 'bg-indigo-50/40'
                        )}
                      >
                        <div className="flex items-start justify-between gap-2 pr-4">
                          <span
                            className={cn(
                              'font-bold text-[11px] leading-snug',
                              n.read ? 'text-slate-600' : 'text-indigo-700'
                            )}
                          >
                            {n.title}
                          </span>
                          {!n.read && <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 mt-1.5 shrink-0" />}
                        </div>
                        <p className="text-[11px] leading-relaxed text-slate-500 mt-1 pr-4">{n.message}</p>
                        {onDeleteNotification && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteNotification(n.id);
                            }}
                            className="absolute top-2.5 right-2.5 p-1 rounded-md text-slate-300 hover:text-rose-600 hover:bg-rose-50 opacity-0 group-hover:opacity-100 transition-opacity"
                            title="Bildirimi Sil"
                            aria-label="Bildirimi Sil"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {onOpenNotificationCenter && (
                  <button
                    onClick={() => {
                      setShowNotifDropdown(false);
                      onOpenNotificationCenter();
                    }}
                    className="w-full py-2.5 border-t border-slate-100 text-[11px] font-bold text-indigo-600 hover:bg-indigo-50/50 transition-colors"
                  >
                    Bildirim Merkezi'ni Aç →
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        <div className="h-8 w-px bg-slate-200 mx-0.5" />

        {/* Kullanıcı / rol */}
        <div className="relative">
          <button
            onClick={() => setShowRoleDropdown(!showRoleDropdown)}
            className="flex items-center gap-2.5 p-1.5 pl-1.5 pr-2.5 rounded-xl border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-colors text-left"
          >
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-indigo-700 text-white flex items-center justify-center font-bold text-xs shrink-0">
              {currentUserRole === 'teacher' ? 'Ö' : 'Y'}
            </div>
            <div className="hidden lg:block max-w-[150px]">
              <p className="text-xs font-bold text-slate-900 leading-tight truncate">
                {currentUserRole === 'teacher'
                  ? currentTeacher?.name || 'Öğretmen'
                  : adminName || school.mudurAdi}
              </p>
              <p className="text-[10px] text-slate-400 font-medium leading-tight truncate">
                {currentUserRole === 'teacher'
                  ? 'Öğretmen Portalı'
                  : adminTitle || 'Okul Müdürü'}
              </p>
            </div>
            <ChevronDown className="w-4 h-4 text-slate-400" />
          </button>

          {showRoleDropdown && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowRoleDropdown(false)} />
              <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-elevated border border-slate-200/80 p-3 z-50 animate-in slide-in-from-top-2">
                {adminName && (
                  <>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2 mb-2">
                      Oturum
                    </p>
                    <div className="rounded-xl bg-slate-50 p-2.5">
                      <p className="text-xs font-bold text-slate-900 truncate">{adminName}</p>
                      <p className="text-[10px] font-semibold text-slate-500 truncate">
                        {adminTitle}
                      </p>
                      {adminEmail && (
                        <p className="text-[10px] text-slate-400 truncate">{adminEmail}</p>
                      )}
                    </div>
                    {onSignOut && (
                      <button
                        onClick={() => {
                          setShowRoleDropdown(false);
                          onSignOut();
                        }}
                        className="mt-2 w-full flex items-center gap-2 p-2.5 rounded-xl text-left text-xs font-bold text-rose-600 hover:bg-rose-50 transition-colors"
                      >
                        <LogOut className="w-4 h-4" />
                        Oturumu kapat
                      </button>
                    )}
                    <div className="my-2 border-t border-slate-100" />
                  </>
                )}

                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2 mb-2">
                  Görünüm Modu
                </p>

                <button
                  onClick={() => {
                    setCurrentUserRole('principal');
                    setShowRoleDropdown(false);
                  }}
                  className={cn(
                    'w-full flex items-center justify-between p-2.5 rounded-xl text-left text-xs font-semibold transition-colors',
                    currentUserRole === 'principal'
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-700 hover:bg-slate-50'
                  )}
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

                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-2 mb-1">
                  Öğretmen Portalı Olarak Gör
                </p>
                <div className="max-h-52 overflow-y-auto space-y-0.5">
                  {teachers.filter((t) => t.active).map((t) => (
                    <button
                      key={t.id}
                      onClick={() => {
                        setCurrentUserRole('teacher');
                        setCurrentTeacherId(t.id);
                        setShowRoleDropdown(false);
                      }}
                      className={cn(
                        'w-full flex items-center justify-between gap-2 p-2 rounded-lg text-left text-xs transition-colors',
                        currentUserRole === 'teacher' && currentTeacherId === t.id
                          ? 'bg-indigo-50 text-indigo-700 font-bold'
                          : 'text-slate-600 hover:bg-slate-50 font-medium'
                      )}
                    >
                      <span className="truncate">{t.name}</span>
                      <span className="text-[10px] text-slate-400 shrink-0 truncate max-w-[90px]">{t.branch}</span>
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
