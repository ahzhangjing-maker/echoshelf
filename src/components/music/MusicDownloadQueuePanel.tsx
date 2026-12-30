import type React from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  RotateCcw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type { I18nKey } from '../../i18n';
import type { MusicDownloadTask } from '../../music/musicDownloadQueue';

export interface MusicDownloadQueuePanelProps {
  tasks: MusicDownloadTask[];
  includeLrc: boolean;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
  onToggleIncludeLrc: (next: boolean) => void;
  onCancelTask: (taskId: string) => void;
  onRetryTask: (taskId: string) => void;
  onRemoveTask: (taskId: string) => void;
  onClearDone: () => void;
}

export const MusicDownloadQueuePanel: React.FC<MusicDownloadQueuePanelProps> = ({
  tasks,
  includeLrc,
  t,
  onToggleIncludeLrc,
  onCancelTask,
  onRetryTask,
  onRemoveTask,
  onClearDone,
}) => {
  if (tasks.length === 0) return null;

  const hasFinished = tasks.some((item) => item.status === 'done' || item.status === 'cancelled');
  const remainingCount = tasks.filter(
    (item) =>
      item.status === 'queued' || item.status === 'resolving' || item.status === 'downloading'
  ).length;
  const doneCount = tasks.filter((item) => item.status === 'done').length;

  return (
    <section
      aria-label={t('music.downloadQueueTitle')}
      className="rounded-2xl border p-4 space-y-3 min-w-0 max-w-full overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Download className="w-4 h-4 shrink-0" style={{ color: 'var(--accent-text)' }} />
          <h3 className="text-sm font-semibold truncate">{t('music.downloadQueueTitle')}</h3>
          <span className="text-xs font-tabular" style={{ color: 'var(--text-muted)' }}>
            {t('music.downloadQueueSummary', {
              remaining: remainingCount,
              done: doneCount,
              total: tasks.length,
            })}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <label
            className="inline-flex items-center gap-1.5 cursor-pointer select-none"
            style={{ color: 'var(--text-secondary)' }}
          >
            <input
              type="checkbox"
              checked={includeLrc}
              onChange={(e) => onToggleIncludeLrc(e.target.checked)}
              className="rounded accent-[var(--accent)] cursor-pointer"
            />
            <FileText className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} />
            <span>{t('music.downloadIncludeLrc')}</span>
          </label>

          {hasFinished && (
            <button
              type="button"
              onClick={onClearDone}
              className="px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {t('music.downloadClearDone')}
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
        {tasks.map((task) => {
          const isActive =
            task.status === 'queued' ||
            task.status === 'resolving' ||
            task.status === 'downloading';
          const statusLabel =
            task.status === 'resolving'
              ? t('music.downloadStatusResolving')
              : task.status === 'downloading'
                ? t('music.downloadStatusDownloading', { pct: task.progress })
                : task.status === 'done'
                  ? t('music.downloadStatusDone')
                  : task.status === 'cancelled'
                    ? t('music.downloadStatusCancelled')
                    : task.status === 'error'
                      ? t('music.downloadStatusError')
                      : '...';

          return (
            <div
              key={task.id}
              className="rounded-xl border px-3 py-2 space-y-1.5 min-w-0"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {isActive ? (
                    <Loader2
                      className="w-3.5 h-3.5 animate-spin shrink-0"
                      style={{ color: 'var(--accent-text)' }}
                    />
                  ) : task.status === 'done' ? (
                    <CheckCircle2
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: 'var(--success)' }}
                    />
                  ) : (
                    <XCircle
                      className="w-3.5 h-3.5 shrink-0"
                      style={{
                        color:
                          task.status === 'error' ? 'var(--brand-coral)' : 'var(--text-muted)',
                      }}
                    />
                  )}
                  <span className="text-xs font-medium truncate">{task.filename}</span>
                  {task.lrcExported && (
                    <span
                      className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        color: 'var(--accent-text)',
                      }}
                    >
                      +LRC
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0 text-[11px]">
                  <span
                    className="font-tabular"
                    style={{
                      color:
                        task.status === 'error'
                          ? 'var(--brand-coral)'
                          : task.status === 'done'
                            ? 'var(--success)'
                            : 'var(--text-muted)',
                    }}
                  >
                    {statusLabel}
                  </span>

                  {isActive && (
                    <button
                      type="button"
                      onClick={() => onCancelTask(task.id)}
                      title={t('music.downloadCancel')}
                      aria-label={t('music.downloadCancel')}
                      className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {(task.status === 'error' || task.status === 'cancelled') && (
                    <button
                      type="button"
                      onClick={() => onRetryTask(task.id)}
                      title={t('music.downloadRetry')}
                      aria-label={t('music.downloadRetry')}
                      className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => onRemoveTask(task.id)}
                      title={t('music.downloadRemove')}
                      aria-label={t('music.downloadRemove')}
                      className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {isActive && (
                <div
                  className="h-1.5 w-full rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-elevated)' }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      width: `${Math.max(5, Math.min(100, task.progress))}%`,
                      backgroundColor: 'var(--accent)',
                    }}
                  />
                </div>
              )}

              {task.error && task.status === 'error' && (
                <p
                  className="text-[11px] break-words [overflow-wrap:anywhere]"
                  style={{ color: 'var(--brand-coral)' }}
                >
                  {task.error}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
