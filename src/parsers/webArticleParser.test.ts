import { describe, expect, it } from 'vitest';
import {
  decodeHtmlEntities,
  extractArticleFromHtml,
  MAX_HTML_INPUT_CHARS,
} from './webArticleParser';

describe('webArticleParser HTML/entity safety', () => {
  it('decodes entities in a single pass without double-decoding &amp;lt;', () => {
    expect(decodeHtmlEntities('&amp;lt; &mdash; &hellip; &ldquo;好&rdquo; &#55296; &#x1F600;')).toBe(
      '&lt; — … “好”  😀'
    );
    expect(decodeHtmlEntities('&unknown; &copy; &#0;')).toBe('&unknown; © ');
  });

  it('filters lone surrogates and strips noise blocks from articles', () => {
    const html = `<html><head><title>测试文章</title><script>alert(1)</script></head><body>
      <nav>导航噪声内容不应进入正文</nav>
      <p>&amp;lt; 标签字面量与 &mdash; 排版破折号以及 &#55296; 孤立代理项，正文需要足够长度超过二十个字符以便提取。</p>
      <p>第二段正文继续补充足够内容，确保文章提取器认定这是有效正文而非动态渲染空壳。</p>
    </body></html>`;
    const article = extractArticleFromHtml(html, 'https://example.com/post/1');
    expect(article.title).toBe('测试文章');
    expect(article.sourceUrl).toBe('https://example.com/post/1');
    expect(article.textContent).toContain('&lt;');
    expect(article.textContent).not.toContain('< 标签');
    expect(article.textContent).toContain('—');
    expect(article.textContent).not.toContain('\ud800');
    expect(article.textContent).not.toContain('导航噪声');
  });

  it('rejects HTML beyond the 5MB safety cap', () => {
    const huge = '<p>' + 'a'.repeat(MAX_HTML_INPUT_CHARS) + '</p>';
    expect(() => extractArticleFromHtml(huge, 'https://example.com')).toThrow(/5MB/);
  });

  it('rejects non-http source URLs', () => {
    const article = extractArticleFromHtml(
      '<p>这是一段足够长的正文内容，用来验证网页文章提取器对非法来源地址的处理逻辑与安全边界。</p>',
      'javascript:alert(1)'
    );
    expect(article.sourceUrl).toBe('');
  });
});
