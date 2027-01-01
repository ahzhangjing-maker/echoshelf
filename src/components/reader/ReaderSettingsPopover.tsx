import type React from 'react';
import { useRef, useState } from 'react';
import { Columns2, Minus, Plus, Square, Trash2, Upload, X } from 'lucide-react';
import type { I18nKey } from '../../i18n';
import {
  type CustomFontMeta,
  importCustomFontFile,
  listCustomFonts,
  removeCustomFont,
} from '../../reader/customFontStore';
import {
  clampReaderFontSize,
  READER_THEME_TOKENS,
  type ReaderPrefs,
  type ReaderTheme,
  type ReaderThemeTokens,
  type ReaderWidth,
} from '../../reader/readerPrefs';

interface ReaderSettingsPopoverProps {
  prefs: ReaderPrefs;
  tokens: ReaderThemeTokens;
  onUpdatePrefs: (patch: Partial<ReaderPrefs>) => void;
  onClose: () => void;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
}

const THEME_OPTIONS: {
  id: ReaderTheme;
  labelKey:
    | 'reader.themePaper'
    | 'reader.themeSepia'
    | 'reader.themeSage'
    | 'reader.themeNight'
    | 'reader.themeEink';
}[] = [
  { id: 'paper', labelKey: 'reader.themePaper' },
  { id: 'sepia', labelKey: 'reader.themeSepia' },
  { id: 'sage', labelKey: 'reader.themeSage' },
  { id: 'night', labelKey: 'reader.themeNight' },
  { id: 'eink', labelKey: 'reader.themeEink' },
];

const LINE_HEIGHT_OPTIONS: {
  value: number;
  labelKey: 'reader.lineCompact' | 'reader.lineNormal' | 'reader.lineRelaxed';
}[] = [
  { value: 1.6, labelKey: 'reader.lineCompact' },
  { value: 1.85, labelKey: 'reader.lineNormal' },
  { value: 2.1, labelKey: 'reader.lineRelaxed' },
];

const WIDTH_OPTIONS: {
  id: ReaderWidth;
  labelKey: 'reader.widthNarrow' | 'reader.widthMedium' | 'reader.widthWide';
}[] = [
  { id: 'narrow', labelKey: 'reader.widthNarrow' },
  { id: 'medium', labelKey: 'reader.widthMedium' },
  { id: 'wide', labelKey: 'reader.widthWide' },
];

