import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { Check, FolderPlus, Plus } from 'lucide-react';
import { useEchoShelf } from '../../context/EchoShelfContext';
import { useMusicPlayer } from '../../context/MusicPlayerContext';
import type { MusicTrack } from '../../types/music';

interface AddToPlaylistButtonProps {
  track: MusicTrack;
}

export const AddToPlaylistButton: React.FC<AddToPlaylistButtonProps> = ({ track }) => {
  const { t } = useEchoShelf();
  const { playlists, createPlaylist, addTrackToPlaylist, removeTrackFromPlaylist } =
    useMusicPlayer();
  const [open, setOpen] = useState(false);
  const [quickName, setQuickName] = useState('');
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const inAnyPlaylist = playlists.some((pl) => pl.trackIds.includes(track.id));

  const handleQuickCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const created = createPlaylist(quickName);
    if (!created) return;
    addTrackToPlaylist(created.id, track);
    setQuickName('');
    setOpen(false);
  };

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title={t('playlist.addToPlaylist')}
        aria-label={t('playlist.addToPlaylist')}
        aria-expanded={open}
        className="p-1.5 rounded-full hover:bg-[var(--bg-app)] cursor-pointer transition-colors"
        style={{ color: inAnyPlaylist ? 'var(--accent)' : 'var(--text-muted)' }}
      >
        <FolderPlus className="w-3.5 h-3.5" />
      </button>

      {open && (
        <div
          role="menu"
          onClick={(e) => e.stopPropagation()}
          className="absolute right-0 mt-1 w-60 rounded-xl border p-2 shadow-xl z-30 space-y-1.5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="px-2 py-1 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
            {t('playlist.addToPlaylist')}
          </div>

          {playlists.length === 0 ? (
            <div className="px-2 py-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {t('playlist.noPlaylistsYet')}
            </div>
          ) : (
            <div className="max-h-40 overflow-y-auto space-y-0.5">
              {playlists.map((pl) => {
                const included = pl.trackIds.includes(track.id);
                return (
                  <button
                    key={pl.id}
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={included}
                    onClick={() => {
                      if (included) removeTrackFromPlaylist(pl.id, track.id);
                      else addTrackToPlaylist(pl.id, track);
                    }}
                    className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-xs text-left cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                  >
                    <span className="truncate font-medium">{pl.name}</span>
                    <span className="inline-flex items-center gap-1 shrink-0">
                      <span className="text-[10px] font-tabular" style={{ color: 'var(--text-muted)' }}>
                        {pl.trackIds.length}
                      </span>
                      {included && <Check className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <form
            onSubmit={handleQuickCreate}
            className="flex items-center gap-1 pt-1.5 border-t"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <input
              type="text"
              value={quickName}
              onChange={(e) => setQuickName(e.target.value)}
              placeholder={t('playlist.quickCreate')}
              className="flex-1 min-w-0 px-2 py-1 rounded-lg border text-xs outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="submit"
              disabled={!quickName.trim()}
              aria-label={t('playlist.createConfirm')}
              className="p-1.5 rounded-lg text-white cursor-pointer disabled:opacity-40 shrink-0"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
