import type React from 'react';
import { lazy, Suspense } from 'react';
import {
  ArrowLeft,
  CloudRain,
  Headphones,
  Highlighter,
  List,
  Maximize2,
  Search,
  Type,
} from 'lucide-react';
import type { AmbientPreset } from '../../audio/ambientEngine';
import type { I18nKey } from '../../i18n';
import type { ReaderPrefs, ReaderTheme, ReaderThemeTokens } from '../../reader/readerPrefs';

const AmbientSoundPopover = lazy(() =>
  import('./AmbientSoundPopover').then((m) => ({ default: m.AmbientSoundPopover }))
);
const ReaderSettingsPopover = lazy(() =>
  import('./ReaderSettingsPopover').then((m) => ({ default: m.ReaderSettingsPopover }))
);

export interface ReaderTopBarProps {
  displayBookTitle: string;
  displayChapterTitle: string;
  chapterIndex: number;
  chapterCount: number;
  highlightsCount: number;
  showDrawer: boolean;
  drawerTab: 'toc' | 'highlights' | 'search';
  showAmbient: boolean;
  ambientPreset: AmbientPreset;
  ambientVolume: number;
  showSettings: boolean;
  prefs: ReaderPrefs;
  effectiveTheme: ReaderTheme;
  tokens: ReaderThemeTokens;
  onCloseReader: () => void;
  onToggleDrawerTab: (tab: 'toc' | 'highlights' | 'search') => void;
  onToggleAmbient: () => void;
  onCloseAmbient: () => void;
  onSelectAmbient: (preset: AmbientPreset) => void;
  onChangeAmbientVolume: (volume: number) => void;
  onToggleSettings: () => void;
  onCloseSettings: () => void;
  onUpdatePrefs: (patch: Partial<ReaderPrefs>) => void;
  onEnterZen: () => void;
  onSwitchToPlayer: () => void;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
}

