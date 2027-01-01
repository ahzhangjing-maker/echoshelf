import type React from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  ClipboardPaste,
  Copy,
  Globe,
  Loader2,
  Plus,
  Radio,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { SourceHealthBadge } from '../SourceHealthBadge';
import type { I18nKey } from '../../i18n';
import type { PodcastSearchResult } from '../../sources/podcastSearch';
import { SAMPLE_RSS_XML } from '../../sources/rssParser';
import { RSS_PUBLIC_PRESETS } from '../../sources/rssPresets';
import type { Book, ToastLevel } from '../../types/book';
import { copyTextToClipboard } from '../../utils/exportHelper';
import { triggerHaptic } from '../../utils/haptics';
import type { SourceHealthResult } from '../../utils/sourceHealth';

export interface PodcastImportPanelProps {
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
  showToast: (message: string, level?: ToastLevel) => void;
  importTab: 'search' | 'curated' | 'rss';
  onChangeImportTab: (tab: 'search' | 'curated' | 'rss') => void;
  onClose: () => void;
  importError: string | null;
  onClearImportError: () => void;
  importing: boolean;
  importingOpml: boolean;
  directoryQuery: string;
  onChangeDirectoryQuery: (q: string) => void;
  directorySearching: boolean;
  directorySearched: boolean;
  directoryResults: PodcastSearchResult[];
  onClearDirectory: () => void;
  onSearchDirectory: (e?: React.FormEvent) => void;
  subscribedFeedUrlSet: Set<string>;
  activePresetUrl: string | null;
  onQuickSubscribePreset: (url: string, name: string) => void;
  isProbingSources: boolean;
  sourceHealthMap: Record<string, SourceHealthResult>;
  onCheckPodcastSources: (urls: string[]) => void;
  feedUrl: string;
  onChangeFeedUrl: (url: string) => void;
  onPasteFeedUrl: () => void;
  duplicatePodcastShow: Book | null;
  xmlPayload: string;
  onChangeXmlPayload: (xml: string) => void;
  onImportRss: (e: React.FormEvent) => void;
  onTriggerOpmlPicker: () => void;
}

