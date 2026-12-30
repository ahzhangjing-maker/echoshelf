import type React from 'react';
import { AlertCircle, Globe, Loader2, Search, X } from 'lucide-react';
import type { I18nKey } from '../../i18n';
import { MUSIC_QUALITIES } from '../../music/pluginEngine';
import type { MusicQuality, MusicTrack } from '../../types/music';
import { MusicTrackRow } from './MusicTrackRow';

export interface MusicOnlineSearchBarProps {
  onlineQuery: string;
  onlineSearching: boolean;
  onlineResults: MusicTrack[] | null;
  onlineSearchErrors: Array<{ name: string; error: string }>;
  audioQuality: MusicQuality;
  currentTrackId: string | null;
  isPlaying: boolean;
  resolvingTrackId: string | null;
  favoriteIdSet: Set<string>;
  inputRef: React.RefObject<HTMLInputElement | null>;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
  onOnlineQueryChange: (val: string) => void;
  onOnlineSearch: (e: React.FormEvent) => void;
  onClearAll: () => void;
  onClearResults: () => void;
  onAudioQualityChange: (q: MusicQuality) => void;
  onPlayOnlineTrack: (track: MusicTrack) => void;
  onEnqueueNext: (track: MusicTrack) => void;
  onToggleFavorite: (trackId: string) => void;
}

export const MusicOnlineSearchBar: React.FC<MusicOnlineSearchBarProps> = ({
  onlineQuery,
  onlineSearching,
  onlineResults,
  onlineSearchErrors,
  audioQuality,
  currentTrackId,
  isPlaying,
  resolvingTrackId,
  favoriteIdSet,
  inputRef,
  t,
  onOnlineQueryChange,
  onOnlineSearch,
  onClearAll,
  onClearResults,
  onAudioQualityChange,
  onPlayOnlineTrack,
  onEnqueueNext,
  onToggleFavorite,
}) => (
  <section
    className="rounded-2xl border p-4 space-y-3"
    style={{
      backgroundColor: 'var(--bg-surface)',
      borderColor: 'var(--border-subtle)',
    }}
  >
    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
      <form onSubmit={onOnlineSearch} className="flex items-center gap-2 flex-1">
        <div
          className="flex items-center gap-2 px-3.5 py-2 rounded-xl border flex-1 transition-colors focus-within:border-[var(--accent)]"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Globe className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-text)' }} />
          <input
            ref={inputRef}
            type="text"
            value={onlineQuery}
            onChange={(e) => onOnlineQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && (onlineQuery || onlineResults !== null)) {
                e.stopPropagation();
                onClearAll();
              }
            }}
            placeholder={t('music.onlineSearchPlaceholder')}
            aria-label={t('music.onlineSearchPlaceholder')}
            className="bg-transparent text-sm outline-none w-full"
            style={{ color: 'var(--text-primary)' }}
          />
          {onlineQuery && (
            <button
              type="button"
              onClick={onClearAll}
              aria-label={t('shelf.cancel')}
              className="p-0.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={onlineSearching || !onlineQuery.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-50 shrink-0"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          {onlineSearching ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Search className="w-3.5 h-3.5" />
          )}
          <span>{onlineSearching ? t('music.onlineSearching') : t('music.onlineSearchBtn')}</span>
        </button>
      </form>

      <div
        role="group"
        aria-label={t('music.qualityLabel')}
        className="inline-flex items-center gap-0.5 p-1 rounded-xl border shrink-0 self-end sm:self-auto"
        style={{
          backgroundColor: 'var(--bg-app)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        {MUSIC_QUALITIES.map((q: MusicQuality) => {
          const active = audioQuality === q;
          const label =
            q === 'lossless'
              ? t('music.qualityLossless')
              : q === 'high'
                ? t('music.qualityHigh')
                : t('music.qualityStandard');
          return (
            <button
              key={q}
              type="button"
              onClick={() => onAudioQualityChange(q)}
              aria-pressed={active}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors"
              style={
                active
                  ? {
                      backgroundColor: 'var(--accent)',
                      color: '#fff',
                    }
                  : {
                      color: 'var(--text-secondary)',
                    }
              }
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>

    {onlineResults !== null && (
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
            {t('music.onlineResultsTitle', { count: onlineResults.length })}
          </span>
          <button
            type="button"
            onClick={onClearResults}
            className="text-xs font-medium cursor-pointer hover:underline"
            style={{ color: 'var(--text-muted)' }}
          >
            {t('music.onlineSearchClear')}
          </button>
        </div>

        {onlineSearchErrors.length > 0 && (
          <div
            role="alert"
            className="w-full max-w-full overflow-hidden flex items-start gap-2 rounded-xl border px-3 py-2 text-xs"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--brand-coral) 8%, var(--bg-app))',
              borderColor: 'color-mix(in srgb, var(--brand-coral) 35%, transparent)',
              color: 'var(--text-secondary)',
            }}
          >
            <AlertCircle
              className="w-3.5 h-3.5 shrink-0 mt-0.5"
              style={{ color: 'var(--brand-coral)' }}
            />
            <div className="min-w-0 flex-1 max-h-32 overflow-y-auto pr-1 space-y-1">
              {onlineSearchErrors.map((item) => (
                <div
                  key={item.name}
                  className="leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]"
                >
                  <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
                    {item.name}：
                  </span>
                  {item.error}
                </div>
              ))}
            </div>
          </div>
        )}

        {onlineResults.length === 0 ? (
          <div
            className="rounded-xl border border-dashed py-6 px-4 text-center text-xs"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            {t('music.onlineSearchEmpty')}
          </div>
        ) : (
          <div
            className="rounded-xl border divide-y overflow-hidden max-h-96 overflow-y-auto"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {onlineResults.map((tr, idx) => {
              const active = tr.id === currentTrackId;
              const fav = favoriteIdSet.has(tr.id);
              return (
                <MusicTrackRow
                  key={tr.id}
                  track={tr}
                  index={idx}
                  active={active}
                  isPlayingTrack={active && isPlaying}
                  isResolving={resolvingTrackId === tr.id}
                  isFav={fav}
                  playNextLabel={t('music.playNext')}
                  favAriaLabel={fav ? t('music.favoriteRemove') : t('music.favoriteAdd')}
                  resolvingLabel={t('music.resolvingStream')}
                  onPlay={onPlayOnlineTrack}
                  onEnqueueNext={onEnqueueNext}
                  onToggleFavorite={onToggleFavorite}
                />
              );
            })}
          </div>
        )}
      </div>
    )}
  </section>
);
