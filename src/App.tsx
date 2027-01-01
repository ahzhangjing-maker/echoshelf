import type React from 'react';
import { CloudConsentDialog } from './components/CloudConsentDialog';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  AudioWaveform,
  BarChart3,
  Bookmark,
  BookOpen,
  Brain,
  Compass,
  Download,
  Drama,
  FolderPlus,
  Headphones,
  Info,
  Loader2,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  Rss,
  Search,
  Settings,
  Trophy,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { GithubMark } from './components/GithubMark';
import { EchoShelfProvider, useEchoShelf } from './context/EchoShelfContext';
import { MusicPlayerProvider, useMusicPlayer } from './context/MusicPlayerContext';
import type { ActiveTab } from './types/book';
import { BookshelfView } from './views/BookshelfView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MiniPlayer } from './components/MiniPlayer';
import { BrandLogo } from './components/BrandLogo';
import { CrossPillarResumeStrip } from './components/CrossPillarResumeStrip';
import { GlobalDropOverlay } from './components/GlobalDropOverlay';
import { ToastStack } from './components/ToastStack';
import { loadAllHighlights } from './reader/readerLight';

const DesktopMiniBarWindowApp = lazy(() =>
  import('./components/FloatingMiniBar').then((m) => ({ default: m.DesktopMiniBarWindowApp }))
);
const WebFloatingMiniBar = lazy(() =>
  import('./components/FloatingMiniBar').then((m) => ({ default: m.WebFloatingMiniBar }))
);
const DesktopLyricsWindowApp = lazy(() =>
  import('./components/DesktopLyricsBar').then((m) => ({ default: m.DesktopLyricsWindowApp }))
);
const WebFloatingLyricsBar = lazy(() =>
  import('./components/DesktopLyricsBar').then((m) => ({ default: m.WebFloatingLyricsBar }))
);
const DesktopLyricsSyncBridge = lazy(() =>
  import('./components/DesktopLyricsBar').then((m) => ({ default: m.DesktopLyricsSyncBridge }))
);
import { isTauriDesktop } from './utils/nativeFetch';
import { triggerHaptic } from './utils/haptics';
import { parsePwaLaunchParams } from './utils/pwaLaunch';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import type { I18nKey } from './i18n';

const ONBOARDING_STORAGE_KEY = 'echoshelf_onboarding_done_v2';
const SIDEBAR_COLLAPSED_KEY = 'echoshelf_sidebar_collapsed_v1';

