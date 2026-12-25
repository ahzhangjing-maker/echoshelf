import React, { lazy, Suspense, useEffect, useState } from 'react';
import {
  AudioWaveform,
  BarChart3,
  Bookmark,
  BookOpen,
  Brain,
  Compass,
  Disc3,
  Download,
  Drama,
  FolderPlus,
  Github,
  Loader2,
  Monitor,
  Moon,
  RefreshCw,
  ScrollText,
  SlidersHorizontal,
  Sun,
  Wrench,
} from 'lucide-react';
import { EchoShelfProvider, useEchoShelf } from './context/EchoShelfContext';
import type { ActiveTab, AppTheme } from './types/book';
import { BookshelfView } from './views/BookshelfView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MiniPlayer } from './components/MiniPlayer';
import { FullPlayerModal } from './components/FullPlayerModal';
import { QuickNoteModal } from './components/QuickNoteModal';
import { InstallAppModal } from './components/InstallAppModal';
import { UpdateModal } from './components/UpdateModal';
import { PreferencesModal } from './components/PreferencesModal';
import { OnboardingModal, ONBOARDING_STORAGE_KEY } from './components/OnboardingModal';
import { ToastStack } from './components/ToastStack';

const ImmersivePlayerView = lazy(() =>
  import('./views/ImmersivePlayerView').then((m) => ({ default: m.ImmersivePlayerView }))
);
const DiscoverView = lazy(() =>
  import('./views/DiscoverView').then((m) => ({ default: m.DiscoverView }))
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
  APP_VERSION,
  checkForAppUpdate,
  type AvailableUpdateInfo,
} from './utils/updater';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const CORE_NAV_ITEMS: {
  id: ActiveTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'shelf', label: '我的书架', shortLabel: '书架', icon: BookOpen },
  { id: 'player', label: '沉浸播放', shortLabel: '播放', icon: Disc3 },
  { id: 'discover', label: '公版书库', shortLabel: '公版', icon: Compass },
  { id: 'import', label: '导入 / 书源', shortLabel: '导入', icon: FolderPlus },
  { id: 'notes', label: '书签笔记', shortLabel: '笔记', icon: Bookmark },
  { id: 'stats', label: '统计与同步', shortLabel: '统计', icon: BarChart3 },
];

const WORKBENCH_NAV_ITEMS: {
  id: ActiveTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'voices', label: 'AI 音色工坊', shortLabel: '音色', icon: AudioWaveform },
  { id: 'studio', label: '有声书工坊', shortLabel: '工坊', icon: Wrench },
  { id: 'drama', label: 'AI 广播剧', shortLabel: '广播剧', icon: Drama },
  { id: 'companion', label: 'AI 智能伴读', shortLabel: '伴读', icon: Brain },
];

const MOBILE_BAR_TABS: ActiveTab[] = ['shelf', 'player', 'companion', 'studio', 'stats'];
const MOBILE_QUICK_TABS: ActiveTab[] = ['discover', 'import', 'voices', 'drama', 'notes'];

const THEMES: { id: AppTheme; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'system', label: '系统', icon: Monitor },
  { id: 'paper', label: '纸墨', icon: Sun },
  { id: 'sepia', label: '护眼', icon: ScrollText },
  { id: 'vinyl', label: '夜读', icon: Moon },
];

