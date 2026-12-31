import type React from 'react';
import { useState } from 'react';
import { ClipboardPaste, FileText, Globe, Loader2, Play } from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { buildQuickTextBook, extractArticleFromHtml } from '../parsers/webArticleParser';
import { isTauriDesktop, nativeFetch } from '../utils/nativeFetch';
import { sanitizeRemoteHttpUrl } from '../utils/remoteUrlSafety';

export const QuickWebTextImportPanel: React.FC = () => {
  const { addBook, setActiveTab, showToast, resolvedLocale, t } = useEchoShelf();
  const isDesktop = isTauriDesktop();
  const numberLocale = resolvedLocale === 'zh' ? 'zh-CN' : 'en-US';

  const [articleUrl, setArticleUrl] = useState('');
  const [fetchingUrl, setFetchingUrl] = useState(false);

  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [rawText, setRawText] = useState('');
  const [isMarkdown, setIsMarkdown] = useState(true);
  const [lastFetchedUrl, setLastFetchedUrl] = useState<string | undefined>(undefined);

  const handleFetchArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (fetchingUrl) return;
    const url = sanitizeRemoteHttpUrl(articleUrl);
    if (!url) {
      showToast(t('webtext.pleaseEnterAValidHttp'), 'warning');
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
        t('webtext.extractedReady', {
          title: extracted.title,
          chars: extracted.textContent.length,
          charsFormatted: extracted.textContent.length.toLocaleString(numberLocale),
        }),
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(
        isDesktop
          ? t('webtext.fetchFailedYouCanCopy', { p0: msg })
          : t('webtext.blockedByWebsiteCorsIn'),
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
        showToast(t('webtext.clipboardIsEmpty'), 'info');
        return;
      }
      if (/^https?:\/\/\S+$/i.test(text.trim())) {
        setArticleUrl(text.trim());
        showToast(t('webtext.detectedUrlFromClipboardClick'), 'info');
      } else {
        setRawText(text);
        showToast(
          t('webtext.pastedChars', {
            chars: text.length,
            charsFormatted: text.length.toLocaleString(numberLocale),
          }),
          'success'
        );
      }
    } catch {
      showToast(t('webtext.browserBlockedClipboardAccessPress'), 'info');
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
      addBook(book, false);
      setTitle('');
      setAuthor('');
      setRawText('');
      setArticleUrl('');
      setLastFetchedUrl(undefined);
      setActiveTab('shelf');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('webtext.createFailed'), 'warning');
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
              <Globe className="w-4 h-4 text-[var(--accent-text)]" />
              <span>{t('webtext.webArticleUrlToAudiobook')}</span>
            </h3>
            <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
              {isDesktop ? t('webtext.urlDescDesktop') : t('webtext.urlDescWeb')}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handlePasteClipboard()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>{t('webtext.pasteFromClipboard')}</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="url"
            value={articleUrl}
            onChange={(e) => setArticleUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && articleUrl) {
                e.stopPropagation();
                setArticleUrl('');
              }
            }}
            placeholder="https://example.com/blog/great-essay..."
            aria-label={t('webtext.webArticleUrlToAudiobook')}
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
            <span>{fetchingUrl ? t('webtext.extracting') : t('webtext.extractArticle')}</span>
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
            <FileText className="w-4 h-4 text-[var(--accent-text)]" />
            <span>{t('webtext.pasteTextMarkdownToListen')}</span>
          </h3>
          <p className="text-xs mt-1" style={{ color: 'var(--text-secondary)' }}>
            {t('webtext.pasteNewslettersStudyNotesOr')}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('webtext.titleOptionalAutoInferredFrom')}
            aria-label={t('webtext.titleOptionalAutoInferredFrom')}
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
            placeholder={t('webtext.authorSourceOptional')}
            aria-label={t('webtext.authorSourceOptional')}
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
          placeholder={t('webtext.pasteYourArticleNewsletterOr')}
          aria-label={t('webtext.pasteTextMarkdownToListen')}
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
            <span>{t('webtext.cleanMarkdownSyntaxLinksFor')}</span>
          </label>

          <div className="flex items-center gap-3">
            <span className="text-xs font-tabular" style={{ color: 'var(--text-muted)' }}>
              {rawText.trim().length.toLocaleString(numberLocale)} {t('webtext.chars')}
            </span>
            <button
              type="submit"
              disabled={rawText.trim().length < 10}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-45 hover:opacity-95"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Play className="w-4 h-4 fill-current" />
              <span>{t('webtext.addListenNow')}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
