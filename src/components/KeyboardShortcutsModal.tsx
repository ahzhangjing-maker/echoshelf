import type React from 'react';
import { useRef } from 'react';
import { BookOpen, Command, FileText, Keyboard, Music, X } from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useModalEscape } from '../hooks/useModalEscape';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import type { I18nKey } from '../i18n';

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

interface ShortcutRow {
  keys: string[];
  labelKey: I18nKey;
}

interface ShortcutSection {
  titleKey: I18nKey;
  icon: React.ComponentType<{ className?: string }>;
  accentVar: string;
  accentSoftVar: string;
  rows: ShortcutRow[];
}

const SECTIONS: ShortcutSection[] = [
  {
    titleKey: 'shortcuts.sectionAudiobook',
    icon: BookOpen,
    accentVar: 'var(--accent)',
    accentSoftVar: 'var(--accent-soft)',
    rows: [
      { keys: ['Space'], labelKey: 'shortcuts.playPause' },
      { keys: ['←', '→'], labelKey: 'shortcuts.skipBook' },
      { keys: ['B'], labelKey: 'shortcuts.quickBookmark' },
      { keys: ['[', ']'], labelKey: 'shortcuts.speedAdjust' },
      { keys: ['1–5'], labelKey: 'shortcuts.playerPanels' },
      { keys: ['R'], labelKey: 'shortcuts.playerOpenReader' },
    ],
  },
  {
    titleKey: 'shortcuts.sectionMusic',
    icon: Music,
    accentVar: 'var(--brand-coral, #FF622E)',
    accentSoftVar: 'var(--brand-coral-soft, rgba(255, 98, 46, 0.14))',
    rows: [
      { keys: ['Space'], labelKey: 'shortcuts.playPause' },
      { keys: ['←', '→'], labelKey: 'shortcuts.musicSeek' },
      { keys: ['Shift', '← / →'], labelKey: 'shortcuts.musicTrack' },
      { keys: ['M'], labelKey: 'shortcuts.musicMute' },
      { keys: ['L'], labelKey: 'shortcuts.musicFavorite' },
      { keys: ['D'], labelKey: 'shortcuts.musicDesktopLyrics' },
      { keys: ['R'], labelKey: 'shortcuts.musicRepeat' },
    ],
  },
  {
    titleKey: 'shortcuts.sectionReader',
    icon: FileText,
    accentVar: 'var(--accent)',
    accentSoftVar: 'var(--accent-soft)',
    rows: [
      { keys: ['←', '→'], labelKey: 'shortcuts.readerTurnPage' },
      { keys: ['T'], labelKey: 'shortcuts.readerToc' },
      { keys: ['H'], labelKey: 'shortcuts.readerHighlights' },
      { keys: ['A'], labelKey: 'shortcuts.readerSettings' },
      { keys: ['F'], labelKey: 'shortcuts.readerZen' },
      { keys: ['/', 'Ctrl / ⌘ + F'], labelKey: 'shortcuts.readerSearch' },
      { keys: ['[ / -', '] / +', '0'], labelKey: 'shortcuts.readerFontSize' },
      { keys: ['Shift', 'P'], labelKey: 'shortcuts.readerViewMode' },
    ],
  },
  {
    titleKey: 'shortcuts.sectionGlobal',
    icon: Command,
    accentVar: 'var(--brand-coral, #FF622E)',
    accentSoftVar: 'var(--brand-coral-soft, rgba(255, 98, 46, 0.14))',
    rows: [
      { keys: ['Ctrl / ⌘', 'K'], labelKey: 'shortcuts.commandPalette' },
      { keys: ['Ctrl / ⌘', 'B'], labelKey: 'shortcuts.toggleSidebar' },
      { keys: ['?'], labelKey: 'shortcuts.openCheatsheet' },
      { keys: ['Esc'], labelKey: 'shortcuts.closeModal' },
    ],
  },
];

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  open,
  onClose,
}) => {
  const { t } = useEchoShelf();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalEscape(open, onClose);
  useModalFocusTrap(open, dialogRef);

  if (!open) return null;

  return (
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[82] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="echo-modal-panel relative overflow-hidden w-full max-w-2xl max-h-[86vh] overflow-y-auto p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
            >
              <Keyboard className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="shortcuts-modal-title"
                className="font-serif-editorial text-lg sm:text-xl font-bold leading-tight"
              >
                {t('shortcuts.title')}
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                {t('shortcuts.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('chapEd.close')}
            className="p-2 rounded-full hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {SECTIONS.map((sec) => {
            const Icon = sec.icon;
            return (
              <section
                key={sec.titleKey}
                className="rounded-2xl border p-4 space-y-3"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center gap-2">
                  <span
                    className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                    style={{ backgroundColor: sec.accentSoftVar, color: sec.accentVar }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <h3 className="text-xs font-semibold tracking-wide">{t(sec.titleKey)}</h3>
                </div>
                <div className="space-y-2">
                  {sec.rows.map((row) => (
                    <div
                      key={`${sec.titleKey}-${row.labelKey}`}
                      className="flex items-center justify-between gap-3 text-xs"
                    >
                      <span style={{ color: 'var(--text-secondary)' }}>{t(row.labelKey)}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {row.keys.map((k) => (
                          <kbd
                            key={k}
                            className="px-2 py-0.5 rounded-md border font-mono text-[11px] font-medium"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              borderColor: 'var(--border-strong)',
                              color: 'var(--text-primary)',
                            }}
                          >
                            {k}
                          </kbd>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
};
