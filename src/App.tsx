import React, { useState, useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Sidebar, NavTabId } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { DashboardView } from './features/dashboard/DashboardView';
import { TeachersView } from './features/teachers/TeachersView';
import { DutyAreasView } from './features/dutyAreas/DutyAreasView';
import { CalendarView } from './features/calendar/CalendarView';
import { RulesView } from './features/rules/RulesView';
import { DutyPlansView } from './features/dutyPlans/DutyPlansView';
import { SubstitutionsView } from './features/substitutions/SubstitutionsView';
import { TeacherPortalView } from './features/teacherPortal/TeacherPortalView';
import { ReportsView } from './features/reports/ReportsView';
import { ExportHubView } from './features/exportHub/ExportHubView';
import { SettingsView } from './features/settings/SettingsView';
import { NotificationCenterView } from './features/notifications/NotificationCenterView';
import { SchedulingWizardModal } from './features/dutyPlans/SchedulingWizardModal';
import { DataMismatchModal } from './features/settings/DataMismatchModal';
import {
  getInitialState,
  saveState,
  applyPlanToState,
  resetToDemo,
  resetToFactoryDefaults,
  resetToEmbeddedDefaults,
  saveAsFactoryDefaults,
  exportBackup,
  exportZipBackup,
  importBackup,
  importBackupData,
  hasRosterMismatch,
  isMismatchNoticeDismissed,
  restoreAutoSnapshot,
  resetWorkingData,
  getLastSaveError,
  AppState,
} from './services/storageService';
import { generateId } from './lib/utils';
import { DutyPlan, Teacher, AppNotification } from './types';
import { ViolationEngine } from './engine/scheduling/ViolationEngine';
import {
  performYearRollover,
  YearRolloverSummary,
} from './services/yearRolloverService';

/** Bildirim merkezinde tutulacak en fazla kayıt (eskiler otomatik düşer). */
const MAX_NOTIFICATIONS = 50;

