import type React from 'react';
import { translate } from '../i18n/index';
import { useRef, useState } from 'react';
import {
  Download,
  FolderHeart,
  ImagePlus,
  ListOrdered,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useModalEscape } from '../hooks/useModalEscape';
import type { Book, CopyrightStatus } from '../types/book';
import { useEchoShelf } from '../context/EchoShelfContext';
import { BookCover } from './BookCover';
import { ChapterEditorModal } from './ChapterEditorModal';
import { compressImageBlobToDataUrl } from '../utils/imageHelper';
import { searchBookCovers, type CoverCandidate } from '../utils/coverSearch';
import { generateCoverWithAi } from '../ai/customAiApi';
import { chapterTextKey, getChapterTexts } from '../storage/mediaDb';
import { loadBookHighlights } from '../reader/readerPrefs';
import { buildSingleBookBundle } from '../storage/singleBookBundle';
import { sanitizeFilename } from '../studio/audiobookBuilder';
import { exportTextFile } from '../utils/exportHelper';

interface EditBookModalProps {
  book: Book | null;
  onClose: () => void;
}

const COPYRIGHT_OPTIONS: { value: CopyrightStatus; label: string }[] = [
  { value: 'public-domain', label: '公版书目（Public Domain）' },
  { value: 'cc-licensed', label: '知识共享许可（CC）' },
  { value: 'personal-local', label: '个人本地自有文件' },
  { value: 'custom-source', label: '外部订阅 / 自定义书源' },
];

