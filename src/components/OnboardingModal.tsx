import type React from 'react';
import { translate } from '../i18n/index';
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
import { BookCover } from './BookCover';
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
    openBookReader,
    showToast,
  } = useEchoShelf();
  const isEn = resolvedLocale === 'en';
  const isZh = resolvedLocale.startsWith('zh');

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

  const iconColor = { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' };

  const previewVoice = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      showToast(
        translate(resolvedLocale, 'onb.speechSynthesisIsUnavailableIn'),
        'warning'
      );
      return;
    }
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utter = new SpeechSynthesisUtterance(
        translate(resolvedLocale, 'onb.helloThisIsYourEchoshelf')
      );
      utter.lang = translate(resolvedLocale, 'onb.enUs');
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
      showToast(translate(resolvedLocale, 'onb.voicePreviewFailed'), 'warning');
    }
  };

  const previewVoices = availableVoices
    .filter((v) =>
      isZh ? v.lang.toLowerCase().startsWith('zh') : v.lang.toLowerCase().startsWith('en')
    )
    .slice(0, 8);
  const voicesToShow = previewVoices.length > 0 ? previewVoices : availableVoices.slice(0, 8);

  const stepsHeader: { badge: string; title: string; icon: React.ComponentType<{ className?: string }> }[] = [
    {
      badge: translate(resolvedLocale, 'onb.14PickYourFirst'),
      title: translate(resolvedLocale, 'onb.startWithAPublicDomain'),
      icon: BookOpen,
    },
    {
      badge: translate(resolvedLocale, 'onb.24ChooseAuditionA'),
      title: translate(resolvedLocale, 'onb.pickATtsVoiceAnd'),
      icon: Volume2,
    },
    {
      badge: translate(resolvedLocale, 'onb.34StartListening'),
      title: translate(resolvedLocale, 'onb.chooseAudioOrTtsMode'),
      icon: AudioLines,
    },
    {
      badge: translate(resolvedLocale, 'onb.44MeetYourAi'),
      title: translate(resolvedLocale, 'onb.chapterSummariesCharacterGraphGrounded'),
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
        className="w-full max-w-lg rounded-3xl border p-6 sm:p-7 space-y-5 relative overflow-hidden outline-none"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-float)',
        }}
      >
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1"
          style={{
            background: 'linear-gradient(90deg, var(--brand-indigo-i2, var(--accent)), var(--brand-coral, #FF622E))',
          }}
        />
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
            aria-label={translate(resolvedLocale, 'onb.skipTour')}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>{translate(resolvedLocale, 'onb.skip')}</span>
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
              {translate(resolvedLocale, 'onb.echoshelfEveryBookDeservesA')}
            </p>
          </div>
        </div>

        {/* Step body */}
        <div className="space-y-3 min-h-[150px]">
          {stepIdx === 0 && (
            <div className="space-y-3">
              {/* Quick Theme & Language Personalization Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 p-0.5 rounded-xl border" style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}>
                  {(
                    [
                      { id: 'paper', label: isZh ? '纸墨' : 'Paper' },
                      { id: 'sepia', label: isZh ? '护眼' : 'Forest' },
                      { id: 'vinyl', label: isZh ? '夜读' : 'Night' },
                    ] as const
                  ).map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      aria-pressed={settings.theme === th.id}
                      onClick={() => updateSettings({ theme: th.id })}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors"
                      style={
                        settings.theme === th.id
                          ? { backgroundColor: 'var(--accent)', color: '#fff' }
                          : { color: 'var(--text-secondary)' }
                      }
                    >
                      {th.label}
                    </button>
                  ))}
                </div>
                <div className="inline-flex items-center gap-1 p-0.5 rounded-xl border" style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}>
                  {(
                    [
                      { id: 'zh', label: '中文' },
                      { id: 'en', label: 'EN' },
                    ] as const
                  ).map((loc) => (
                    <button
                      key={loc.id}
                      type="button"
                      aria-pressed={resolvedLocale === loc.id}
                      onClick={() => updateSettings({ locale: loc.id })}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors"
                      style={
                        resolvedLocale === loc.id
                          ? { backgroundColor: 'var(--accent)', color: '#fff' }
                          : { color: 'var(--text-secondary)' }
                      }
                    >
                      {loc.label}
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {translate(resolvedLocale, 'onb.pickABuiltInPublic')}
              </p>
              {selectedBook ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    data-autofocus
                    onClick={() => {
                      setSelectedBookId(selectedBook.id);
                      setStepIdx(1);
                    }}
                    className="w-full flex items-center gap-3.5 text-left p-3.5 rounded-2xl border cursor-pointer hover:border-[var(--accent)] transition-colors"
                    style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
                  >
                    <BookCover
                      title={selectedBook.title}
                      author={selectedBook.author}
                      coverUrl={selectedBook.coverUrl}
                      palette={selectedBook.coverPalette}
                      size="xs"
                      locale={resolvedLocale}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold" style={{ color: 'var(--accent-text)' }}>
                        {translate(resolvedLocale, 'onb.publicDomainStarterBook')}
                      </div>
                      <div className="text-sm font-semibold mt-0.5 truncate">《{selectedBook.title}》</div>
                      <div className="text-xs mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                        {selectedBook.author} · {selectedBook.chapters.length}{' '}
                        {translate(resolvedLocale, 'onb.chapters')}
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      finishAndClose();
                      openBookReader(selectedBook.id);
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl border text-xs font-medium cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
                    style={{
                      backgroundColor: 'var(--bg-app)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <BookOpen className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                    <span>{isZh ? '跳过向导，直接开始阅读' : 'Skip tour & open reader now'}</span>
                  </button>
                </div>
              ) : (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {translate(resolvedLocale, 'onb.noBooksInYourShelf')}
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
                <span>{translate(resolvedLocale, 'onb.importALocalBook')}</span>
              </button>
            </div>
          )}

          {stepIdx === 1 && (
            <div className="space-y-3">
              <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {translate(resolvedLocale, 'onb.chooseASystemBrowserTts')}
              </p>
              {voicesToShow.length > 0 ? (
                <select
                  aria-label={translate(resolvedLocale, 'onb.chooseTtsVoice')}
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
                    {translate(resolvedLocale, 'onb.autoMatchBookLanguageRecommended')}
                  </option>
                  {voicesToShow.map((v) => (
                    <option key={v.voiceURI || v.name} value={v.voiceURI}>
                      {v.name} ({v.lang})
                    </option>
                  ))}
                </select>
              ) : (
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  {translate(resolvedLocale, 'onb.noBrowserVoicesDetectedYet')}
                </p>
              )}
              <button
                type="button"
                data-autofocus
                onClick={previewVoice}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
              >
                <Volume2 className="w-3.5 h-3.5" />
                <span>
                  {previewing
                    ? translate(resolvedLocale, 'onb.playingPreview')
                    : translate(resolvedLocale, 'onb.auditionThisVoice')}
                </span>
              </button>
            </div>
          )}

          {stepIdx === 2 && (
            <div className="space-y-3">
              <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {selectedBook
                  ? translate(resolvedLocale, 'onb.readyToPlayPickA', { p0: selectedBook.title })
                  : translate(resolvedLocale, 'onb.pickABookInStep')}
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
                <span>{translate(resolvedLocale, 'onb.startListeningNow')}</span>
              </button>
            </div>
          )}

          {stepIdx === 3 && (
            <div className="space-y-3">
              <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {translate(resolvedLocale, 'onb.openTheAiReadingCompanion')}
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
                <span>{translate(resolvedLocale, 'onb.openAiCompanion')}</span>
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
              aria-label={translate(resolvedLocale, 'onb.step', { p0: i + 1 })}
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
            {translate(resolvedLocale, 'onb.stepOf', { p0: stepIdx + 1, p1: totalSteps })}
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
                <span>{translate(resolvedLocale, 'onb.back')}</span>
              </button>
            )}
            {stepIdx < totalSteps - 1 ? (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.min(totalSteps - 1, i + 1))}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <span>{translate(resolvedLocale, 'onb.next')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={finishAndClose}
                className="inline-flex items-center gap-1 px-5 py-2 rounded-xl text-xs sm:text-sm font-semibold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <span>{translate(resolvedLocale, 'onb.startListening')}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
