import React, { useState, useEffect, useRef, useCallback } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  fetchCloudState,
  pushCloudState,
  scheduleCloudSync,
  subscribeCloudSync,
  getCloudSyncStatus,
  getLocalSyncStamp,
  setLocalSyncStamp,
  stateSignature,
  markPlanDeletedForSync,
  markPlansDeletedForSync,
  acknowledgeNextDataLoss,
  setCloudConflictHandler,
  type SyncStatus,
} from './services/cloudSyncService';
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
import { ApprovedPlansView } from './features/approvedPlans/ApprovedPlansView';
import { NotificationCenterView } from './features/notifications/NotificationCenterView';
import { SchedulingWizardModal } from './features/dutyPlans/SchedulingWizardModal';
import { DataMismatchModal } from './features/settings/DataMismatchModal';
import { DutyAssistant } from './features/dutyAssistant/DutyAssistant';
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
  restoreRosterHistory,
  getLastSaveError,
  hasLocalStoredState,
  isEmbeddedSampleState,
  getPermanentSignatures,
  savePermanentSignatures,
  AppState,
} from './services/storageService';
import { generateId, cleanSignatureBackground, shareTitleForPlan, shareHeadingForPlan, setSharePreview, getShareUrl, toLocalDateISO, formatDateTimeTR, getActiveCalculatedPlan } from './lib/utils';
import { downloadPrintablePagesAsPdf, safePdfFileName } from './lib/pdfExport';
import { DutyPlan, Teacher, AppNotification, SchoolProfile, AuditLog } from './types';
import { AssignmentOptimizer, computePlanSignature } from './engine/scheduling/AssignmentOptimizer';
import { ViolationEngine } from './engine/scheduling/ViolationEngine';
import {
  performYearRollover,
  YearRolloverSummary,
} from './services/yearRolloverService';
import {
  SharedPlanPayload,
  publishSharedPlan,
  fetchSharedPlan,
} from './services/shareService';
import type { SwapRequest } from './lib/swapRequests';

/** Bildirim merkezinde tutulacak en fazla kayıt (eskiler otomatik düşer). */
const MAX_NOTIFICATIONS = 50;