export const EditBookModal: React.FC<EditBookModalProps> = ({ book, onClose }) => {
  useModalEscape(Boolean(book), onClose);
  const {
    updateBookMeta,
    voicePresets,
    collections,
    createCollection,
    notes,
    resolvedLocale,
    settings,
    showToast,
  } = useEchoShelf();
  const [title, setTitle] = useState(book?.title ?? '');
  const [author, setAuthor] = useState(book?.author ?? '');
  const [narrator, setNarrator] = useState(book?.narrator ?? '');
  const [tagsText, setTagsText] = useState((book?.tags ?? []).join('，'));
  const [selectedCollections, setSelectedCollections] = useState<string[]>(
    book?.collections ?? []
  );
  const [quickColName, setQuickColName] = useState('');
  const [description, setDescription] = useState(book?.description ?? '');
  const [coverUrl, setCoverUrl] = useState(book?.coverUrl ?? '');
  const [copyrightStatus, setCopyrightStatus] = useState<CopyrightStatus>(
    book?.copyrightStatus ?? 'personal-local'
  );
  const [boundVoicePresetId, setBoundVoicePresetId] = useState(book?.boundVoicePresetId ?? '');
  const [skipIntroSec, setSkipIntroSec] = useState<number>(book?.skipIntroSec ?? 0);
  const [skipOutroSec, setSkipOutroSec] = useState<number>(book?.skipOutroSec ?? 0);

  const [isSearchingCovers, setIsSearchingCovers] = useState(false);
  const [isGeneratingAiCover, setIsGeneratingAiCover] = useState(false);
  const [coverCandidates, setCoverCandidates] = useState<CoverCandidate[]>([]);
  const [showChapterEditor, setShowChapterEditor] = useState(false);
  const [isExportingBundle, setIsExportingBundle] = useState(false);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  if (!book) return null;

  const handleExportSingleBundle = async () => {
    setIsExportingBundle(true);
    try {
      const storedKeys: string[] = [];
      for (const ch of book.chapters) {
        if (!ch.textContent && ch.hasStoredText) {
          storedKeys.push(chapterTextKey(book.id, ch.id));
        }
      }
      const storedMap =
        storedKeys.length > 0
          ? await getChapterTexts(storedKeys).catch(() => new Map<string, string>())
          : new Map<string, string>();
      const chapterTexts: Record<string, string> = {};
      for (const ch of book.chapters) {
        const text =
          ch.textContent ??
          (ch.hasStoredText ? (storedMap.get(chapterTextKey(book.id, ch.id)) ?? '') : '');
        if (text.trim()) {
          chapterTexts[ch.id] = text;
        }
      }
      const payload = buildSingleBookBundle({
        book,
        chapterTexts,
        notes,
        highlights: loadBookHighlights(book.id),
        pronunciationRules: settings.pronunciationRules ?? [],
      });
      const result = await exportTextFile(
        `${sanitizeFilename(book.title)}.echoshelf.json`,
        JSON.stringify(payload, null, 2),
        'application/json;charset=utf-8'
      );
      if (result !== 'cancelled') {
        showToast(
          translate(resolvedLocale, 'book.exportedSingleBundle', { title: book.title }),
          'success'
        );
      }
    } finally {
      setIsExportingBundle(false);
    }
  };

  const handleCoverUpload = async (file: File) => {
    try {
      const dataUrl = await compressImageBlobToDataUrl(file, 360, 0.82);
      setCoverUrl(dataUrl);
      showToast('封面已压缩载入，点击保存即可生效', 'success');
    } catch {
      showToast('封面图片解析失败，请换一张 JPG/PNG/WebP 图片', 'error');
    }
  };

  const handleAutoSearchCovers = async () => {
    if (!title.trim()) {
      showToast('请先输入书名再搜索封面', 'warning');
      return;
    }
    setIsSearchingCovers(true);
    try {
      const results = await searchBookCovers(title, author);
      setCoverCandidates(results);
      if (results.length === 0) {
        showToast('Open Library 未检索到匹配封面，可尝试英文书名或本地上传', 'info');
      } else {
        showToast(`找到 ${results.length} 个候选封面，点击即可选用`, 'success');
      }
    } catch {
      showToast('封面检索服务暂不可达，请检查网络或改用本地上传', 'error');
    } finally {
      setIsSearchingCovers(false);
    }
  };

  const handleAiGenerateCover = async () => {
    if (!title.trim()) {
      showToast('请先输入书名再生成封面', 'warning');
      return;
    }
    setIsGeneratingAiCover(true);
    try {
      const dataUrl = await generateCoverWithAi(settings.aiConfig, {
        title: title.trim(),
        author: author.trim(),
        description: description.trim(),
      });
      setCoverUrl(dataUrl);
      showToast('AI 封面已生成，点击保存即可生效', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'AI 生成封面失败，请检查设置中的自定义 API 配置',
        'error'
      );
    } finally {
      setIsGeneratingAiCover(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const tags = tagsText
      .split(/[,，、\s]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 8);

    updateBookMeta(book.id, {
      title: title.trim() || book.title,
      author: author.trim() || book.author,
      narrator: narrator.trim() || undefined,
      description: description.trim(),
      tags,
      collections: selectedCollections,
      coverUrl: coverUrl.trim() || undefined,
      copyrightStatus,
      boundVoicePresetId: boundVoicePresetId || undefined,
      skipIntroSec: Math.max(0, Math.round(skipIntroSec)) || undefined,
      skipOutroSec: Math.max(0, Math.round(skipOutroSec)) || undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="编辑书籍信息与封面"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="echo-modal-panel w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-serif-editorial text-lg font-bold">
            {translate(resolvedLocale, 'editBook.editBookDetailsCoverVoice')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cover Preview + Upload + Auto Fetch */}
        <div
          className="space-y-3 p-3.5 rounded-2xl"
          style={{ backgroundColor: 'var(--bg-app)' }}
        >
          <div className="flex flex-col sm:flex-row items-center gap-4">
            <div className="w-24 shrink-0">
              <BookCover
                title={title || book.title}
                author={author || book.author}
                coverUrl={coverUrl || undefined}
                palette={book.coverPalette}
              />
            </div>
            <div className="flex-1 w-full space-y-2">
              <label className="block text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                封面来源（支持自动检索、本地上传、外链或自动生成纸墨书封）
              </label>
              <input
                type="text"
                value={coverUrl.startsWith('data:') ? '（已选择本地压缩封面图）' : coverUrl}
                onChange={(e) => setCoverUrl(e.target.value)}
                placeholder="https://... 留空则自动生成默认纸墨排版书封"
                className="w-full px-3 py-2 rounded-xl border text-xs outline-none"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={coverInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleCoverUpload(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={isSearchingCovers}
                  onClick={() => void handleAutoSearchCovers()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-60"
                  style={{ backgroundColor: 'var(--accent)', color: '#fff' }}
                >
                  {isSearchingCovers ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>自动获取封面</span>
                </button>
                <button
                  type="button"
                  disabled={isGeneratingAiCover}
                  onClick={() => void handleAiGenerateCover()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-60 border"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--accent)',
                    color: 'var(--accent-text)',
                  }}
                >
                  {isGeneratingAiCover ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>{isGeneratingAiCover ? 'AI 生成中...' : 'AI 生成封面'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>上传本地图片</span>
                </button>
                {coverUrl && (
                  <button
                    type="button"
                    onClick={() => setCoverUrl('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer"
                    style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>默认生成封面</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {coverCandidates.length > 0 && (
            <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                来自 Open Library 公共书目（点击选用）：
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {coverCandidates.map((cand) => (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => {
                      setCoverUrl(cand.coverUrl);
                      showToast(`已选用《${cand.title}》的封面`, 'success');
                    }}
                    className="group rounded-lg overflow-hidden border p-1 text-left cursor-pointer hover:border-[var(--accent)] transition-colors"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor:
                        coverUrl === cand.coverUrl ? 'var(--accent)' : 'var(--border-subtle)',
                    }}
                  >
                    <img
                      src={cand.coverUrl}
                      alt={cand.title}
                      className="w-full aspect-[3/4] object-cover rounded"
                    />
                    <div className="text-[10px] truncate mt-1 font-medium">{cand.title}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              书名
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              作者
            </label>
            <input
              type="text"
              value={author}
              onChange={(e) => setAuthor(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              播讲者 / 朗读方式
            </label>
            <input
              type="text"
              value={narrator}
              onChange={(e) => setNarrator(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              标签（用逗号或空格分隔）
            </label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="经典，历史，睡前"
              className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              来源与版权状态标记
            </label>
            <select
              value={copyrightStatus}
              onChange={(e) => setCopyrightStatus(e.target.value as CopyrightStatus)}
              className="w-full px-3 py-2 rounded-xl border text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              {COPYRIGHT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              本书专属绑定音色预设
            </label>
            <select
              value={boundVoicePresetId}
              onChange={(e) => setBoundVoicePresetId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            >
              <option value="">跟随全局默认音色</option>
              {voicePresets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.rate}x)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Collections Assignment */}
        <div className="space-y-2">
          <label
            className="flex items-center gap-1.5 text-xs font-medium"
            style={{ color: 'var(--text-secondary)' }}
          >
            <FolderHeart className="w-3.5 h-3.5 text-[var(--accent-text)]" />
            <span>加入自定义书单分组（可多选）</span>
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            {collections.map((col) => {
              const active = selectedCollections.includes(col);
              return (
                <button
                  key={col}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setSelectedCollections((prev) =>
                      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
                    )
                  }
                  className="px-3 py-1 rounded-full text-xs font-medium border cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent)' : 'var(--bg-app)',
                    borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                    color: active ? '#fff' : 'var(--text-secondary)',
                  }}
                >
                  {active ? '✓ ' : '+ '}
                  {col}
                </button>
              );
            })}
            <div className="inline-flex items-center gap-1">
              <input
                type="text"
                value={quickColName}
                onChange={(e) => setQuickColName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    const clean = quickColName.trim();
                    if (clean) {
                      createCollection(clean);
                      setSelectedCollections((prev) =>
                        prev.includes(clean) ? prev : [...prev, clean]
                      );
                      setQuickColName('');
                    }
                  } else if (e.key === 'Escape' && quickColName) {
                    e.stopPropagation();
                    setQuickColName('');
                  }
                }}
                placeholder="新建书单..."
                aria-label="新建书单"
                className="px-2.5 py-1 rounded-full border text-xs outline-none w-28"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-primary)',
                }}
              />
              {quickColName.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    const clean = quickColName.trim();
                    createCollection(clean);
                    setSelectedCollections((prev) =>
                      prev.includes(clean) ? prev : [...prev, clean]
                    );
                    setQuickColName('');
                  }}
                  className="p-1 rounded-full cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                  title="添加并勾选新书单"
                  aria-label="添加并勾选新书单"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Per-Book Skip Intro / Outro */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              {translate(resolvedLocale, 'editBook.skipIntroSecondsPerChapter')}
            </label>
            <input
              type="number"
              min={0}
              max={600}
              value={skipIntroSec}
              onChange={(e) => setSkipIntroSec(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none font-tabular"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
              {translate(resolvedLocale, 'editBook.skipOutroSecondsBeforeEnd')}
            </label>
            <input
              type="number"
              min={0}
              max={600}
              value={skipOutroSec}
              onChange={(e) => setSkipOutroSec(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none font-tabular"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
            {translate(resolvedLocale, 'editBook.description')}
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            aria-label={translate(resolvedLocale, 'editBook.description')}
            className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none resize-none"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowChapterEditor(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--accent-text)',
              }}
            >
              <ListOrdered className="w-4 h-4" />
              <span>
                {translate(resolvedLocale, 'editBook.manageChapters', { p0: book.chapters.length })}
              </span>
            </button>
            <button
              type="button"
              disabled={isExportingBundle}
              onClick={() => void handleExportSingleBundle()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] disabled:opacity-50"
              style={{
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              {isExportingBundle ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{translate(resolvedLocale, 'book.exportSingleBundle')}</span>
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
            >
              {translate(resolvedLocale, 'chapEd.cancel')}
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-sm font-medium text-white cursor-pointer"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Save className="w-4 h-4" />
              <span>{translate(resolvedLocale, 'editBook.saveChanges')}</span>
            </button>
          </div>
        </div>
      </form>
      {showChapterEditor && (
        <ChapterEditorModal book={book} onClose={() => setShowChapterEditor(false)} />
      )}
    </div>
  );
};
