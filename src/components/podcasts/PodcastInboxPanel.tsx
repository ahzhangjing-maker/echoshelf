import { BookmarkPlus, Check, Download, FileText, Inbox, ListPlus, Loader2, Trash2 } from 'lucide-react';
import type React from 'react';
import { useMemo, useState } from 'react';
import { usePlaybackProgress } from '../../context/PlaybackProgressContext';
import type { I18nKey } from '../../i18n';
import { bi } from '../../i18n/bilingual';
import { buildPodcastInbox, parseShownotesSegments } from '../../sources/podcastHelpers';
import type { Book, ToastLevel } from '../../types/book';
import { formatTime } from '../../utils/format';
import { triggerHaptic } from '../../utils/haptics';
import { BookCover } from '../BookCover';

const InboxTimestampNoteButton: React.FC<{
  showTitle: string;
  chapterTitle: string;
  fallbackSec: number;
  label: string;
  onSave: (sec: number, showTitle: string, chapterTitle: string) => void;
}> = ({ showTitle, chapterTitle, fallbackSec, label, onSave }) => {
  const { currentTime } = usePlaybackProgress();
  const sec = currentTime > 0 ? currentTime : fallbackSec;
  return (
    <button
      type="button"
      onClick={() => onSave(sec, showTitle, chapterTitle)}
      title={label}
      aria-label={label}
      className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
      style={{ color: 'var(--text-muted)' }}
    >
      <BookmarkPlus className="w-3.5 h-3.5" />
    </button>
  );
};

interface PodcastInboxPanelProps {
  podcastBooks: Book[];
  podcastBookById: Map<string, Book>;
  inboxUnplayedOnly: boolean;
  searchQuery: string;
  activeBookId?: string;
  activeChapterIndex?: number;
  cachingChapterKey: string | null;
  t: (key: I18nKey, vars?: Record<string, string | number>) => string;
  playBook: (
    bookId: string,
    opts?: { chapterIndex?: number; autoPlay?: boolean; expandPlayer?: boolean }
  ) => void;
  cacheChapterAudio?: (bookId: string, chapterIndex: number) => Promise<boolean>;
  uncacheChapterAudio?: (bookId: string, chapterIndex: number) => Promise<boolean>;
  toggleChapterCompleted: (bookId: string, chapterIndex: number) => void;
  playNextInQueue: (bookId: string, chapterIndex: number) => void;
  onSaveTimestampNote: (sec: number, showTitle: string, chapterTitle: string) => void;
  onJumpTimestamp: (showId: string, chapterIndex: number, seconds: number, label: string) => void;
  showToast: (message: string, tone?: ToastLevel) => void;
}

