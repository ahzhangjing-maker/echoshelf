import type React from 'react';
import { ArrowDown, ArrowUp, ListOrdered, Trash2 } from 'lucide-react';
import type { Book, PlayQueueItem } from '../../types/book';
import { BookCover } from '../BookCover';

interface PlayerQueuePaneProps {
  books: Book[];
  playQueue: PlayQueueItem[];
  locale: 'zh' | 'en';
  onPlayItem: (id: string) => void;
  onMoveItem: (id: string, dir: 'up' | 'down') => void;
  onRemoveItem: (id: string) => void;
  onClearQueue: () => void;
}

export const PlayerQueuePane: React.FC<PlayerQueuePaneProps> = ({
  books,
  playQueue,
  locale,
  onPlayItem,
  onMoveItem,
  onRemoveItem,
  onClearQueue,
}) => {
  const isEn = locale === 'en';
  return (
    <div className="max-w-2xl mx-auto space-y-3 pb-12">
      <div className="flex items-center justify-between">
        <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
          {isEn
            ? 'Queued books play automatically after the current book finishes'
            : '当前书目播完后将自动按顺序续播队列中的书籍'}
        </div>
        {playQueue.length > 0 && (
          <button
            type="button"
            onClick={onClearQueue}
            className="text-xs px-2.5 py-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            {isEn ? 'Clear Queue' : '清空队列'}
          </button>
        )}
      </div>

      {playQueue.length === 0 ? (
        <div className="text-center py-14">
          <ListOrdered className="w-10 h-10 mx-auto mb-3 opacity-35" style={{ color: 'var(--text-muted)' }} />
          <p className="text-sm font-medium mb-1">{isEn ? 'Play Queue is Empty' : '播放队列为空'}</p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            {isEn
              ? 'Click "Add to Queue" on any book card in your Bookshelf'
              : '在「我的书架」任意书籍卡片上点击「加入队列」即可排入连播清单'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {playQueue.map((item, idx) => {
            const qBook = books.find((b) => b.id === item.bookId);
            if (!qBook) return null;
            const qCh = qBook.chapters[item.chapterIndex];
            return (
              <div
                key={item.id}
                className="p-3 rounded-xl border flex items-center gap-3"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <span
                  className="w-6 h-6 rounded-md flex items-center justify-center text-xs font-tabular shrink-0"
                  style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
                >
                  {idx + 1}
                </span>
                <BookCover
                  title={qBook.title}
                  coverUrl={qBook.coverUrl}
                  palette={qBook.coverPalette}
                  size="xs"
                />
                <button
                  type="button"
                  onClick={() => onPlayItem(item.id)}
                  className="min-w-0 flex-1 text-left cursor-pointer"
                >
                  <div className="text-sm font-semibold truncate hover:text-[var(--accent)]">
                    {qBook.title}
                  </div>
                  <div className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                    {qCh ? qCh.title : isEn ? `Chapter ${item.chapterIndex + 1}` : `第 ${item.chapterIndex + 1} 章`}
                  </div>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMoveItem(item.id, 'up')}
                    aria-label={isEn ? 'Move up' : '上移'}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] disabled:opacity-30 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === playQueue.length - 1}
                    onClick={() => onMoveItem(item.id, 'down')}
                    aria-label={isEn ? 'Move down' : '下移'}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] disabled:opacity-30 cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveItem(item.id)}
                    aria-label={isEn ? 'Remove' : '移出队列'}
                    className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
