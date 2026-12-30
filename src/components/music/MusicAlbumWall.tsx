import type React from 'react';
import { Disc3, Play } from 'lucide-react';
import type { I18nKey } from '../../i18n';
import type { MusicTrack } from '../../types/music';

export interface MusicAlbumItem {
  key: string;
  title: string;
  artist: string;
  coverUrl?: string;
  tracks: MusicTrack[];
}

export interface MusicAlbumWallProps {
  albums: MusicAlbumItem[];
  selectedAlbum: string | null;
  currentTrackId: string | null;
  isPlaying: boolean;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
  onSelectAlbum: (key: string | null) => void;
  onPlayAlbum: (album: MusicAlbumItem) => void;
}

export const MusicAlbumWall: React.FC<MusicAlbumWallProps> = ({
  albums,
  selectedAlbum,
  currentTrackId,
  isPlaying,
  t,
  onSelectAlbum,
  onPlayAlbum,
}) => (
  <section className="space-y-2.5">
    <div className="flex items-center justify-between">
      <h3
        className="text-sm font-semibold tracking-tight flex items-center gap-1.5"
        style={{ color: 'var(--text-primary)' }}
      >
        <Disc3 className="w-4 h-4" style={{ color: 'var(--brand-terracotta)' }} />
        <span>{t('music.albumWall')}</span>
        <span className="text-xs font-normal font-tabular" style={{ color: 'var(--text-muted)' }}>
          ({albums.length})
        </span>
      </h3>
      {selectedAlbum && (
        <button
          type="button"
          onClick={() => onSelectAlbum(null)}
          className="text-xs font-medium px-2.5 py-1 rounded-full cursor-pointer transition-colors"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
        >
          {t('music.allAlbums')}
        </button>
      )}
    </div>
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
      {albums.map((alb) => {
        const active = selectedAlbum === alb.key;
        const isAlbumPlaying = isPlaying && alb.tracks.some((tr) => tr.id === currentTrackId);
        return (
          <div
            key={alb.key}
            className="group book-card-hover rounded-2xl border p-2.5"
            style={{
              backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-surface)',
              borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <div className="relative aspect-square rounded-xl overflow-hidden mb-2">
              <button
                type="button"
                onClick={() => onSelectAlbum(active ? null : alb.key)}
                className="w-full h-full block cursor-pointer"
                aria-label={alb.title}
                aria-pressed={active}
              >
                {alb.coverUrl ? (
                  <img
                    src={alb.coverUrl}
                    alt={alb.title}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div
                    className="w-full h-full flex items-center justify-center"
                    style={{
                      background:
                        'linear-gradient(135deg, color-mix(in srgb, var(--accent) 18%, var(--bg-elevated)), color-mix(in srgb, var(--brand-terracotta) 22%, var(--bg-elevated)))',
                    }}
                  >
                    <Disc3
                      className={`w-10 h-10 opacity-75 ${isAlbumPlaying ? 'animate-spin' : ''}`}
                      style={{
                        color: active ? 'var(--accent-text)' : 'var(--brand-terracotta)',
                        animationDuration: '8s',
                      }}
                    />
                  </div>
                )}
              </button>
              {isAlbumPlaying && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-2 left-2 px-1.5 py-1 rounded-lg bg-black/60 backdrop-blur-md flex items-end gap-[2px] h-5"
                >
                  <span className="w-[2.5px] h-full rounded-full bg-white origin-bottom animate-eq-1" />
                  <span className="w-[2.5px] h-full rounded-full bg-white origin-bottom animate-eq-2" />
                  <span className="w-[2.5px] h-full rounded-full bg-white origin-bottom animate-eq-3" />
                </div>
              )}
              <button
                type="button"
                onClick={() => onPlayAlbum(alb)}
                aria-label={`${t('player.startPlaybackAria')} ${alb.title}`}
                className="absolute bottom-2 right-2 w-8 h-8 rounded-full flex items-center justify-center text-white shadow-lg opacity-90 sm:opacity-0 sm:scale-90 sm:group-hover:opacity-100 sm:group-hover:scale-100 hover:brightness-110 focus-visible:opacity-100 transition-all cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => onSelectAlbum(active ? null : alb.key)}
              aria-pressed={active}
              className="w-full text-left cursor-pointer"
            >
              <div
                className="text-xs font-semibold truncate"
                style={{ color: active ? 'var(--accent-text)' : 'var(--text-primary)' }}
              >
                {alb.title}
              </div>
              <div className="text-[11px] truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {alb.artist} · {t('music.tracksCount', { n: alb.tracks.length })}
              </div>
            </button>
          </div>
        );
      })}
    </div>
  </section>
);