export const App: React.FC = () => {
  const [state, setState] = useState<AppState>(() => getInitialState());
  const [activeTab, setActiveTab] = useState<NavTabId>('dashboard');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isSchedulerOpen, setIsSchedulerOpen] = useState(false);
  const [mismatchDismissed, setMismatchDismissed] = useState<boolean>(() =>
    isMismatchNoticeDismissed()
  );
  /** Depo dolarsa kayıt başarısız olur; kullanıcı bu durumdan haberdar edilir. */
  const [saveError, setSaveError] = useState<string | null>(null);

  // URL parametresi veya hash kontrolü: Öğretmen Direkt İzleme Modu (Tek sayfa linki)
  const [standalonePlanId, setStandalonePlanId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const searchParams = new URLSearchParams(window.location.search);
    const fromSearch = searchParams.get('cizelge') || searchParams.get('plan') || searchParams.get('share');
    if (fromSearch) return fromSearch;

    const hash = window.location.hash || '';
    if (hash.includes('cizelge=')) return hash.split('cizelge=')[1]?.split('&')[0] || null;
    if (hash.includes('plan=')) return hash.split('plan=')[1]?.split('&')[0] || null;
    return null;
  });

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash || '';
      if (hash.includes('cizelge=')) {
        setStandalonePlanId(hash.split('cizelge=')[1]?.split('&')[0] || null);
      } else if (!hash) {
        setStandalonePlanId(null);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Otomatik State Kaydetme
  useEffect(() => {
    saveState(state);
    // Kayıt başarısız olduysa (depo doldu) kullanıcı sessizce veri kaybetmesin.
    setSaveError(getLastSaveError());
  }, [state]);

  // Rol kontrolü: Öğretmen modunda mıyız?
  const isTeacherMode = state.currentUserRole === 'teacher';

  // Bekleyen değişiklik / boş görev sayısı
  const pendingSubstitutions =
    state.currentPlan?.assignments.filter(
      (a) => !a.teacherId || a.conflictLevel === 'critical'
    ).length || 0;

  // Bildirim Merkezi sayaçları ve plan başlığı haritası
  const unreadNotificationCount = state.notifications.filter((n) => !n.read).length;
  const planTitleById: Record<string, string> = {};
  if (state.currentPlan) planTitleById[state.currentPlan.id] = state.currentPlan.title;
  state.savedPlans.forEach((p) => {
    planTitleById[p.id] = p.title;
  });

  // Plan oluşturulduğunda
  const handlePlanGenerated = (newPlan: DutyPlan) => {
    // İhlal motoru: kritik bulgular varsa kullanıcıya bildirim olarak iletilir
    const report = ViolationEngine.analyze(
      newPlan,
      state.teachers,
      state.areas,
      state.rules.hard,
      state.calendar
    );

    const updatedLogs = [
      {
        id: generateId(),
        timestamp: new Date().toISOString(),
        user: state.school.mudurAdi,
        action: 'Yeni Nöbet Planı Oluşturuldu',
        category: 'plan' as const,
        details: `${newPlan.title} — ${newPlan.assignments.length} görev atandı. Adalet skoru: %${newPlan.fairnessScore?.overallScore ?? '—'}. Uyumluluk skoru: %${report.complianceScore} (kritik: ${report.criticalCount}, uyarı: ${report.warningCount}, bilgi: ${report.infoCount}).`,
      },
      ...state.auditLogs,
    ];

    const now = new Date();
    const formattedTime = now.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + now.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

    const violationNotifs: AppNotification[] = [];
    if (report.criticalCount > 0) {
      const first = report.violations.find((v) => v.severity === 'critical');
      violationNotifs.push({
        id: generateId(),
        title: `⚠️ ${report.criticalCount} kural ihlali tespit edildi`,
        message: `${formattedTime} — ${newPlan.title} çizelgesinde kritik bulgular var. Örnek: ${first?.detail || ''} Çözüm önerisi: ${first?.suggestion || ''}`,
        timestamp: new Date().toISOString(),
        type: 'warning',
        read: false,
        linkTab: 'dutyPlans',
      });
    } else if (report.warningCount > 0) {
      violationNotifs.push({
        id: generateId(),
        title: `ℹ️ ${report.warningCount} denge/uyarı bulgusu`,
        message: `${formattedTime} — ${newPlan.title} çizelgesi kritik ihlal içermiyor; ${report.warningCount} uyarı bulgusu (denge/izin) raporlandı. Uyumluluk skoru: %${report.complianceScore}.`,
        timestamp: new Date().toISOString(),
        type: 'info',
        read: false,
        linkTab: 'dutyPlans',
      });
    }

    const updatedNotifs = [
      {
        id: generateId(),
        title: 'Yeni Nöbet Planı Hazır',
        message: `${formattedTime} — ${newPlan.title} başarıyla oluşturuldu. İnceleyip onaylayabilirsiniz.`,
        timestamp: new Date().toISOString(),
        type: 'success' as const,
        read: false,
        linkTab: 'dutyPlans',
      },
      ...violationNotifs,
      ...state.notifications,
    ];

    newPlan.status = 'draft';

    setState((prev) => ({
      ...prev,
      currentPlan: newPlan,
      auditLogs: updatedLogs,
      notifications: updatedNotifs,
    }));

    setActiveTab('dutyPlans');
  };

  // Öğretmen Görüldü Onayı
  const handleAcknowledgePlan = (planId: string, teacherId: string) => {
    const teacher = state.teachers.find((t) => t.id === teacherId);
    setState((prev) => ({
      ...prev,
      acknowledgments: [
        ...prev.acknowledgments,
        {
          planId,
          teacherId,
          teacherName: teacher?.name || 'Öğretmen',
          viewedAt: new Date().toISOString(),
          acknowledged: true,
        },
      ],
      auditLogs: [
        {
          id: generateId(),
          timestamp: new Date().toISOString(),
          user: teacher?.name || 'Öğretmen',
          action: 'Nöbet Çizelgesi Görüldü Olarak Onaylandı',
          category: 'teacher',
          details: `${teacher?.name} nöbet görevini inceledi ve onayladı.`,
        },
        ...prev.auditLogs,
      ],
    }));
  };

  const handleMarkNotificationRead = (notifId: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === notifId ? { ...n, read: true } : n
      ),
    }));
  };

  const handleMarkAllNotificationsRead = () => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => ({ ...n, read: true })),
    }));
  };

  const handleDeleteNotification = (notifId: string) => {
    setState((prev) => ({
      ...prev,
      notifications: prev.notifications.filter((n) => n.id !== notifId),
    }));
  };

  const handleClearAllNotifications = () => {
    setState((prev) => ({
      ...prev,
      notifications: [],
    }));
  };

  const handleNotificationClick = (n: { linkTab?: string }) => {
    if (n.linkTab) {
      setActiveTab(n.linkTab as NavTabId);
    } else {
      setActiveTab('dutyPlans');
    }
  };

  // Bildirim birikmesini engelle: en yeni MAX_NOTIFICATIONS tutulur.
  // Aksi halde zamanla yüzlerce eski uyarı birikir ve arayüz "hep aynı" görünür.
  useEffect(() => {
    if (state.notifications.length > MAX_NOTIFICATIONS) {
      setState((prev) => ({
        ...prev,
        notifications: prev.notifications.slice(0, MAX_NOTIFICATIONS),
      }));
    }
  }, [state.notifications.length]);

  const currentTeacher =
    state.teachers.find((t) => t.id === state.currentTeacherId) || state.teachers[0];

  // ÖĞRETMEN DİREKT İZLEME MODU (URL'den #cizelge=plan-id ile gelindiğinde sadece resmi rapor açılır)
  if (standalonePlanId) {
    const targetPlan =
      state.savedPlans.find((p) => p.id === standalonePlanId) || state.currentPlan;

    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center py-6 px-4 font-serif">
        {/* Üst Yüzen Kontrol Çubuğu (Yazdır, Link Kopyala, Kapat) */}
        <div className="w-[210mm] max-w-full bg-white p-4 rounded-2xl shadow-md border border-slate-200 mb-6 flex flex-wrap items-center justify-between gap-3 no-print font-sans">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 block">
              🏫 {state.school.okulAdi} — Nöbet Çizelgesi Resmi İzleme Ekranı
            </span>
            <h2 className="text-sm font-extrabold text-slate-900">{targetPlan?.title || 'Resmi Nöbet Çizelgesi'}</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => window.print()}
              className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl transition-all shadow-sm flex items-center gap-1.5"
            >
              <span>🖨️ Yazdır / PDF İndir</span>
            </button>
            <button
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  navigator.clipboard.writeText(window.location.href);
                  alert('🔗 Öğretmen özel izleme linki panoya kopyalandı!');
                }
              }}
              className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl transition-all border border-slate-300 flex items-center gap-1.5"
            >
              <span>📋 Linki Kopyala</span>
            </button>
            <button
              onClick={() => {
                window.location.hash = '';
                setStandalonePlanId(null);
              }}
              className="px-3.5 py-2 bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold rounded-xl transition-all flex items-center gap-1.5"
            >
              <span>❌ Yönetici Paneline Dön</span>
            </button>
          </div>
        </div>

        {/* Sadece Resmi MEB Çizelgesi Raporunu Göster */}
        <div className="w-full flex justify-center">
          <ExportHubView
            school={state.school}
            plan={targetPlan}
            teachers={state.teachers}
            areas={state.areas}
            calendar={state.calendar}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50 font-sans text-slate-900">
      {/* Sol Collapsible Sidebar (Baskıda gizlenir) */}
      <div className="no-print h-full shrink-0">
        <Sidebar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          isCollapsed={isSidebarCollapsed}
          setIsCollapsed={setIsSidebarCollapsed}
          isTeacherMode={isTeacherMode}
          pendingSubstitutionCount={pendingSubstitutions}
          unreadNotificationCount={unreadNotificationCount}
        />
      </div>

      {/* Ana İçerik Alanı */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Üst Global Header (Baskıda gizlenir) */}
        <div className="no-print">
          <Header
            school={state.school}
            currentUserRole={state.currentUserRole}
            setCurrentUserRole={(role) => {
              setState((prev) => ({ ...prev, currentUserRole: role }));
              if (role === 'teacher') {
                setActiveTab('teacherPortal');
              } else if (activeTab === 'teacherPortal') {
                setActiveTab('dashboard');
              }
            }}
            currentTeacherId={state.currentTeacherId}
            setCurrentTeacherId={(id) =>
              setState((prev) => ({ ...prev, currentTeacherId: id }))
            }
            teachers={state.teachers}
            notifications={state.notifications}
            onOpenScheduler={() => setIsSchedulerOpen(true)}
            onResetDemo={() => {
              setState((prev) => resetToFactoryDefaults(prev));
            }}
            onMarkNotificationRead={handleMarkNotificationRead}
            onDeleteNotification={handleDeleteNotification}
            onClearAllNotifications={handleClearAllNotifications}
            onNotificationClick={handleNotificationClick}
            onOpenNotificationCenter={() => setActiveTab('notifications')}
          />
        </div>

        {/* Scrollable View Area */}
        <main className="flex-1 overflow-y-auto p-6 md:p-8">
          <div className="max-w-7xl mx-auto">
            {saveError && (
              <div className="mb-6 p-4 rounded-2xl border border-amber-300 bg-amber-50 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="text-xs font-bold text-amber-950">Kayıt uyarısı</p>
                  <p className="text-[11px] text-amber-900 mt-0.5 leading-relaxed">{saveError}</p>
                </div>
                <button
                  onClick={() => setSaveError(null)}
                  className="text-[11px] font-bold text-amber-800 hover:underline shrink-0"
                >
                  Kapat
                </button>
              </div>
            )}
            {activeTab === 'notifications' && (
              <NotificationCenterView
                notifications={state.notifications}
                onMarkRead={handleMarkNotificationRead}
                onMarkAllRead={handleMarkAllNotificationsRead}
                onDelete={handleDeleteNotification}
                onClearAll={handleClearAllNotifications}
                onNavigateToTab={(tab) => setActiveTab(tab)}
                planTitleById={planTitleById}
              />
            )}

            {activeTab === 'dashboard' && (
              <DashboardView
                school={state.school}
                plan={state.currentPlan}
                teachers={state.teachers}
                areas={state.areas}
                hardRules={state.rules.hard}
                calendar={state.calendar}
                onOpenScheduler={() => setIsSchedulerOpen(true)}
                onNavigateToPlan={() => setActiveTab('dutyPlans')}
                onNavigateToTeachers={() => setActiveTab('teachers')}
                onNavigateToSubstitutions={() => setActiveTab('substitutions')}
              />
            )}

            {activeTab === 'dutyPlans' && (
              <DutyPlansView
                school={state.school}
                plan={state.currentPlan}
                teachers={state.teachers}
                areas={state.areas}
                calendar={state.calendar}
                savedPlans={state.savedPlans}
                hardRules={state.rules.hard}
                onOpenScheduler={() => setIsSchedulerOpen(true)}
                onUpdatePlan={(updated) =>
                  setState((prev) => {
                    if (updated.status === 'published') {
                      return applyPlanToState(updated, prev);
                    }
                    const savedIdx = prev.savedPlans.findIndex((p) => p.id === updated.id);
                    const newSaved = [...prev.savedPlans];
                    if (savedIdx >= 0) {
                      newSaved[savedIdx] = updated;
                    } else {
                      newSaved.unshift(updated);
                    }
                    return { ...prev, currentPlan: updated, savedPlans: newSaved };
                  })
                }
                onSelectPlanFromArchive={(planId) => {
                  const target = state.savedPlans.find((p) => p.id === planId);
                  if (target) {
                    setState((prev) => ({ ...prev, currentPlan: target }));
                  }
                }}
                onArchivePlan={(planId) => {
                  setState((prev) => {
                    const updatedPlans = prev.savedPlans.map((p) =>
                      p.id === planId ? { ...p, status: 'archived' as const, isArchived: true } : p
                    );
                    const updatedCurrent =
                      prev.currentPlan?.id === planId
                        ? { ...prev.currentPlan, status: 'archived' as const, isArchived: true }
                        : prev.currentPlan;
                    return { ...prev, savedPlans: updatedPlans, currentPlan: updatedCurrent };
                  });
                }}
                onDeletePlan={(planId) => {
                  setState((prev) => {
                    const newSaved = prev.savedPlans.filter((p) => p.id !== planId);
                    const newCurrent = prev.currentPlan?.id === planId ? (newSaved[0] || null) : prev.currentPlan;
                    return { ...prev, savedPlans: newSaved, currentPlan: newCurrent };
                  });
                }}
                onClearAllPlans={() => {
                  setState((prev) => ({ ...prev, savedPlans: [], currentPlan: null }));
                }}
                onNavigateToExport={() => setActiveTab('exportHub')}
              />
            )}

            {activeTab === 'teachers' && (
              <TeachersView
                school={state.school}
                teachers={state.teachers}
                areas={state.areas}
                onUpdateTeachers={(updated) =>
                  setState((prev) => ({ ...prev, teachers: updated }))
                }
                onEmailsSent={(count) => {
                  setState((prev) => ({
                    ...prev,
                    auditLogs: [
                      {
                        id: generateId(),
                        timestamp: new Date().toISOString(),
                        user: prev.school.mudurAdi,
                        action: 'Toplu E-Posta / Duyuru Gönderildi',
                        category: 'teacher',
                        details: `${count} öğretmene duyuru e-postası hazırlandı.`,
                      },
                      ...prev.auditLogs,
                    ],
                  }));
                }}
              />
            )}

            {activeTab === 'dutyAreas' && (
              <DutyAreasView
                areas={state.areas}
                teachers={state.teachers}
                onUpdateAreas={(updated) => setState((prev) => ({ ...prev, areas: updated }))}
              />
            )}

            {activeTab === 'calendar' && (
              <CalendarView
                events={state.calendar}
                onUpdateEvents={(updated) => setState((prev) => ({ ...prev, calendar: updated }))}
              />
            )}

            {activeTab === 'rules' && (
              <RulesView
                rules={state.rules}
                onUpdateRules={(updated) => setState((prev) => ({ ...prev, rules: updated }))}
              />
            )}

            {activeTab === 'substitutions' && (
              <SubstitutionsView
                plan={state.currentPlan}
                teachers={state.teachers}
                areas={state.areas}
                hardRules={state.rules.hard}
                onUpdatePlan={(updated) => setState((prev) => ({ ...prev, currentPlan: updated }))}
              />
            )}

            {activeTab === 'teacherPortal' && (
              <TeacherPortalView
                teacher={currentTeacher}
                plan={state.currentPlan}
                acknowledgments={state.acknowledgments}
                onAcknowledgePlan={handleAcknowledgePlan}
              />
            )}

            {activeTab === 'reports' && (
              <ReportsView
                school={state.school}
                plan={state.currentPlan}
                teachers={state.teachers}
                areas={state.areas}
              />
            )}

            {activeTab === 'exportHub' && (
              <ExportHubView
                school={state.school}
                plan={state.currentPlan}
                teachers={state.teachers}
                areas={state.areas}
                calendar={state.calendar}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                school={state.school}
                auditLogs={state.auditLogs}
                teachers={state.teachers}
                savedPlans={state.savedPlans}
                academicYearArchives={state.academicYearArchives || []}
                onUpdateSchool={(updated) => setState((prev) => ({ ...prev, school: updated }))}
                onExportBackup={() => exportBackup(state)}
                onExportZipBackup={() => exportZipBackup(state)}
                onImportBackup={(content) => setState((prev) => importBackupData(content, prev))}
                onResetToDemo={() => setState((prev) => resetToFactoryDefaults(prev))}
                onSaveAsFactoryBaseline={() => setState((prev) => saveAsFactoryDefaults(prev))}
                onResetToEmbeddedDefaults={() => setState(() => resetToEmbeddedDefaults())}
                onRestoreAutoSnapshot={() => {
                  const restored = restoreAutoSnapshot();
                  if (restored) {
                    setState(restored);
                    setActiveTab('dashboard');
                  } else {
                    alert('Geri yüklenecek otomatik yedek bulunamadı.');
                  }
                }}
                onResetWorkingData={() => {
                  setState((prev) => resetWorkingData(prev));
                  setActiveTab('dashboard');
                }}
                onYearRollover={(options) => {
                  let summary: YearRolloverSummary | undefined;
                  setState((prev) => {
                    const result = performYearRollover(prev, options);
                    summary = result.summary;
                    return result.state;
                  });
                  return summary;
                }}
              />
            )}
          </div>
        </main>
      </div>

      {/* Global Scheduling Wizard Modal */}
      <SchedulingWizardModal
        isOpen={isSchedulerOpen}
        onClose={() => setIsSchedulerOpen(false)}
        teachers={state.teachers}
        areas={state.areas}
        calendar={state.calendar}
        rules={state.rules}
        existingAssignments={state.currentPlan?.assignments}
        existingJokerByWeek={state.currentPlan?.jokerByWeek}
        onPlanGenerated={handlePlanGenerated}
      />

      {/* Tarayıcıdaki veri ile gömülü varsayılan kadro uyuşmuyorsa uyarı (öğretmen modunda gizli) */}
      {!standalonePlanId && !mismatchDismissed && hasRosterMismatch(state) && (
        <DataMismatchModal
          school={state.school}
          teacherCount={state.teachers.length}
          areaCount={state.areas.length}
          sampleTeachers={state.teachers.slice(0, 6).map((t) => ({ id: t.id, name: t.name }))}
          onLoadEmbeddedDefaults={() => {
            setMismatchDismissed(true);
            setState(() => resetToEmbeddedDefaults());
            setActiveTab('dashboard');
          }}
        />
      )}
    </div>
  );
};
