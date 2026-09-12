import React, { useMemo, useState } from 'react';
import {
  Bell,
  BellRing,
  CheckCheck,
  Check,
  Trash2,
  Info,
  CheckCircle2,
  AlertTriangle,
  AlertOctagon,
  ArrowRight,
  Inbox,
  type LucideIcon,
} from 'lucide-react';
import { AppNotification } from '../../types';
import { NavTabId } from '../../components/layout/Sidebar';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { cn, formatDateTimeTR } from '../../lib/utils';

interface TypeConfig {
  label: string;
  icon: LucideIcon;
  /** Sol renkli şerit (tip rengi) */
  stripe: string;
  /** İkon kutusu renkleri */
  iconWrap: string;
  badgeVariant: 'info' | 'success' | 'warning' | 'danger';
}

const TYPE_CONFIG: Record<AppNotification['type'], TypeConfig> = {
  info: {
    label: 'Bilgi',
    icon: Info,
    stripe: 'bg-sky-500',
    iconWrap: 'bg-sky-50 text-sky-600 border-sky-100',
    badgeVariant: 'info',
  },
  success: {
    label: 'Başarılı',
    icon: CheckCircle2,
    stripe: 'bg-emerald-500',
    iconWrap: 'bg-emerald-50 text-emerald-600 border-emerald-100',
    badgeVariant: 'success',
  },
  warning: {
    label: 'Uyarı',
    icon: AlertTriangle,
    stripe: 'bg-amber-500',
    iconWrap: 'bg-amber-50 text-amber-600 border-amber-100',
    badgeVariant: 'warning',
  },
  alert: {
    label: 'Kritik',
    icon: AlertOctagon,
    stripe: 'bg-rose-500',
    iconWrap: 'bg-rose-50 text-rose-600 border-rose-100',
    badgeVariant: 'danger',
  },
};

type NotificationFilter = 'all' | 'unread' | AppNotification['type'];

interface NotificationCenterViewProps {
  notifications: AppNotification[];
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
  onNavigateToTab: (tab: NavTabId) => void;
  planTitleById?: Record<string, string>;
}

interface SummaryCardProps {
  label: string;
  value: number;
  icon: LucideIcon;
  iconWrap: string;
  valueClass?: string;
}

const SummaryCard: React.FC<SummaryCardProps> = ({
  label,
  value,
  icon: Icon,
  iconWrap,
  valueClass,
}) => (
  <Card className="p-5">
    <div className="flex items-center gap-4">
      <div
        className={cn(
          'w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0',
          iconWrap
        )}
      >
        <Icon className="w-6 h-6" />
      </div>
      <div className="min-w-0">
        <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          {label}
        </p>
        <p className={cn('text-2xl font-extrabold text-slate-900 leading-tight', valueClass)}>
          {value}
        </p>
      </div>
    </div>
  </Card>
);