export const PodcastInboxPanel: React.FC<PodcastInboxPanelProps> = ({
  podcastBooks,
  podcastBookById,
  inboxUnplayedOnly,
  searchQuery,
  activeBookId,
  activeChapterIndex,
  cachingChapterKey,
  t,
  playBook,
  cacheChapterAudio,
  uncacheChapterAudio,
  toggleChapterCompleted,
  playNextInQueue,
  onSaveTimestampNote,
  onJumpTimestamp,
  showToast,
}) => {
  const [expandedNotesKey, setExpandedNotesKey] = useState<string | null>(null);

  const inboxItems = useMemo(
    () =>
      buildPodcastInbox(podcastBooks, {
        unplayedOnly: inboxUnplayedOnly,
        query: searchQuery,
        activeBookId,
        activeChapterIndex,
        perShowLimit: 6,
        maxTotal: 80,
      }),
    [activeBookId, activeChapterIndex, inboxUnplayedOnly, podcastBooks, searchQuery]
  );

  if (inboxItems.length === 0) {
    return (
      <div className="echo-empty-state">
        <div
          className="w-11 h-11 rounded-2xl flex items-center justify-center"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
        >
          <Inbox className="w-5 h-5" />
        </div>
        <p className="text-xs max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
          {t('podcasts.inboxEmpty')}
        </p>
      </div>
    );
  }

  return (
    <div
      className="rounded-2xl border divide-y overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {inboxItems.map((item) => {
        const show = podcastBookById.get(item.bookId);
        const ch = show?.chapters[item.chapterIndex];
        const isRemoteEp = Boolean(ch?.audioUrl && !ch.localBlobKey && !ch.localFilePath);
        const isCachedEp = Boolean(ch?.cachedAudioKey);
        const isCachingEp = cachingChapterKey === `${item.bookId}:${item.chapterIndex}`;
        const noteKey = `inbox:${item.key}`;
        const isNoteOpen = expandedNotesKey === noteKey;
        return (
          <div
            key={item.key}
            style={item.isCurrent ? { backgroundColor: 'var(--accent-soft)' } : undefined}
          >
            <div className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-[var(--bg-elevated)] transition-colors">
              <button
                type="button"
                onClick={() =>
                  playBook(item.bookId, {
                    chapterIndex: item.chapterIndex,
                    autoPlay: true,
                    expandPlayer: false,
                  })
                }
                className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
              >
                <div className="shrink-0">
                  <BookCover
                    title={item.showTitle}
                    author={item.author}
                    coverUrl={item.coverUrl}
                    palette={item.coverPalette}
                    size="sm"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="text-xs sm:text-sm font-semibold truncate"
                      style={{
                        color: item.isCurrent ? 'var(--accent-text)' : 'var(--text-primary)',
                      }}
                    >
                      {item.episodeTitle}
                    </span>
                    {isRemoteEp && isCachedEp && (
                      <span
                        className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0 font-medium"
                        style={{
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent-text)',
                        }}
                      >
                        {t('audiobooks.offlineCachedTag')}
                      </span>
                    )}
                  </div>
                  <div
                    className="text-[11px] truncate mt-0.5"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {item.showTitle} · {item.author}
                  </div>
                </div>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                {ch?.textContent && (
                  <button
                    type="button"
                    onClick={() => setExpandedNotesKey(isNoteOpen ? null : noteKey)}
                    aria-expanded={isNoteOpen}
                    title={isNoteOpen ? t('podcasts.shownotesHide') : t('podcasts.shownotesToggle')}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                    style={{ color: isNoteOpen ? 'var(--accent-text)' : 'var(--text-muted)' }}
                  >
                    <FileText className="w-3.5 h-3.5" />
                  </button>
                )}
                {isRemoteEp && !isCachedEp && cacheChapterAudio && (
                  <button
                    type="button"
                    disabled={isCachingEp}
                    onClick={() => {
                      triggerHaptic('light');
                      void cacheChapterAudio(item.bookId, item.chapterIndex).then((ok) => {
                        if (ok) triggerHaptic('success');
                      });
                    }}
                    title={t('audiobooks.offlineCacheBtn')}
                    aria-label={t('audiobooks.offlineCacheBtn')}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer disabled:opacity-60 transition-colors"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {isCachingEp ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
                {isRemoteEp && isCachedEp && uncacheChapterAudio && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      void uncacheChapterAudio(item.bookId, item.chapterIndex);
                    }}
                    title={bi('移除离线缓存', 'Remove offline cache')}
                    aria-label={bi('移除离线缓存', 'Remove offline cache')}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                    style={{ color: 'var(--brand-coral)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                {item.isCurrent ? (
                  <InboxTimestampNoteButton
                    showTitle={item.showTitle}
                    chapterTitle={item.episodeTitle}
                    fallbackSec={show?.progress.positionSec ?? 0}
                    label={t('podcasts.quickNoteBtn')}
                    onSave={onSaveTimestampNote}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      onSaveTimestampNote(
                        show?.progress.chapterIndex === item.chapterIndex
                          ? (show.progress.positionSec ?? 0)
                          : 0,
                        item.showTitle,
                        item.episodeTitle
                      )
                    }
                    title={t('podcasts.quickNoteBtn')}
                    aria-label={t('podcasts.quickNoteBtn')}
                    className="hidden sm:inline-flex p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('medium');
                    toggleChapterCompleted(item.bookId, item.chapterIndex);
                  }}
                  title={
                    item.isCompleted ? t('podcasts.markEpUnplayed') : t('podcasts.markEpPlayed')
                  }
                  aria-label={
                    item.isCompleted ? t('podcasts.markEpUnplayed') : t('podcasts.markEpPlayed')
                  }
                  aria-pressed={item.isCompleted}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                  style={{
                    color: item.isCompleted ? 'var(--accent-text)' : 'var(--text-muted)',
                  }}
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playNextInQueue(item.bookId, item.chapterIndex);
                    showToast(t('podcasts.queuedNext', { title: item.episodeTitle }), 'success');
                  }}
                  title={t('podcasts.playNext')}
                  aria-label={t('podcasts.playNext')}
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-surface)] cursor-pointer transition-colors"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <ListPlus className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-tabular pl-0.5" style={{ color: 'var(--text-muted)' }}>
                  {item.durationSec ? formatTime(item.durationSec) : '--:--'}
                </span>
              </div>
            </div>
            {isNoteOpen && ch?.textContent && (
              <div
                className="px-4 pb-3 pt-2 text-xs leading-relaxed whitespace-pre-wrap break-words border-t"
                style={{
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                  backgroundColor: 'var(--bg-app)',
                }}
              >
                {parseShownotesSegments(ch.textContent).map((seg, segIdx) =>
                  seg.type === 'timestamp' && typeof seg.seconds === 'number' ? (
                    <button
                      key={`${seg.value}-${segIdx}`}
                      type="button"
                      onClick={() =>
                        onJumpTimestamp(item.bookId, item.chapterIndex, seg.seconds!, seg.value)
                      }
                      className="inline px-1 py-0.25 mx-0.5 rounded font-mono text-[11px] font-semibold cursor-pointer hover:opacity-85 transition-opacity"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-text)',
                      }}
                    >
                      {seg.value}
                    </button>
                  ) : (
                    <span key={`txt-${segIdx}`}>{seg.value}</span>
                  )
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
