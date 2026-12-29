import type { ResolvedLocale } from '../i18n';
import React, { useMemo, useState } from 'react';
import { translate } from '../i18n/index';
import { CalendarDays, Flame, Trophy } from 'lucide-react';
import type { DailyListeningStat } from '../types/book';
import {
  buildListeningHeatmap,
  type HeatmapCell,
} from '../context/playbackStatsHelpers';

interface ListeningHeatmapProps {
  dailyStats: DailyListeningStat[];
  locale: ResolvedLocale;
}

const LEVEL_COLORS: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'var(--bg-subtle)',
  1: 'color-mix(in srgb, var(--accent) 24%, var(--bg-subtle))',
  2: 'color-mix(in srgb, var(--accent) 48%, var(--bg-subtle))',
  3: 'color-mix(in srgb, var(--accent) 76%, var(--bg-subtle))',
  4: 'var(--accent)',
};

/**
 * Compare heatmap inputs at whole-minute granularity (+ active-day flip / chapter count)
 * so 5-second listening ticks during playback only reconcile the 365-cell SVG once per minute
 * instead of 12 times per minute.
 */
function areHeatmapPropsEqual(
  prev: ListeningHeatmapProps,
  next: ListeningHeatmapProps
): boolean {
  if (prev.locale !== next.locale) return false;
  const a = prev.dailyStats;
  const b = next.dailyStats;
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (x === y) continue;
    if (
      x.date !== y.date ||
      x.chaptersCompleted !== y.chaptersCompleted ||
      (x.seconds > 0) !== (y.seconds > 0) ||
      Math.floor(x.seconds / 60) !== Math.floor(y.seconds / 60)
    ) {
      return false;
    }
  }
  return true;
}

export const ListeningHeatmap: React.FC<ListeningHeatmapProps> = React.memo(
  ({ dailyStats, locale }) => {
  const isEn = locale === 'en';
  const [hovered, setHovered] = useState<{ cell: HeatmapCell; x: number; y: number } | null>(null);

  const data = useMemo(() => buildListeningHeatmap(dailyStats, 52), [dailyStats]);

  const cellSize = 11;
  const gap = 3;
  const step = cellSize + gap;
  const leftPad = 26;
  const topPad = 20;
  const svgWidth = leftPad + data.weeks.length * step + 6;
  const svgHeight = topPad + 7 * step + 6;

  const cellElements = useMemo(
    () =>
      data.weeks.map((col, wIdx) =>
        col.map((cell, dow) => {
          if (cell.isFuture) return null;
          const x = leftPad + wIdx * step;
          const y = topPad + dow * step;
          return (
            <rect
              key={cell.date}
              x={x}
              y={y}
              width={cellSize}
              height={cellSize}
              rx={2.5}
              fill={LEVEL_COLORS[cell.level]}
              stroke={cell.isToday ? 'var(--accent)' : 'transparent'}
              strokeWidth={cell.isToday ? 1.2 : 0}
              className="cursor-pointer transition-opacity"
              onMouseEnter={() => setHovered({ cell, x, y })}
              onMouseLeave={() => setHovered(null)}
              onClick={() => setHovered({ cell, x, y })}
            >
              <title>
                {cell.date}:{' '}
                {cell.seconds > 0
                  ? translate(locale, 'heat.min', { p0: cell.minutes })
                  : translate(locale, 'heat.noListening')}
              </title>
            </rect>
          );
        })
      ),
    [data.weeks, locale, leftPad, topPad, step]
  );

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
            <CalendarDays className="w-4 h-4 text-[var(--accent-text)]" />
            <span>{translate(locale, 'heat.52WeekListeningHeatmap')}</span>
          </h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {translate(locale, 'heat.activeDaysMinListenedAcross', { p0: data.activeDays, p1: data.totalMinutes })}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
          >
            <Flame className="w-3 h-3 text-[var(--accent-text)]" />
            <span>
              {translate(locale, 'heat.bestStreakD', { p0: data.longestStreak })}
            </span>
          </span>
          {data.peakDay && (
            <span
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <Trophy className="w-3 h-3" />
              <span>
                {translate(locale, 'heat.peakDay', {
                  minutes: data.peakDay.minutes,
                  date: data.peakDay.date,
                })}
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
          aria-label={translate(locale, 'heat.52WeekListeningActivityHeatmap')}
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

          {/* 52 × 7 cells (memoized static grid) */}
          {cellElements}

          {/* Single-node hover highlight overlay so hovering does not reconcile 365 cells */}
          {hovered && (
            <rect
              x={hovered.x}
              y={hovered.y}
              width={cellSize}
              height={cellSize}
              rx={2.5}
              fill="none"
              stroke="var(--text-primary)"
              strokeWidth={1.2}
              pointerEvents="none"
            />
          )}
        </svg>
      </div>

      {/* Footer: Hovered Day Details + Intensity Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1">
        <div className="min-h-[18px]" style={{ color: 'var(--text-secondary)' }}>
          {hovered ? (
            <span className="font-medium font-tabular">
              {hovered.cell.date} ·{' '}
              {hovered.cell.seconds > 0
                ? translate(locale, 'heat.minChCompleted', { p0: hovered.cell.minutes, p1: hovered.cell.chaptersCompleted })
                : translate(locale, 'heat.restDay0Min')}
            </span>
          ) : (
            <span style={{ color: 'var(--text-muted)' }}>
              {translate(locale, 'heat.hoverOrTapAnySquare')}
            </span>
          )}
        </div>

        <div className="inline-flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
          <span>{translate(locale, 'heat.less')}</span>
          {([0, 1, 2, 3, 4] as const).map((lv) => (
            <span
              key={lv}
              className="w-3 h-3 rounded-[3px] inline-block"
              style={{ backgroundColor: LEVEL_COLORS[lv] }}
            />
          ))}
          <span>{translate(locale, 'heat.more')}</span>
        </div>
      </div>
    </section>
  );
}, areHeatmapPropsEqual);
