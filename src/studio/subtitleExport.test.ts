import { describe, expect, it } from 'vitest';
import {
  buildSubtitleCues,
  exportChaptersToSrt,
  exportChaptersToVtt,
  formatSubtitleTimestamp,
} from './subtitleExport';

describe('subtitleExport (.srt & .vtt)', () => {
  it('formats SRT and WebVTT timestamps accurately', () => {
    expect(formatSubtitleTimestamp(0, ',')).toBe('00:00:00,000');
    expect(formatSubtitleTimestamp(65.25, ',')).toBe('00:01:05,250');
    expect(formatSubtitleTimestamp(3661.5, '.')).toBe('01:01:01.500');
  });

  it('builds cumulative cues across chapters and exports valid SRT & VTT', () => {
    const chapters = [
      { title: 'Ch 1', text: '第一句测试。第二句更长一点的测试内容。', durationSec: 10 },
      { title: 'Ch 2', text: '第三句在第二章开始。', durationSec: 5 },
    ];
    const cues = buildSubtitleCues(chapters);
    expect(cues).toHaveLength(3);
    expect(cues[0].startSec).toBe(0);
    expect(cues[2].startSec).toBeCloseTo(10, 1);
    expect(cues[2].endSec).toBeCloseTo(15, 1);

    const srt = exportChaptersToSrt(chapters);
    expect(srt.cueCount).toBe(3);
    expect(srt.content).toContain('00:00:00,000 --> ');
    expect(srt.content).toContain('第三句在第二章开始。');

    const vtt = exportChaptersToVtt(chapters);
    expect(vtt.cueCount).toBe(3);
    expect(vtt.content.startsWith('WEBVTT\n\n')).toBe(true);
    expect(vtt.content).toContain('00:00:10.000 --> 00:00:15.000');
  });
});