export const PodcastImportPanel: React.FC<PodcastImportPanelProps> = ({
  t,
  showToast,
  importTab,
  onChangeImportTab,
  onClose,
  importError,
  onClearImportError,
  importing,
  importingOpml,
  directoryQuery,
  onChangeDirectoryQuery,
  directorySearching,
  directorySearched,
  directoryResults,
  onClearDirectory,
  onSearchDirectory,
  subscribedFeedUrlSet,
  activePresetUrl,
  onQuickSubscribePreset,
  isProbingSources,
  sourceHealthMap,
  onCheckPodcastSources,
  feedUrl,
  onChangeFeedUrl,
  onPasteFeedUrl,
  duplicatePodcastShow,
  xmlPayload,
  onChangeXmlPayload,
  onImportRss,
  onTriggerOpmlPicker,
}) => {
  return (
    <section
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
      className="rounded-2xl border p-5 space-y-4"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radio className="w-4 h-4" style={{ color: 'var(--accent-text)' }} />
          <h3 className="text-sm font-semibold">{t('podcasts.addPanelTitle')}</h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('podcasts.closeImportPanel')}
          className="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
          style={{ color: 'var(--text-muted)' }}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div
        className="flex flex-wrap gap-1.5 p-1 rounded-xl border"
        style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
      >
        {(
          [
            { id: 'search', label: t('podcasts.tabSearch'), icon: Search },
            { id: 'curated', label: t('podcasts.tabCurated'), icon: Sparkles },
            { id: 'rss', label: t('podcasts.tabRssLink'), icon: Globe },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = importTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              onClick={() => {
                triggerHaptic('selection');
                onChangeImportTab(tab.id);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors"
              style={
                active
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { color: 'var(--text-secondary)' }
              }
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {importError && (
        <div
          role="alert"
          className="flex items-start justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--brand-coral) 8%, var(--bg-app))',
            borderColor: 'color-mix(in srgb, var(--brand-coral) 40%, transparent)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertCircle
              className="w-3.5 h-3.5 shrink-0 mt-0.5"
              style={{ color: 'var(--brand-coral)' }}
            />
            <span className="break-words">{importError}</span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              aria-label={t('podcasts.copyErrorAria')}
              onClick={() => {
                void copyTextToClipboard(importError).then((ok) => {
                  showToast(
                    ok ? t('podcasts.copiedErrorToast') : t('podcasts.copyFailedToast'),
                    ok ? 'success' : 'error'
                  );
                });
              }}
              title={t('podcasts.copyErrorAria')}
              className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Copy className="w-3 h-3" />
            </button>
            <button
              type="button"
              aria-label={t('podcasts.dismissErrorAria')}
              title={t('podcasts.close')}
              onClick={onClearImportError}
              className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Tab 1 (Primary): Search Podcasts by Name */}
      {importTab === 'search' && (
        <div className="space-y-3">
          <form onSubmit={onSearchDirectory} className="flex flex-col sm:flex-row gap-2">
            <div
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border flex-1 focus-within:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <Search className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={directoryQuery}
                onChange={(e) => onChangeDirectoryQuery(e.target.value)}
                placeholder={t('podcasts.searchByNamePlaceholder')}
                aria-label={t('podcasts.searchByNameLabel')}
                className="bg-transparent text-xs outline-none w-full min-w-0 py-0.5"
                style={{ color: 'var(--text-primary)' }}
              />
              {directoryQuery && (
                <button
                  type="button"
                  aria-label={t('podcasts.clear')}
                  onClick={onClearDirectory}
                  className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={directorySearching || !directoryQuery.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-50 shrink-0"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {directorySearching ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Search className="w-3.5 h-3.5" />
              )}
              <span>
                {directorySearching
                  ? t('podcasts.searchingShows')
                  : t('podcasts.searchByNameBtn')}
              </span>
            </button>
          </form>
          {directorySearched && !directorySearching && directoryResults.length === 0 && (
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {t('podcasts.searchEmpty')}
            </p>
          )}
          {directoryResults.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {directoryResults.map((item) => {
                const isSubbed = subscribedFeedUrlSet.has(
                  item.feedUrl.trim().replace(/\/+$/, '').toLowerCase()
                );
                const isSubLoading = activePresetUrl === item.feedUrl;
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-2.5 p-2.5 rounded-xl border ${
                      isSubbed ? 'opacity-70' : ''
                    }`}
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: isSubLoading ? 'var(--accent)' : 'var(--border-subtle)',
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold truncate">{item.title}</div>
                      <div
                        className="text-[11px] truncate mt-0.5"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {item.author || item.genre || 'Podcast'}
                        {typeof item.episodeCount === 'number' && item.episodeCount > 0
                          ? ` · ${t('podcasts.episodeCountShort', { count: item.episodeCount })}`
                          : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={importing || isSubbed}
                      onClick={() => onQuickSubscribePreset(item.feedUrl, item.title)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-60 shrink-0"
                      style={
                        isSubbed
                          ? {
                              backgroundColor: 'var(--bg-elevated)',
                              color: 'var(--text-muted)',
                            }
                          : {
                              backgroundColor: 'var(--accent)',
                              color: '#fff',
                            }
                      }
                    >
                      {isSubLoading ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : isSubbed ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Plus className="w-3 h-3" />
                      )}
                      <span>
                        {isSubbed ? t('podcasts.subscribedTag') : t('podcasts.subscribeBtn')}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Curated Chinese & Public Podcast RSS Presets */}
      {importTab === 'curated' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
              <span>{t('podcasts.curatedTitle')}</span>
            </span>
            <button
              type="button"
              onClick={() =>
                onCheckPodcastSources(RSS_PUBLIC_PRESETS.slice(0, 6).map((p) => p.url))
              }
              disabled={isProbingSources}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-60"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {isProbingSources ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Activity className="w-3 h-3" />
              )}
              <span>{t('podcasts.checkPresets')}</span>
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {RSS_PUBLIC_PRESETS.slice(0, 6).map((preset) => {
              const isCardLoading = activePresetUrl === preset.url;
              const isSubbed = subscribedFeedUrlSet.has(
                preset.url.trim().replace(/\/+$/, '').toLowerCase()
              );
              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={importing || isSubbed}
                  onClick={() => onQuickSubscribePreset(preset.url, preset.name)}
                  className={`text-left p-3 rounded-xl border transition-colors cursor-pointer disabled:opacity-60 ${
                    isSubbed ? '' : 'hover:border-[var(--accent)]'
                  }`}
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: isCardLoading ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold truncate">
                      {isCardLoading && <Loader2 className="w-3 h-3 animate-spin shrink-0" />}
                      <span className="truncate">{preset.name}</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {sourceHealthMap[preset.url.trim()] && (
                        <SourceHealthBadge health={sourceHealthMap[preset.url.trim()]} compact />
                      )}
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: isSubbed
                            ? 'var(--accent-soft)'
                            : 'var(--bg-elevated)',
                          color: isSubbed ? 'var(--accent-text)' : 'var(--text-muted)',
                        }}
                      >
                        {isSubbed
                          ? t('podcasts.subscribedTag')
                          : preset.category.split('/')[0].trim()}
                      </span>
                    </div>
                  </div>
                  <p
                    className="text-[11px] mt-1 line-clamp-1"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {preset.description}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Tab 3: Paste RSS / XML Link or Import OPML */}
      {importTab === 'rss' && (
        <form onSubmit={onImportRss} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <div
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border flex-1 focus-within:border-[var(--accent)]"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: duplicatePodcastShow
                  ? 'var(--brand-coral)'
                  : 'var(--border-subtle)',
              }}
            >
              <Globe className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
              <input
                type="text"
                inputMode="url"
                aria-label={t('podcasts.feedUrlAria')}
                value={feedUrl}
                onChange={(e) => {
                  onChangeFeedUrl(e.target.value);
                  if (importError) onClearImportError();
                }}
                placeholder={t('podcasts.feedUrlPlaceholder')}
                className="bg-transparent text-sm outline-none w-full min-w-0 py-0.5"
                style={{ color: 'var(--text-primary)' }}
              />
              {feedUrl && (
                <button
                  type="button"
                  aria-label={t('podcasts.clearFeedUrl')}
                  onClick={() => onChangeFeedUrl('')}
                  className="p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                title={t('podcasts.pasteFeedUrl')}
                aria-label={t('podcasts.pasteFeedUrl')}
                onClick={onPasteFeedUrl}
                className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                style={{ color: 'var(--text-secondary)' }}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="submit"
              disabled={importing || Boolean(duplicatePodcastShow)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-50 shrink-0"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {importing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              <span>{t('podcasts.parseAndSubscribe')}</span>
            </button>
          </div>

          {duplicatePodcastShow && (
            <div
              className="flex items-center gap-1.5 text-xs"
              style={{ color: 'var(--brand-terracotta)' }}
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {t('podcasts.duplicateFeedNotice', { title: duplicatePodcastShow.title })}
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <details
              className="flex-1 min-w-0 w-full sm:min-w-[200px] rounded-xl border px-3.5 py-2"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
              }}
              open={xmlPayload.length > 0}
            >
              <summary
                className="text-xs font-medium cursor-pointer select-none"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('podcasts.advancedXmlSummary')}
              </summary>
              <div className="mt-2.5 space-y-1.5">
                <div className="flex items-center justify-end text-xs">
                  <button
                    type="button"
                    onClick={() => onChangeXmlPayload(SAMPLE_RSS_XML)}
                    className="font-medium cursor-pointer hover:underline"
                    style={{ color: 'var(--accent-text)' }}
                  >
                    {t('podcasts.loadSampleRss')}
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={xmlPayload}
                  onChange={(e) => {
                    onChangeXmlPayload(e.target.value);
                    if (importError) onClearImportError();
                  }}
                  placeholder={t('podcasts.xmlPlaceholder')}
                  className="w-full px-3.5 py-2 rounded-xl border text-xs font-mono"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
              </div>
            </details>
            <button
              type="button"
              onClick={onTriggerOpmlPicker}
              disabled={importingOpml}
              className="echo-btn-secondary !h-9 !text-xs shrink-0"
            >
              {importingOpml ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              <span>
                {importingOpml ? t('podcasts.importingOpml') : t('podcasts.importOpml')}
              </span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
};
