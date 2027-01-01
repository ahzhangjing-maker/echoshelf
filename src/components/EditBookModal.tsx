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
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { generateCoverWithAi } from '../ai/customAiApi';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useModalEscape } from '../hooks/useModalEscape';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { useSwipeDownDismiss } from '../hooks/useSwipeDownDismiss';
import type { I18nKey } from '../i18n/zh';
import { loadBookHighlights } from '../reader/readerPrefs';
import { buildSingleBookBundle } from '../storage/singleBookBundle';
import { loadBookChapterTexts, sanitizeFilename } from '../studio/audiobookBuilder';
import type { Book, CopyrightStatus } from '../types/book';
import { type CoverCandidate, searchBookCovers } from '../utils/coverSearch';
import { exportTextFile } from '../utils/exportHelper';
import { compressImageBlobToDataUrl } from '../utils/imageHelper';
import { BookCover } from './BookCover';
import { ChapterEditorModal } from './ChapterEditorModal';

interface EditBookModalProps {
  book: Book | null;
  onClose: () => void;
}

const COPYRIGHT_OPTIONS: { value: CopyrightStatus; labelKey: I18nKey }[] = [
  { value: 'public-domain', labelKey: 'editBook.copyrightPublicDomain' },
  { value: 'cc-licensed', labelKey: 'editBook.copyrightCc' },
  { value: 'personal-local', labelKey: 'editBook.copyrightPersonal' },
  { value: 'custom-source', labelKey: 'editBook.copyrightCustom' },
];