export const NotificationCenterView: React.FC<NotificationCenterViewProps> = ({
  notifications,
  onMarkRead,
  onMarkAllRead,
  onDelete,
  onClearAll,
  onNavigateToTab,
  planTitleById,
}) => {
  const [filter, setFilter] = useState<NotificationFilter>('all');

  const unreadCount = notifications.filter((n) => !n.read).length;
  const readCount = notifications.length - unreadCount;

  const typeCounts = useMemo(() => {
    const counts: Record<AppNotification['type'], number> = {
      info: 0,
      success: 0,
      warning: 0,
      alert: 0,
    };
    notifications.forEach((n) => {
      if (counts[n.type] !== undefined) counts[n.type] += 1;
    });
    return counts;
  }, [notifications]);

  const filterTabs = useMemo(
    () => [
      { id: 'all' as NotificationFilter, label: 'Tümü', count: notifications.length },
      { id: 'unread' as NotificationFilter, label: 'Okunmamış', count: unreadCount },
      { id: 'info' as NotificationFilter, label: 'Bilgi', count: typeCounts.info },
      { id: 'success' as NotificationFilter, label: 'Başarılı', count: typeCounts.success },
      { id: 'warning' as NotificationFilter, label: 'Uyarı', count: typeCounts.warning },
      { id: 'alert' as NotificationFilter, label: 'Kritik', count: typeCounts.alert },
    ],
    [notifications.length, unreadCount, typeCounts]
  );

  const filtered = useMemo(() => {
    if (filter === 'all') return notifications;
    if (filter === 'unread') return notifications.filter((n) => !n.read);
    return notifications.filter((n) => n.type === filter);
  }, [notifications, filter]);

  const handleClearAll = () => {
    if (confirm('Tüm bildirimler kalıcı olarak silinsin mi? Bu işlem geri alınamaz.')) {
      onClearAll();
    }
  };

  const handleNavigate = (n: AppNotification) => {
    if (!n.read) onMarkRead(n.id);
    if (n.linkTab) onNavigateToTab(n.linkTab as NavTabId);
  };

  return (
    <div className="space-y-6">
      {/* Başlık ve üst işlemler */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
            <Bell className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
              Bildirim Merkezi
            </h1>
            <p className="text-xs font-medium text-slate-400">
              Sistem olayları, plan uyarıları ve kural ihlalleri burada listelenir.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<CheckCheck className="w-4 h-4" />}
            onClick={onMarkAllRead}
            disabled={unreadCount === 0}
          >
            Tümünü Okundu İşaretle
          </Button>
          <Button
            variant="danger"
            size="sm"
            icon={<Trash2 className="w-4 h-4" />}
            onClick={handleClearAll}
            disabled={notifications.length === 0}
          >
            Tümünü Temizle
          </Button>
        </div>
      </div>

      {/* Özet kartları */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <SummaryCard
          label="Toplam Bildirim"
          value={notifications.length}
          icon={Inbox}
          iconWrap="bg-slate-50 text-slate-600 border-slate-200"
        />
        <SummaryCard
          label="Okunmamış"
          value={unreadCount}
          icon={BellRing}
          iconWrap="bg-indigo-50 text-indigo-600 border-indigo-100"
          valueClass={unreadCount > 0 ? 'text-indigo-700' : undefined}
        />
        <SummaryCard
          label="Okunmuş"
          value={readCount}
          icon={CheckCircle2}
          iconWrap="bg-emerald-50 text-emerald-600 border-emerald-100"
        />
      </div>

      {/* Filtre sekmeleri */}
      <div className="flex flex-wrap items-center gap-2">
        {filterTabs.map((tab) => {
          const isActive = filter === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setFilter(tab.id)}
              className={cn(
                'inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all duration-150 border',
                isActive
                  ? 'bg-indigo-600 text-white border-indigo-700 shadow-sm shadow-indigo-200'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
              )}
            >
              <span>{tab.label}</span>
              <span
                className={cn(
                  'px-1.5 py-0.5 rounded-full text-[10px] font-bold',
                  isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                )}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Bildirim listesi */}
      {notifications.length === 0 ? (
        <EmptyState
          icon={<Bell className="w-8 h-8" />}
          title="Henüz bildirim yok"
          description="Nöbet planı oluşturduğunuzda veya sistem bir uyarı ürettiğinde bildirimler burada görünecek."
          actionText="Nöbet Çizelgesine Git"
          onAction={() => onNavigateToTab('dutyPlans')}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Info className="w-8 h-8" />}
          title="Bu filtreye uygun bildirim yok"
          description="Seçilen filtreyle eşleşen bir bildirim bulunamadı. Tüm bildirimleri görmek için filtreyi sıfırlayabilirsiniz."
          actionText="Tümünü Göster"
          onAction={() => setFilter('all')}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((n) => {
            const config = TYPE_CONFIG[n.type] || TYPE_CONFIG.info;
            const Icon = config.icon;
            const linkedPlanTitle = n.linkTab ? planTitleById?.[n.linkTab] : undefined;

            return (
              <div
                key={n.id}
                className={cn(
                  'relative flex gap-4 p-4 pl-5 rounded-2xl border transition-colors',
                  n.read
                    ? 'bg-white border-slate-200/80'
                    : 'bg-indigo-50/50 border-indigo-100 shadow-sm shadow-indigo-100/40'
                )}
              >
                {/* Tip renkli sol şerit */}
                <span
                  className={cn('absolute left-0 top-3 bottom-3 w-1.5 rounded-r-full', config.stripe)}
                />

                <div
                  className={cn(
                    'w-10 h-10 rounded-xl border flex items-center justify-center shrink-0',
                    config.iconWrap
                  )}
                >
                  <Icon className="w-5 h-5" />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                      {!n.read && (
                        <span
                          className="w-2 h-2 rounded-full bg-indigo-600 shrink-0"
                          title="Okunmadı"
                        />
                      )}
                      <h4
                        className={cn(
                          'text-sm truncate',
                          n.read ? 'font-semibold text-slate-700' : 'font-extrabold text-slate-900'
                        )}
                      >
                        {n.title}
                      </h4>
                    </div>
                    <Badge variant={config.badgeVariant} size="sm">
                      {config.label}
                    </Badge>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed mt-1.5 whitespace-pre-line">
                    {n.message}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-3 mt-3">
                    <span className="text-[11px] font-medium text-slate-400">
                      {formatDateTimeTR(n.timestamp)}
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      {!n.read && (
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={<Check className="w-3.5 h-3.5" />}
                          onClick={() => onMarkRead(n.id)}
                        >
                          Okundu olarak işaretle
                        </Button>
                      )}

                      {n.linkTab && (
                        <button
                          onClick={() => handleNavigate(n)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-100 hover:bg-indigo-100 transition-colors"
                          title={linkedPlanTitle ? `İlgili plan: ${linkedPlanTitle}` : 'İlgili ekrana git'}
                        >
                          <span className="truncate max-w-[220px]">
                            {linkedPlanTitle ? `${linkedPlanTitle} →` : 'İlgili ekrana git →'}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      )}

                      <Button
                        variant="danger"
                        size="sm"
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                        onClick={() => onDelete(n.id)}
                      >
                        Sil
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