export const App: React.FC = () => {
  /**
   * AÇILIŞ ANI ÖLÇÜMÜ (tek sefer) — "bu cihazda kullanıcının KAYITLI verisi var mıydı?"
   *
   * Neden gerekli: hiç kayıt yokken uygulama gömülü ÖRNEK kadroyu yükler, ilk kayıt efekti
   * de onu localStorage'a yazar. Sonradan `hasLocalStoredState()` her zaman `true` döner ve
   * bulut senkronu örnek kadroyu "kullanıcının verisi" sanıp gerçek veriyi yüklemezdi.
   * Bu yüzden ölçüm ilk render'da, kaydetme effect'i çalışmadan yapılır ve gömülü örnek
   * kadro "kullanıcı kaydı" sayılmaz. (Kural 0: kullanıcıya ait gerçek kayıt ezilmez.)
   */
  const [boot] = useState(() => {
    const stateAtBoot = getInitialState();
    const activePlan = getActiveCalculatedPlan(stateAtBoot.currentPlan, stateAtBoot.savedPlans);
    if (activePlan && (!stateAtBoot.currentPlan || (activePlan.startDate || '') > (stateAtBoot.currentPlan.startDate || ''))) {
      stateAtBoot.currentPlan = activePlan;
    }
    const hasStoredRecord = hasLocalStoredState() && !isEmbeddedSampleState(stateAtBoot);
    return { state: stateAtBoot, hasStoredRecord };
  });
  const [state, setState] = useState<AppState>(boot.state);
  const hadStoredRecordAtBoot = boot.hasStoredRecord;
  const [activeTab, setActiveTab] = useState<NavTabId>('dashboard');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isSchedulerOpen, setIsSchedulerOpen] = useState(false);
  const [mismatchDismissed, setMismatchDismissed] = useState<boolean>(() =>
    isMismatchNoticeDismissed()
  );
  /** Depo dolarsa kayıt başarısız olur; kullanıcı bu durumdan haberdar edilir. */
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string>('');

  /**
   * PANEL KİMLİĞİ (giriş YOK)
   * -------------------------
   * Panel şifresiz açılır: giriş kapısı, Google hesabı ve idareci seçimi kaldırıldı.
   * Üst çubukta yalnızca okul profilindeki müdür adı/unvanı gösterilir (bilgi amaçlı).
   * Kullanıcı verisi bu bilgiden etkilenmez.
   */
  const adminName = state.school.mudurAdi || 'Okul Müdürü';
  const adminTitle = state.school.mudurUnvan || 'Okul Müdürü';

  // Kullanıcı verisinin gerçekten kaydedildiğini göstermek için açık durum bilgisi.
  const saveStatus: 'saved' | 'error' = saveError ? 'error' : 'saved';

  // Donmuş (rastgele harflı) Vercel adresleri AYRI bir tarayıcı deposu kullanır.
  // Kullanıcı bu adreste düzenleme yaparsa diğer adreste görünmez; açıkça uyarılır.
  const CANONICAL_HOST = 'nobetpro-ai.vercel.app';
  const isFrozenHost = (() => {
    if (typeof window === 'undefined') return false;
    const h = window.location.hostname;
    return h.endsWith('.vercel.app') && h !== CANONICAL_HOST;
  })();

  // URL parametresi veya hash kontrolü: Öğretmen Direkt İzleme Modu (Tek sayfa linki)
  //
  // Kişisel bağlantı biçimi: `#cizelge=<planId>&t=<teacherId>`
  // Bu bağlantıyı açan öğretmen kendi nöbet günlerini en üstte görür.
  const readHashParam = (key: string): string | null => {
    if (typeof window === 'undefined') return null;
    const raw = (window.location.hash || '').replace(/^#/, '');
    const val = new URLSearchParams(raw).get(key);
    return val && val.trim() ? val.trim() : null;
  };

  const [standalonePlanId, setStandalonePlanId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const searchParams = new URLSearchParams(window.location.search);
    const fromSearch = searchParams.get('cizelge') || searchParams.get('plan') || searchParams.get('share');
    if (fromSearch) return fromSearch;

    const fromHash = readHashParam('cizelge') || readHashParam('plan');
    if (fromHash) return fromHash;

    const hash = window.location.hash || '';
    if (hash.includes('cizelge=')) return hash.split('cizelge=')[1]?.split('&')[0] || null;
    if (hash.includes('plan=')) return hash.split('plan=')[1]?.split('&')[0] || null;
    return null;
  });

  /**
   * İDARE ONAY LİNKİ (WhatsApp mesajından): `#cizelge=..&talep=..`
   * Bu bağlantıyla gelen kişi, öğretmen ekranındaki onay kartından idare onay kodunu girip
   * takas talebini onaylar.
   */
  const [adminSwapRequestId, setAdminSwapRequestId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return readHashParam('talep') || readHashParam('talepId');
  });

  /** Paylaşılan kişisel bağlantıdaki öğretmen (opsiyonel). */
  const [standaloneTeacherId, setStandaloneTeacherId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return readHashParam('t') || readHashParam('ogretmen') || readHashParam('teacher');
  });

  /**
   * SUNUCUDAN GELEN PAYLAŞILAN ÇİZELGE
   * ----------------------------------
   * Çizelge bu cihazın deposunda yoksa (ör. öğretmenin telefonu) veri paylaşım
   * deposundan indirilir; böylece bağlantı HER cihazda açılır.
   */
  const [sharedPayload, setSharedPayload] = useState<SharedPlanPayload | null>(null);
  const [sharedLoading, setSharedLoading] = useState(false);
  /** Öğretmen görünümünde tek dokunuşla PDF indirme sürerken gösterilir. */
  const [isPdfBusy, setIsPdfBusy] = useState(false);
  /** ExportHub üzerinden ardışık alternatif üretiminde farklı varyasyon döngüsü sağlar. */
  const [exportHubSignatures, setExportHubSignatures] = useState<string[]>([]);

  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash || '';
      if (hash.includes('cizelge=')) {
        setStandalonePlanId(hash.split('cizelge=')[1]?.split('&')[0] || null);
        setStandaloneTeacherId(readHashParam('t'));
        setAdminSwapRequestId(readHashParam('talep'));
      } else if (!hash) {
        setStandalonePlanId(null);
        setStandaloneTeacherId(null);
        setAdminSwapRequestId(null);
      }
    };
    window.addEventListener('hashchange', handleHashChange);

    // Eski oturum / kimlik doğrulama kalıntılarını temizle (kullanıcı verilerine dokunulmaz)
    try {
      window.localStorage.removeItem('nobetpro_ai_admin_session_v1');
      window.localStorage.removeItem('nobetpro_ai_google_client_id_v1');
      window.localStorage.removeItem('nobetpro_ai_firebase_config_v1');
    } catch {
      /* yoksay */
    }

    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Bulut Senkronizasyon Durumu Takibi (Tüm cihazlar ve tarayıcılar arası)
  const [cloudSyncInfo, setCloudSyncInfo] = useState<{
    status: SyncStatus;
    lastTime: string | null;
    error: string | null;
  }>(() => getCloudSyncStatus());
  const isCloudHydratedRef = useRef(false);
  /** Her render'da güncel state'e erişim — performCloudCheck stabil (stale closure'sız) kalır. */
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  /** Bulut senkronundan gelen setState'lerde yerel damgayı ilerletmeyi atlar. */
  const skipStampRef = useRef(false);
  /** Damga yokken “veriler farklı” bilgilendirmesi yalnızca bir kez gösterilir. */
  const cloudSyncInfoBannerShownRef = useRef(false);
  /**
   * Bu cihazda KULLANICI verisi oturdu mu? (kayıtlı gerçek veri veya buluttan uygulanmış veri)
   * `false` iken ekrandaki kadro gömülü ÖRNEK'tir → buluta gönderilmez, damga ilerletilmez.
   * Gömülü örnek kadronun buluta yazılması gerçek veriyi ezme riskidir (Kural 0).
   */
  const hasUserDataRef = useRef(hadStoredRecordAtBoot);

  useEffect(() => {
    return subscribeCloudSync((status, lastTime, error) => {
      setCloudSyncInfo({ status, lastTime, error });
    });
  }, []);

  // Otomatik State Kaydetme (Yerel + Bulut)
  useEffect(() => {
    saveState(state);

    // Kullanıcının YEREL düzenlemesi (bulut çekme DEĞİL) zaman damgasını ilerletir.
    // Böylece bir sonraki otomatik gönderim "buluttan daha yeni" olarak sunucuya ulaşır ve
    // sunucudaki çakışma (409) koruması yanlış tetiklenmez. Bulut çekme (applyCloudState)
    // damgayı kendisi kurduğu için burada atlanır (pop-pop senkron döngüsü oluşmaz).
    if (skipStampRef.current) {
      skipStampRef.current = false;
    } else if (
      isCloudHydratedRef.current &&
      hasUserDataRef.current &&
      state.teachers &&
      state.teachers.length > 0
    ) {
      setLocalSyncStamp(Date.now());
    }

    // Açılış eşitlemesi yapıldıktan sonra yerelde yapılan her değişikliği (öğretmen, e-posta, alan vb.)
    // 1.5 saniye sonra otomatik olarak merkezi sunucu deposuna aktar.
    // KOŞUL: bu cihazda gerçek kullanıcı verisi olmalı. Gömülü ÖRNEK kadro buluta
    // gönderilmez (gerçek veriyi ezme riski — Kural 0).
    if (
      isCloudHydratedRef.current &&
      hasUserDataRef.current &&
      state.teachers &&
      state.teachers.length > 0
    ) {
      scheduleCloudSync(state, 1500);
    }

    // Kayıt başarısız olduysa (depo doldu) kullanıcı sessizce veri kaybetmesin.
    const err = getLastSaveError();
    setSaveError(err);
    if (!err) {
      setLastSavedAt(
        new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })
      );
    }
  }, [state]);

  // Bulut Senkronu — bulut verisini yerel duruma uygular (üzerine yazma kararları burada alınır).
  const applyCloudState = useCallback((cloudState: AppState, cloudDate: number) => {
    skipStampRef.current = true; // bulut çekme damgayı ilerletmemeli (pop-pop döngüsü)
    hasUserDataRef.current = true; // artık bu cihazda gerçek veri var → senkron/damga serbest
    setState((prev) => {
      // DİKKAT: Bulut verisinde imza yoksa ama yerelde/kalıcı depoda imza varsa, imzaları KORU!
      const permSigs = getPermanentSignatures();
      const preservedMudurImza = cloudState.school?.mudurImza || prev.school?.mudurImza || permSigs.mudurImza;
      const preservedMudurYrdImza = cloudState.school?.mudurYrdImza || prev.school?.mudurYrdImza || permSigs.mudurYrdImza;
      return {
        ...cloudState,
        school: {
          ...cloudState.school,
          mudurImza: preservedMudurImza,
          mudurYrdImza: preservedMudurYrdImza,
        },
      };
    });
    setLocalSyncStamp(cloudDate);
    isCloudHydratedRef.current = true;
  }, []);

  // Bulut Senkronu Kontrolü (Açılışta + Sekme Aktifleştiğinde)
  const performCloudCheck = useCallback(async (isInitial = false) => {
    const currentState = stateRef.current;
    /**
     * Bu cihazda KULLANICI KAYDI var mıydı? (açılış anındaki ölçüm)
     * Yoksa panelde görünen kadro yalnızca GÖMÜLÜ ÖRNEK veridir; onu "kullanıcının
     * verisi" sayıp bulutla karşılaştırmak yanlıştı: yeni/verisi silinmiş bir tarayıcıda
     * örnek kadro ekranda kalıyor ve gerçek veri hiç yüklenmiyordu.
     * Gömülü örnek veri kutsal değildir → bulut kazanır; kullanıcıya ait KAYITLI veri
     * ezilmez (Kural 0 korunur).
     */
    const hasStoredRecord = hadStoredRecordAtBoot;
    try {
      const res = await fetchCloudState();
      if (res.ok && res.exists && res.state) {
        // const'e alınır: TS'nin closure içinde daraltmayı koruması için.
        const cloudState = res.state;
        const cloudDate = res.updatedAt ? new Date(res.updatedAt).getTime() : 0;
        const localStamp = getLocalSyncStamp();
        const cloudHasData = cloudState.teachers && cloudState.teachers.length > 0;

        if (cloudHasData) {
          // 0) Bu cihazda kullanıcıya ait KAYITLI veri YOK veya ekranda ÖRNEK okul görünüyor
          // (Ahmet YILMAZ / Örnek İlkokulu vb.). Gerçek veri buluttadır; tereddütsüz bulut uygulanır.
          // Kural 0 ihlal edilmez: ezilen bir kullanıcı kaydı yok.
          const isSample =
            !hasStoredRecord ||
            isEmbeddedSampleState(currentState) ||
            currentState.school?.okulAdi === 'Örnek İlkokulu' ||
            currentState.school?.id === 'school-sample-1' ||
            currentState.school?.mudurAdi === 'Ahmet YILMAZ';

          if (isSample) {
            applyCloudState(cloudState, cloudDate);
            return;
          }

          // 2) Zaman damgası yok (ilk açılış / önceki sürümden geçiş)
          if (localStamp === 0) {
            // 2a) İçerik birebir aynıysa → eşitlenmiş say, hiçbir şeye dokunma
            if (stateSignature(currentState) === stateSignature(cloudState)) {
              setLocalSyncStamp(cloudDate);
              isCloudHydratedRef.current = true;
              return;
            }
            // 2b) Kayıtlı veri var ve farklı → otomatik ÜZERİNE YAZMA (veri kutsaldır);
            // kullanıcıya bilgi ver.
            isCloudHydratedRef.current = true;
            if (!cloudSyncInfoBannerShownRef.current) {
              cloudSyncInfoBannerShownRef.current = true;
              skipStampRef.current = true;
              setState((prev) => ({
                ...prev,
                notifications: [
                  {
                    id: generateId(),
                    title: '☁️ Bulut Senkronizasyonu',
                    message:
                      'Bu cihazdaki veri ile buluttaki veri farklı. Hangisinin geçerli olduğuna karar vermek için Ayarlar → Bulut Senkronizasyonu bölümüne gidin.',
                    timestamp: new Date().toISOString(),
                    type: 'info' as const,
                    read: false,
                  },
                  ...prev.notifications,
                ].slice(0, MAX_NOTIFICATIONS),
              }));
            }
            return;
          }

          // 3) Zaman damgası var → kronolojik karşılaştır
          if (cloudDate > localStamp + 1000) {
            // Bulut daha yeni → bulutu getir (tek setState; bildirim dahil)
            skipStampRef.current = true;
            setState((prev) => ({
              ...cloudState,
              notifications: [
                ...(isInitial
                  ? []
                  : [
                      {
                        id: generateId(),
                        title: '☁️ Bulut Senkronizasyonu',
                        message: `Verileriniz diğer cihazınızdaki son güncelleme ile eşitlendi.`,
                        timestamp: new Date().toISOString(),
                        type: 'success' as const,
                        read: false,
                      },
                    ]),
                ...(prev.notifications || []),
              ].slice(0, MAX_NOTIFICATIONS),
            }));
            setLocalSyncStamp(cloudDate);
            isCloudHydratedRef.current = true;
            return;
          }
          if (localStamp > cloudDate + 1000) {
            // Yerel daha yeni → yereli buluta gönder (buluttakini üzerine yazmaz; onarır)
            // ANCAK bu cihazda kayıtlı kullanıcı verisi yoksa gönderilen şey gömülü ÖRNEK
            // kadrodur; onu buluta yazmak gerçek veriyi ezme riskidir → gönderme.
            if (hasStoredRecord) {
              pushCloudState(currentState, false).catch(() => {});
            }
            return;
          }
          // 4) Aynı aralık → bir şey yapma
        }
      } else if (res.ok && !res.exists) {
        // Sunucuda HİÇ kayıt yok → bu cihaz bulutu başlatır (ezilecek veri yok).
        // Böylece yeni kurulumda kadro kaydı buluta taşınır ve diğer cihazlar görür.
        if (currentState.teachers && currentState.teachers.length > 0) {
          hasUserDataRef.current = true;
          pushCloudState(currentState, true).catch(() => {});
        }
      }
    } catch (err) {
      console.warn('Bulut senkronu denetimi başarısız oldu:', err);
    } finally {
      isCloudHydratedRef.current = true;
    }
  }, [applyCloudState, hadStoredRecordAtBoot]);

  // Sunucu bekçisi (G18/G19 veya zaman çakışması) bu cihazın gönderimini reddederse
  // bayat veride ısrar etmek yerine buluttaki EN GÜNCEL veriyi çek.
  useEffect(() => {
    setCloudConflictHandler(() => {
      void performCloudCheck(false);
    });
    return () => setCloudConflictHandler(null);
  }, [performCloudCheck]);

  useEffect(() => {
    performCloudCheck(true);

    // Kullanıcı başka bir cihazdan/tarayıcıdan düzenleme yapıp bu sekmeye döndüğünde otomatik kontrol et
    const handleFocus = () => {
      performCloudCheck(false);
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [performCloudCheck]);

  /**
   * DEPO ONARIMI:
   * DEPO ONARIMI: Eski sürümlerde imza TAM ÇÖZÜNÜRLÜKTE kaydediliyordu ve tarayıcı
   * deposunu (~5 MB) doldurup TÜM kayıtları başarısız kılıyordu. Bu yüzden kullanıcının
   * öğretmen/alan/şube düzenlemeleri kalıcı olmuyordu. Açılışta aşırı büyük imzalar
   * otomatik olarak küçültülür; böylece depo kalıcı olarak rahatlar.
   */
  useEffect(() => {
    const MAX_SIG = 400_000; // ~400 KB base64 üzeri "aşırı büyük" sayılır
    const { mudurImza, mudurYrdImza } = state.school;
    const tooBig = (s?: string) => !!s && s.length > MAX_SIG;
    if (!tooBig(mudurImza) && !tooBig(mudurYrdImza)) return;

    (async () => {
      const patch: Partial<SchoolProfile> = {};
      if (tooBig(mudurImza)) {
        patch.mudurImza = await cleanSignatureBackground(mudurImza as string);
      }
      if (tooBig(mudurYrdImza)) {
        patch.mudurYrdImza = await cleanSignatureBackground(mudurYrdImza as string);
      }
      setState((prev) => ({ ...prev, school: { ...prev.school, ...patch } }));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
      savedPlans: [newPlan, ...prev.savedPlans.filter((p) => p.id !== newPlan.id)],
      auditLogs: updatedLogs,
      notifications: updatedNotifs,
    }));

    setActiveTab('dutyPlans');
  };

  const handleRegenerateAlternativeFromExportHub = () => {
    if (!state.currentPlan) return;
    setTimeout(() => {
      const currentPlan = state.currentPlan;
      if (!currentPlan) return;
      const currentSig = currentPlan.signature || computePlanSignature(currentPlan);
      const earlierPlans = (state.savedPlans || []).filter((p) => p.id !== currentPlan.id && p.status === 'published');
      const existingSignatures = exportHubSignatures.includes(currentSig)
        ? exportHubSignatures
        : [...exportHubSignatures, currentSig];

      const syncedTeachers = state.teachers.map((t) => {
        const earlierDates = new Set<string>();
        earlierPlans.forEach((p) => {
          p.assignments?.forEach((a) => {
            if ((a.teacherId === t.id || (a.teacherName && a.teacherName.trim() === t.name.trim())) && a.date && a.date < currentPlan.startDate) {
              earlierDates.add(a.date);
            }
          });
        });
        (currentPlan.assignments || []).forEach((a) => {
          if ((a.teacherId === t.id || (a.teacherName && a.teacherName.trim() === t.name.trim())) && a.date && a.date < currentPlan.startDate) {
            earlierDates.add(a.date);
          }
        });
        const pastWeeks = new Map<string, number>();
        earlierDates.forEach((date) => {
          const d = new Date(date + 'T00:00:00');
          d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
          const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
          const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
          const wk = `${d.getUTCFullYear()}-${weekNo}`;
          pastWeeks.set(wk, (pastWeeks.get(wk) || 0) + 1);
        });
        let pastDouble = 0;
        pastWeeks.forEach(count => { if (count >= 2) pastDouble++; });
        const pastCount = earlierDates.size;
        const finalPastDouble = pastDouble;
        return {
          ...t,
          totalPastDuties: pastCount,
          totalPastDoubleDuties: finalPastDouble,
        };
      });

      const alternativePlan = AssignmentOptimizer.generateAlternativePlan(
        {
          title: currentPlan.title,
          startDate: currentPlan.startDate,
          endDate: currentPlan.endDate,
          includeWeekends: currentPlan.includeWeekends,
          selectedAreaIds: state.areas.map((a) => a.id),
          savedPlans: earlierPlans,
          preserveLockedAssignments: (currentPlan.assignments || []).filter((a) => a.isLocked),
        },
        syncedTeachers,
        state.areas,
        state.calendar,
        state.rules,
        existingSignatures
      );

      alternativePlan.academicYear = currentPlan.academicYear;
      alternativePlan.semester = currentPlan.semester;
      alternativePlan.status = 'draft';

      const newSig = alternativePlan.signature || computePlanSignature(alternativePlan);
      setExportHubSignatures([...existingSignatures, newSig]);

      setState((prev) => ({
        ...prev,
        currentPlan: alternativePlan,
      }));
    }, 50);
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

  /**
   * İDARE ONAYLI TAKASI ÇİZELGEYE İŞLE
   * ----------------------------------
   * KESİN KURAL: Hesaplama algoritması ÇALIŞTIRILMAZ ve adalet sayaçları YENİDEN
   * işlenmez (nöbet sayıları zaten eşit — takas). Yalnızca iki hücre değişir,
   * denetim kaydı yazılır ve paylaşım linki yenilenir.
   */
  const handleApplySwap = (req: SwapRequest, updatedPlan: DutyPlan) => {
    setState((prev) => {
      const newSaved = prev.savedPlans.map((p) => (p.id === updatedPlan.id ? updatedPlan : p));
      const newCurrent =
        prev.currentPlan?.id === updatedPlan.id ? updatedPlan : prev.currentPlan;
      const log: AuditLog = {
        id: generateId(),
        timestamp: new Date().toISOString(),
        user: 'Okul İdaresi (onay kodu)',
        action: `İdare onaylı nöbet takası uygulandı (#${req.id})`,
        category: 'plan',
        details: `${req.from.teacherName}: ${req.from.duty.date} ${req.from.duty.areaName} ⇄ ${req.to.teacherName}: ${req.to.duty.date} ${req.to.duty.areaName} · Gerekçe: ${req.reason}`,
      };
      return {
        ...prev,
        savedPlans: newSaved,
        currentPlan: newCurrent,
        auditLogs: [log, ...prev.auditLogs].slice(0, 500),
      };
    });

    // Öğretmen linkleri güncellensin (algoritma çalışmaz, yalnızca iki hücre değişti)
    void publishSharedPlan(
      {
        school: state.school,
        teachers: state.teachers,
        areas: state.areas,
        calendar: state.calendar,
      },
      updatedPlan
    );
  };

  /**
   * YENİ ÇİZELGE HESAPLAMA — YAYINLANMAMIŞ AY UYARISI
   * -------------------------------------------------
   * Adalet devri yalnızca YAYINLANMIŞ çizelgelerle işler. Bekleyen taslak varsa
   * kullanıcı uyarılır (isteirse yine devam eder).
   */
  const [schedulerStaffChangeMode, setSchedulerStaffChangeMode] = useState(false);

  const openSchedulerWithPublishCheck = () => {
    setSchedulerStaffChangeMode(false);
    const drafts = state.savedPlans.filter((p) => p.status === 'draft' && !p.isArchived);
    if (drafts.length > 0) {
      const list = drafts
        .map((p) => `• ${shareHeadingForPlan(p.startDate)} (${p.startDate})`)
        .join('\n');
      const proceed = confirm(
        `Arşivinizde onay bekleyen taslak çizelge bulunuyor:\n\n${list}\n\n` +
          'İpucu: Eğer bu taslak eski bir denemeyse "Plan Arşivi & Geçmiş" penceresinden silebilirsiniz.\n\n' +
          'Yeni çizelge planlama sihirbazını açmak istiyor musunuz?'
      );
      if (!proceed) return;
    }
    setIsSchedulerOpen(true);
  };

  const openStaffChangeScheduler = () => {
    setSchedulerStaffChangeMode(true);
    setIsSchedulerOpen(true);
  };

  /**
   * ÇİZELGE GÜNCELLEME / YAYINLAMA
   * ------------------------------
   * "Yayınla" dendiğinde:
   *  1) o ayın nöbetleri kadroya işlenir (adalet devri), ve
   *  2) paylaşım bağlantısı OTOMATİK olarak sunucuya yüklenir → öğretmen linki
   *     her cihazda açılır (ayrıca link düğmesine basmak gerekmez).
   */
  const handleUpdatePlan = (updated: DutyPlan) => {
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
    });

    if (updated.status === 'published') {
      void publishSharedPlan(
        {
          school: state.school,
          teachers: state.teachers,
          areas: state.areas,
          calendar: state.calendar,
        },
        updated
      );
    }
  };

  // Paylaşılan öğretmen linki açıldığında önizleme başlığını KESİN KURAL ile ayarla:
  //   "{Okul Adı} - {YIL} {Ay} Öğretmen Nöbet Çizelgesi"
  // (tarayıcı sekmesi, PWA ve JavaScript çalıştıran önizlemeler bunu anında görür)
  useEffect(() => {
    if (!standalonePlanId) return;
    const localPlan =
      state.savedPlans.find((x) => x.id === standalonePlanId) ||
      (state.currentPlan && state.currentPlan.id === standalonePlanId ? state.currentPlan : null);
    const school = localPlan ? state.school : sharedPayload?.school || state.school;
    const startDate = localPlan?.startDate || sharedPayload?.plan.startDate || '';
    setSharePreview(school.okulAdi, shareTitleForPlan(school.okulAdi, startDate));
  }, [standalonePlanId, state.savedPlans, state.currentPlan, state.school, sharedPayload]);

  /**
   * PAYLAŞILAN ÇİZELGEYİ SUNUCUDAN ÇEK
   * ----------------------------------
   * Öğretmen bağlantısı (`/p/{planId}` → `#cizelge={planId}`) açıldığında çizelge o
   * cihazın tarayıcı deposunda yoksa veri paylaşım deposundan indirilir.
   */
  useEffect(() => {
    if (!standalonePlanId) {
      setSharedPayload(null);
      setSharedLoading(false);
      return;
    }
    let cancelled = false;
    setSharedLoading(true);
    fetchSharedPlan(standalonePlanId).then((payload) => {
      if (cancelled) return;
      if (payload) {
        setSharedPayload(payload);
      }
      setSharedLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [standalonePlanId]);

  // ÖĞRETMEN DİREKT İZLEME MODU (URL'den #cizelge=plan-id ile gelindiğinde sadece resmi rapor açılır)
  //
  // Bu ekran ÖĞRETMENLER içindir: yönetici araçları (link kopyalama, talimatname,
  // e-posta gönderimi, Excel indirme) burada YOKTUR. Öğretmen yalnızca resmî A4
  // çizelgesini + özet raporu görür ve tek tuşla yazdırır/PDF alır.
  if (standalonePlanId) {
    const localPlan =
      state.savedPlans.find((p) => p.id === standalonePlanId) ||
      (state.currentPlan && state.currentPlan.id === standalonePlanId ? state.currentPlan : null);

    // Öncelik: Sunucudan çekilen güncel canlı veri (sharedPayload) > Yerel cihaz önbelleği (localPlan)
    const view = sharedPayload
      ? {
          school: sharedPayload.school,
          plan: sharedPayload.plan,
          teachers: sharedPayload.teachers,
          areas: sharedPayload.areas,
          calendar: sharedPayload.calendar,
        }
      : localPlan
        ? {
            school: state.school,
            plan: localPlan,
            teachers: state.teachers,
            areas: state.areas,
            calendar: state.calendar,
          }
        : null;

    if (!view) {
      // Sunucudan indirme sürerken boş/yanlış çizelge göstermek yerine beklenir.
      if (sharedLoading) {
        return (
          <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans">
            <div className="w-full max-w-md bg-white rounded-2xl shadow-lg border border-slate-200 p-6 text-center">
              <div className="text-4xl mb-3 animate-pulse">⏳</div>
              <h1 className="text-base font-extrabold text-slate-900">Çizelge yükleniyor…</h1>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                Nöbet çizelgesi güvenli paylaşım sunucusundan indiriliyor. Lütfen bekleyin.
              </p>
            </div>
          </div>
        );
      }
      return (
        <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans">
          <div className="w-full max-w-lg bg-white rounded-2xl shadow-lg border border-slate-200 p-6 text-center">
            <div className="text-4xl mb-2">📭</div>
            <h1 className="text-base font-extrabold text-slate-900">
              Bu çizelge paylaşım deposunda bulunamadı
            </h1>
            <p className="text-xs text-slate-600 mt-2 leading-relaxed">
              Bağlantı geçersiz olabilir ya da çizelge henüz paylaşıma hazırlanmamış olabilir.
              Çizelge sahibi yönetim panelinden <b>“Öğretmen İzleme Linki”</b> düğmesine bastığında
              bağlantı bu cihazda da açılır.
            </p>
            <p className="text-xs text-slate-600 mt-2 leading-relaxed">
              Emin olmak için çizelgeyi oluşturan yöneticiden bağlantıyı yeniden istemeniz yeterlidir.
            </p>
            <div className="mt-5 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                onClick={() => {
                  window.location.hash = '#cizelge=zeynep-kamil-ilkokulu-nobet';
                  window.location.reload();
                }}
                className="w-full sm:w-auto px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-all shadow-sm"
              >
                🏛️ Güncel Okul Nöbet Çizelgesini Aç
              </button>
              <button
                onClick={() => window.location.reload()}
                className="w-full sm:w-auto px-4 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-bold rounded-xl transition-all"
              >
                🔄 Tekrar dene
              </button>
            </div>
          </div>
        </div>
      );
    }
    // ÖĞRETMEN HER ZAMAN EN GÜNCEL ONAYLANMIŞ ÇİZELGE VERİLERİNİ GÖRSÜN — ESKİSİ ASLA GÖSTERİLMEZ
    // (Örn. Ekim ayı onaylandıysa 30 Ekim'e kadar Ekim, Kasım onaylanınca Kasım gösterilir; eski aylar öğretmen linkinde yer almaz)
    const latestPublishedPlan =
      state.savedPlans
        .filter((p) => p.status === 'published')
        .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''))[0] ||
      (state.currentPlan && state.currentPlan.status === 'published' ? state.currentPlan : null);

    if (view && view.plan) {
      if (view.plan.status !== 'published') {
        if (latestPublishedPlan) {
          view.plan = latestPublishedPlan;
        } else {
          return (
            <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4 font-sans">
              <div className="w-full max-w-lg bg-white rounded-3xl shadow-xl border border-slate-200 p-8 text-center animate-in fade-in duration-300">
                <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center text-3xl mx-auto mb-4">
                  🔒
                </div>
                <h1 className="text-lg font-black text-slate-900">
                  Onaylanmış Nöbet Çizelgesi Bulunmuyor
                </h1>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                  Okul idaresi tarafından henüz resmî olarak onaylanıp kilitlenmiş bir nöbet çizelgesi yayınlanmamıştır.
                </p>
                <div className="text-xs text-amber-800 bg-amber-50 p-3.5 rounded-xl border border-amber-200 mt-4 leading-relaxed">
                  🛡️ MEB kuralları gereği öğretmen izleme ekranı yalnızca resmî onaylı ve kilitli çizelgeleri görüntüler. Çizelge okul idaresi tarafından onaylandığında bu ekranda otomatik olarak açılacaktır.
                </div>
              </div>
            </div>
          );
        }
      } else if (latestPublishedPlan && (view.plan.startDate || '') < (latestPublishedPlan.startDate || '')) {
        // Gelen çizelge onaylı olsa bile ESKİ BİR AYA AİT; okulda daha güncel bir onaylı çizelge var:
        // Kesin kural: Öğretmen izleme ekranında her zaman en son onaylanmış aktif ay yayınlanır, eskisi asla gösterilmez.
        view.plan = latestPublishedPlan;
        view.school = state.school;
        view.teachers = state.teachers;
        view.areas = state.areas;
        view.calendar = state.calendar;
      }
    }
    // KESİN KURAL: paylaşım başlığı "{Okul} - {YIL} {Ay} Öğretmen Nöbet Çizelgesi".
    // Üst şeritte okul adı bir satır üstte yazıldığı için burada okul dışı kısım gösterilir.
    const shareTitle = shareHeadingForPlan(view.plan.startDate);
    /** Kişisel bağlantıyla gelen öğretmen (varsa). */
    const focusTeacher = standaloneTeacherId
      ? view.teachers.find((t) => t.id === standaloneTeacherId)
      : undefined;

    const shareText = shareTitleForPlan(view.school.okulAdi, view.plan.startDate);
    const shareUrl = getShareUrl(view.plan.id, focusTeacher?.id);

    /** Tek dokunuşla PDF indir (yazdırma penceresine yönlendirmez). */
    const handleTeacherPdf = async () => {
      if (isPdfBusy) return;
      setIsPdfBusy(true);
      try {
        const result = await downloadPrintablePagesAsPdf(
          safePdfFileName(`${view.school.okulAdi}_Nobet_Cizelgesi_${view.plan.startDate}`)
        );
        if (!result.ok) {
          alert(
            `PDF dosyası oluşturulamadı: ${result.error || 'bilinmeyen hata'}\n\n` +
              'Yazdırma penceresinden "PDF olarak kaydet" seçeneğini kullanabilirsiniz.'
          );
          window.print();
        }
      } catch (err) {
        alert(
          `PDF dosyası oluşturulamadı: ${err instanceof Error ? err.message : 'bilinmeyen hata'}\n\n` +
            'Yazdırma penceresinden "PDF olarak kaydet" seçeneğini kullanabilirsiniz.'
        );
        window.print();
      } finally {
        setIsPdfBusy(false);
      }
    };

    /** Çizelgeyi telefonda paylaş (WhatsApp vb.) veya bağlantıyı kopyala. */
    const handleTeacherShare = async () => {
      const nativeShare = (
        navigator as unknown as {
          share?: (data: { title?: string; text?: string; url?: string }) => Promise<void>;
        }
      ).share;
      if (nativeShare) {
        try {
          await nativeShare.call(navigator, { title: shareText, text: shareText, url: shareUrl });
        } catch {
          /* kullanıcı paylaşımı iptal etti */
        }
        return;
      }
      try {
        await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
        alert('Bağlantı panoya kopyalandı.');
      } catch {
        alert(shareUrl);
      }
    };

    return (
      <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-slate-100 flex flex-col items-center pt-4 pb-24 sm:py-6 px-3 sm:px-4 font-serif print:pb-0 print:pt-0">
        {/* PDF hazırlanırken gösterilen örtü (yazdırmada çıkmaz) */}
        {isPdfBusy && (
          <div className="no-print fixed inset-0 z-50 bg-white/95 flex items-center justify-center font-sans">
            <div className="text-center px-6">
              <div className="text-4xl mb-3 animate-bounce">📄</div>
              <p className="text-sm font-extrabold text-slate-800">PDF hazırlanıyor…</p>
              <p className="text-[11px] text-slate-500 mt-1">
                Resmî A4 çizelge ve özet rapor tek dosyaya dönüştürülüyor.
              </p>
            </div>
          </div>
        )}
        {/* Öğretmen üst şeridi — mobil öncelikli: tek eylem PDF indir */}
        <div className="w-full sm:w-[210mm] max-w-full bg-white px-4 sm:px-5 py-4 rounded-2xl shadow-md border border-slate-200 mb-4 sm:mb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print font-sans">
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 block">
              🏫 {view.school.okulAdi}
            </span>
            <h2 className="text-sm font-extrabold text-slate-900">{shareTitle}</h2>
            {view.plan && (
              <span className="text-[10.5px] font-bold text-emerald-600 block mt-0.5">
                YAYINDA: {formatDateTimeTR(view.plan.updatedAt || view.plan.createdAt)}
              </span>
            )}
            <span className="text-[10px] font-semibold text-slate-400 block mt-1">
              {focusTeacher
                ? `👤 Kişisel görünüm: ${focusTeacher.name}`
                : 'Öğretmen Görünümü'}
            </span>
          </div>
          {/* Masaüstü: üst şeritte eylemler (telefonda alt sabit çubuk kullanılır) */}
          <div className="hidden sm:flex sm:flex-row gap-2 shrink-0">
            <button
              onClick={handleTeacherPdf}
              disabled={isPdfBusy}
              title="Resmî A4 çizelge ve özet raporu tek PDF dosyası olarak indirin"
              className="min-w-0 truncate px-3 py-3 sm:py-2.5 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 disabled:opacity-60 text-white text-[11px] sm:text-xs font-bold rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5"
            >
              {isPdfBusy ? '⏳ Hazırlanıyor…' : '📄 PDF İndir'}
            </button>
            <button
              onClick={() => window.print()}
              title="Islak imzalı resmî çıktı için yazdırma penceresini açar"
              className="min-w-0 truncate px-3 py-3 sm:py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-[11px] sm:text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5"
            >
              🖨️ Yazdır
            </button>
            <button
              onClick={handleTeacherShare}
              title="Çizelgeyi WhatsApp vb. ile paylaş"
              className="min-w-0 truncate px-3 py-3 sm:py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-[11px] sm:text-xs font-bold rounded-xl transition-all flex items-center justify-center gap-1.5"
            >
              📤 Paylaş
            </button>
          </div>
        </div>

        {/* Sadece Resmi MEB Çizelgesi Raporunu Göster */}
        <div className="w-full max-w-full min-w-0 flex justify-center">
          <ExportHubView
            school={view.school}
            plan={view.plan}
            teachers={view.teachers}
            areas={view.areas}
            calendar={view.calendar}
            savedPlans={state.savedPlans}
            timetable={state.timetable}
            teacherView
            focusTeacherId={focusTeacher?.id}
            adminRequestId={adminSwapRequestId || undefined}
          />
        </div>

        {/*
          ÖĞRETMEN GÖRÜNÜMÜ — YÖNETİCİYE AÇILAN KAPI YOKTUR.
          Öğretmenler yalnızca çizelgeyi görür; yönetici paneli bağlantısı bu ekranda
          bulunmaz. Yönetici panele doğrudan adresten (nobetpro-ai.vercel.app) girer.
        */}

        {/*
          TELEFON: ALT SABİT EYLEM ÇUBUĞU
          Baş parmakla kolay erişim için PDF / Yazdır / Paylaş ekranın altında sabit durur.
          Yazdırmada çıkmaz (no-print) ve içerik `pb-24` ile çubuğun altında kalmaz.
        */}
        <div className="no-print sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 px-3 py-2 grid grid-cols-3 gap-2 font-sans">
          <button
            onClick={handleTeacherPdf}
            disabled={isPdfBusy}
            title="Resmî A4 çizelge ve özet raporu tek PDF dosyası olarak indirin"
            className="min-w-0 truncate px-2 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-[11px] font-bold rounded-xl transition-all flex items-center justify-center gap-1"
          >
            {isPdfBusy ? '⏳ Hazırlanıyor' : '📄 PDF İndir'}
          </button>
          <button
            onClick={() => window.print()}
            title="Islak imzalı resmî çıktı için yazdırma penceresini açar"
            className="min-w-0 truncate px-2 py-2.5 bg-white border border-slate-300 text-slate-700 text-[11px] font-bold rounded-xl transition-all flex items-center justify-center gap-1"
          >
            🖨️ Yazdır
          </button>
          <button
            onClick={handleTeacherShare}
            title="Çizelgeyi WhatsApp vb. ile paylaş"
            className="min-w-0 truncate px-2 py-2.5 bg-white border border-slate-300 text-slate-700 text-[11px] font-bold rounded-xl transition-all flex items-center justify-center gap-1"
          >
            📤 Paylaş
          </button>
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
          schoolName={state.school.okulAdi}
        />
      </div>

      {/* Ana İçerik Alanı */}
      <div className="flex-1 flex flex-col h-full overflow-hidden">
        {/* Üst Global Header (Baskıda gizlenir) */}
        <div className="no-print">
          <Header
            school={state.school}
            activeTab={activeTab}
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
            adminName={adminName}
            adminTitle={adminTitle}
            notifications={state.notifications}
            onOpenScheduler={openSchedulerWithPublishCheck}
            onMarkNotificationRead={handleMarkNotificationRead}
            onDeleteNotification={handleDeleteNotification}
            onClearAllNotifications={handleClearAllNotifications}
            onNotificationClick={handleNotificationClick}
            onOpenNotificationCenter={() => setActiveTab('notifications')}
            cloudSync={cloudSyncInfo}
            onManualSync={() => performCloudCheck(false)}
          />
        </div>

        {/* Scrollable View Area */}
        <main className="flex-1 overflow-y-auto p-6 md:p-8">
          <div className="max-w-7xl mx-auto">
            {isFrozenHost && (
              <div className="mb-6 p-4 rounded-2xl border border-rose-300 bg-rose-50 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p className="text-xs font-bold text-rose-950">Yanlış adrestesiniz — verileriniz burada ayrı tutulur</p>
                  <p className="text-[11px] text-rose-900 mt-0.5 leading-relaxed">
                    Şu an donmuş bir test adresindesiniz ({typeof window !== 'undefined' ? window.location.hostname : ''}).
                    Bu adres <b>ayrı bir tarayıcı deposu</b> kullanır; bu yüzden girdiğiniz veriler diğer adreste görünmez
                    ve eski gibi kalır. Lütfen yalnızca <b>https://nobetpro-ai.vercel.app</b> adresini kullanın.
                  </p>
                </div>
              </div>
            )}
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

            {/* Kayıt durumu: kullanıcı verisinin gerçekten yazıldığını görebilsin */}
            <div className="flex justify-end -mt-2 mb-3">
              <span
                className={`text-[11px] font-bold ${
                  saveStatus === 'error' ? 'text-rose-500' : 'text-emerald-600'
                }`}
                title="Tarayıcı deposuna yazma durumu"
              >
                {saveStatus === 'error'
                  ? '⚠️ Kaydedilemedi'
                  : `✓ Kaydedildi${lastSavedAt ? ' • ' + lastSavedAt : ''}`}
              </span>
            </div>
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
                welcomeName={adminName}
                plan={state.currentPlan}
                teachers={state.teachers}
                areas={state.areas}
                hardRules={state.rules.hard}
                calendar={state.calendar}
                onOpenScheduler={openSchedulerWithPublishCheck}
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
                onOpenScheduler={openSchedulerWithPublishCheck}
                onOpenStaffChangeScheduler={openStaffChangeScheduler}
                onUpdatePlan={handleUpdatePlan}
                onSelectPlanFromArchive={(planId) => {
                  const target = state.savedPlans.find((p) => p.id === planId);
                  if (target) {
                    setState((prev) => {
                      const newSaved = prev.currentPlan && !prev.savedPlans.some((p) => p.id === prev.currentPlan?.id)
                        ? [prev.currentPlan, ...prev.savedPlans]
                        : prev.savedPlans;
                      return { ...prev, currentPlan: target, savedPlans: newSaved };
                    });
                  }
                }}
                onOpenExportForPlan={(planId) => {
                  const target = state.savedPlans.find((p) => p.id === planId);
                  if (target) {
                    setState((prev) => {
                      const newSaved = prev.currentPlan && !prev.savedPlans.some((p) => p.id === prev.currentPlan?.id)
                        ? [prev.currentPlan, ...prev.savedPlans]
                        : prev.savedPlans;
                      return { ...prev, currentPlan: target, savedPlans: newSaved };
                    });
                  }
                  setActiveTab('exportHub');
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
                  // Kullanıcının AÇIK silmesi: G18 bekçisine yasal silme kanıtı olarak
                  // buluta bildirilir (bayat tarayıcıların çizelgeyi geri yazması engellenir).
                  markPlanDeletedForSync(planId);
                  setState((prev) => {
                    const newSaved = prev.savedPlans.filter((p) => p.id !== planId);
                    const newCurrent = prev.currentPlan?.id === planId ? (newSaved[0] || null) : prev.currentPlan;
                    return { ...prev, savedPlans: newSaved, currentPlan: newCurrent };
                  });
                }}
                onClearAllPlans={() => {
                  markPlansDeletedForSync(stateRef.current.savedPlans.map((p) => p.id));
                  setState((prev) => ({ ...prev, savedPlans: [], currentPlan: null }));
                }}
                onNavigateToExport={() => setActiveTab('exportHub')}
                onNavigateToApprovedPlans={() => setActiveTab('approvedPlans')}
                onApplySwap={handleApplySwap}
                timetable={state.timetable}
                onUpdateTeacher={(updatedTeacher) => {
                  setState((prev) => ({
                    ...prev,
                    teachers: prev.teachers.map((t) => (t.id === updatedTeacher.id ? updatedTeacher : t)),
                  }));
                }}
              />
            )}

            {activeTab === 'approvedPlans' && (
              <ApprovedPlansView
                school={state.school}
                currentPlan={state.currentPlan}
                savedPlans={state.savedPlans}
                teachers={state.teachers}
                areas={state.areas}
                onSelectPlan={(planId) => {
                  const target = state.savedPlans.find((p) => p.id === planId);
                  if (target) {
                    setState((prev) => {
                      const newSaved = prev.currentPlan && !prev.savedPlans.some((p) => p.id === prev.currentPlan?.id)
                        ? [prev.currentPlan, ...prev.savedPlans]
                        : prev.savedPlans;
                      return { ...prev, currentPlan: target, savedPlans: newSaved };
                    });
                  }
                }}
                onOpenExportForPlan={(planId) => {
                  const target = state.savedPlans.find((p) => p.id === planId);
                  if (target) {
                    setState((prev) => {
                      const newSaved = prev.currentPlan && !prev.savedPlans.some((p) => p.id === prev.currentPlan?.id)
                        ? [prev.currentPlan, ...prev.savedPlans]
                        : prev.savedPlans;
                      return { ...prev, currentPlan: target, savedPlans: newSaved };
                    });
                  }
                  setActiveTab('exportHub');
                }}
                onNavigateToDutyPlans={() => setActiveTab('dutyPlans')}
                onRecordAuditLog={(action, details) => {
                  setState((prev) => ({
                    ...prev,
                    auditLogs: [
                      {
                        id: generateId(),
                        timestamp: new Date().toISOString(),
                        user: adminName || prev.school.mudurAdi,
                        action,
                        category: 'system',
                        details,
                      },
                      ...prev.auditLogs,
                    ],
                  }));
                }}
              />
            )}

            {activeTab === 'teachers' && (
              <TeachersView
                school={state.school}
                teachers={state.teachers}
                areas={state.areas}
                onUpdateTeachers={(updated) => {
                  setState((prev) => {
                    let updatedCurrent = prev.currentPlan;
                    if (updatedCurrent?.assignments) {
                      const teacherMap = new Map(updated.map((t) => [t.id, t]));
                      const sanitizedAssignments = updatedCurrent.assignments.map((a) => {
                        if (!a.teacherId) return a;
                        const t = teacherMap.get(a.teacherId);
                        if (!t) return a;
                        const isUnavailable = t.availability?.[a.dayOfWeek] === 'unavailable';
                        const hasLeave = t.leaves?.some(
                          (l) => a.date >= l.startDate && a.date <= l.endDate
                        );
                        if ((isUnavailable || hasLeave || !t.active) && a.isLocked) {
                          return { ...a, isLocked: false };
                        }
                        return a;
                      });
                      updatedCurrent = { ...updatedCurrent, assignments: sanitizedAssignments };
                    }
                    return { ...prev, teachers: updated, currentPlan: updatedCurrent };
                  });
                }}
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
                savedPlans={state.savedPlans}
              />
            )}

            {activeTab === 'exportHub' && (
              <ExportHubView
                school={state.school}
                plan={state.currentPlan}
                teachers={state.teachers}
                areas={state.areas}
                calendar={state.calendar}
                savedPlans={state.savedPlans}
                timetable={state.timetable}
                onUpdateTeacher={(updatedTeacher) => {
                  setState((prev) => ({
                    ...prev,
                    teachers: prev.teachers.map((t) => (t.id === updatedTeacher.id ? updatedTeacher : t)),
                  }));
                }}
                onOpenScheduler={() => setIsSchedulerOpen(true)}
                onRegenerateAlternative={handleRegenerateAlternativeFromExportHub}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                  school={state.school}
                  timetable={state.timetable}
                  onUpdateTimetable={(updated) => {
                    const newState = { ...state, timetable: updated };
                    setState(newState);
                    saveState(newState);
                  }}
                auditLogs={state.auditLogs}
                teachers={state.teachers}
                savedPlans={state.savedPlans}
                academicYearArchives={state.academicYearArchives || []}
                onUpdateSchool={(updated) => setState((prev) => ({ ...prev, school: updated }))}
                onExportBackup={() => exportBackup(state)}
                onExportZipBackup={() => exportZipBackup(state)}
                onImportBackup={(content) => {
                  // Açık kullanıcı eylemi: yedekte olmayan onaylı çizelgeler sunucudan da
                  // silinebilir → bir sonraki gönderim için tek seferlik onay bayrağı.
                  acknowledgeNextDataLoss();
                  setState((prev) => importBackupData(content, prev));
                }}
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
                onRestoreRoster={(id) => {
                  // ÖNEMLİ: setState updater'ı React tarafından GECİKMELİ çalıştırılır.
                  // Bu yüzden geri yükleme, mevcut `state` ile SENKRON yapılır.
                  const res = restoreRosterHistory(id, state);
                  if (res.ok) {
                    setState(res.state);
                    setActiveTab('teachers');
                    alert(
                      `Kadro geçmişi geri yüklendi ✅\n\nGeri yüklenen kadro: ${res.teacherCount} öğretmen.\nÖğretmenler sayfasından kontrol edebilirsiniz.`
                    );
                  } else if (res.reason === 'no-history') {
                    alert(
                      'Henüz kaydedilmiş bir kadro sürümü yok.\n\nSürümler, kadroda/alanlarda değişiklik yaptıkça otomatik oluşur. Bir değişiklik yapıp tekrar deneyin.'
                    );
                  } else if (res.reason === 'empty-entry') {
                    alert('Bu sürümde kayıtlı öğretmen bulunmuyor; geri yüklenemedi. Başka bir sürümü deneyin.');
                  } else {
                    alert('Seçilen sürüm bulunamadı. Sayfayı yenileyip listeyi tekrar açın.');
                  }
                }}
                appState={state}
                onRestoreFromGithub={(json) => {
                  acknowledgeNextDataLoss();
                  setState((prev) => importBackupData(json, prev));
                  setActiveTab('dashboard');
                }}
                onYearRollover={(options) => {
                  let summary: YearRolloverSummary | undefined;
                  const prev = stateRef.current;
                  const result = performYearRollover(prev, options);
                  summary = result.summary;
                  // Arşivlenip listeden çıkan çizelgeler = kullanıcının açık kararı →
                  // G18 bekçisine silme kanıtı olarak bildirilir.
                  const before = new Set(prev.savedPlans.map((p) => p.id));
                  if (prev.currentPlan) before.add(prev.currentPlan.id);
                  const after = new Set(result.state.savedPlans.map((p) => p.id));
                  if (result.state.currentPlan) after.add(result.state.currentPlan.id);
                  markPlansDeletedForSync([...before].filter((id) => !after.has(id)));
                  setState(result.state);
                  return summary;
                }}
                cloudSyncInfo={cloudSyncInfo}
                onCloudPull={() => performCloudCheck(false)}
                onCloudPush={() => {
                  if (state.teachers && state.teachers.length > 0) {
                    pushCloudState(stateRef.current, true).catch(() => {});
                  }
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
        defaultStaffChangeMode={schedulerStaffChangeMode}
        teachers={state.teachers}
        areas={state.areas}
        calendar={state.calendar}
        rules={state.rules}
        savedPlans={state.savedPlans}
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
