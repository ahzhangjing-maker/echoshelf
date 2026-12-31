import React from 'react';
import { useEchoShelf } from '../../context/EchoShelfContext';

export interface MetricCard {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
}

export interface DailyBar {
  date: string;
  label: string;
  seconds: number;
  minutes: number;
}

interface StatsOverviewProps {
  metricCards: MetricCard[];
  last7Days: DailyBar[];
  maxMinutes: number;
  totalChapters: number;
}

/** KPI cards + 7-day listening bar chart (pure adaptive SVG). */
export const StatsOverview: React.FC<StatsOverviewProps> = React.memo(
  ({ metricCards, last7Days, maxMinutes, totalChapters }) => {
    const { t } = useEchoShelf();

    return (
      <>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {metricCards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="rounded-2xl border p-4 space-y-2.5 transition-colors hover:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                    {card.label}
                  </span>
                  <span
                    className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                </div>
                <div className="text-lg sm:text-xl font-bold tracking-tight tabular-nums">
                  {card.value}
                </div>
              </div>
            );
          })}
        </div>

        {/* 7-Day Listening Bar Chart (Pure Adaptive SVG) */}
        <section
          className="rounded-3xl border p-3.5 sm:p-6 space-y-4 min-w-0 max-w-full overflow-hidden"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-semibold text-base">{t('stats.trendTitle')}</h3>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {t('stats.trendSubtitle')}
              </p>
            </div>
            <span
              className="text-xs px-2.5 py-1 rounded-full tabular-nums"
              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
            >
              {t('stats.completedChapters', { count: totalChapters })}
            </span>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox="0 0 560 190"
              className="w-full min-w-[360px] h-48"
              role="img"
              aria-label={t('stats.trendChartAria')}
            >
              <defs>
                <linearGradient id="echoStatsTodayBar" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--brand-coral, #FF622E)" />
                  <stop offset="100%" stopColor="var(--accent)" />
                </linearGradient>
              </defs>
              {/* Horizontal grid lines */}
              {[0, 0.5, 1].map((ratio) => {
                const y = 148 - ratio * 116;
                return (
                  <g key={ratio}>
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
                            ? 'url(#echoStatsTodayBar)'
                            : 'color-mix(in srgb, var(--accent) 62%, var(--bg-subtle))'
                          : 'var(--bg-subtle)'
                      }
                    >
                      <title>{`${day.date}: ${day.minutes} min`}</title>
                    </rect>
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
                      {isToday ? t('stats.todayShort') : day.label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>
      </>
    );
  }
);