export const ReaderSettingsPopover: React.FC<ReaderSettingsPopoverProps> = ({
  prefs,
  tokens,
  onUpdatePrefs,
  onClose,
  t,
}) => {
  const [customFonts, setCustomFonts] = useState<CustomFontMeta[]>(() => listCustomFonts());
  const [fontErr, setFontErr] = useState<string | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);

  const handleImportFont = async (file: File) => {
    setFontErr(null);
    try {
      const meta = await importCustomFontFile(file);
      setCustomFonts(listCustomFonts());
      onUpdatePrefs({ customFontId: meta.id });
    } catch {
      setFontErr(t('reader.fontInvalid'));
    }
  };

  const handleDeleteFont = async (id: string) => {
    await removeCustomFont(id);
    setCustomFonts(listCustomFonts());
    if (prefs.customFontId === id) {
      onUpdatePrefs({ customFontId: undefined });
    }
  };
  return (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
      className="absolute right-4 sm:right-6 top-full mt-2 w-72 sm:w-80 rounded-2xl border p-4 shadow-2xl space-y-4 z-30"
      style={{
        backgroundColor: tokens.surface,
        borderColor: tokens.border,
        color: tokens.text,
      }}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold">{t('reader.settingsTitle')}</span>
        <button
          type="button"
          onClick={onClose}
          aria-label={t('reader.close')}
          className="p-1 rounded-lg cursor-pointer hover:opacity-75"
          style={{ color: tokens.muted }}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Reading Mode: Scroll vs Paged */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium" style={{ color: tokens.muted }}>
          {t('reader.viewModeLabel')}
        </div>
        <div
          className="grid grid-cols-2 gap-1 p-0.5 rounded-xl border"
          style={{ borderColor: tokens.border, backgroundColor: tokens.bg }}
        >
          {(['scroll', 'paged'] as const).map((vm) => (
            <button
              key={vm}
              type="button"
              aria-pressed={prefs.viewMode === vm}
              onClick={() => onUpdatePrefs({ viewMode: vm })}
              className="py-1.5 rounded-lg text-[11px] font-medium cursor-pointer"
              style={
                prefs.viewMode === vm
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { color: tokens.muted }
              }
            >
              {vm === 'scroll' ? t('reader.viewScroll') : t('reader.viewPaged')}
            </button>
          ))}
        </div>

        {/* Desktop 2-Page Spread toggle when in Paged mode */}
        {prefs.viewMode === 'paged' && (
          <div
            className="hidden lg:grid grid-cols-2 gap-1 p-0.5 rounded-xl border mt-1.5"
            style={{ borderColor: tokens.border, backgroundColor: tokens.bg }}
          >
            <button
              type="button"
              aria-pressed={!prefs.twoPageSpread}
              onClick={() => onUpdatePrefs({ twoPageSpread: false })}
              className="inline-flex items-center justify-center gap-1 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
              style={
                !prefs.twoPageSpread
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { color: tokens.muted }
              }
            >
              <Square className="w-3 h-3" />
              <span>{t('reader.singlePage')}</span>
            </button>
            <button
              type="button"
              aria-pressed={Boolean(prefs.twoPageSpread)}
              onClick={() => onUpdatePrefs({ twoPageSpread: true })}
              className="inline-flex items-center justify-center gap-1 py-1 rounded-lg text-[11px] font-medium cursor-pointer"
              style={
                prefs.twoPageSpread
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { color: tokens.muted }
              }
            >
              <Columns2 className="w-3 h-3" />
              <span>{t('reader.twoPage')}</span>
            </button>
          </div>
        )}
      </div>

      {/* Paper Theme Swatches */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium" style={{ color: tokens.muted }}>
          {t('reader.themeLabel')}
        </div>
        <div className="grid grid-cols-5 gap-1">
          {THEME_OPTIONS.map((opt) => {
            const active = prefs.theme === opt.id;
            const swatch = READER_THEME_TOKENS[opt.id].swatch;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onUpdatePrefs({ theme: opt.id })}
                className="flex flex-col items-center gap-1 p-1.5 rounded-xl border text-[10px] cursor-pointer transition-all"
                style={{
                  borderColor: active ? 'var(--accent)' : tokens.border,
                  backgroundColor: active ? tokens.accentSoft : 'transparent',
                  fontWeight: active ? 600 : 400,
                }}
              >
                <span
                  className="w-5 h-5 rounded-full border"
                  style={{
                    backgroundColor: swatch,
                    borderColor: active ? 'var(--accent)' : tokens.border,
                  }}
                />
                <span className="truncate max-w-full">{t(opt.labelKey)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Typeface & Font Size */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium" style={{ color: tokens.muted }}>
            {t('reader.fontLabel')}
          </div>
          <div
            className="grid grid-cols-2 gap-1 p-0.5 rounded-xl border"
            style={{ borderColor: tokens.border, backgroundColor: tokens.bg }}
          >
            {(['serif', 'sans'] as const).map((ff) => (
              <button
                key={ff}
                type="button"
                aria-pressed={prefs.fontFamily === ff}
                onClick={() => onUpdatePrefs({ fontFamily: ff })}
                className="py-1 rounded-lg text-[11px] font-medium cursor-pointer"
                style={
                  prefs.fontFamily === ff
                    ? { backgroundColor: 'var(--accent)', color: '#fff' }
                    : { color: tokens.muted }
                }
              >
                {ff === 'serif' ? t('reader.fontSerif') : t('reader.fontSans')}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[11px] font-medium" style={{ color: tokens.muted }}>
            {t('reader.sizeLabel')}
          </div>
          <div
            className="flex items-center justify-between px-1.5 py-0.5 rounded-xl border"
            style={{ borderColor: tokens.border, backgroundColor: tokens.bg }}
          >
            <button
              type="button"
              onClick={() =>
                onUpdatePrefs({ fontSize: clampReaderFontSize(prefs.fontSize - 1) })
              }
              className="p-1 rounded-lg cursor-pointer hover:opacity-75"
              aria-label={t('reader.decreaseFontSize')}
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="text-xs font-mono font-semibold">{prefs.fontSize}</span>
            <button
              type="button"
              onClick={() =>
                onUpdatePrefs({ fontSize: clampReaderFontSize(prefs.fontSize + 1) })
              }
              className="p-1 rounded-lg cursor-pointer hover:opacity-75"
              aria-label={t('reader.increaseFontSize')}
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Line Height */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium" style={{ color: tokens.muted }}>
          {t('reader.lineHeightLabel')}
        </div>
        <div
          className="grid grid-cols-3 gap-1 p-0.5 rounded-xl border"
          style={{ borderColor: tokens.border, backgroundColor: tokens.bg }}
        >
          {LINE_HEIGHT_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={Math.abs(prefs.lineHeight - opt.value) < 0.05}
              onClick={() => onUpdatePrefs({ lineHeight: opt.value })}
              className="py-1 rounded-lg text-[11px] font-medium cursor-pointer"
              style={
                Math.abs(prefs.lineHeight - opt.value) < 0.05
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { color: tokens.muted }
              }
            >
              {t(opt.labelKey)}
            </button>
          ))}
        </div>
      </div>

      {/* Page Width */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium" style={{ color: tokens.muted }}>
          {t('reader.widthLabel')}
        </div>
        <div
          className="grid grid-cols-3 gap-1 p-0.5 rounded-xl border"
          style={{ borderColor: tokens.border, backgroundColor: tokens.bg }}
        >
          {WIDTH_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={prefs.width === opt.id}
              onClick={() => onUpdatePrefs({ width: opt.id })}
              className="py-1 rounded-lg text-[11px] font-medium cursor-pointer"
              style={
                prefs.width === opt.id
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { color: tokens.muted }
              }
            >
              {t(opt.labelKey)}
            </button>
          ))}
        </div>
      </div>

      {/* Chinese Script Toggle */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium" style={{ color: tokens.muted }}>
          {t('reader.scriptLabel')}
        </div>
        <div
          className="grid grid-cols-3 gap-1 p-0.5 rounded-xl border"
          style={{ borderColor: tokens.border, backgroundColor: tokens.bg }}
        >
          {(
            [
              { id: 'original', labelKey: 'reader.scriptOriginal' as const },
              { id: 'simplified', labelKey: 'reader.scriptSimplified' as const },
              { id: 'traditional', labelKey: 'reader.scriptTraditional' as const },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              aria-pressed={(prefs.scriptMode ?? 'original') === opt.id}
              onClick={() => onUpdatePrefs({ scriptMode: opt.id })}
              className="py-1 rounded-lg text-[11px] font-medium cursor-pointer"
              style={
                (prefs.scriptMode ?? 'original') === opt.id
                  ? { backgroundColor: 'var(--accent)', color: '#fff' }
                  : { color: tokens.muted }
              }
            >
              {t(opt.labelKey)}
            </button>
          ))}
        </div>
      </div>

      {/* Reading Aids: Focus Dimming & Bionic Reading */}
      <div className="space-y-1.5">
        <div className="text-[11px] font-medium" style={{ color: tokens.muted }}>
          {t('reader.assistLabel')}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            aria-pressed={Boolean(prefs.focusDimming)}
            onClick={() => onUpdatePrefs({ focusDimming: !prefs.focusDimming })}
            className="py-1.5 px-1.5 rounded-xl border text-[10px] font-medium cursor-pointer transition-colors"
            style={
              prefs.focusDimming
                ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)', color: '#fff' }
                : { backgroundColor: tokens.bg, borderColor: tokens.border, color: tokens.text }
            }
          >
            {t('reader.focusDimming')}
          </button>
          <button
            type="button"
            aria-pressed={Boolean(prefs.bionicReading)}
            onClick={() => onUpdatePrefs({ bionicReading: !prefs.bionicReading })}
            className="py-1.5 px-1.5 rounded-xl border text-[10px] font-medium cursor-pointer transition-colors"
            style={
              prefs.bionicReading
                ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)', color: '#fff' }
                : { backgroundColor: tokens.bg, borderColor: tokens.border, color: tokens.text }
            }
          >
            {t('reader.bionicReading')}
          </button>
          <button
            type="button"
            aria-pressed={Boolean(prefs.readingRuler)}
            onClick={() => onUpdatePrefs({ readingRuler: !prefs.readingRuler })}
            className="py-1.5 px-1.5 rounded-xl border text-[10px] font-medium cursor-pointer transition-colors"
            style={
              prefs.readingRuler
                ? { backgroundColor: 'var(--accent)', borderColor: 'var(--accent)', color: '#fff' }
                : { backgroundColor: tokens.bg, borderColor: tokens.border, color: tokens.text }
            }
          >
            {t('reader.readingRuler')}
          </button>
        </div>
      </div>

      {/* Typography Fine-Tuning: Paragraph Indent & CJK-Latin Spacing */}
      <div className="space-y-1.5">
        <span className="text-[11px] font-medium block" style={{ color: tokens.muted }}>
          {t('reader.typographyLabel')}
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            aria-pressed={prefs.paragraphIndent !== false}
            onClick={() => onUpdatePrefs({ paragraphIndent: prefs.paragraphIndent === false })}
            className="px-2 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors"
            style={{
              backgroundColor: prefs.paragraphIndent !== false ? tokens.accentSoft : tokens.bg,
              borderColor: prefs.paragraphIndent !== false ? 'var(--accent)' : tokens.border,
              color: prefs.paragraphIndent !== false ? 'var(--accent-text)' : tokens.text,
            }}
          >
            {t('reader.paragraphIndent')}
          </button>
          <button
            type="button"
            aria-pressed={Boolean(prefs.cjkSpacing)}
            onClick={() => onUpdatePrefs({ cjkSpacing: !prefs.cjkSpacing })}
            className="px-2 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors"
            style={{
              backgroundColor: prefs.cjkSpacing ? tokens.accentSoft : tokens.bg,
              borderColor: prefs.cjkSpacing ? 'var(--accent)' : tokens.border,
              color: prefs.cjkSpacing ? 'var(--accent-text)' : tokens.text,
            }}
          >
            {t('reader.cjkSpacing')}
          </button>
        </div>
      </div>

      {/* Custom Local Fonts */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium" style={{ color: tokens.muted }}>
            {t('reader.customFontLabel')}
          </span>
          <input
            ref={fontInputRef}
            type="file"
            accept=".ttf,.otf,.woff2,.woff"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void handleImportFont(file);
            }}
          />
          <button
            type="button"
            onClick={() => fontInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-medium cursor-pointer hover:opacity-85"
            style={{ borderColor: tokens.border, color: 'var(--accent-text)' }}
          >
            <Upload className="w-3 h-3" />
            <span>{t('reader.uploadFont')}</span>
          </button>
        </div>
        {fontErr && (
          <p className="text-[10px]" style={{ color: 'var(--danger)' }}>
            {fontErr}
          </p>
        )}
        {customFonts.length > 0 && (
          <div className="space-y-1 max-h-24 overflow-y-auto pr-0.5">
            {customFonts.map((font) => {
              const active = prefs.customFontId === font.id;
              return (
                <div
                  key={font.id}
                  className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg border text-[11px]"
                  style={{
                    backgroundColor: active ? tokens.accentSoft : tokens.bg,
                    borderColor: active ? 'var(--accent)' : tokens.border,
                  }}
                >
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onUpdatePrefs({ customFontId: active ? undefined : font.id })
                    }
                    className="truncate text-left flex-1 font-medium cursor-pointer"
                    style={{ color: active ? 'var(--accent-text)' : tokens.text }}
                  >
                    {font.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteFont(font.id)}
                    aria-label={t('reader.removeFontAria', { name: font.name })}
                    className="p-0.5 rounded opacity-60 hover:opacity-100 cursor-pointer shrink-0"
                    style={{ color: tokens.muted }}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
