import { BookOpen, Headphones, Music, Radio, Sparkles } from 'lucide-react';
import type React from 'react';
import { useMemo } from 'react';
import { useEchoShelf } from '../../context/EchoShelfContext';
import { useMusicPlayer } from '../../context/MusicPlayerContext';
import { translate } from '../../i18n';
import { computeCrossPillarAnalytics } from '../../utils/crossPillarStats';

const PILLAR_COLORS: Record<'reading' | 'audiobook' | 'podcast' | 'music', string> = {
  reading: '#2f7d57',
  audiobook: '#d97706',
  podcast: '#2563eb',
  music: '#e11d48',
};

export const CrossPillarAnalyticsCard: React.FC = () => {
  const { books, resolvedLocale } = useEchoShelf();
  const { tracks: musicTracks, favoriteIds } = useMusicPlayer();

  const analytics = useMemo(
    () =>
      computeCrossPillarAnalytics({
        books,
        musicTracks,
        favoriteMusicIds: favoriteIds,
      }),
    [books, favoriteIds, musicTracks]
  );

  const pillarMeta = {
    reading: { label: translate(resolvedLocale, 'stats.pillarReading'), Icon: BookOpen },
    audiobook: { label: translate(resolvedLocale, 'stats.pillarAudiobook'), Icon: Headphones },
    podcast: { label: translate(resolvedLocale, 'stats.pillarPodcast'), Icon: Radio },
    music: { label: translate(resolvedLocale, 'stats.pillarMusic'), Icon: Music },
  } as const;

  if (analytics.totalItems === 0) return null;

  return (
    <section
      className="rounded-3xl border p-5 sm:p-6 space-y-4"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-base flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[var(--accent-text)]" />
          <span>{translate(resolvedLocale, 'stats.crossPillarTitle')}</span>
        </h3>
        <span className="text-xs font-tabular" style={{ color: 'var(--text-muted)' }}>
          {translate(resolvedLocale, 'stats.crossPillarTotal', { count: analytics.totalItems })}
        </span>
      </div>

      {/* Stacked distribution bar */}
      <div
        className="w-full h-3 rounded-full overflow-hidden flex"
        style={{ backgroundColor: 'var(--bg-app)' }}
      >
        {analytics.slices
          .filter((s) => s.count > 0)
          .map((slice) => (
            <div
              key={slice.id}
              style={{
                width: `${Math.max(4, slice.sharePercent)}%`,
                backgroundColor: PILLAR_COLORS[slice.id],
              }}
              title={`${pillarMeta[slice.id].label}: ${slice.count} (${slice.sharePercent}%)`}
            />
          ))}
      </div>

      {/* 4-pillar breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        {analytics.slices.map((slice) => {
          const { label, Icon } = pillarMeta[slice.id];
          return (
            <div
              key={slice.id}
              className="p-3 rounded-xl space-y-1 min-w-0"
              style={{ backgroundColor: 'var(--bg-app)' }}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="inline-flex items-center gap-1.5 font-medium truncate">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: PILLAR_COLORS[slice.id] }}
                  />
                  <Icon className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                  <span className="truncate">{label}</span>
                </span>
                <span className="font-tabular text-[11px]" style={{ color: 'var(--text-muted)' }}>
                  {slice.sharePercent}%
                </span>
              </div>
              <div className="font-bold text-sm font-tabular">{slice.count}</div>
            </div>
          );
        })}
      </div>

      {/* Top artists & top podcasts */}
      {(analytics.topArtists.length > 0 || analytics.topPodcasts.length > 0) && (
        <div
          className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t text-xs"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {analytics.topArtists.length > 0 && (
            <div className="space-y-1.5 min-w-0">
              <div className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                {translate(resolvedLocale, 'stats.topArtistsTitle')}
              </div>
              <div className="space-y-1">
                {analytics.topArtists.map((entry, idx) => (
                  <div
                    key={entry.name}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg"
                    style={{ backgroundColor: 'var(--bg-app)' }}
                  >
                    <span className="truncate">
                      <span className="font-tabular mr-1.5" style={{ color: 'var(--text-muted)' }}>
                        {idx + 1}.
                      </span>
                      {entry.name}
                    </span>
                    <span className="font-tabular shrink-0" style={{ color: 'var(--text-muted)' }}>
                      {entry.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {analytics.topPodcasts.length > 0 && (
            <div className="space-y-1.5 min-w-0">
              <div className="font-medium" style={{ color: 'var(--text-secondary)' }}>
                {translate(resolvedLocale, 'stats.topPodcastsTitle')}
              </div>
              <div className="space-y-1">
                {analytics.topPodcasts.map((entry, idx) => (
                  <div
                    key={entry.name}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg"
                    style={{ backgroundColor: 'var(--bg-app)' }}
                  >
                    <span className="truncate">
                      <span className="font-tabular mr-1.5" style={{ color: 'var(--text-muted)' }}>
                        {idx + 1}.
                      </span>
                      {entry.name}
                    </span>
                    <span className="font-tabular shrink-0" style={{ color: 'var(--text-muted)' }}>
                      {entry.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