export const EditBookModal: React.FC<EditBookModalProps> = ({ book, onClose }) => {
  const {
    updateBookMeta,
    voicePresets,
    collections,
    createCollection,
    notes,
    t,
    settings,
    showToast,
  } = useEchoShelf();
  const [title, setTitle] = useState(book?.title ?? '');
  const [author, setAuthor] = useState(book?.author ?? '');
  const [narrator, setNarrator] = useState(book?.narrator ?? '');
  const swipeDismiss = useSwipeDownDismiss({
    enabled: Boolean(book),
    thresholdPx: 64,
    onDismiss: onClose,
  });
  const [tagsText, setTagsText] = useState((book?.tags ?? []).join(', '));
  const [selectedCollections, setSelectedCollections] = useState<string[]>(book?.collections ?? []);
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
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  useModalEscape(Boolean(book) && !showChapterEditor, onClose);
  useModalFocusTrap(Boolean(book) && !showChapterEditor, dialogRef);

  useEffect(() => {
    if (!book) return;
    setTitle(book.title);
    setAuthor(book.author);
    setNarrator(book.narrator ?? '');
    setTagsText((book.tags ?? []).join(', '));
    setSelectedCollections(book.collections ?? []);
    setQuickColName('');
    setDescription(book.description ?? '');
    setCoverUrl(book.coverUrl ?? '');
    setCopyrightStatus(book.copyrightStatus ?? 'personal-local');
    setBoundVoicePresetId(book.boundVoicePresetId ?? '');
    setSkipIntroSec(book.skipIntroSec ?? 0);
    setSkipOutroSec(book.skipOutroSec ?? 0);
    setCoverCandidates([]);
    setShowChapterEditor(false);
  }, [book?.id]);

  if (!book) return null;

  const isDataCover = coverUrl.startsWith('data:');

  const handleExportSingleBundle = async () => {
    setIsExportingBundle(true);
    try {
      const texts = await loadBookChapterTexts(book.id, book.chapters).catch(() =>
        book.chapters.map((ch) => ch.textContent ?? '')
      );
      const chapterTexts: Record<string, string> = {};
      for (let i = 0; i < book.chapters.length; i++) {
        const text = texts[i] ?? '';
        if (text.trim()) {
          chapterTexts[book.chapters[i].id] = text;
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
        showToast(t('book.exportedSingleBundle', { title: book.title }), 'success');
      }
    } finally {
      setIsExportingBundle(false);
    }
  };

  const handleCoverUpload = async (file: File) => {
    try {
      const dataUrl = await compressImageBlobToDataUrl(file, 360, 0.82);
      setCoverUrl(dataUrl);
      showToast(t('editBook.coverCompressedToast'), 'success');
    } catch {
      showToast(t('editBook.coverParseFailedToast'), 'error');
    }
  };

  const handleAutoSearchCovers = async () => {
    if (!title.trim()) {
      showToast(t('editBook.enterTitleBeforeSearch'), 'warning');
      return;
    }
    setIsSearchingCovers(true);
    try {
      const results = await searchBookCovers(title, author);
      setCoverCandidates(results);
      if (results.length === 0) {
        showToast(t('editBook.noCoversFound'), 'info');
      } else {
        showToast(t('editBook.coversFoundToast', { count: results.length }), 'success');
      }
    } catch {
      showToast(t('editBook.coverSearchFailed'), 'error');
    } finally {
      setIsSearchingCovers(false);
    }
  };

  const handleAiGenerateCover = async () => {
    if (!title.trim()) {
      showToast(t('editBook.enterTitleBeforeAiCover'), 'warning');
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
      showToast(t('editBook.aiCoverReadyToast'), 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('editBook.aiCoverFailedToast'), 'error');
    } finally {
      setIsGeneratingAiCover(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const tags = tagsText
      .split(/[,，、\s]+/)
      .map((tag) => tag.trim())
      .filter(Boolean)
      .slice(0, 8);

    const clampedIntro = Math.min(600, Math.max(0, Math.round(skipIntroSec)));
    const clampedOutro = Math.min(600, Math.max(0, Math.round(skipOutroSec)));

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
      skipIntroSec: clampedIntro || undefined,
      skipOutroSec: clampedOutro || undefined,
    });
    onClose();
  };

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t('editBook.dialogAria')}
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        style={swipeDismiss.dragStyle}
        className="echo-modal-panel w-full max-w-2xl max-h-[88dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 pb-safe sm:pb-6 space-y-4"
      >
        <div
          {...swipeDismiss.handlers}
          className="sm:hidden flex justify-center -mt-2 pb-2 touch-none cursor-grab"
          aria-hidden="true"
        >
          <span
            className="w-10 h-1 rounded-full opacity-35"
            style={{ backgroundColor: 'var(--text-muted)' }}
          />
        </div>
        <div className="flex items-center justify-between">
          <h3 className="font-serif-editorial text-lg font-bold">
            {t('editBook.editBookDetailsCoverVoice')}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('editBook.close')}
            className="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Cover Preview + Upload + Auto Fetch */}
        <div className="space-y-3 p-3.5 rounded-2xl" style={{ backgroundColor: 'var(--bg-app)' }}>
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
              <label
                className="block text-xs font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                {t('editBook.coverSourceLabel')}
              </label>
              <input
                type="text"
                readOnly={isDataCover}
                value={isDataCover ? t('editBook.coverLocalPlaceholder') : coverUrl}
                onChange={(e) => {
                  if (!isDataCover) setCoverUrl(e.target.value);
                }}
                placeholder={t('editBook.coverUrlPlaceholder')}
                className="w-full px-3 py-2 rounded-xl border text-xs outline-none read-only:opacity-75"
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
                  <span>{t('editBook.autoFetchCover')}</span>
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
                  <span>
                    {isGeneratingAiCover
                      ? t('editBook.aiGeneratingCover')
                      : t('editBook.aiGenerateCover')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                  style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{t('editBook.uploadLocalImage')}</span>
                </button>
                {coverUrl && (
                  <button
                    type="button"
                    onClick={() => setCoverUrl('')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{t('editBook.resetDefaultCover')}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {coverCandidates.length > 0 && (
            <div
              className="pt-2 border-t space-y-2"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {t('editBook.openLibraryCandidates')}
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {coverCandidates.map((cand) => (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => {
                      setCoverUrl(cand.coverUrl);
                      showToast(
                        t('editBook.selectedCoverToast', { title: cand.title }),
                        'success'
                      );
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
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('editBook.titleLabel')}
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
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('editBook.authorLabel')}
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
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('editBook.narratorLabel')}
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
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('editBook.tagsLabel')}
            </label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder={t('editBook.tagsPlaceholder')}
              className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div>
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('editBook.copyrightLabel')}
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
                  {t(opt.labelKey)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('editBook.voicePresetLabel')}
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
              <option value="">{t('editBook.voicePresetDefault')}</option>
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
            <span>{t('editBook.collectionsLabel')}</span>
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
                placeholder={t('editBook.newCollectionPlaceholder')}
                aria-label={t('editBook.newCollectionAria')}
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
                  title={t('editBook.addAndCheckCollection')}
                  aria-label={t('editBook.addAndCheckCollection')}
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
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('editBook.skipIntroSecondsPerChapter')}
            </label>
            <input
              type="number"
              min={0}
              max={600}
              value={skipIntroSec}
              onChange={(e) =>
                setSkipIntroSec(Math.min(600, Math.max(0, Number(e.target.value) || 0)))
              }
              className="w-full px-3.5 py-2 rounded-xl border text-sm outline-none font-tabular"
              style={{
                backgroundColor: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
            />
          </div>
          <div>
            <label
              className="block text-xs font-medium mb-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('editBook.skipOutroSecondsBeforeEnd')}
            </label>
            <input
              type="number"
              min={0}
              max={600}
              value={skipOutroSec}
              onChange={(e) =>
                setSkipOutroSec(Math.min(600, Math.max(0, Number(e.target.value) || 0)))
              }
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
          <label
            className="block text-xs font-medium mb-1"
            style={{ color: 'var(--text-secondary)' }}
          >
            {t('editBook.description')}
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            aria-label={t('editBook.description')}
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
              <span>{t('editBook.manageChapters', { p0: book.chapters.length })}</span>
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
              <span>{t('book.exportSingleBundle')}</span>
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium cursor-pointer"
              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
            >
              {t('chapEd.cancel')}
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-sm font-medium text-white cursor-pointer"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Save className="w-4 h-4" />
              <span>{t('editBook.saveChanges')}</span>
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
