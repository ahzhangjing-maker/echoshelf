export interface ListeningReportPosterData {
  totalSeconds: number;
  streakDays: number;
  completedChapters: number;
  bookCount: number;
  notesCount: number;
  highlightsCount: number;
  last7Days: ReadonlyArray<{ label: string; minutes: number }>;
  topBookTitles: ReadonlyArray<string>;
  locale: 'zh' | 'en';
  generatedDateLabel?: string;
}

export function formatReportHoursLabel(totalSeconds: number, locale: 'zh' | 'en'): string {
  const safe = Math.max(0, totalSeconds);
  const hours = safe / 3600;
  if (hours >= 1) {
    return locale === 'en' ? `${hours.toFixed(1)} hrs` : `${hours.toFixed(1)} 小时`;
  }
  const mins = Math.max(0, Math.round(safe / 60));
  return locale === 'en' ? `${mins} min` : `${mins} 分钟`;
}

const REPORT_LABELS = {
  zh: {
    title: '我的听读足迹报告',
    subtitle: '让每一本书，都被听见。',
    totalListened: '累计听读时长',
    currentStreak: '连续打卡天数',
    daysUnit: '天',
    chaptersFinished: '累计完读章节',
    notesHighlights: '笔记与划线沉淀',
    last7Days: '近 7 天听读节奏（分钟）',
    libraryPrefix: '近期书架藏书（共 ',
    librarySuffix: ' 本）',
  },
  en: {
    title: 'My Listening Report',
    subtitle: 'Every book deserves a voice.',
    totalListened: 'Total Listened',
    currentStreak: 'Current Streak',
    daysUnit: 'days',
    chaptersFinished: 'Chapters Finished',
    notesHighlights: 'Notes & Highlights',
    last7Days: 'Last 7 Days Activity (min)',
    libraryPrefix: 'Library (',
    librarySuffix: ' books)',
  },
} as const;

/**
 * Render a 1080×1350 editorial Listening Report Poster PNG entirely on-device via HTML5 Canvas.
 */
export async function generateListeningReportPosterBlob(
  data: ListeningReportPosterData
): Promise<Blob> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const labels = REPORT_LABELS[data.locale];
  const dateLabel = data.generatedDateLabel ?? new Date().toISOString().slice(0, 10);

  // Warm editorial paper gradient background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#F7F3EB');
  bg.addColorStop(1, '#EFE6D5');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle decorative border
  ctx.strokeStyle = 'rgba(79, 70, 229, 0.16)';
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 42, W - 84, H - 84);

  // Brand header
  ctx.fillStyle = '#4F46E5';
  ctx.font = '700 28px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('ECHOSHELF · 回声', 92, 128);

  ctx.fillStyle = '#6B655B';
  ctx.font = '500 24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(dateLabel, W - 245, 128);

  // Title
  ctx.fillStyle = '#1B1917';
  ctx.font = '800 58px Georgia, "Songti SC", serif';
  ctx.fillText(labels.title, 92, 222);

  ctx.fillStyle = '#57534E';
  ctx.font = '400 26px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(labels.subtitle, 92, 270);

  // 4 Hero KPI cards (2x2)
  const cards = [
    {
      label: labels.totalListened,
      value: formatReportHoursLabel(data.totalSeconds, data.locale),
      accent: '#4F46E5',
    },
    {
      label: labels.currentStreak,
      value: `${data.streakDays} ${labels.daysUnit}`,
      accent: '#D97706',
    },
    {
      label: labels.chaptersFinished,
      value: `${data.completedChapters}`,
      accent: '#2F7D57',
    },
    {
      label: labels.notesHighlights,
      value: `${data.notesCount + data.highlightsCount}`,
      accent: '#B44426',
    },
  ];

  const cardW = 432;
  const cardH = 166;
  const gap = 32;
  cards.forEach((c, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 92 + col * (cardW + gap);
    const y = 326 + row * (cardH + gap);

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, cardH, 26);
    ctx.fill();

    ctx.fillStyle = '#78716C';
    ctx.font = '500 24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(c.label, x + 32, y + 54);

    ctx.fillStyle = c.accent;
    ctx.font = '800 50px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(c.value, x + 32, y + 124);
  });

  // 7-day activity bar chart panel
  const chartX = 92;
  const chartY = 720;
  const chartW = W - 184;
  const chartH = 290;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(chartX, chartY, chartW, chartH, 28);
  ctx.fill();

  ctx.fillStyle = '#1B1917';
  ctx.font = '700 26px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(labels.last7Days, chartX + 36, chartY + 52);

  const days = data.last7Days.slice(-7);
  const maxMin = Math.max(10, ...days.map((d) => d.minutes));
  const barAreaW = chartW - 72;
  const barSlot = barAreaW / Math.max(1, days.length);
  const barW = Math.min(64, barSlot * 0.56);
  const barBaseY = chartY + chartH - 54;
  const maxBarH = 148;

  days.forEach((d, i) => {
    const cx = chartX + 36 + i * barSlot + barSlot / 2;
    const h = Math.max(8, Math.round((d.minutes / maxMin) * maxBarH));
    ctx.fillStyle = d.minutes > 0 ? '#4F46E5' : 'rgba(79,70,229,0.14)';
    ctx.beginPath();
    ctx.roundRect(cx - barW / 2, barBaseY - h, barW, h, 12);
    ctx.fill();

    ctx.fillStyle = '#78716C';
    ctx.font = '500 20px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(d.label, cx, barBaseY + 32);
  });
  ctx.textAlign = 'left';

  // Recent / top books strip
  const booksY = 1054;
  ctx.fillStyle = '#1B1917';
  ctx.font = '700 26px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(
    `${labels.libraryPrefix}${data.bookCount}${labels.librarySuffix}`,
    92,
    booksY
  );

  const titles = data.topBookTitles.slice(0, 3);
  ctx.fillStyle = '#44403C';
  ctx.font = '500 24px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  titles.forEach((title, idx) => {
    const clipped = title.length > 32 ? `${title.slice(0, 31)}…` : title;
    ctx.fillText(`• 《${clipped}》`, 92, booksY + 46 + idx * 40);
  });

  // Footer
  ctx.fillStyle = '#78716C';
  ctx.font = '500 22px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(
    'Open-Source Local-First AI Audiobook Studio · github.com/ahzhangjing-maker/echoshelf',
    92,
    H - 76
  );

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode report poster PNG'));
    }, 'image/png');
  });
}
