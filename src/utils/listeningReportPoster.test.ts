import { describe, expect, it } from 'vitest';
import { formatReportHoursLabel } from './listeningReportPoster';

describe('listeningReportPoster helpers', () => {
  it('formats listening duration cleanly in both Chinese and English', () => {
    expect(formatReportHoursLabel(0, 'zh')).toBe('0 分钟');
    expect(formatReportHoursLabel(1800, 'zh')).toBe('30 分钟');
    expect(formatReportHoursLabel(5400, 'zh')).toBe('1.5 小时');
    expect(formatReportHoursLabel(900, 'en')).toBe('15 min');
    expect(formatReportHoursLabel(7200, 'en')).toBe('2.0 hrs');
  });
});
