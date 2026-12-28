import type React from 'react';
import { useState } from 'react';
import { ClipboardPaste, FileText, Globe, Loader2, Play } from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { buildQuickTextBook, extractArticleFromHtml } from '../parsers/webArticleParser';
import { isTauriDesktop, nativeFetch } from '../utils/nativeFetch';
import { sanitizeRemoteHttpUrl } from '../utils/remoteUrlSafety';

export const QuickWebTextImportPanel: React.FC = () => {
  const { addBook, showToast, resolvedLocale } = useEchoShelf();
  const isEn = resolvedLocale === 'en';
  const isDesktop = isTauriDesktop();

  const [articleUrl, setArticleUrl] = useState('');
  const [fetchingUrl, setFetchingUrl] = useState(false);

  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [rawText, setRawText] = useState('');
  const [isMarkdown, setIsMarkdown] = useState(true);
  const [lastFetchedUrl, setLastFetchedUrl] = useState<string | undefined>(undefined);

  const handleFetchArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = sanitizeRemoteHttpUrl(articleUrl);
    if (!url) {
      showToast(isEn ? 'Please enter a valid http(s):// URL' : '请输入以 http:// 或 https:// 开头的网页链接', 'warning');
      return;
    }
    setFetchingUrl(true);
    try {
      const resp = await nativeFetch(url, {
        headers: {
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
        },
      });
      if (!resp.ok) {
        throw new Error(`HTTP ${resp.status}`);
      }
      const html = await resp.text();
      const extracted = extractArticleFromHtml(html, url);
      setTitle(extracted.title);
      setAuthor(extracted.author);
      setRawText(extracted.textContent);
      setLastFetchedUrl(url);
      setIsMarkdown(false);
      showToast(
        isEn
          ? `Extracted "${extracted.title}" (${extracted.textContent.length} chars) — ready to listen!`
          : `已提取《${extracted.title}》（${extracted.textContent.length.toLocaleString()} 字），可检查后一键听书`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(
        isDesktop
          ? isEn
            ? `Fetch failed: ${msg}. You can copy & paste the article below instead.`
            : `网页抓取失败：${msg}。你也可以直接复制正文粘贴到下方速听。`
          : isEn
            ? 'Blocked by website CORS in browser. Use EchoShelf Desktop for CORS-free URL fetch, or paste text below.'
            : '网页受浏览器 CORS 跨域限制，推荐使用 EchoShelf 桌面版无跨域直抓，或直接复制正文粘贴到下方速听。',
        'warning'
      );
    } finally {
      setFetchingUrl(false);
    }
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        showToast(isEn ? 'Clipboard is empty' : '剪贴板为空', 'info');
        return;
      }
      if (/^https?:\/\/\S+$/i.test(text.trim())) {
        setArticleUrl(text.trim());
        showToast(isEn ? 'Detected URL from clipboard — click Extract!' : '检测到剪贴板网页链接，已填入上方地址栏', 'info');
      } else {
        setRawText(text);
        showToast(isEn ? `Pasted ${text.length} chars from clipboard` : `已从剪贴板粘贴 ${text.length.toLocaleString()} 字`, 'success');
      }
    } catch {
      showToast(isEn ? 'Browser blocked clipboard access; press Ctrl/Cmd+V directly' : '请直接在下方文本框按 Ctrl/Cmd+V 粘贴', 'info');
    }
  };

  const handleCreateBook = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const book = buildQuickTextBook({
        title,
        author,
        text: rawText,
        sourceUrl: lastFetchedUrl,
        isMarkdown,
      });
      addBook(book, true);
      setTitle('');
      setAuthor('');
      setRawText('');
      setArticleUrl('');
      setLastFetchedUrl(undefined);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '创建速听文稿失败', 'warning');
    }
  };

  return (
    <div className="space-y-5">
      {/* URL Fetcher */}
      <form
        onSubmit={(e) => void handleFetchArticle(e)}
        className="rounded-3xl border p-5 sm:p-6 space-y-3"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-serif-editorial text-lg font-bold flex items-center gap-2">
              <Globe className="w-4 h-4 text-[var(--accent)]" />
              <span>{isEn ? 'Web Article URL to Audiobook' : '网页文章链接一键转有声书'}</span>
            </h3>
            <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
              {isEn
                ? isDesktop
                  ? 'Desktop CORS-free fetcher extracts clean article text from blogs, Substack, Wikipedia, or news.'
                  : 'Extract readable article text from CORS-enabled sites (or use EchoShelf Desktop for any website).'
                : isDesktop
                  ? '桌面端内置无 CORS 原生抓取：粘贴博客、技术长文、Substack 或百科链接，自动过滤导航与广告提取纯净正文。'
                  : '支持提取允许跨域的网页正文；如需抓取任意网站建议下载桌面版，或直接复制正文粘贴到下方。'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handlePasteClipboard()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>{isEn ? 'Paste from Clipboard' : '读取剪贴板'}</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="url"
            value={articleUrl}
            onChange={(e) => setArticleUrl(e.target.value)}
            placeholder="https://example.com/blog/great-essay..."
            className="flex-1 px-3.5 py-2.5 rounded-xl border text-sm outline-none"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
          <button
            type="submit"
            disabled={fetchingUrl}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {fetchingUrl ? <Loader2 className="w-4 h-4 animate-spin" /> : <Globe className="w-4 h-4" />}
            <span>{fetchingUrl ? (isEn ? 'Extracting...' : '提取正文中...') : isEn ? 'Extract Article' : '抓取纯净正文'}</span>
          </button>
        </div>
      </form>

      {/* Paste Text / Markdown Editor */}
      <form
        onSubmit={handleCreateBook}
        className="rounded-3xl border p-5 sm:p-6 space-y-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div>
          <h3 className="font-serif-editorial text-lg font-bold flex items-center gap-2">
            <FileText className="w-4 h-4 text-[var(--accent)]" />
            <span>{isEn ? 'Paste Text / Markdown to Listen Immediately' : '粘贴文章 / Markdown 笔记立即开听'}</span>
          </h3>
          <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
            {isEn
              ? 'Paste newsletters, study notes, or essays; long articles (>4,500 chars) are automatically split into chapters.'
              : '支持任意长文、微信公众号复制内容、论文笔记或 Markdown（超 4,500 字自动智能分章）。'}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={isEn ? 'Title (optional — auto-inferred from first line)' : '文章标题（留空则自动取首行）'}
            className="px-3.5 py-2 rounded-xl border text-sm outline-none"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
          <input
            type="text"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
            placeholder={isEn ? 'Author / Source (optional)' : '作者或来源网站（可选）'}
            className="px-3.5 py-2 rounded-xl border text-sm outline-none"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <textarea
          rows={8}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder={
            isEn
              ? 'Paste your article, newsletter, or Markdown notes here...'
              : '在此粘贴你想听的文章正文、研究笔记或 Markdown 内容...'
          }
          className="w-full p-3.5 rounded-2xl border text-sm leading-relaxed outline-none resize-y"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
            <input
              type="checkbox"
              checked={isMarkdown}
              onChange={(e) => setIsMarkdown(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>{isEn ? 'Clean Markdown syntax (#, **, links) for natural speech' : '自动清洗 Markdown 符号（#、**、链接）以获得自然朗读'}</span>
          </label>

          <div className="flex items-center gap-3">
            <span className="text-xs font-tabular" style={{ color: 'var(--text-muted)' }}>
              {rawText.trim().length.toLocaleString()} {isEn ? 'chars' : '字'}
            </span>
            <button
              type="submit"
              disabled={rawText.trim().length < 10}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-45 hover:opacity-95"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{isEn ? 'Add & Listen Now' : '加入书架并立即听书'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
