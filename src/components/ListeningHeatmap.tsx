import type React from 'react';
import { useMemo, useState } from 'react';
import { CalendarDays, Flame, Trophy } from 'lucide-react';
import type { DailyListeningStat } from '../types/book';
import {
  buildListeningHeatmap,
  type HeatmapCell,
} from '../context/playbackStatsHelpers';

interface ListeningHeatmapProps {
  dailyStats: DailyListeningStat[];
  locale: 'zh' | 'en';
}

const LEVEL_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'var(--bg-subtle)',
  1: 'color-mix(in srgb, var(--accent) 24%, var(--bg-subtle))',
  2: 'color-mix(in srgb, var(--accent) 48%, var(--bg-subtle))',
  3: 'color-mix(in srgb, var(--accent) 76%, var(--bg-subtle))',
  4: 'var(--accent)',
};

export const ListeningHeatmap: React.FC<ListeningHeatmapProps> = ({ dailyStats, locale }) => {
  const isEn = locale === 'en';
  const [hovered, setHovered] = useState<HeatmapCell | null>(null);

  const data = useMemo(() => buildListeningHeatmap(dailyStats, 52), [dailyStats]);

  const cellSize = 11;
  const gap = 3;
  const step = cellSize + gap;
  const leftPad = 26;
  const topPad = 20;
  const svgWidth = leftPad + data.weeks.length * step + 6;
  const svgHeight = topPad + 7 * step + 6;

  const weekdayLabels = isEn
    ? [
        { row: 1, label: 'Mon' },
        { row: 3, label: 'Wed' },
        { row: 5, label: 'Fri' },
      ]
    : [
        { row: 1, label: '一' },
        { row: 3, label: '三' },
        { row: 5, label: '五' },
      ];

  return (
    <section
      className="rounded-3xl border p-5 sm:p-6 space-y-4"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold text-base flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-[var(--accent)]" />
            <span>{isEn ? '52-Week Listening Heatmap' : '年度 52 周听书热力图'}</span>
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {isEn
              ? `${data.activeDays} active days · ${data.totalMinutes} min listened across the past year`
              : `过去一年共收听 ${data.activeDays} 天 · 累计 ${data.totalMinutes} 分钟`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
          >
            <Flame className="w-3 h-3 text-[var(--accent)]" />
            <span>
              {isEn
                ? `Best streak: ${data.longestStreak}d`
                : `最长连续 ${data.longestStreak} 天`}
            </span>
          </span>
          {data.peakDay && (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <Trophy className="w-3 h-3" />
              <span>
                {isEn
                  ? `Peak: ${data.peakDay.minutes}m (${data.peakDay.date})`
                  : `单日最高 ${data.peakDay.minutes} 分钟`}
              </span>
            </span>
          )}
        </div>
      </div>

      {/* Interactive SVG Calendar Grid */}
      <div className="w-full overflow-x-auto pb-1">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full min-w-[680px] h-auto"
          role="img"
          aria-label={isEn ? '52-week listening activity heatmap' : '过去 52 周听书热力图'}
        >
          {/* Month markers */}
          {data.monthMarkers.map((m) => (
            <text
              key={`${m.weekIndex}-${m.labelEn}`}
              x={leftPad + m.weekIndex * step}
              y={12}
              fontSize="10"
              fill="var(--text-muted)"
            >
              {isEn ? m.labelEn : m.labelZh}
            </text>
          ))}

          {/* Weekday markers */}
          {weekdayLabels.map((w) => (
            <text
              key={w.row}
              x={0}
              y={topPad + w.row * step + 9}
              fontSize="9.5"
              fill="var(--text-muted)"
            >
              {w.label}
            </text>
          ))}

          {/* 52 × 7 cells */}
          {data.weeks.map((col, wIdx) =>
            col.map((cell, dow) => {
              if (cell.isFuture) return null;
              const x = leftPad + wIdx * step;
              const y = topPad + dow * step;
              const isSelected = hovered?.date === cell.date;
              return (
                <rect
                  key={cell.date}
                  x={x}
                  y={y}
                  width={cellSize}
                  height={cellSize}
                  rx={2.5}
                  fill={LEVEL_COLORS[cell.level]}
                  stroke={
                    isSelected
                      ? 'var(--text-primary)'
                      : cell.isToday
                        ? 'var(--accent)'
                        : 'transparent'
                  }
                  strokeWidth={isSelected || cell.isToday ? 1.2 : 0}
                  className="cursor-pointer transition-opacity"
                  onMouseEnter={() => setHovered(cell)}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => setHovered(cell)}
                >
                  <title>
                    {cell.date}:{' '}
                    {cell.seconds > 0
                      ? isEn
                        ? `${cell.minutes} min`
                        : `${cell.minutes} 分钟`
                      : isEn
                        ? 'No listening'
                        : '无收听记录'}
                  </title>
                </rect>
              );
            })
          )}
        </svg>
      </div>

      {/* Footer: Hovered Day Details + Intensity Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1">
        <div className="min-h-[18px]" style={{ color: 'var(--text-secondary)' }}>
          {hovered ? (
            <span className="font-medium font-tabular">
              {hovered.date} ·{' '}
              {hovered.seconds > 0
                ? isEn
                  ? `${hovered.minutes} min (${hovered.chaptersCompleted} ch completed)`
                  : `收听 ${hovered.minutes} 分钟（完听 ${hovered.chaptersCompleted} 章）`
                : isEn
                  ? 'Rest day (0 min)'
                  : '休息日（未收听）'}
            </span>
          ) : (
            <span style={{ color: 'var(--text-muted)' }}>
              {isEn
                ? 'Hover or tap any square to inspect daily listening duration'
                : '悬停或点击任意色块可查看当日详细听书时长'}
            </span>
          )}
        </div>

        <div className="inline-flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
          <span>{isEn ? 'Less' : '少'}</span>
          {([0, 1, 2, 3, 4] as const).map((lv) => (
            <span
              key={lv}
              className="w-3 h-3 rounded-[3px] inline-block"
              style={{ backgroundColor: LEVEL_COLORS[lv] }}
            />
          ))}
          <span>{isEn ? 'More' : '多'}</span>
        </div>
      </div>
    </section>
  );
};