export const ReaderTopBar: React.FC<ReaderTopBarProps> = ({
  displayBookTitle,
  displayChapterTitle,
  chapterIndex,
  chapterCount,
  highlightsCount,
  showDrawer,
  drawerTab,
  showAmbient,
  ambientPreset,
  ambientVolume,
  showSettings,
  prefs,
  effectiveTheme,
  tokens,
  onCloseReader,
  onToggleDrawerTab,
  onToggleAmbient,
  onCloseAmbient,
  onSelectAmbient,
  onChangeAmbientVolume,
  onToggleSettings,
  onCloseSettings,
  onUpdatePrefs,
  onEnterZen,
  onSwitchToPlayer,
  t,
}) => {
  return (
    <header
      className="flex items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6 pt-safe pb-2.5 border-b shrink-0 relative z-20 backdrop-blur-xl min-w-0 max-w-full"
      style={{
        backgroundColor: `color-mix(in srgb, ${tokens.surface} 88%, transparent)`,
        borderColor: tokens.border,
      }}
    >
      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onCloseReader}
          aria-label={t('reader.closeAria')}
          title={`${t('player.back')} (Esc)`}
          className="inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer hover:opacity-80 active:scale-[0.97] transition-all shrink-0"
          style={{
            backgroundColor: tokens.bg,
            color: tokens.text,
            border: `1px solid ${tokens.border}`,
          }}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t('player.back')}</span>
        </button>
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-semibold truncate leading-tight">{displayBookTitle}</div>
          <div className="text-[11px] truncate mt-0.5" style={{ color: tokens.muted }}>
            {t('reader.chapterCounter', {
              current: chapterIndex + 1,
              total: chapterCount,
            })}
            {' · '}
            {displayChapterTitle}
          </div>
        </div>
      </div>

      {/* Grouped Low-Noise Toolbar: Navigation | Reading Experience | Listen */}
      <div className="flex items-center gap-1 shrink-0">
        {/* Group 1: Content Navigation (TOC, Highlights, Search) */}
        <button
          type="button"
          onClick={() => onToggleDrawerTab('toc')}
          aria-label={t('reader.tocTitle')}
          aria-pressed={showDrawer && drawerTab === 'toc'}
          title={`${t('reader.tocTitle')} (T)`}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors hover:opacity-85"
          style={
            showDrawer && drawerTab === 'toc'
              ? { backgroundColor: 'var(--accent)', color: '#fff' }
              : { color: tokens.text }
          }
        >
          <List className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t('reader.tocTitle')}</span>
        </button>

        <button
          type="button"
          onClick={() => onToggleDrawerTab('highlights')}
          aria-label={t('reader.tabHighlights')}
          aria-pressed={showDrawer && drawerTab === 'highlights'}
          title={`${t('reader.tabHighlights')} (H)`}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors hover:opacity-85"
          style={
            showDrawer && drawerTab === 'highlights'
              ? { backgroundColor: 'var(--accent)', color: '#fff' }
              : { color: tokens.text }
          }
        >
          <Highlighter className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t('reader.tabHighlights')}</span>
          {highlightsCount > 0 && (
            <span className="text-[10px] font-mono opacity-80">({highlightsCount})</span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onToggleDrawerTab('search')}
          aria-label={t('reader.tabSearch')}
          aria-pressed={showDrawer && drawerTab === 'search'}
          title={`${t('reader.tabSearch')} (/ · ⌘/Ctrl+F)`}
          className="inline-flex items-center gap-1 px-2 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors hover:opacity-85"
          style={
            showDrawer && drawerTab === 'search'
              ? { backgroundColor: 'var(--accent)', color: '#fff' }
              : { color: tokens.text }
          }
        >
          <Search className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">{t('reader.tabSearch')}</span>
        </button>

        <span
          aria-hidden="true"
          className="hidden sm:inline-block w-px h-4 mx-1"
          style={{ backgroundColor: tokens.border }}
        />

        {/* Group 2: Reading Environment (Ambient, Typography, Zen) */}
        <button
          type="button"
          onClick={onToggleAmbient}
          aria-label={t('reader.ambientTitle')}
          aria-pressed={showAmbient || ambientPreset !== 'off'}
          title={t('reader.ambientTitle')}
          className="inline-flex items-center justify-center p-1.5 rounded-xl text-xs cursor-pointer transition-colors hover:opacity-85"
          style={
            showAmbient || ambientPreset !== 'off'
              ? { backgroundColor: 'var(--accent)', color: '#fff' }
              : { color: tokens.text }
          }
        >
          <CloudRain className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleSettings}
          aria-label={t('reader.settingsTitle')}
          aria-pressed={showSettings}
          title={`${t('reader.settingsTitle')} (A)`}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-colors hover:opacity-85"
          style={
            showSettings
              ? { backgroundColor: 'var(--accent)', color: '#fff' }
              : { color: tokens.text }
          }
        >
          <Type className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t('reader.settingsTitle')}</span>
        </button>

        <button
          type="button"
          onClick={onEnterZen}
          aria-label={t('reader.distractionFree')}
          title={`${t('reader.distractionFree')} (F)`}
          className="inline-flex items-center justify-center p-1.5 rounded-xl text-xs cursor-pointer transition-colors hover:opacity-85"
          style={{ color: tokens.text }}
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>

        <span
          aria-hidden="true"
          className="hidden md:inline-block w-px h-4 mx-1"
          style={{ backgroundColor: tokens.border }}
        />

        {/* Group 3: Primary Mode Switch to Audiobook Player */}
        <button
          type="button"
          onClick={onSwitchToPlayer}
          title={t('reader.switchToPlayer')}
          className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium cursor-pointer transition-colors hover:opacity-90"
          style={{
            backgroundColor: tokens.accentSoft,
            color: 'var(--accent-text)',
          }}
        >
          <Headphones className="w-3.5 h-3.5" />
          <span>{t('reader.switchToPlayer')}</span>
        </button>
      </div>

      {showSettings && (
        <Suspense fallback={null}>
          <ReaderSettingsPopover
            prefs={{ ...prefs, theme: effectiveTheme }}
            tokens={tokens}
            onUpdatePrefs={onUpdatePrefs}
            onClose={onCloseSettings}
            t={t}
          />
        </Suspense>
      )}

      {showAmbient && (
        <Suspense fallback={null}>
          <AmbientSoundPopover
            preset={ambientPreset}
            volume={ambientVolume}
            tokens={tokens}
            onSelectPreset={onSelectAmbient}
            onChangeVolume={onChangeAmbientVolume}
            onClose={onCloseAmbient}
            t={t}
          />
        </Suspense>
      )}
    </header>
  );
};
