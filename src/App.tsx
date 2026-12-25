import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Bookmark,
  BookOpen,
  Compass,
  Download,
  FolderPlus,
  Github,
  Moon,
  RefreshCw,
  ScrollText,
  Sun,
} from 'lucide-react';
import { EchoShelfProvider, useEchoShelf } from './context/EchoShelfContext';
import type { ActiveTab, AppTheme } from './types/book';
import { BookshelfView } from './views/BookshelfView';
import { DiscoverView } from './views/DiscoverView';
import { ImportSourcesView } from './views/ImportSourcesView';
import { NotesView } from './views/NotesView';
import { StatsView } from './views/StatsView';
import { MiniPlayer } from './components/MiniPlayer';
import { FullPlayerModal } from './components/FullPlayerModal';
import { QuickNoteModal } from './components/QuickNoteModal';
import { InstallAppModal } from './components/InstallAppModal';
import { UpdateModal } from './components/UpdateModal';
import {
  APP_VERSION,
  checkForAppUpdate,
  type AvailableUpdateInfo,
} from './utils/updater';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const NAV_ITEMS: { id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'shelf', label: '我的书架', icon: BookOpen },
  { id: 'discover', label: '公版书库', icon: Compass },
  { id: 'import', label: '导入 / 书源', icon: FolderPlus },
  { id: 'notes', label: '书签笔记', icon: Bookmark },
  { id: 'stats', label: '收听统计', icon: BarChart3 },
];

const THEMES: { id: AppTheme; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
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
    toast,
    notes,
    books,
    isPlayerExpanded,
    setIsPlayerExpanded,
    openQuickNoteModal,
    setOpenQuickNoteModal,
  } = useEchoShelf();
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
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

  // Intercept external target="_blank" links inside Tauri desktop shell so they open in system browser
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

  // Silent background update check on startup + listen for PWA new version ready
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void checkForAppUpdate()
        .then((res) => {
          if (!cancelled) setUpdateInfo(res);
        })
        .catch(() => {
          // Silently ignore offline startup check errors
        });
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

  // Handle Android hardware / edge-swipe back gesture cleanly layer by layer
  useEffect(() => {
    const win = window as Window & { __echoShelfHandleBack?: () => boolean };
    win.__echoShelfHandleBack = () => {
      if (openQuickNoteModal) {
        setOpenQuickNoteModal(false);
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
    showUpdateModal,
  ]);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
    setShowInstallModal(false);
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside
        className="hidden md:flex md:flex-col md:w-60 md:fixed md:inset-y-0 border-r px-4 py-5 justify-between z-20"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="space-y-6">
          {/* Brand Logo */}
          <div className="flex items-center gap-3 px-2">
            <img src="./favicon.svg" alt="EchoShelf" className="w-9 h-9 rounded-xl shadow-sm" />
            <div>
              <h1 className="font-serif-editorial font-bold text-lg leading-none tracking-tight">
                EchoShelf
              </h1>
              <p className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                回声书架 · 开源听书端
              </p>
            </div>
          </div>

          {/* Primary Navigation */}
          <nav className="space-y-1">
            {NAV_ITEMS.map((item) => {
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
                  onClick={() => setActiveTab(item.id)}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer"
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
                  {badge !== null && (
                    <span
                      className="text-[11px] px-2 py-0.5 rounded-full"
                      style={{
                        backgroundColor: isActive ? 'var(--accent)' : 'var(--bg-elevated)',
                        color: isActive ? '#fff' : 'var(--text-muted)',
                      }}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Theme Switcher & PWA / Open-Source Info */}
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
            <div className="text-[11px] px-1 mb-1.5" style={{ color: 'var(--text-muted)' }}>
              外观主题
            </div>
            <div
              className="grid grid-cols-3 gap-1 p-1 rounded-xl"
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
                    className="flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs font-medium cursor-pointer transition-all"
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
                  ? { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)', fontWeight: 600 }
                  : { color: 'var(--text-muted)' }
              }
            >
              <RefreshCw className="w-3 h-3" />
              <span>{updateInfo?.hasUpdate ? `有新版 v${updateInfo.latestVersion}` : `v${APP_VERSION}`}</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Header */}
      <header
        className="md:hidden sticky top-0 z-20 flex items-center justify-between px-4 pb-3 pt-safe border-b backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 90%, transparent)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2.5">
          <img src="./favicon.svg" alt="EchoShelf" className="w-7 h-7 rounded-lg" />
          <span className="font-serif-editorial font-bold text-base">EchoShelf</span>
        </div>

        <div className="flex items-center gap-1.5">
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
              <span>安装/下载</span>
            </button>
          )}
          <div
            className="inline-flex items-center rounded-lg p-0.5"
            style={{ backgroundColor: 'var(--bg-elevated)' }}
          >
            {THEMES.map((t) => {
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => updateSettings({ theme: t.id })}
                  title={t.label}
                  className="p-1.5 rounded-md cursor-pointer"
                  style={
                    settings.theme === t.id
                      ? { backgroundColor: 'var(--bg-surface)', color: 'var(--accent)' }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  <Icon className="w-3.5 h-3.5" />
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 md:ml-60 px-4 sm:px-6 lg:px-10 py-6 max-w-7xl w-full mx-auto">
        {activeTab === 'shelf' && <BookshelfView />}
        {activeTab === 'discover' && <DiscoverView />}
        {activeTab === 'import' && <ImportSourcesView />}
        {activeTab === 'notes' && <NotesView />}
        {activeTab === 'stats' && <StatsView />}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-20 border-t grid grid-cols-5 pt-1.5 pb-safe px-1 backdrop-blur-md"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--bg-surface) 95%, transparent)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {NAV_ITEMS.map((item) => {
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
              <span>{item.label.replace(' / 书源', '')}</span>
            </button>
          );
        })}
      </nav>

      {/* Persistent Mini Player & Fullscreen Overlays */}
      <MiniPlayer />
      <FullPlayerModal />
      <QuickNoteModal />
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

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed top-toast-safe right-5 z-[70] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium text-white shadow-lg transition-all"
          style={{ backgroundColor: '#1F1D1A' }}
        >
          {toast}
        </div>
      )}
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
