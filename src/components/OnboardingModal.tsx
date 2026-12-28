import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AudioLines,
  BookOpen,
  Brain,
  ChevronLeft,
  ChevronRight,
  FolderSearch,
  Play,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import type { PlaybackMode } from '../types/book';
import { BrandLogo } from './BrandLogo';

export const ONBOARDING_STORAGE_KEY = 'echoshelf_onboarding_done_v2';

interface OnboardingModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * 2-minute interactive first-listen guide (P2-01):
 *  1. pick a starter public-domain book (or import a local book)
 *  2. pick & audition a TTS voice
 *  3. pick playback mode and start listening immediately
 *  4. jump into the AI Reading Companion
 * Includes Esc-to-close, a keyboard focus trap and focus restoration.
 */
export const OnboardingModal: React.FC<OnboardingModalProps> = ({ open, onClose }) => {
  const {
    books,
    setActiveTab,
    resolvedLocale,
    availableVoices,
    settings,
    updateSettings,
    playBook,
    showToast,
  } = useEchoShelf();
  const isEn = resolvedLocale === 'en';

  const [stepIdx, setStepIdx] = useState(0);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [selectedMode, setSelectedMode] = useState<PlaybackMode>('tts');
  const [previewing, setPreviewing] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const finishRef = useRef<() => void>(() => {});

  const totalSteps = 4;

  const defaultBook =
    books.find((b) => b.copyrightStatus === 'public-domain') ?? books[0] ?? null;
  const selectedBook =
    (selectedBookId ? books.find((b) => b.id === selectedBookId) : null) ?? defaultBook;

  const finishAndClose = useCallback(() => {
    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
    } catch {
      // ignore storage quota
    }
    setStepIdx(0);
    onClose();
  }, [onClose]);
  finishRef.current = finishAndClose;

  // Reset wizard state each time the modal opens.
  useEffect(() => {
    if (!open) return;
    setStepIdx(0);
    setSelectedBookId(null);
    setSelectedMode('tts');
    setPreviewing(false);
  }, [open]);

  // Esc close + focus trap + focus restoration (P2-01).
  useEffect(() => {
    if (!open) return;
    const previouslyFocused =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;

    const getFocusables = (): HTMLElement[] => {
      const node = dialogRef.current;
      if (!node) return [];
      return Array.from(
        node.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.getAttribute('aria-hidden') !== 'true');
    };

    const node = dialogRef.current;
    const initial =
      node?.querySelector<HTMLElement>('[data-autofocus]') ?? getFocusables()[0] ?? node;
    initial?.focus();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finishRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = getFocusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (e.shiftKey) {
        if (active === first || !node?.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (active === last || !node?.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      try {
        previouslyFocused?.focus?.();
      } catch {
        // ignore detached nodes
      }
    };
  }, [open]);

  // Move focus into the dialog when the step changes.
  useEffect(() => {
    if (!open) return;
    const node = dialogRef.current;
    if (!node) return;
    const target =
      node.querySelector<HTMLElement>('[data-autofocus]') ??
      node.querySelector<HTMLElement>('button:not([disabled])');
    target?.focus();
  }, [open, stepIdx]);

  // Stop any voice preview when leaving.
  useEffect(() => {
    if (!open && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }, [open]);

  if (!open) return null;

  const iconColor = { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' };

  const previewVoice = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      showToast(
        isEn ? 'Speech synthesis is unavailable in this environment.' : '当前环境不支持语音试听。',
        'warning'
      );
      return;
    }
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utter = new SpeechSynthesisUtterance(
        isEn
          ? 'Hello, this is your EchoShelf narrator.'
          : '你好，这是你的 EchoShelf 朗读音色。'
      );
      utter.lang = isEn ? 'en-US' : 'zh-CN';
      utter.rate = settings.ttsRate;
      utter.pitch = settings.ttsPitch;
      utter.volume = settings.volume;
      if (settings.ttsVoiceURI) {
        const match = synth.getVoices().find((v) => v.voiceURI === settings.ttsVoiceURI);
        if (match) utter.voice = match;
      }
      utter.onend = () => setPreviewing(false);
      utter.onerror = () => setPreviewing(false);
      setPreviewing(true);
      synth.speak(utter);
    } catch {
      setPreviewing(false);
      showToast(isEn ? 'Voice preview failed.' : '语音试听失败，请稍后再试。', 'warning');
    }
  };

  const previewVoices = availableVoices
    .filter((v) => (isEn ? v.lang.toLowerCase().startsWith('en') : v.lang.toLowerCase().startsWith('zh')))
    .slice(0, 8);
  const voicesToShow = previewVoices.length > 0 ? previewVoices : availableVoices.slice(0, 8);

  const stepsHeader: { badge: string; title: string; icon: React.ComponentType<{ className?: string }> }[] = [
    {
      badge: isEn ? '1 / 4 · Pick your first book' : '1 / 4 · 选择你的第一本书',
      title: isEn ? 'Start with a public-domain classic or import your own' : '一键体验内置公版书，或导入自己的书',
      icon: BookOpen,
    },
    {
      badge: isEn ? '2 / 4 · Choose & audition a voice' : '2 / 4 · 选择并试听朗读音色',
      title: isEn ? 'Pick a TTS voice and audition it right here' : '现场试听音色，挑一个顺耳的朗读声',
      icon: Volume2,
    },
    {
      badge: isEn ? '3 / 4 · Start listening' : '3 / 4 · 立即开播',
      title: isEn ? 'Choose audio or TTS mode and start now' : '选择播放方式，立即开始第一次听书',
      icon: AudioLines,
    },
    {
      badge: isEn ? '4 / 4 · Meet your AI companion' : '4 / 4 · 体验 AI 智能伴读',
      title: isEn ? 'Chapter summaries, character graph & grounded Q&A' : '章节总结、人物关系图谱与原文溯源问答',
      icon: Brain,
    },
  ];
  const head = stepsHeader[stepIdx];
  const Icon = head.icon;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      data-testid="onboarding-modal"
      onClick={finishAndClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl border p-6 sm:p-7 space-y-5 relative outline-none"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BrandLogo size={24} decorative />
            <span
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold"
              style={iconColor}
            >
              {head.badge}
            </span>
          </div>
          <button
            type="button"
            onClick={finishAndClose}
            aria-label={isEn ? 'Skip tour' : '跳过引导'}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>{isEn ? 'Skip' : '跳过'}</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0" style={iconColor}>
            <Icon className="w-6 h-6" />
          </div>
          <div>
            <h2
              id="onboarding-title"
              className="font-serif-editorial text-xl font-bold leading-snug"
            >
              {head.title}
            </h2>
            <p className="text-xs mt-1" style={{ color: 'var(--text-muted)' }}>
              {isEn
                ? 'EchoShelf — Every book deserves a voice'
                : 'EchoShelf · 回声 — 让每一本书，都被听见'}
            </p>
          </div>
        </div>

        {/* Step body */}
        <div className="space-y-3 min-h-[150px]">
          {stepIdx === 0 && (
            <div className="space-y-3">
              <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {isEn
                  ? 'Pick a built-in public-domain book to try right away, or import your own audio / TXT / EPUB / PDF.'
                  : '选择一本内置公版书立即体验，或导入你自己的音频 / TXT / EPUB / PDF 电子书。'}
              </p>
              {selectedBook ? (
                <button
                  type="button"
                  data-autofocus
                  onClick={() => {
                    setSelectedBookId(selectedBook.id);
                    setStepIdx(1);
                  }}
                  className="w-full text-left p-3.5 rounded-2xl border cursor-pointer hover:border-[var(--accent)]"
                  style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
                >
                  <div className="text-[11px] font-semibold" style={{ color: 'var(--accent)' }}>
                    {isEn ? 'Public-domain starter book' : '内置公版示例书'}
                  </div>
                  <div className="text-sm font-semibold mt-0.5">《{selectedBook.title}》</div>
                  <div className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {selectedBook.author} · {selectedBook.chapters.length}{' '}
                    {isEn ? 'chapters' : '章'}
                  </div>
                </button>
              ) : (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {isEn
                    ? 'No books in your shelf yet — import a local book to get started.'
                    : '书架暂时为空，先导入一本本地书开始体验。'}
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  finishAndClose();
                  setActiveTab('import');
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
              >
                <FolderSearch className="w-3.5 h-3.5" />
                <span>{isEn ? 'Import a local book' : '导入本地书 / 网页文章'}</span>
              </button>
            </div>
          )}

          {stepIdx === 1 && (
            <div className="space-y-3">
              <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {isEn
                  ? 'Choose a system/browser TTS voice and audition it with one click.'
                  : '选择系统 / 浏览器 TTS 音色，点击即可现场试听。'}
              </p>
              {voicesToShow.length > 0 ? (
                <select
                  aria-label={isEn ? 'Choose TTS voice' : '选择朗读音色'}
                  value={settings.ttsVoiceURI}
                  onChange={(e) => updateSettings({ ttsVoiceURI: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border text-xs outline-none"
                  style={{
                    backgroundColor: 'var(--bg-app)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                >
                  <option value="">
                    {isEn ? 'Auto-match book language (recommended)' : '自动匹配书籍语言（推荐）'}
                  </option>
                  {voicesToShow.map((v) => (
                    <option key={v.voiceURI || v.name} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {isEn
                    ? 'No browser voices detected yet — the system default voice will be used.'
                    : '暂未检测到可用音色，将使用系统默认语音。'}
                </p>
              )}
              <button
                type="button"
                data-autofocus
                onClick={previewVoice}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>
                  {previewing
                    ? isEn
                      ? 'Playing preview...'
                      : '正在试听...'
                    : isEn
                      ? 'Audition this voice'
                      : '现场试听音色'}
                </span>
              </button>
            </div>
          )}

          {stepIdx === 2 && (
            <div className="space-y-3">
              <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {selectedBook
                  ? isEn
                    ? `Ready to play 《${selectedBook.title}》. Pick a mode and start listening right away.`
                    : `准备播放《${selectedBook.title}》，选择播放方式并立即开播。`
                  : isEn
                    ? 'Pick a book in step 1 first.'
                    : '请先在第 1 步选择一本书。'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'tts' as const, zh: 'TTS 朗读文稿', en: 'TTS Read-aloud' },
                    { id: 'audio' as const, zh: '原声音频', en: 'Original Audio' },
                  ]
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMode(m.id)}
                    aria-pressed={selectedMode === m.id}
                    className="px-3 py-2.5 rounded-xl text-xs font-medium border cursor-pointer"
                    style={
                      selectedMode === m.id
                        ? { backgroundColor: 'var(--accent)', color: '#fff', borderColor: 'var(--accent)' }
                        : { backgroundColor: 'var(--bg-app)', color: 'var(--text-secondary)', borderColor: 'var(--border-subtle)' }
                    }
                  >
                    {isEn ? m.en : m.zh}
                  </button>
                ))}
              </div>
              <button
                type="button"
                data-autofocus
                disabled={!selectedBook}
                onClick={() => {
                  if (!selectedBook) return;
                  finishAndClose();
                  playBook(selectedBook.id, {
                    mode: selectedMode,
                    autoPlay: true,
                    expandPlayer: true,
                  });
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Play className="w-4 h-4" />
                <span>{isEn ? 'Start listening now' : '立即开播'}</span>
              </button>
            </div>
          )}

          {stepIdx === 3 && (
            <div className="space-y-3">
              <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {isEn
                  ? 'Open the AI Reading Companion for offline chapter summaries, character relationship graphs, key takeaways and grounded Q&A with verbatim quotes.'
                  : '打开 AI 智能伴读，免费离线即可生成章节总结、人物关系图谱、核心观点金句与原文溯源问答。'}
              </p>
              <button
                type="button"
                data-autofocus
                onClick={() => {
                  finishAndClose();
                  setActiveTab('companion');
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <Sparkles className="w-4 h-4" />
                <span>{isEn ? 'Open AI Companion' : '打开 AI 智能伴读'}</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center justify-center gap-1.5 pt-1">
          {stepsHeader.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setStepIdx(i)}
              aria-label={isEn ? `Step ${i + 1}` : `第 ${i + 1} 步`}
              aria-current={i === stepIdx ? 'step' : undefined}
              className="h-1.5 rounded-full transition-all cursor-pointer"
              style={{
                width: i === stepIdx ? '24px' : '8px',
                backgroundColor: i === stepIdx ? 'var(--accent)' : 'var(--border-strong)',
              }}
            />
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {isEn ? `Step ${stepIdx + 1} of ${totalSteps}` : `第 ${stepIdx + 1} / ${totalSteps} 步`}
          </span>
          <div className="flex items-center gap-2">
            {stepIdx > 0 && (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-medium cursor-pointer"
                style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>{isEn ? 'Back' : '上一步'}</span>
              </button>
            )}
            {stepIdx < totalSteps - 1 ? (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.min(totalSteps - 1, i + 1))}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <span>{isEn ? 'Next' : '下一步'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={finishAndClose}
                className="inline-flex items-center gap-1 px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <span>{isEn ? 'Start Listening' : '立即开始听书'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
