import type React from 'react';
import { CheckCircle2, FolderUp, Globe, Info, Link2, Server } from 'lucide-react';
import type { I18nKey } from '../../i18n';
import { EBOOK_FORMAT_MATRIX } from '../../parsers/ebookParsers';

export type ImportMode = 'smart' | 'local' | 'abs' | 'web';

const IMPORT_TABS: {
  id: ImportMode;
  labelKey: I18nKey;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'smart', labelKey: 'import.tabSmart', icon: Link2 },
  { id: 'local', labelKey: 'import.tabLocal', icon: FolderUp },
  { id: 'abs', labelKey: 'import.tabAbs', icon: Server },
  { id: 'web', labelKey: 'import.tabWeb', icon: Globe },
];

/** Source selector tabs at the top of the import page. */
export const ImportSourceTabs: React.FC<{
  tab: ImportMode;
  onSelect: (tab: ImportMode) => void;
  t: (key: I18nKey) => string;
}> = ({ tab, onSelect, t }) => (
  <div className="flex flex-wrap items-center gap-2">
    {IMPORT_TABS.map(({ id, labelKey, icon: Icon }) => {
      const active = tab === id;
      return (
        <button
          key={id}
          type="button"
          onClick={() => onSelect(id)}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-medium cursor-pointer transition-all hover:border-[var(--accent)]"
          style={
            active
              ? {
                  backgroundColor: 'var(--accent)',
                  borderColor: 'var(--accent)',
                  color: '#fff',
                  boxShadow: 'var(--shadow-card)',
                }
              : {
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }
          }
        >
          <Icon className="w-4 h-4" />
          <span>{t(labelKey)}</span>
        </button>
      );
    })}
  </div>
);

/** Inline alert shown when the last import attempt failed. */
export const ImportErrorBanner: React.FC<{
  message: string | null;
  onDismiss?: () => void;
  onCopy?: (msg: string) => void;
  t: (key: I18nKey) => string;
}> = ({ message, onDismiss, onCopy, t }) => {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="p-4 rounded-2xl border text-sm flex items-start justify-between gap-3"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--danger) 10%, transparent)',
        borderColor: 'color-mix(in srgb, var(--danger) 35%, transparent)',
        borderLeftWidth: '3px',
        borderLeftColor: 'var(--danger)',
        color: 'var(--text-primary)',
      }}
    >
      <span className="min-w-0 break-words leading-relaxed">{message}</span>
      <div className="flex items-center gap-1 shrink-0">
        {onCopy && (
          <button
            type="button"
            onClick={() => onCopy(message)}
            className="px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer hover:bg-black/10 transition-colors"
            style={{ color: 'var(--text-secondary)' }}
          >
            {t('import.copyErrorBtn')}
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            aria-label={t('import.dismissErrorAria')}
            onClick={onDismiss}
            className="px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer hover:bg-black/10 transition-colors"
            style={{ color: 'var(--text-muted)' }}
          >
            {t('import.closeErrorBtn')}
          </button>
        )}
      </div>
    </div>
  );
};

/** Static capability matrix explaining how each ebook format is parsed. */
export const ImportCapabilityMatrix: React.FC<{
  t: (key: I18nKey) => string;
}> = ({ t }) => (
  <details
    className="rounded-3xl border p-5 sm:p-6 group"
    style={{
      backgroundColor: 'var(--bg-surface)',
      borderColor: 'var(--border-subtle)',
    }}
  >
    <summary className="flex items-center justify-between gap-2 cursor-pointer list-none">
      <div className="flex items-center gap-2">
        <Info className="w-4 h-4 text-[var(--accent-text)]" />
        <h3 className="font-semibold text-sm">{t('import.matrixSummary')}</h3>
      </div>
      <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
        {t('import.matrixToggle')}
      </span>
    </summary>
    <div className="divide-y mt-3" style={{ borderColor: 'var(--border-subtle)' }}>
      {EBOOK_FORMAT_MATRIX.map((row) => (
        <div
          key={row.ext}
          className="py-2.5 flex flex-col sm:flex-row sm:items-start justify-between gap-1.5 text-xs"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2 shrink-0 sm:w-52">
            <span className="font-bold font-mono">{row.ext}</span>
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0"
              style={
                row.level === 'full'
                  ? { backgroundColor: 'rgba(47,125,87,0.14)', color: 'var(--success)' }
                  : { backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }
              }
            >
              {row.level === 'full' && <CheckCircle2 className="w-2.5 h-2.5" />}
              {row.level === 'full' ? t('import.matrixFullSupport') : t('import.matrixBasicSupport')}
            </span>
          </div>
          <div className="flex-1 space-y-0.5">
            <div className="font-medium" style={{ color: 'var(--text-primary)' }}>
              {row.label}
            </div>
            <div style={{ color: 'var(--text-muted)' }}>{row.details}</div>
          </div>
        </div>
      ))}
    </div>
  </details>
);
