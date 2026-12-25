import React, { useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpenCheck,
  ClipboardPaste,
  Clock,
  Copy,
  DatabaseBackup,
  Download,
  Flame,
  History,
  Play,
  Upload,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { parseLibraryBackup } from '../storage/libraryStore';
import { copyTextToClipboard, exportTextFile } from '../utils/exportHelper';
import {
  formatDurationHuman,
  formatRelativeTime,
  getPastDateKeys,
  getTodayDateKey,
} from '../utils/format';

export const StatsView: React.FC = () => {
  const {
    dailyStats,
    history,
    books,
    notes,
    playBook,
    exportBackupPayload,
    restoreBackupPayload,
    showToast,
  } = useEchoShelf();

  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [restoreStrategy, setRestoreStrategy] = useState<'merge' | 'replace'>('merge');
  const [showPasteRestore, setShowPasteRestore] = useState(false);
  const [pastedBackupJson, setPastedBackupJson] = useState('');

  const handleExportBackup = async () => {
    const payload = exportBackupPayload();
    const json = JSON.stringify(payload, null, 2);
    const filename = `echoshelf-backup-${getTodayDateKey()}.json`;
    const result = await exportTextFile(filename, json, 'application/json;charset=utf-8');
    if (result === 'copied') {
      showToast(`已将备份 JSON 复制到剪贴板（${payload.books.length} 本书 · ${payload.notes.length} 条笔记）`);
    } else if (result === 'shared') {
      showToast(`已分享备份文件（${payload.books.length} 本书 · ${payload.notes.length} 条笔记）`);
    } else {
      showToast(`已导出完整备份（${payload.books.length} 本书 · ${payload.notes.length} 条笔记）`);
    }
  };

  const handleCopyBackup = async () => {
    const payload = exportBackupPayload();
    const ok = await copyTextToClipboard(JSON.stringify(payload, null, 2));
    showToast(
      ok
        ? `已复制完整 JSON 备份到剪贴板（${payload.books.length} 本书）`
        : '复制失败，请改用导出文件'
    );
  };

  const handleRestoreRawJson = (rawText: string) => {
    try {
      const payload = parseLibraryBackup(rawText);
      restoreBackupPayload(payload, restoreStrategy);
      setPastedBackupJson('');
      setShowPasteRestore(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '备份恢复失败');
    }
  };

  const handleRestoreFile = async (file: File) => {
    const text = await file.text();
    handleRestoreRawJson(text);
  };

  const summary = useMemo(() => {
    const totalSeconds = dailyStats.reduce((sum, d) => sum + d.seconds, 0);
    const totalChapters = dailyStats.reduce((sum, d) => sum + d.chaptersCompleted, 0);
    const todayKey = getTodayDateKey();
    const todaySeconds = dailyStats.find((d) => d.date === todayKey)?.seconds ?? 0;

    // Compute consecutive listening streak ending today (or yesterday)
    const activeDates = new Set(dailyStats.filter((d) => d.seconds > 0).map((d) => d.date));
    let streak = 0;
    const cursor = new Date();
    if (!activeDates.has(getTodayDateKey(cursor))) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (activeDates.has(getTodayDateKey(cursor))) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    }

    return {
      totalSeconds,
      todaySeconds,
      totalChapters,
      streak,
    };
  }, [dailyStats]);

  const last7Days = useMemo(() => {
    const keys = getPastDateKeys(7);
    const map = new Map(dailyStats.map((d) => [d.date, d.seconds]));
    return keys.map((key) => {
      const secs = map.get(key) ?? 0;
      const mins = Math.round((secs / 60) * 10) / 10;
      const parts = key.split('-');
      return {
        date: key,
        label: `${Number(parts[1])}/${Number(parts[2])}`,
        seconds: secs,
        minutes: mins,
      };
    });
  }, [dailyStats]);

  const maxMinutes = Math.max(10, ...last7Days.map((d) => d.minutes));

  const metricCards = [
    {
      label: '今日已收听',
      value: summary.todaySeconds >= 60
        ? formatDurationHuman(summary.todaySeconds)
        : `${summary.todaySeconds} 秒`,
      icon: Clock,
    },
    {
      label: '累计听书时长',
      value: summary.totalSeconds >= 60
        ? formatDurationHuman(summary.totalSeconds)
        : `${summary.totalSeconds} 秒`,
      icon: Award,
    },
    {
      label: '连续收听天数',
      value: `${summary.streak} 天`,
      icon: Flame,
    },
    {
      label: '书架藏书 / 笔记',
      value: `${books.length} 本 · ${notes.length} 条`,
      icon: BookOpenCheck,
    },
  ];

  return (
    <div className="space-y-6 pb-32 max-w-4xl">
      <div>
        <h2 className="font-serif-editorial text-2xl font-bold">收听统计与足迹</h2>
        <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
          所有收听记录均存储在本地浏览器中，尊重隐私，持续陪伴你的阅读节奏。
        </p>
      </div>

      {/* KPI Metric Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {metricCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border p-4 space-y-2"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {card.label}
                </span>
                <Icon className="w-4 h-4 text-[var(--accent)]" />
              </div>
              <div className="text-lg sm:text-xl font-bold tracking-tight">{card.value}</div>
            </div>
          );
        })}
      </div>

      {/* 7-Day Listening Bar Chart (Pure Adaptive SVG) */}
      <section
        className="rounded-3xl border p-5 sm:p-6 space-y-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-base">近 7 天收听趋势（分钟）</h3>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              开始播放音频或 TTS 朗读时每 5 秒自动记录真实收听时长
            </p>
          </div>
          <span
            className="text-xs px-2.5 py-1 rounded-full"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
          >
            已完成 {summary.totalChapters} 章
          </span>
        </div>

        <div className="w-full overflow-x-auto">
          <svg
            viewBox="0 0 560 190"
            className="w-full min-w-[360px] h-48"
            role="img"
            aria-label="近 7 天收听时长柱状图"
          >
            {/* Horizontal grid lines */}
            {[0, 0.5, 1].map((ratio, i) => {
              const y = 148 - ratio * 116;
              return (
                <g key={i}>
                  <line
                    x1="28"
                    y1={y}
                    x2="540"
                    y2={y}
                    stroke="var(--border-subtle)"
                    strokeDasharray={ratio === 0 ? undefined : '4 4'}
                  />
                </g>
              );
            })}

            {last7Days.map((day, idx) => {
              const barW = 42;
              const gap = 30;
              const x = 44 + idx * (barW + gap);
              const barH = Math.max(
                day.seconds > 0 ? 8 : 4,
                Math.round((day.minutes / maxMinutes) * 114)
              );
              const y = 148 - barH;
              const isToday = idx === last7Days.length - 1;

              return (
                <g key={day.date}>
                  <rect
                    x={x}
                    y={y}
                    width={barW}
                    height={barH}
                    rx={8}
                    fill={
                      day.seconds > 0
                        ? isToday
                          ? 'var(--accent)'
                          : 'color-mix(in srgb, var(--accent) 62%, var(--bg-subtle))'
                        : 'var(--bg-subtle)'
                    }
                  />
                  <text
                    x={x + barW / 2}
                    y={y - 7}
                    textAnchor="middle"
                    fontSize="11"
                    fill="var(--text-secondary)"
                  >
                    {day.seconds > 0
                      ? day.minutes >= 1
                        ? `${day.minutes}m`
                        : `${day.seconds}s`
                      : '0'}
                  </text>
                  <text
                    x={x + barW / 2}
                    y={170}
                    textAnchor="middle"
                    fontSize="11"
                    fontWeight={isToday ? '600' : '400'}
                    fill={isToday ? 'var(--accent)' : 'var(--text-muted)'}
                  >
                    {isToday ? '今日' : day.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      {/* Recent Listening History */}
      <section
        className="rounded-3xl border p-5 sm:p-6 space-y-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-2 font-semibold text-base">
          <History className="w-4 h-4 text-[var(--accent)]" />
          <span>最近收听记录</span>
        </div>

        {history.length === 0 ? (
          <p className="text-xs py-6 text-center" style={{ color: 'var(--text-muted)' }}>
            暂无收听记录，回到书架点击任意书籍即可开始记录你的听书足迹。
          </p>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
            {history.slice(0, 15).map((entry) => (
              <div
                key={entry.id}
                className="py-3 flex items-center justify-between gap-3"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="min-w-0">
                  <div className="font-medium text-sm truncate">《{entry.bookTitle}》</div>
                  <div className="text-xs truncate mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {entry.chapterTitle} · {entry.mode === 'audio' ? '原声' : 'TTS'} ·{' '}
                    {formatRelativeTime(entry.playedAt)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    playBook(entry.bookId, {
                      chapterIndex: entry.chapterIndex,
                      mode: entry.mode,
                      autoPlay: true,
                      expandPlayer: true,
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium shrink-0 cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>续听</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Local Data Backup & Restore */}
      <section
        className="rounded-3xl border p-5 sm:p-6 space-y-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="font-semibold text-base flex items-center gap-2">
              <DatabaseBackup className="w-4 h-4 text-[var(--accent)]" />
              <span>本地数据备份与恢复</span>
            </h3>
            <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              导出书架书目、播放进度、全部书签笔记、收听统计与偏好设置为标准 JSON 文件，换设备或清理浏览器缓存前一键迁移。（注：本地导入的大体积音频与全文文件保存在浏览器 IndexedDB，跨设备需重新导入原文件。）
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void handleExportBackup()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer hover:opacity-95"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Download className="w-4 h-4" />
            <span>导出 JSON 备份</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyBackup()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Copy className="w-4 h-4" />
            <span>复制 JSON</span>
          </button>

          <div
            className="inline-flex items-center rounded-xl border p-0.5 text-xs"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <button
              type="button"
              onClick={() => setRestoreStrategy('merge')}
              className="px-2.5 py-1.5 rounded-lg cursor-pointer font-medium"
              style={
                restoreStrategy === 'merge'
                  ? { backgroundColor: 'var(--bg-surface)', color: 'var(--accent)', boxShadow: 'var(--shadow-card)' }
                  : { color: 'var(--text-muted)' }
              }
            >
              合并恢复
            </button>
            <button
              type="button"
              onClick={() => setRestoreStrategy('replace')}
              className="px-2.5 py-1.5 rounded-lg cursor-pointer font-medium"
              style={
                restoreStrategy === 'replace'
                  ? { backgroundColor: 'var(--bg-surface)', color: 'var(--accent)', boxShadow: 'var(--shadow-card)' }
                  : { color: 'var(--text-muted)' }
              }
            >
              覆盖恢复
            </button>
          </div>

          <input
            ref={backupInputRef}
            type="file"
            accept=".json,application/json,*/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleRestoreFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => backupInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Upload className="w-4 h-4" />
            <span>从文件恢复</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPasteRestore((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{
              borderColor: showPasteRestore ? 'var(--accent)' : 'var(--border-subtle)',
              color: showPasteRestore ? 'var(--accent)' : 'var(--text-primary)',
            }}
          >
            <ClipboardPaste className="w-4 h-4" />
            <span>粘贴 JSON 恢复</span>
          </button>
        </div>

        {showPasteRestore && (
          <div className="space-y-2.5 pt-2">
            <textarea
              rows={5}
              value={pastedBackupJson}
              onChange={(e) => setPastedBackupJson(e.target.value)}
              placeholder='在此粘贴 EchoShelf 导出的 JSON 备份内容...'
              className="w-full px-3.5 py-2.5 rounded-xl border text-xs font-mono outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPasteRestore(false)}
                className="px-3.5 py-1.5 rounded-xl text-xs cursor-pointer"
                style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
              >
                取消
              </button>
              <button
                type="button"
                disabled={!pastedBackupJson.trim()}
                onClick={() => handleRestoreRawJson(pastedBackupJson)}
                className="px-4 py-1.5 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                确认{restoreStrategy === 'merge' ? '合并' : '覆盖'}恢复
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