const ImmersiveMusicModal = lazy(() =>
  import('./components/ImmersiveMusicModal').then((m) => ({ default: m.ImmersiveMusicModal }))
);
const FullPlayerModal = lazy(() =>
  import('./components/FullPlayerModal').then((m) => ({ default: m.FullPlayerModal }))
);
const BookReaderModal = lazy(() =>
  import('./components/BookReaderModal').then((m) => ({ default: m.BookReaderModal }))
);
const QuickNoteModal = lazy(() =>
  import('./components/QuickNoteModal').then((m) => ({ default: m.QuickNoteModal }))
);
const PreferencesModal = lazy(() =>
  import('./components/PreferencesModal').then((m) => ({ default: m.PreferencesModal }))
);
const OnboardingModal = lazy(() =>
  import('./components/OnboardingModal').then((m) => ({ default: m.OnboardingModal }))
);
const InstallAppModal = lazy(() =>
  import('./components/InstallAppModal').then((m) => ({ default: m.InstallAppModal }))
);
const UpdateModal = lazy(() =>
  import('./components/UpdateModal').then((m) => ({ default: m.UpdateModal }))
);
const AboutModal = lazy(() =>
  import('./components/AboutModal').then((m) => ({ default: m.AboutModal }))
);
const CommandPaletteModal = lazy(() =>
  import('./components/CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal }))
);
const KeyboardShortcutsModal = lazy(() =>
  import('./components/KeyboardShortcutsModal').then((m) => ({ default: m.KeyboardShortcutsModal }))
);
const StorageManagerModal = lazy(() =>
  import('./components/StorageManagerModal').then((m) => ({ default: m.StorageManagerModal }))
);

const AudiobooksView = lazy(() =>
  import('./views/AudiobooksView').then((m) => ({ default: m.AudiobooksView }))
);
const PodcastsView = lazy(() =>
  import('./views/PodcastsView').then((m) => ({ default: m.PodcastsView }))
);
const SettingsView = lazy(() =>
  import('./views/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const ImmersivePlayerView = lazy(() =>
  import('./views/ImmersivePlayerView').then((m) => ({ default: m.ImmersivePlayerView }))
);
const MusicView = lazy(() =>
  import('./views/MusicView').then((m) => ({ default: m.MusicView }))
);
const DiscoverView = lazy(() =>
  import('./views/DiscoverView').then((m) => ({ default: m.DiscoverView }))
);
const RankingsView = lazy(() =>
  import('./views/RankingsView').then((m) => ({ default: m.RankingsView }))
);
const ImportSourcesView = lazy(() =>
  import('./views/ImportSourcesView').then((m) => ({ default: m.ImportSourcesView }))
);
const VoiceWorkshopView = lazy(() =>
  import('./views/VoiceWorkshopView').then((m) => ({ default: m.VoiceWorkshopView }))
);
const StudioView = lazy(() =>
  import('./views/StudioView').then((m) => ({ default: m.StudioView }))
);
const DramaView = lazy(() =>
  import('./views/DramaView').then((m) => ({ default: m.DramaView }))
);
const CompanionView = lazy(() =>
  import('./views/CompanionView').then((m) => ({ default: m.CompanionView }))
);
const NotesView = lazy(() =>
  import('./views/NotesView').then((m) => ({ default: m.NotesView }))
);
const StatsView = lazy(() =>
  import('./views/StatsView').then((m) => ({ default: m.StatsView }))
);
import {
  checkForAppUpdate,
  type AvailableUpdateInfo,
} from './utils/updater';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type PrimaryPillarId = 'shelf' | 'audiobooks' | 'podcasts' | 'music' | 'settings';

interface PrimaryPillarItem {
  id: PrimaryPillarId;
  labelKey: I18nKey;
  shortKey: I18nKey;
  icon: React.ComponentType<{ className?: string }>;
  memberTabs: ActiveTab[];
}

const PRIMARY_PILLARS: PrimaryPillarItem[] = [
  {
    id: 'shelf',
    labelKey: 'nav.pillar.reading',
    shortKey: 'nav.pillar.readingShort',
    icon: BookOpen,
    memberTabs: ['shelf', 'import', 'notes', 'rankings', 'discover', 'companion'],
  },
  {
    id: 'audiobooks',
    labelKey: 'nav.pillar.audiobooks',
    shortKey: 'nav.pillar.audiobooksShort',
    icon: Headphones,
    memberTabs: ['audiobooks', 'player', 'voices', 'studio', 'drama'],
  },
  {
    id: 'podcasts',
    labelKey: 'nav.pillar.podcasts',
    shortKey: 'nav.pillar.podcastsShort',
    icon: Rss,
    memberTabs: ['podcasts'],
  },
  {
    id: 'music',
    labelKey: 'nav.pillar.music',
    shortKey: 'nav.pillar.musicShort',
    icon: Music,
    memberTabs: ['music'],
  },
  {
    id: 'settings',
    labelKey: 'nav.pillar.settings',
    shortKey: 'nav.pillar.settingsShort',
    icon: Settings,
    memberTabs: ['settings', 'stats'],
  },
];

interface SubNavItem {
  id: ActiveTab;
  labelKey: I18nKey;
  icon: React.ComponentType<{ className?: string }>;
}

const PILLAR_SUB_NAV: Partial<Record<PrimaryPillarId, SubNavItem[]>> = {
  shelf: [
    { id: 'shelf', labelKey: 'nav.sub.shelf', icon: BookOpen },
    { id: 'import', labelKey: 'nav.sub.import', icon: FolderPlus },
    { id: 'notes', labelKey: 'nav.sub.notes', icon: Bookmark },
    { id: 'rankings', labelKey: 'nav.sub.rankings', icon: Trophy },
    { id: 'discover', labelKey: 'nav.sub.discover', icon: Compass },
    { id: 'companion', labelKey: 'nav.sub.companion', icon: Brain },
  ],
  audiobooks: [
    { id: 'audiobooks', labelKey: 'nav.sub.audiobooks', icon: Headphones },
    { id: 'voices', labelKey: 'nav.sub.voices', icon: AudioWaveform },
    { id: 'studio', labelKey: 'nav.sub.studio', icon: Wrench },
    { id: 'drama', labelKey: 'nav.sub.drama', icon: Drama },
  ],
  settings: [
    { id: 'settings', labelKey: 'nav.sub.settings', icon: Settings },
    { id: 'stats', labelKey: 'nav.sub.stats', icon: BarChart3 },
  ],
};

function resolveActivePillar(tab: ActiveTab): PrimaryPillarId {
  for (const pillar of PRIMARY_PILLARS) {
    if (pillar.memberTabs.includes(tab)) return pillar.id;
  }
  return 'shelf';
}

const AppShell: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    settings,
    t,
    notes,
    books,
    activeBook,
    activeChapter,
    showFloatingMiniBar,
    isPlaying,
    isPlayerExpanded,
    setIsPlayerExpanded,
    readerBookId,
    closeBookReader,
    openQuickNoteModal,
    setOpenQuickNoteModal,
    storageQuotaExceeded,
    storageErrorDismissed,
    dismissStorageError,
    showToast,
  } = useEchoShelf();
  const {
    currentTrack: currentMusicTrack,
    isPlaying: isMusicPlaying,
    immersiveOpen: musicImmersiveOpen,
    closeImmersive: closeMusicImmersive,
    desktopLyricsOpen,
  } = useMusicPlayer();
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showAboutModal, setShowAboutModal] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showStorageManagerModal, setShowStorageManagerModal] = useState(false);
  const [showPreferencesModal, setShowPreferencesModal] = useState(false);
  const [showOnboardingModal, setShowOnboardingModal] = useState<boolean>(() => {
    try {
      return !localStorage.getItem(ONBOARDING_STORAGE_KEY);
    } catch {
      return false;
    }
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch {
      // ignore storage errors
    }
    return typeof window !== 'undefined' && window.innerWidth >= 768 && window.innerWidth < 1100;
  });
  const toggleSidebarCollapsed = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };
  const [updateInfo, setUpdateInfo] = useState<AvailableUpdateInfo | null>(null);
  const isOnline = useOnlineStatus();
  // Compute highlight count once per relevant state change instead of parsing localStorage 7x inside nav.map()
  const totalNotesBadge = useMemo(
    () => notes.length + loadAllHighlights().length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [notes.length, readerBookId, activeTab]
  );
  const podcastCount = useMemo(
    () => books.filter((b) => b.sourceKind === 'rss').length,
    [books]
  );
  // Hoisted out of PRIMARY_PILLARS.map(): previously recomputed by books.filter()
  // on every pillar iteration (5x per sidebar render). Mirrors podcastCount above.
  const readingBookCount = useMemo(
    () =>
      books.filter(
        (b) =>
          b.sourceKind !== 'rss' &&
          b.sourceKind !== 'local-audio' &&
          b.sourceKind !== 'audiobookshelf' &&
          b.sourceKind !== 'librivox' &&
          b.sourceKind !== 'studio-synthesized'
      ).length,
    [books]
  );
  const activePillar = resolveActivePillar(activeTab);
  const subNavItems = PILLAR_SUB_NAV[activePillar];

  const isRunningStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      '__TAURI_INTERNALS__' in window ||
      '__TAURI__' in window ||
      'Capacitor' in window);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // Handle PWA Shortcuts (`?tab=...`) & Web Share Target (`?share_url=...&share_text=...`)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.location.search) return;
    const parsed = parsePwaLaunchParams(window.location.search);
    if (!parsed.tab && !parsed.sharedUrl && !parsed.sharedText) return;
    if (parsed.tab) setActiveTab(parsed.tab);
    if (parsed.sharedUrl || parsed.sharedText) {
      try {
        sessionStorage.setItem(
          'echoshelf_pending_share_v1',
          JSON.stringify({
            url: parsed.sharedUrl ?? '',
            text: parsed.sharedText ?? '',
            title: parsed.sharedTitle ?? '',
          })
        );
      } catch {
        // ignore storage errors
      }
      showToast(t('pwa.sharedReceived'), 'info');
    }
    try {
      const cleanUrl = `${window.location.pathname}${window.location.hash}`;
      window.history.replaceState({}, '', cleanUrl);
    } catch {
      // ignore history errors
    }
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('__TAURI_INTERNALS__' in window)) return;
    const onLinkClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest('a[href]') as HTMLAnchorElement | null;
      if (!anchor) return;
      const href = anchor.getAttribute('href') || '';
      if (/^https?:\/\//i.test(href) && anchor.target === '_blank') {
        e.preventDefault();
        void import('@tauri-apps/plugin-opener')
          .then(({ openUrl }) => openUrl(href))
          .catch(() => window.open(href, '_blank'));
      }
    };
    document.addEventListener('click', onLinkClick);
    return () => document.removeEventListener('click', onLinkClick);
  }, []);

  useEffect(() => {
    // Respect the user's "auto check for updates on startup" preference (P2-07):
    // when disabled, no background update request is made at launch.
    if (settings.autoCheckUpdate === false) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void checkForAppUpdate()
        .then((res) => {
          if (cancelled) return;
          setUpdateInfo(res);
          if (res.hasUpdate && !res.ignored) {
            showToast(t('update.newVersionToast', { version: res.latestVersion }), 'info');
          }
        })
        .catch(() => {});
    }, 3500);

    const onPwaReady = () => {
      void checkForAppUpdate({ force: true })
        .then((res) => {
          if (!cancelled) setUpdateInfo({ ...res, hasUpdate: true });
        })
        .catch(() => {});
    };
    window.addEventListener('echoshelf-pwa-update-ready', onPwaReady);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      window.removeEventListener('echoshelf-pwa-update-ready', onPwaReady);
    };
  }, [settings.autoCheckUpdate]);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'b') {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        toggleSidebarCollapsed();
        return;
      }
      if (e.key === '?' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        if (
          target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
        ) {
          return;
        }
        e.preventDefault();
        setShowShortcutsModal((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  useEffect(() => {
    const win = window as Window & { __echoShelfHandleBack?: () => boolean };
    win.__echoShelfHandleBack = () => {
      if (showShortcutsModal) {
        setShowShortcutsModal(false);
        return true;
      }
      if (showStorageManagerModal) {
        setShowStorageManagerModal(false);
        return true;
      }
      if (readerBookId) {
        closeBookReader();
        return true;
      }
      if (musicImmersiveOpen) {
        closeMusicImmersive();
        return true;
      }
      if (showCommandPalette) {
        setShowCommandPalette(false);
        return true;
      }
      if (openQuickNoteModal) {
        setOpenQuickNoteModal(false);
        return true;
      }
      if (showOnboardingModal) {
        setShowOnboardingModal(false);
        return true;
      }
      if (showPreferencesModal) {
        setShowPreferencesModal(false);
        return true;
      }
      if (showAboutModal) {
        setShowAboutModal(false);
        return true;
      }
      if (showUpdateModal) {
        setShowUpdateModal(false);
        return true;
      }
      if (showInstallModal) {
        setShowInstallModal(false);
        return true;
      }
      if (isPlayerExpanded) {
        setIsPlayerExpanded(false);
        return true;
      }
      if (activeTab !== 'shelf') {
        setActiveTab('shelf');
        return true;
      }
      return false;
    };
    return () => {
      delete win.__echoShelfHandleBack;
    };
  }, [
    activeTab,
    closeBookReader,
    closeMusicImmersive,
    isPlayerExpanded,
    readerBookId,
    musicImmersiveOpen,
    openQuickNoteModal,
    setActiveTab,
    setIsPlayerExpanded,
    setOpenQuickNoteModal,
    showAboutModal,
    showCommandPalette,
    showShortcutsModal,
    showStorageManagerModal,
    showInstallModal,
    showOnboardingModal,
    showPreferencesModal,
    showUpdateModal,
  ]);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
    setShowInstallModal(false);
  };

  // Reserve sufficient bottom padding when Unified MiniPlayer is visible so shelf/content is never obscured
  const isAudioPillar =
    activeTab === 'audiobooks' || activeTab === 'podcasts' || activeTab === 'music';
  const hasFloatingMini =
    (Boolean(currentMusicTrack) || Boolean(activeBook) || isAudioPillar) && activeTab !== 'player';
  const mainBottomPad =
    activeTab === 'player' && !hasFloatingMini
      ? 'pb-20 md:pb-6'
      : hasFloatingMini
        ? 'pb-48 md:pb-32'
        : 'pb-24 md:pb-10';

  return (
    <div
      className="min-h-[100dvh] w-full max-w-full min-w-0 overflow-x-clip flex flex-col md:flex-row"
      style={{
        backgroundColor: 'var(--bg-app)',
        color: 'var(--text-primary)',
        ['--sidebar-width' as string]: sidebarCollapsed ? '4.5rem' : '15rem',
      }}
    >
      <a href="#main-content" className="skip-to-content">
        {t('skip.content')}
      </a>

      {/* Desktop / Tablet Collapsible Sidebar */}
      <aside
        aria-label={t('app.navAria')}
        className={`hidden md:flex md:flex-col md:fixed md:inset-y-0 border-r py-3 justify-between z-20 overflow-y-auto transition-[width,padding] duration-200 ${
          sidebarCollapsed ? 'md:w-[72px] px-2 items-center' : 'md:w-60 px-3'
        }`}
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className={sidebarCollapsed ? 'w-full space-y-2.5 flex flex-col items-center' : 'space-y-2.5'}>
          {/* Brand Logo & Sidebar Collapse Toggle */}
          <div className={sidebarCollapsed ? 'flex flex-col items-center gap-1.5 w-full' : 'flex items-center justify-between gap-1 w-full'}>
            <button
              type="button"
              onClick={() => setShowAboutModal(true)}
              title={t('app.aboutTitle')}
              className={`flex items-center rounded-xl text-left hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer ${
                sidebarCollapsed ? 'justify-center p-1.5' : 'flex-1 min-w-0 gap-2.5 px-2 py-1'
              }`}
            >
              <BrandLogo size={sidebarCollapsed ? 32 : 36} className="drop-shadow-xs shrink-0" decorative />
              {!sidebarCollapsed && (
                <div className="min-w-0 flex-1 pr-1">
                  <h1 className="font-brand font-bold text-[16px] leading-none tracking-tight">
                    EchoShelf
                  </h1>
                  <p className="text-[10px] mt-1 leading-tight truncate" style={{ color: 'var(--text-muted)' }}>
                    {t('app.subtitle')}
                  </p>
                </div>
              )}
            </button>
            <button
              type="button"
              onClick={toggleSidebarCollapsed}
              title={sidebarCollapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
              aria-label={sidebarCollapsed ? t('nav.expandSidebar') : t('nav.collapseSidebar')}
              className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0"
              style={{ color: 'var(--text-muted)' }}
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Quick Command Palette Trigger (Ctrl/Cmd + K) */}
          <button
            type="button"
            onClick={() => setShowCommandPalette(true)}
            title={`${t('app.searchPlaceholder')} (⌘K)`}
            aria-label={t('app.searchPlaceholder')}
            className={`w-full flex items-center rounded-xl border text-xs cursor-pointer hover:border-[var(--accent)] transition-colors ${
              sidebarCollapsed ? 'justify-center p-2' : 'justify-between gap-2 px-3 py-1.5'
            }`}
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Search className="w-3.5 h-3.5 shrink-0" />
              {!sidebarCollapsed && <span className="truncate">{t('app.searchPlaceholder')}</span>}
            </span>
            {!sidebarCollapsed && (
              <kbd
                className="text-[10px] px-1.5 py-0.5 rounded font-mono shrink-0"
                style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
              >
                ⌘K
              </kbd>
            )}
          </button>

          {/* Primary 5-Pillar Navigation */}
          <nav aria-label={t('app.coreNavAria')} className="w-full space-y-1 pt-1">
            {PRIMARY_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              const isActive = activePillar === pillar.id;
              const label = t(pillar.labelKey);
              const isPlayingPodcast = isPlaying && activeBook?.sourceKind === 'rss';
              const isPlayingAudiobook = isPlaying && activeBook?.sourceKind !== 'rss';
              const badge =
                pillar.id === 'shelf'
                  ? readingBookCount
                  : pillar.id === 'podcasts' && podcastCount > 0
                    ? podcastCount
                    : null;

              return (
                <button
                  key={pillar.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  title={sidebarCollapsed ? label : undefined}
                  aria-label={sidebarCollapsed ? label : undefined}
                  onClick={() => setActiveTab(pillar.id)}
                  className={`relative w-full flex items-center rounded-xl text-[14px] transition-colors cursor-pointer ${
                    sidebarCollapsed ? 'justify-center py-2.5' : 'justify-between px-3 py-2.5'
                  } ${
                    isActive ? 'font-semibold' : 'font-medium hover:bg-[var(--bg-elevated)]'
                  }`}
                  style={
                    isActive
                      ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }
                      : { backgroundColor: 'transparent', color: 'var(--text-secondary)' }
                  }
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                  )}
                  <span className="flex items-center gap-3">
                    <Icon className="w-[18px] h-[18px] shrink-0" />
                    {!sidebarCollapsed && <span>{label}</span>}
                  </span>
                  {sidebarCollapsed ? (
                    pillar.id === 'audiobooks' && isPlayingAudiobook ? (
                      <span className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
                    ) : pillar.id === 'podcasts' && isPlayingPodcast ? (
                      <span
                        className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full animate-pulse"
                        style={{ backgroundColor: 'var(--brand-terracotta)' }}
                      />
                    ) : pillar.id === 'music' && isMusicPlaying ? (
                      <span
                        className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full animate-pulse"
                        style={{ backgroundColor: 'var(--brand-coral)' }}
                      />
                    ) : null
                  ) : pillar.id === 'audiobooks' && isPlayingAudiobook ? (
                    <span className="w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse" />
                  ) : pillar.id === 'podcasts' && isPlayingPodcast ? (
                    <span
                      className="w-2 h-2 rounded-full animate-pulse"
                      style={{ backgroundColor: 'var(--brand-terracotta)' }}
                    />
                  ) : pillar.id === 'music' && isMusicPlaying ? (
                    <span
                      className="w-2 h-2 rounded-full animate-pulse"
                      style={{ backgroundColor: 'var(--brand-coral)' }}
                    />
                  ) : (
                    badge !== null && (
                      <span
                        className="text-[11px] px-1.5 py-0.5 rounded-full font-tabular"
                        style={{
                          backgroundColor: isActive ? 'var(--accent)' : 'var(--bg-elevated)',
                          color: isActive ? '#fff' : 'var(--text-muted)',
                        }}
                      >
                        {badge}
                      </span>
                    )
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Minimal Sidebar Footer — Appearance, Language & Updates live inside Settings */}
        {sidebarCollapsed ? (
          <div className="w-full flex flex-col items-center gap-1.5 pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            {!isOnline && (
              <div
                role="status"
                title={t('app.offlineHint')}
                className="p-1.5 rounded-lg"
                style={{ backgroundColor: 'color-mix(in srgb, #f59e0b 14%, var(--bg-elevated))' }}
              >
                <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300" />
              </div>
            )}
            {updateInfo?.hasUpdate && !updateInfo.ignored && (
              <button
                type="button"
                onClick={() => setShowUpdateModal(true)}
                title={t('update.newVersionShort', { version: updateInfo.latestVersion })}
                aria-label={t('update.newVersionShort', { version: updateInfo.latestVersion })}
                className="relative p-2 rounded-xl hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
                style={{ color: 'var(--accent-text)' }}
              >
                <Download className="w-4 h-4" />
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAboutModal(true)}
              title={t('nav.about')}
              aria-label={t('nav.about')}
              className="p-2 rounded-xl hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Info className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="space-y-2 pt-3 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            {updateInfo?.hasUpdate && !updateInfo.ignored && (
              <button
                type="button"
                onClick={() => setShowUpdateModal(true)}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer hover:brightness-95 transition-all"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'color-mix(in srgb, var(--accent) 28%, transparent)',
                  color: 'var(--accent-text)',
                }}
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {t('update.newVersionShort', { version: updateInfo.latestVersion })}
                </span>
              </button>
            )}
            {!isOnline && (
              <div
                role="status"
                title={t('app.offlineHint')}
                className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-[11px] font-medium"
                style={{
                  backgroundColor: 'color-mix(in srgb, #f59e0b 14%, var(--bg-elevated))',
                  color: 'var(--text-primary)',
                  border: '1px solid color-mix(in srgb, #f59e0b 32%, transparent)',
                }}
              >
                <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-300" />
                <span className="truncate">{t('app.offlineBadge')}</span>
              </div>
            )}
            {!isRunningStandalone && (
              <button
                type="button"
                onClick={() => setShowInstallModal(true)}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer hover:brightness-95 transition-all"
                style={{
                  backgroundColor: 'var(--accent-soft)',
                  borderColor: 'color-mix(in srgb, var(--accent) 28%, transparent)',
                  color: 'var(--accent-text)',
                }}
              >
                <Download className="w-3.5 h-3.5" />
                <span>{installPrompt ? t('install.cta') : t('install.clients')}</span>
              </button>
            )}
            <div
              className="flex items-center justify-between px-1 text-[11px] gap-1 whitespace-nowrap"
              style={{ color: 'var(--text-muted)' }}
            >
              <a
                href="https://github.com/ahzhangjing-maker/echoshelf"
                target="_blank"
                rel="noreferrer"
                title={t('app.repoTitle')}
                className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-md hover:bg-[var(--bg-elevated)] hover:text-[var(--accent-text)] transition-colors"
              >
                <GithubMark className="w-3.5 h-3.5" />
                <span>GitHub</span>
              </a>
              <button
                type="button"
                onClick={() => setShowAboutModal(true)}
                title={t('nav.about')}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors whitespace-nowrap"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Info className="w-3 h-3 shrink-0" />
                <span>{t('app.about')}</span>
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Header */}
      <header
        className="md:hidden sticky top-0 z-20 flex items-center justify-between px-4 pb-2.5 pt-safe border-b backdrop-blur-md min-w-0 max-w-full"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <button
          type="button"
          onClick={() => setShowAboutModal(true)}
          className="flex items-center gap-2 cursor-pointer min-w-0"
          aria-label={t('app.aboutTitle')}
        >
          <BrandLogo size={28} decorative />
          <div className="flex items-baseline gap-1.5">
            <span className="font-brand font-bold text-base tracking-tight">EchoShelf</span>
            <span className="text-[11px] font-medium" style={{ color: 'var(--accent-text)' }}>
              {t('app.brandEcho')}
            </span>
          </div>
        </button>

        <div className="flex items-center gap-1.5 min-w-0 justify-end">
          <button
            type="button"
            onClick={() => setShowCommandPalette(true)}
            aria-label={t('app.searchPlaceholder')}
            title={t('app.searchPlaceholder')}
            className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-xl hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer shrink-0"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Search className="w-4 h-4" />
          </button>
          {updateInfo?.hasUpdate && !updateInfo.ignored && (
            <button
              type="button"
              onClick={() => setShowUpdateModal(true)}
              title={t('update.newVersionShort', { version: updateInfo.latestVersion })}
              className="inline-flex items-center gap-1 px-2.5 min-h-8 rounded-xl text-[11px] font-semibold border cursor-pointer shrink-0"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'color-mix(in srgb, var(--accent) 28%, transparent)',
                color: 'var(--accent-text)',
              }}
            >
              <Download className="w-3 h-3 shrink-0" />
              <span className="whitespace-nowrap">
                {t('update.newVersionBadge', { version: updateInfo.latestVersion })}
              </span>
            </button>
          )}
          {!isOnline && (
            <span
              role="status"
              title={t('app.offlineHint')}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold"
              style={{
                backgroundColor: 'color-mix(in srgb, #f59e0b 15%, var(--bg-elevated))',
                color: '#d97706',
              }}
            >
              <WifiOff className="w-3 h-3" />
              <span>{t('app.offlineBadge')}</span>
            </span>
          )}
          {!isRunningStandalone && (
            <button
              type="button"
              onClick={() => setShowInstallModal(true)}
              className="inline-flex items-center gap-1.5 px-3 min-h-9 rounded-xl text-xs font-semibold border cursor-pointer hover:brightness-95 transition-all"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'color-mix(in srgb, var(--accent) 28%, transparent)',
                color: 'var(--accent-text)',
              }}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('install.short')}</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main
        id="main-content"
        className={`flex-1 min-w-0 echo-main-offset px-3 sm:px-6 lg:px-8 pt-4 sm:pt-5 pb-main-safe ${mainBottomPad}`}
      >
        <div
          className={`w-full min-w-0 mx-auto ${
            activeTab === 'player' ? 'max-w-[1440px]' : 'max-w-7xl'
          }`}
        >
        {!isOnline &&
          (activeTab === 'discover' ||
            activeTab === 'rankings' ||
            activeTab === 'podcasts' ||
            activeTab === 'import') && (
            <div
              role="status"
              className="mb-4 flex items-center gap-2 px-3.5 py-2.5 rounded-2xl border text-xs font-medium"
              style={{
                backgroundColor: 'color-mix(in srgb, #f59e0b 12%, var(--bg-surface))',
                borderColor: 'color-mix(in srgb, #f59e0b 32%, transparent)',
                color: 'var(--text-primary)',
              }}
            >
              <WifiOff className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-300" />
              <span>{t('app.offlineHint')}</span>
            </div>
          )}
        {subNavItems && subNavItems.length > 1 && (
          <nav
            aria-label={t('nav.sub.ariaLabel')}
            className="no-scrollbar echo-scroll-fade-x flex items-center gap-1 min-w-0 max-w-full overflow-x-auto overscroll-x-contain pt-1 pb-2 pr-5 sm:pr-0 mb-3.5 border-b"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {subNavItems.map((sub) => {
              const SubIcon = sub.icon;
              const isSubActive = activeTab === sub.id;
              const subBadge = sub.id === 'notes' && totalNotesBadge > 0 ? totalNotesBadge : null;
              return (
                <button
                  key={sub.id}
                  type="button"
                  aria-current={isSubActive ? 'page' : undefined}
                  onClick={() => {
                    triggerHaptic('selection');
                    setActiveTab(sub.id);
                  }}
                  className="relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer hover:bg-[var(--bg-elevated)]"
                  style={
                    isSubActive
                      ? {
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent-text)',
                          fontWeight: 600,
                        }
                      : {
                          backgroundColor: 'transparent',
                          color: 'var(--text-secondary)',
                          fontWeight: 500,
                        }
                  }
                >
                  <SubIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{t(sub.labelKey)}</span>
                  {subBadge !== null && (
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded-full font-tabular"
                      style={{
                        backgroundColor: isSubActive ? 'var(--accent)' : 'var(--bg-elevated)',
                        color: isSubActive ? '#fff' : 'var(--text-muted)',
                      }}
                    >
                      {subBadge}
                    </span>
                  )}
                  {isSubActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-2.5 right-2.5 h-[2px] rounded-full"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                  )}
                </button>
              );
            })}
          </nav>
        )}
        {activeTab === 'shelf' && (
          <div className="mb-4">
            <CrossPillarResumeStrip />
          </div>
        )}

        <ErrorBoundary onReset={() => setActiveTab('shelf')}>
          <Suspense
            fallback={
              <div className="py-20 flex flex-col items-center justify-center gap-3">
                <BrandLogo size={42} className="opacity-90" decorative />
                <div className="inline-flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent-text)]" />
                  <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {t('loading.module')}
                  </span>
                </div>
              </div>
            }
          >
            {activeTab === 'shelf' && (
              <div key="shelf" className="animate-view-fade">
                <BookshelfView
                  hideContinueCard
                  onOpenSearch={() => setShowCommandPalette(true)}
                  onOpenPreferences={() => setActiveTab('settings')}
                />
              </div>
            )}
            {activeTab === 'audiobooks' && <div key="audiobooks" className="animate-view-fade"><AudiobooksView /></div>}
            {activeTab === 'podcasts' && <div key="podcasts" className="animate-view-fade"><PodcastsView /></div>}
            {activeTab === 'player' && <div key="player" className="animate-view-fade"><ImmersivePlayerView /></div>}
            {activeTab === 'music' && <div key="music" className="animate-view-fade"><MusicView /></div>}
            {activeTab === 'settings' && (
              <div key="settings" className="animate-view-fade">
                <SettingsView
                  onOpenAbout={() => setShowAboutModal(true)}
                  onOpenUpdate={() => setShowUpdateModal(true)}
                  onOpenInstall={!isRunningStandalone ? () => setShowInstallModal(true) : undefined}
                  onOpenStorageManager={() => setShowStorageManagerModal(true)}
                  onReplayOnboarding={() => setShowOnboardingModal(true)}
                  updateInfo={updateInfo}
                  onUpdateInfoChange={(next) => setUpdateInfo(next)}
                />
              </div>
            )}
            {activeTab === 'rankings' && <div key="rankings" className="animate-view-fade"><RankingsView /></div>}
            {activeTab === 'discover' && <div key="discover" className="animate-view-fade"><DiscoverView /></div>}
            {activeTab === 'import' && <div key="import" className="animate-view-fade"><ImportSourcesView /></div>}
            {activeTab === 'voices' && <div key="voices" className="animate-view-fade"><VoiceWorkshopView /></div>}
            {activeTab === 'studio' && <div key="studio" className="animate-view-fade"><StudioView /></div>}
            {activeTab === 'drama' && <div key="drama" className="animate-view-fade"><DramaView /></div>}
            {activeTab === 'companion' && <div key="companion" className="animate-view-fade"><CompanionView /></div>}
            {activeTab === 'notes' && <div key="notes" className="animate-view-fade"><NotesView /></div>}
            {activeTab === 'stats' && <div key="stats" className="animate-view-fade"><StatsView /></div>}
          </Suspense>
        </ErrorBoundary>
        </div>
      </main>

      {/* Mobile Bottom Tab Bar — 5 Primary Pillars */}
      <nav
        aria-label={t('app.mobileNavAria')}
        className="md:hidden fixed bottom-0 inset-x-0 z-20 border-t grid grid-cols-5 pt-1.5 pb-safe px-1 backdrop-blur-md max-w-full overflow-hidden"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 95%, transparent)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {PRIMARY_PILLARS.map((pillar) => {
          const Icon = pillar.icon;
          const isActive = activePillar === pillar.id;
          return (
            <button
              key={pillar.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => {
                triggerHaptic('selection');
                if (isActive) {
                  if (activeTab !== pillar.id) {
                    setActiveTab(pillar.id);
                  }
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                  document.documentElement.scrollTo?.({ top: 0, behavior: 'smooth' });
                  const mainEl = document.getElementById('main-content');
                  if (mainEl && typeof mainEl.scrollTo === 'function') {
                    mainEl.scrollTo({ top: 0, behavior: 'smooth' });
                  }
                } else {
                  setActiveTab(pillar.id);
                }
              }}
              className="relative flex flex-col items-center justify-center py-1 gap-0.5 text-[10px] font-medium cursor-pointer transition-colors min-w-0"
              style={{ color: isActive ? 'var(--accent-text)' : 'var(--text-muted)' }}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-6 h-[2.5px] rounded-full"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
              )}
              <span className="relative inline-flex">
                <Icon className="w-4 h-4" />
                {pillar.id === 'settings' && updateInfo?.hasUpdate && !updateInfo.ignored && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-1 w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: 'var(--accent)' }}
                  />
                )}
              </span>
              <span className="truncate max-w-full">{t(pillar.shortKey)}</span>
            </button>
          );
        })}
      </nav>

      {/* Persistent Mini Player, Floating Subtitle Bar, Desktop Lyrics & Overlays */}
      <MiniPlayer />
      <Suspense fallback={null}>
        {showFloatingMiniBar && activeBook && activeChapter && <WebFloatingMiniBar />}
        {desktopLyricsOpen && !isTauriDesktop() && currentMusicTrack && <WebFloatingLyricsBar />}
        {isTauriDesktop() && currentMusicTrack && <DesktopLyricsSyncBridge />}
        {musicImmersiveOpen && (
          <ImmersiveMusicModal open={musicImmersiveOpen} onClose={closeMusicImmersive} />
        )}
        {isPlayerExpanded && <FullPlayerModal />}
        {Boolean(readerBookId) && <BookReaderModal />}
        {openQuickNoteModal && <QuickNoteModal />}
        {showPreferencesModal && (
          <PreferencesModal
            open={showPreferencesModal}
            onClose={() => setShowPreferencesModal(false)}
            onReplayOnboarding={() => setShowOnboardingModal(true)}
          />
        )}
        {showOnboardingModal && (
          <OnboardingModal
            open={showOnboardingModal}
            onClose={() => setShowOnboardingModal(false)}
          />
        )}
        {showInstallModal && (
          <InstallAppModal
            open={showInstallModal}
            onClose={() => setShowInstallModal(false)}
            canPromptPwa={Boolean(installPrompt)}
            onPromptPwa={() => void handleInstallPwa()}
          />
        )}
        {showUpdateModal && (
          <UpdateModal
            open={showUpdateModal}
            onClose={() => setShowUpdateModal(false)}
            initialInfo={updateInfo}
            onUpdateChecked={(next) => setUpdateInfo(next)}
          />
        )}
        {showAboutModal && (
          <AboutModal
            open={showAboutModal}
            onClose={() => setShowAboutModal(false)}
            onCheckUpdate={() => setShowUpdateModal(true)}
            onReplayOnboarding={() => setShowOnboardingModal(true)}
            updateInfo={updateInfo}
            onOpenUpdate={() => setShowUpdateModal(true)}
          />
        )}
        {showCommandPalette && (
          <CommandPaletteModal
            open={showCommandPalette}
            onClose={() => setShowCommandPalette(false)}
            onOpenPreferences={() => setShowPreferencesModal(true)}
            onOpenAbout={() => setShowAboutModal(true)}
            onOpenUpdate={() => setShowUpdateModal(true)}
            onOpenShortcuts={() => setShowShortcutsModal(true)}
            onOpenStorageManager={() => setShowStorageManagerModal(true)}
          />
        )}
        {showShortcutsModal && (
          <KeyboardShortcutsModal
            open={showShortcutsModal}
            onClose={() => setShowShortcutsModal(false)}
          />
        )}
        {showStorageManagerModal && (
          <StorageManagerModal
            open={showStorageManagerModal}
            onClose={() => setShowStorageManagerModal(false)}
          />
        )}
      </Suspense>
      <GlobalDropOverlay />

      {/* Persistent banner (P0-02): a failed localStorage write (e.g. quota exceeded) must not
          be mistaken for "saved" — surface it until dismissed so data loss is never silent. */}
      {storageQuotaExceeded && !storageErrorDismissed && (
        <div
          role="alert"
          className="fixed inset-x-0 top-0 z-50 flex items-center justify-between gap-3 px-4 py-2.5 text-xs font-medium"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderBottom: '1px solid var(--border-strong)',
            color: 'var(--text-primary)',
            boxShadow: '0 2px 10px rgba(0,0,0,0.12)',
          }}
        >
          <span style={{ color: 'var(--accent-text)' }}>⚠️</span>
          <span className="flex-1 min-w-0">{t('app.storageFull')}</span>
          <button
            type="button"
            onClick={() => setShowStorageManagerModal(true)}
            className="shrink-0 px-2.5 py-0.5 rounded-md font-semibold cursor-pointer hover:brightness-95"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
          >
            {t('app.manageCache')}
          </button>
          <button
            type="button"
            onClick={dismissStorageError}
            aria-label={t('app.storageDismiss')}
            className="shrink-0 px-2 py-0.5 rounded-md hover:opacity-70 cursor-pointer"
            style={{ backgroundColor: 'var(--bg-app)', border: '1px solid var(--border-subtle)' }}
          >
            {t('app.storageOk')}
          </button>
        </div>
      )}

      {/* Lightweight Multi-Level Toast Stack */}
      <ToastStack />
    </div>
  );
};

export function App() {
  const windowMode =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('mode') : null;

  if (windowMode === 'mini-bar') {
    return (
      <Suspense fallback={null}>
        <DesktopMiniBarWindowApp />
      </Suspense>
    );
  }

  if (windowMode === 'desktop-lyrics') {
    return (
      <Suspense fallback={null}>
        <DesktopLyricsWindowApp />
      </Suspense>
    );
  }

  return (
    <EchoShelfProvider>
      <MusicPlayerProvider>
        <AppShell />
        <CloudConsentDialog />
      </MusicPlayerProvider>
    </EchoShelfProvider>
  );
}

export default App;
