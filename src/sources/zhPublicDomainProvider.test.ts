import { describe, expect, it } from 'vitest';
import { ZhPublicDomainProvider } from './zhPublicDomainProvider';

describe('ZhPublicDomainProvider', () => {
  const provider = new ZhPublicDomainProvider();

  it('returns expanded curated public-domain Chinese classics with clear CC0 license from getFeatured', async () => {
    const items = await provider.getFeatured();
    expect(items.length).toBeGreaterThanOrEqual(11);
    expect(
      items.every(
        (i) =>
          i.providerId === 'zh-public-domain' &&
          i.language === 'zh-CN' &&
          i.license === 'Public Domain (CC0)'
      )
    ).toBe(true);

    const titles = items.map((i) => i.title).join(' ');
    expect(titles).toContain('道德经');
    expect(titles).toContain('论语');
    expect(titles).toContain('孙子兵法');
    expect(titles).toContain('聊斋志异');
    expect(titles).toContain('红楼梦');
  });

  it('filters catalog entries across title, author, dynasty, description, and tags', async () => {
    expect((await provider.search('   ')).length).toBe((await provider.getFeatured()).length);
    const sushi = await provider.search('苏轼');
    expect(sushi.length).toBeGreaterThanOrEqual(1);
    expect(sushi[0].title).toContain('赤壁');

    const sleep = await provider.search('助眠');
    expect(sleep.some((i) => i.id === 'zh-pd-tangshi')).toBe(true);

    const daodejing = await provider.search('道德经');
    expect(daodejing.some((i) => i.id === 'zh-pd-daodejing')).toBe(true);

    const liaozhai = await provider.search('蒲松龄');
    expect(liaozhai.some((i) => i.id === 'zh-pd-liaozhai')).toBe(true);

    const honglou = await provider.search('葬花吟');
    expect(honglou.some((i) => i.id === 'zh-pd-hongloumeng')).toBe(true);
  });

  it('resolves every catalog item into a readable TTS public-domain book and throws for unknown ids', async () => {
    const items = await provider.getFeatured();
    for (const item of items) {
      const book = await provider.resolveBook(item);
      expect(book.sourceKind).toBe('builtin-demo');
      expect(book.copyrightStatus).toBe('public-domain');
      expect(book.chapters.length).toBeGreaterThanOrEqual(1);
      expect(book.chapters.every((c) => Boolean(c.textContent?.trim()))).toBe(true);
      expect(book.progress.mode).toBe('tts');
      expect(book.totalDurationSec).toBeGreaterThan(0);
    }

    await expect(
      provider.resolveBook({ ...items[0], id: 'non-existent-id' })
    ).rejects.toThrow('未找到该公版古籍条目');
  });
});
