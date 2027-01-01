import { ArrowDown, ArrowUp, ListOrdered, X } from 'lucide-react';
import React from 'react';
import { type ResolvedLocale, translate } from '../../i18n';
import type { Book, BookChapter } from '../../types/book';

export interface PodcastUpNextEntry {
  item: { id: string };
  show: Book;
  chapter: BookChapter;
}

export interface PodcastUpNextPanelProps {
  items: PodcastUpNextEntry[];
  resolvedLocale: ResolvedLocale;
  onPlayItem?: (queueItemId: string) => void;
  onMoveItem?: (queueItemId: string, dir: 'up' | 'down') => void;
  onRemoveItem?: (queueItemId: string) => void;
  onClearQueue?: () => void;
}

export const PodcastUpNextPanel: React.FC<PodcastUpNextPanelProps> = React.memo(
  ({ items, resolvedLocale, onPlayItem, onMoveItem, onRemoveItem, onClearQueue }) => {
    if (items.length === 0) return null;

    return (
      <section
        aria-label={translate(resolvedLocale, 'podcasts.upNextTitle')}
        className="rounded-2xl border p-4 space-y-2.5 min-w-0 max-w-full overflow-hidden"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <ListOrdered className="w-4 h-4" style={{ color: 'var(--accent-text)' }} />
            <span>{translate(resolvedLocale, 'podcasts.upNextTitle')}</span>
            <span className="font-tabular" style={{ color: 'var(--text-muted)' }}>
              ({items.length})
            </span>
          </div>
          {onClearQueue && (
            <button
              type="button"
              onClick={onClearQueue}
              className="text-[11px] font-medium px-2 py-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
            >
              {translate(resolvedLocale, 'podcasts.upNextClear')}
            </button>
          )}
        </div>
        <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
          {items.map(({ item, show, chapter }, qIdx) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 py-2 text-xs min-w-0"
            >
              <button
                type="button"
                onClick={() => onPlayItem?.(item.id)}
                className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer hover:opacity-85"
              >
                <span
                  className="w-5 text-center font-tabular font-semibold shrink-0"
                  style={{ color: 'var(--accent-text)' }}
                >
                  {qIdx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium truncate">{chapter.title}</div>
                  <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                    {show.title}
                  </div>
                </div>
              </button>
              <div className="flex items-center gap-0.5 shrink-0">
                {onMoveItem && (
                  <>
                    <button
                      type="button"
                      disabled={qIdx === 0}
                      onClick={() => onMoveItem(item.id, 'up')}
                      aria-label={translate(resolvedLocale, 'pQueue.moveUp')}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-30"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={qIdx === items.length - 1}
                      onClick={() => onMoveItem(item.id, 'down')}
                      aria-label={translate(resolvedLocale, 'pQueue.moveDown')}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-30"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
                {onRemoveItem && (
                  <button
                    type="button"
                    onClick={() => onRemoveItem(item.id)}
                    aria-label={translate(resolvedLocale, 'pQueue.remove')}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }
);
