import { describe, expect, it } from 'vitest';
import { ZhPublicDomainProvider } from './zhPublicDomainProvider';

describe('ZhPublicDomainProvider', () => {
  const provider = new ZhPublicDomainProvider();

  it('returns curated public-domain Chinese classics from getFeatured', async () => {
    const items = await provider.getFeatured();
    expect(items.length).toBeGreaterThanOrEqual(6);
    expect(items.every((i) => i.providerId === 'zh-public-domain' && i.language === 'zh-CN')).toBe(
      true
    );
  });

  it('filters catalog entries across title, author, description, and tags', async () => {
    expect((await provider.search('   ')).length).toBe((await provider.getFeatured()).length);
    const sushi = await provider.search('苏轼');
    expect(sushi.length).toBeGreaterThanOrEqual(1);
    expect(sushi[0].title).toContain('赤壁');

    const sleep = await provider.search('助眠');
    expect(sleep.some((i) => i.id === 'zh-pd-tangshi')).toBe(true);
  });

  it('resolves catalog items into readable TTS books and throws for unknown ids', async () => {
    const [first] = await provider.getFeatured();
    const book = await provider.resolveBook(first);
    expect(book.sourceKind).toBe('builtin-demo');
    expect(book.copyrightStatus).toBe('public-domain');
    expect(book.chapters.length).toBeGreaterThanOrEqual(1);
    expect(book.chapters.every((c) => Boolean(c.textContent))).toBe(true);
    expect(book.progress.mode).toBe('tts');
    expect(book.totalDurationSec).toBeGreaterThan(0);

    await expect(
      provider.resolveBook({ ...first, id: 'non-existent-id' })
    ).rejects.toThrow('未找到该公版古籍条目');
  });
});
