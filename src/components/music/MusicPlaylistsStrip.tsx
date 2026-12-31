import type React from 'react';
import { useState } from 'react';
import type { I18nKey } from '../../i18n';
import {
  AlertCircle,
  Check,
  Download,
  Heart,
  ListMusic,
  Loader2,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Shuffle,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type { MusicPlaylist, MusicTrack } from '../../types/music';

export interface MusicPlaylistsStripProps {
  playlists: MusicPlaylist[];
  favoriteTracks?: MusicTrack[];
  activePlaylist: MusicPlaylist | null;
  selectedSourceId: string;
  filteredTracks: MusicTrack[];
  showNewPlaylistForm: boolean;
  newPlaylistName: string;
  renamingPlaylistId: string | null;
  renamePlaylistDraft: string;
  confirmingDeletePlaylistId: string | null;
  importingPlaylist?: boolean;
  importPlaylistError?: string | null;
  syncingPlaylistId?: string | null;
  repairingPlaylistId?: string | null;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
  onToggleNewPlaylistForm: () => void;
  onNewPlaylistNameChange: (val: string) => void;
  onCreatePlaylist: () => void;
  onCancelNewPlaylist: () => void;
  onImportExternalPlaylist?: (payload: { name: string; url: string; rawContent: string }) => Promise<boolean>;
  onClearImportError?: () => void;
  onSelectPlaylist: (key: string) => void;
  onStartRename: (playlist: MusicPlaylist) => void;
  onRenameDraftChange: (val: string) => void;
  onCommitRename: (playlistId: string) => void;
  onCancelRename: () => void;
  onRequestDelete: (playlist: MusicPlaylist) => void;
  onPlayAll: (tracks: MusicTrack[]) => void;
  onShufflePlay?: (tracks: MusicTrack[]) => void;
  onExportPlaylistM3u?: (name: string, tracks: MusicTrack[]) => void;
  onSyncPlaylist?: (playlist: MusicPlaylist) => void;
  onRepairPlaylist?: (playlist: MusicPlaylist, tracks: MusicTrack[]) => void;
  onDownloadPlaylist?: (tracks: MusicTrack[]) => void;
}

export const MusicPlaylistsStrip: React.FC<MusicPlaylistsStripProps> = ({
  playlists,
  favoriteTracks = [],
  activePlaylist,
  selectedSourceId,
  filteredTracks,
  showNewPlaylistForm,
  newPlaylistName,
  renamingPlaylistId,
  renamePlaylistDraft,
  confirmingDeletePlaylistId,
  importingPlaylist = false,
  importPlaylistError = null,
  syncingPlaylistId = null,
  repairingPlaylistId = null,
  t,
  onToggleNewPlaylistForm,
  onNewPlaylistNameChange,
  onCreatePlaylist,
  onCancelNewPlaylist,
  onImportExternalPlaylist,
  onClearImportError,
  onSelectPlaylist,
  onStartRename,
  onRenameDraftChange,
  onCommitRename,
  onCancelRename,
  onRequestDelete,
  onPlayAll,
  onShufflePlay,
  onExportPlaylistM3u,
  onSyncPlaylist,
  onRepairPlaylist,
  onDownloadPlaylist,
}) => {
  const [showImportForm, setShowImportForm] = useState(false);
  const [importName, setImportName] = useState('');
  const [importUrl, setImportUrl] = useState('');
  const [importText, setImportText] = useState('');

  const handleSubmitImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onImportExternalPlaylist) return;
    const ok = await onImportExternalPlaylist({
      name: importName,
      url: importUrl,
      rawContent: importText,
    });
    if (ok) {
      setImportName('');
      setImportUrl('');
      setImportText('');
      setShowImportForm(false);
    }
  };

  return (
  <section
    className="rounded-2xl border p-4 space-y-3 min-w-0 max-w-full overflow-hidden"
    style={{
      backgroundColor: 'var(--bg-surface)',
      borderColor: 'var(--border-subtle)',
    }}
  >
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <ListMusic className="w-4 h-4" style={{ color: 'var(--accent-text)' }} />
        <h3 className="text-sm font-semibold tracking-tight">{t('playlist.sectionTitle')}</h3>
        <span className="text-xs font-tabular" style={{ color: 'var(--text-muted)' }}>
          ({playlists.length})
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {onImportExternalPlaylist && (
          <button
            type="button"
            onClick={() => {
              setShowImportForm((v) => !v);
              onClearImportError?.();
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{
              backgroundColor: showImportForm ? 'var(--accent-soft)' : 'var(--bg-app)',
              borderColor: showImportForm ? 'var(--accent)' : 'var(--border-subtle)',
              color: showImportForm ? 'var(--accent-text)' : 'var(--text-primary)',
            }}
          >
            <Download className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
            <span>{t('playlist.importBtn')}</span>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleNewPlaylistForm}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          <Plus className="w-3.5 h-3.5" style={{ color: 'var(--accent-text)' }} />
          <span>{t('playlist.newBtn')}</span>
        </button>
      </div>
    </div>

    {showImportForm && onImportExternalPlaylist && (
      <form
        onSubmit={(e) => void handleSubmitImport(e)}
        className="rounded-xl border p-3.5 space-y-2.5"
        style={{
          backgroundColor: 'var(--bg-app)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            {t('playlist.importTitle')}
          </span>
          <button
            type="button"
            onClick={() => {
              setShowImportForm(false);
              onClearImportError?.();
            }}
            aria-label={t('shelf.cancel')}
            className="p-0.5 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={importName}
            onChange={(e) => setImportName(e.target.value)}
            placeholder={t('playlist.importNamePlaceholder')}
            aria-label={t('playlist.importNamePlaceholder')}
            className="w-full min-w-0 px-3 py-1.5 rounded-xl border text-xs outline-none"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
          <input
            type="url"
            value={importUrl}
            onChange={(e) => {
              setImportUrl(e.target.value);
              onClearImportError?.();
            }}
            placeholder={t('playlist.importUrlPlaceholder')}
            aria-label={t('playlist.importUrlPlaceholder')}
            className="w-full min-w-0 px-3 py-1.5 rounded-xl border text-xs font-mono outline-none"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <textarea
          rows={4}
          value={importText}
          onChange={(e) => {
            setImportText(e.target.value);
            onClearImportError?.();
          }}
          placeholder={t('playlist.importTextPlaceholder')}
          aria-label={t('playlist.importTextPlaceholder')}
          className="w-full min-w-0 px-3 py-2 rounded-xl border text-xs outline-none resize-y"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        />

        <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {t('playlist.importHint')}
        </p>

        {importPlaylistError && (
          <div
            role="alert"
            className="w-full max-w-full overflow-hidden flex items-start gap-2 rounded-xl border px-3 py-2 text-xs"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--brand-coral) 8%, var(--bg-surface))',
              borderColor: 'color-mix(in srgb, var(--brand-coral) 35%, transparent)',
              color: 'var(--text-primary)',
            }}
          >
            <AlertCircle
              className="w-3.5 h-3.5 shrink-0 mt-0.5"
              style={{ color: 'var(--brand-coral)' }}
            />
            <span className="flex-1 min-w-0 max-h-24 overflow-y-auto whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
              {importPlaylistError}
            </span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setShowImportForm(false);
              onClearImportError?.();
            }}
            className="px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
          >
            {t('shelf.cancel')}
          </button>
          <button
            type="submit"
            disabled={importingPlaylist || (!importUrl.trim() && !importText.trim())}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {importingPlaylist && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{importingPlaylist ? t('playlist.importing') : t('playlist.importSubmit')}</span>
          </button>
        </div>
      </form>
    )}

    {showNewPlaylistForm && (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onCreatePlaylist();
        }}
        className="flex items-center gap-2"
      >
        <div className="relative flex-1 min-w-0">
          <input
            type="text"
            autoFocus
            value={newPlaylistName}
            onChange={(e) => onNewPlaylistNameChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                onCancelNewPlaylist();
              }
            }}
            placeholder={t('playlist.namePlaceholder')}
            aria-label={t('playlist.namePlaceholder')}
            className="w-full min-w-0 pl-3 pr-7 py-1.5 rounded-xl border text-xs outline-none"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
          {newPlaylistName && (
            <button
              type="button"
              onClick={() => onNewPlaylistNameChange('')}
              aria-label={t('shelf.cancel')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-[var(--bg-elevated)] cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={!newPlaylistName.trim()}
          className="px-3 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          {t('playlist.createConfirm')}
        </button>
        <button
          type="button"
          onClick={onCancelNewPlaylist}
          className="px-2.5 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
          style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
        >
          {t('shelf.cancel')}
        </button>
      </form>
    )}

    {/* Pinned "Liked Music" Heart Playlist Summary Card */}
    <div
      className="rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
      style={{
        backgroundColor:
          selectedSourceId === 'favorites'
            ? 'color-mix(in srgb, var(--brand-coral) 10%, var(--bg-app))'
            : 'var(--bg-app)',
        borderColor:
          selectedSourceId === 'favorites' ? 'var(--brand-coral)' : 'var(--border-subtle)',
      }}
    >
      <button
        type="button"
        onClick={() => onSelectPlaylist(selectedSourceId === 'favorites' ? 'all' : 'favorites')}
        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
      >
        <span
          className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
          style={{ backgroundColor: 'var(--brand-coral-soft)', color: 'var(--brand-coral)' }}
        >
          <Heart className="w-4 h-4 fill-current" />
        </span>
        <div className="min-w-0">
          <div className="text-xs font-semibold truncate">{t('music.likedPlaylistTitle')}</div>
          <div className="text-[11px] font-tabular" style={{ color: 'var(--text-muted)' }}>
            {t('music.tracksCount', { n: favoriteTracks.length })}
          </div>
        </div>
      </button>

      {favoriteTracks.length > 0 && (
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onPlayAll(favoriteTracks)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold text-white cursor-pointer"
            style={{ backgroundColor: 'var(--brand-coral)' }}
          >
            <Play className="w-3 h-3 fill-current" />
            <span>{t('music.likedPlaylistPlayAll')}</span>
          </button>
          {onShufflePlay && (
            <button
              type="button"
              onClick={() => onShufflePlay(favoriteTracks)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <Shuffle className="w-3 h-3" />
              <span>{t('music.likedPlaylistShuffle')}</span>
            </button>
          )}
          {onExportPlaylistM3u && (
            <button
              type="button"
              onClick={() => onExportPlaylistM3u(t('music.likedPlaylistTitle'), favoriteTracks)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <Download className="w-3 h-3" />
              <span>{t('music.exportPlaylistM3u')}</span>
            </button>
          )}
        </div>
      )}
    </div>

    {playlists.length === 0 ? (
      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
        {t('playlist.noPlaylistsYet')}
      </p>
    ) : (
      <div className="flex flex-wrap items-center gap-2">
        {playlists.map((pl) => {
          const key = `playlist:${pl.id}`;
          const active = selectedSourceId === key;
          return (
            <button
              key={pl.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelectPlaylist(active ? 'all' : key)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer transition-colors"
              style={
                active
                  ? {
                      backgroundColor: 'var(--accent)',
                      borderColor: 'var(--accent)',
                      color: '#fff',
                    }
                  : {
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              <ListMusic className="w-3 h-3" />
              <span>{pl.name}</span>
              <span className="text-[11px] font-tabular opacity-80">({pl.trackIds.length})</span>
            </button>
          );
        })}
      </div>
    )}

    {activePlaylist && (
      <div
        className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        {renamingPlaylistId === activePlaylist.id ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onCommitRename(activePlaylist.id);
            }}
            className="flex items-center gap-2 flex-1 min-w-0 w-full sm:min-w-[200px]"
          >
            <input
              type="text"
              autoFocus
              value={renamePlaylistDraft}
              onChange={(e) => onRenameDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  onCancelRename();
                }
              }}
              aria-label={t('playlist.rename')}
              className="flex-1 min-w-0 px-3 py-1 rounded-xl border text-xs outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--accent)',
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="submit"
              disabled={!renamePlaylistDraft.trim()}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {t('playlist.rename')}
            </button>
            <button
              type="button"
              onClick={onCancelRename}
              className="px-2 py-1 rounded-lg text-xs cursor-pointer"
              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
            >
              {t('shelf.cancel')}
            </button>
          </form>
        ) : (
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-semibold truncate">{activePlaylist.name}</span>
            <span className="text-xs font-tabular" style={{ color: 'var(--text-muted)' }}>
              · {t('music.tracksCount', { n: filteredTracks.length })}
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {filteredTracks.length > 0 && (
            <button
              type="button"
              onClick={() => onPlayAll(filteredTracks)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Play className="w-3 h-3 fill-current" />
              <span>{t('playlist.playAll')}</span>
            </button>
          )}
          {filteredTracks.length > 0 && onExportPlaylistM3u && (
            <button
              type="button"
              onClick={() => onExportPlaylistM3u(activePlaylist.name, filteredTracks)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <Download className="w-3 h-3" />
              <span>{t('music.exportPlaylistM3u')}</span>
            </button>
          )}
          {activePlaylist.sourceUrl && onSyncPlaylist && (
            <button
              type="button"
              disabled={syncingPlaylistId === activePlaylist.id}
              onClick={() => onSyncPlaylist(activePlaylist)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-50"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {syncingPlaylistId === activePlaylist.id ? (
                <Loader2 className="w-3 h-3 animate-spin" style={{ color: 'var(--accent-text)' }} />
              ) : (
                <RefreshCw className="w-3 h-3" style={{ color: 'var(--accent-text)' }} />
              )}
              <span>
                {syncingPlaylistId === activePlaylist.id
                  ? t('playlist.syncingBtn')
                  : t('playlist.syncNewBtn')}
              </span>
            </button>
          )}
          {filteredTracks.length > 0 && onRepairPlaylist && (
            <button
              type="button"
              disabled={repairingPlaylistId === activePlaylist.id}
              onClick={() => onRepairPlaylist(activePlaylist, filteredTracks)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-50"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {repairingPlaylistId === activePlaylist.id ? (
                <Loader2 className="w-3 h-3 animate-spin" style={{ color: 'var(--accent-text)' }} />
              ) : (
                <Wand2 className="w-3 h-3" style={{ color: 'var(--accent-text)' }} />
              )}
              <span>
                {repairingPlaylistId === activePlaylist.id
                  ? t('playlist.repairingBtn')
                  : t('playlist.repairBtn')}
              </span>
            </button>
          )}
          {filteredTracks.length > 0 && onDownloadPlaylist && (
            <button
              type="button"
              onClick={() => onDownloadPlaylist(filteredTracks)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <Download className="w-3 h-3" style={{ color: 'var(--accent-text)' }} />
              <span>{t('playlist.downloadAllBtn')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onStartRename(activePlaylist)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Pencil className="w-3 h-3" />
            <span>{t('playlist.rename')}</span>
          </button>
          <button
            type="button"
            onClick={() => onRequestDelete(activePlaylist)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
            style={{
              backgroundColor:
                confirmingDeletePlaylistId === activePlaylist.id
                  ? 'color-mix(in srgb, var(--brand-coral) 12%, var(--bg-app))'
                  : 'var(--bg-app)',
              borderColor:
                confirmingDeletePlaylistId === activePlaylist.id
                  ? 'var(--brand-coral)'
                  : 'var(--border-subtle)',
              color: 'var(--brand-coral)',
            }}
          >
            {confirmingDeletePlaylistId === activePlaylist.id ? (
              <Check className="w-3 h-3" />
            ) : (
              <Trash2 className="w-3 h-3" />
            )}
            <span>
              {confirmingDeletePlaylistId === activePlaylist.id
                ? t('shelf.confirmDelete')
                : t('playlist.delete')}
            </span>
          </button>
        </div>
      </div>
    )}
  </section>
  );
};