const AppShell: React.FC = () => {
  const {
    activeTab,
    setActiveTab,
    settings,
    updateSettings,
    notes,
    books,
    activeBook,
    isPlaying,
    isPlayerExpanded,
    setIsPlayerExpanded,
    openQuickNoteModal,
    setOpenQuickNoteModal,
  } = useEchoShelf();
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showPreferencesModal, setShowPreferencesModal] = useState(false);
  const [showOnboardingModal, setShowOnboardingModal] = useState<boolean>(() => {
    try {
      return !localStorage.getItem(ONBOARDING_STORAGE_KEY);
    } catch {
      return false;
    }
  });
  const [updateInfo, setUpdateInfo] = useState<AvailableUpdateInfo | null>(null);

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
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void checkForAppUpdate()
        .then((res) => {
          if (!cancelled) setUpdateInfo(res);
        })
        .catch(() => {});
    }, 3500);

    const onPwaReady = () => {
      void checkForAppUpdate()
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
  }, []);

  useEffect(() => {
    const win = window as Window & { __echoShelfHandleBack?: () => boolean };
    win.__echoShelfHandleBack = () => {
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
    isPlayerExpanded,
    openQuickNoteModal,
    setActiveTab,
    setIsPlayerExpanded,
    setOpenQuickNoteModal,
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

  // Reserve sufficient bottom padding when MiniPlayer is visible so shelf/content is never obscured
  const mainBottomPad =
    activeTab === 'player'
      ? 'pb-20 md:pb-6'
      : activeBook
        ? 'pb-44 md:pb-28'
        : 'pb-24 md:pb-10';

  return (
    <div
      className="min-h-screen flex flex-col md:flex-row"
      style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      <a href="#main-content" className="skip-to-content">
        跳至主要内容
      </a>

      {/* Desktop Sidebar */}
      <aside
        aria-label="主导航侧栏"
        className="hidden md:flex md:flex-col md:w-60 md:fixed md:inset-y-0 border-r px-4 py-5 justify-between z-20 overflow-y-auto"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="space-y-5">
          {/* Brand Logo */}
          <div className="flex items-center gap-3 px-2">
            <img src="./favicon.svg" alt="EchoShelf" className="w-9 h-9 rounded-xl shadow-sm" />
            <div>
              <h1 className="font-serif-editorial font-bold text-lg leading-none tracking-tight">
                EchoShelf
              </h1>
              <p className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                回声书架 · AI 有声工作台
              </p>
            </div>
          </div>

          {/* Primary Navigation */}
          <nav aria-label="核心功能" className="space-y-1">
            {CORE_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const badge =
                item.id === 'shelf'
                  ? books.length
                  : item.id === 'notes' && notes.length > 0
                    ? notes.length
                    : null;

              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => setActiveTab(item.id)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer"
                  style={
                    isActive
                      ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                      : { color: 'var(--text-secondary)' }
                  }
                >
                  <span className="flex items-center gap-3">
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </span>
                  {item.id === 'player' && isPlaying ? (
                    <span className="w-2 h-2 rounded-full bg-[var(--accent)] animate-pulse" />
                  ) : (
                    badge !== null && (
                      <span
                        className="text-[11px] px-2 py-0.5 rounded-full"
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

          {/* AI Workbench Group */}
          <div className="space-y-1 pt-2 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              AI 声音工作台
            </div>
            <nav aria-label="AI 声音工作台" className="space-y-1">
              {WORKBENCH_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => setActiveTab(item.id)}
                    className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer"
                    style={
                      isActive
                        ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
                        : { color: 'var(--text-secondary)' }
                    }
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>

        {/* Bottom Theme Switcher & Preferences / Open-Source Info */}
        <div className="space-y-3 pt-4 border-t" style={{ borderColor: 'var(--border-subtle)' }}>
          {!isRunningStandalone && (
            <button
              type="button"
              onClick={() => setShowInstallModal(true)}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer hover:opacity-95 transition-opacity"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{installPrompt ? '安装应用 / 离线包' : '客户端与离线安装包'}</span>
            </button>
          )}

          <div>
            <div className="flex items-center justify-between px-1 mb-1.5">
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                外观主题
              </span>
              <button
                type="button"
                onClick={() => setShowPreferencesModal(true)}
                className="inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>配色 / 快捷键</span>
              </button>
            </div>
            <div
              className="grid grid-cols-4 gap-1 p-1 rounded-xl"
              style={{ backgroundColor: 'var(--bg-elevated)' }}
            >
              {THEMES.map((t) => {
                const Icon = t.icon;
                const active = settings.theme === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => updateSettings({ theme: t.id })}
                    title={t.label}
                    className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg text-[10px] font-medium cursor-pointer transition-all"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--bg-surface)',
                            color: 'var(--accent)',
                            boxShadow: 'var(--shadow-card)',
                          }
                        : { color: 'var(--text-secondary)' }
                    }
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div
            className="flex items-center justify-between px-2 text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            <a
              href="https://github.com/ahzhangjing-maker/echoshelf"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 hover:text-[var(--accent)] transition-colors"
            >
              <Github className="w-3.5 h-3.5" />
              <span>MIT</span>
            </a>
            <button
              type="button"
              onClick={() => setShowUpdateModal(true)}
              title="检查软件更新"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full cursor-pointer transition-colors hover:bg-[var(--bg-elevated)]"
              style={
                updateInfo?.hasUpdate
                  ? {
                      backgroundColor: 'var(--accent-soft)',
                      color: 'var(--accent)',
                      fontWeight: 600,
                    }
                  : { color: 'var(--text-muted)' }
              }
            >
              <RefreshCw className="w-3 h-3" />
              <span>
                {updateInfo?.hasUpdate ? `有新版 v${updateInfo.latestVersion}` : `v${APP_VERSION}`}
              </span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Header */}
      <header
        className="md:hidden sticky top-0 z-20 flex items-center justify-between px-4 pb-2.5 pt-safe border-b backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 92%, transparent)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2">
          <img src="./favicon.svg" alt="EchoShelf" className="w-7 h-7 rounded-lg" />
          <span className="font-serif-editorial font-bold text-base">EchoShelf</span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowPreferencesModal(true)}
            aria-label="外观与快捷键设置"
            className="p-1.5 rounded-lg cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowUpdateModal(true)}
            title="检查软件更新"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
            style={
              updateInfo?.hasUpdate
                ? { backgroundColor: 'var(--accent)', color: '#fff' }
                : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
            }
          >
            <RefreshCw className="w-3 h-3" />
            <span>{updateInfo?.hasUpdate ? '更新' : `v${APP_VERSION}`}</span>
          </button>
          {!isRunningStandalone && (
            <button
              type="button"
              onClick={() => setShowInstallModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-white cursor-pointer"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Download className="w-3 h-3" />
              <span>下载</span>
            </button>
          )}
        </div>
      </header>

      {/* Mobile Secondary Workbench Quick Strip (reaches Discover, Import, Voices, Drama, Notes in 1 tap) */}
      <div
        className="md:hidden flex items-center gap-1.5 overflow-x-auto px-3 py-2 border-b"
        style={{
          backgroundColor: 'var(--bg-app)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {MOBILE_QUICK_TABS.map((tabId) => {
          const item = [...CORE_NAV_ITEMS, ...WORKBENCH_NAV_ITEMS].find((x) => x.id === tabId)!;
          const Icon = item.icon;
          const active = activeTab === tabId;
          return (
            <button
              key={tabId}
              type="button"
              onClick={() => setActiveTab(tabId)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
              style={
                active
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }
              }
            >
              <Icon className="w-3 h-3" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Content Area */}
      <main
        id="main-content"
        className={`flex-1 md:ml-60 px-4 sm:px-6 lg:px-8 pt-5 w-full mx-auto ${
          activeTab === 'player' ? 'max-w-[1440px]' : 'max-w-7xl'
        } ${mainBottomPad}`}
      >
        <ErrorBoundary onReset={() => setActiveTab('shelf')}>
          <Suspense
            fallback={
              <div className="py-20 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-7 h-7 animate-spin text-[var(--accent)]" />
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  正在载入工作台模块...
                </span>
              </div>
            }
          >
            {activeTab === 'shelf' && <BookshelfView />}
            {activeTab === 'player' && <ImmersivePlayerView />}
            {activeTab === 'discover' && <DiscoverView />}
            {activeTab === 'import' && <ImportSourcesView />}
            {activeTab === 'voices' && <VoiceWorkshopView />}
            {activeTab === 'studio' && <StudioView />}
            {activeTab === 'drama' && <DramaView />}
            {activeTab === 'companion' && <CompanionView />}
            {activeTab === 'notes' && <NotesView />}
            {activeTab === 'stats' && <StatsView />}
          </Suspense>
        </ErrorBoundary>
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="移动端底部导航"
        className="md:hidden fixed bottom-0 inset-x-0 z-20 border-t grid grid-cols-5 pt-1.5 pb-safe px-1 backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 95%, transparent)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {MOBILE_BAR_TABS.map((tabId) => {
          const item = [...CORE_NAV_ITEMS, ...WORKBENCH_NAV_ITEMS].find((x) => x.id === tabId)!;
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className="flex flex-col items-center justify-center py-1 gap-0.5 text-[10px] font-medium cursor-pointer"
              style={{ color: isActive ? 'var(--accent)' : 'var(--text-muted)' }}
            >
              <Icon className="w-4 h-4" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Persistent Mini Player & Overlays */}
      <MiniPlayer />
      <FullPlayerModal />
      <QuickNoteModal />
      <PreferencesModal
        open={showPreferencesModal}
        onClose={() => setShowPreferencesModal(false)}
        onReplayOnboarding={() => setShowOnboardingModal(true)}
      />
      <OnboardingModal
        open={showOnboardingModal}
        onClose={() => setShowOnboardingModal(false)}
      />
      <InstallAppModal
        open={showInstallModal}
        onClose={() => setShowInstallModal(false)}
        canPromptPwa={Boolean(installPrompt)}
        onPromptPwa={() => void handleInstallPwa()}
      />
      <UpdateModal
        open={showUpdateModal}
        onClose={() => setShowUpdateModal(false)}
        initialInfo={updateInfo}
        onUpdateChecked={(next) => setUpdateInfo(next)}
      />

      {/* Lightweight Multi-Level Toast Stack */}
      <ToastStack />
    </div>
  );
};

export function App() {
  return (
    <EchoShelfProvider>
      <AppShell />
    </EchoShelfProvider>
  );
}

export default App;
