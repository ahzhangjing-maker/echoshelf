import type React from 'react';
import { Capacitor } from '@capacitor/core';
import {
  FileText,
  FolderSearch,
  FolderUp,
  HardDrive,
  Loader2,
  Shield,
  Sparkles,
} from 'lucide-react';
import { useEchoShelf } from '../../context/EchoShelfContext';
import { ImportCapabilityMatrix } from './ImportSourceTabs';

export interface LocalEbookImportPanelProps {
  isDesktop: boolean;
  isImporting: boolean;
  isDragging: boolean;
  importProgressText: string;
  customTitle: string;
  customAuthor: string;
  normalizeText: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  onDesktopFolderScan: () => void;
  onSetDragging: (dragging: boolean) => void;
  onProcessFiles: (files: FileList | File[]) => void;
  onChangeCustomTitle: (value: string) => void;
  onChangeCustomAuthor: (value: string) => void;
  onChangeNormalizeText: (value: boolean) => void;
}

export const LocalEbookImportPanel: React.FC<LocalEbookImportPanelProps> = ({
  isDesktop,
  isImporting,
  isDragging,
  importProgressText,
  customTitle,
  customAuthor,
  normalizeText,
  fileInputRef,
  onDesktopFolderScan,
  onSetDragging,
  onProcessFiles,
  onChangeCustomTitle,
  onChangeCustomAuthor,
  onChangeNormalizeText,
}) => {
  const { t } = useEchoShelf();
  return (
    <div className="space-y-5">
      {isDesktop && (
        <section
          className="rounded-3xl border p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--accent)',
          }}
        >
          <div className="space-y-1">
            <div
              className="inline-flex items-center gap-1.5 text-xs font-semibold"
              style={{ color: 'var(--accent-text)' }}
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>{t('import.desktopBadge')}</span>
            </div>
            <h3 className="font-serif-editorial text-lg font-bold">
              {t('import.desktopScanTitle')}
            </h3>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {t('import.desktopScanDesc')}
            </p>
          </div>
          <button
            type="button"
            disabled={isImporting}
            onClick={onDesktopFolderScan}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl text-sm font-semibold text-white shrink-0 cursor-pointer hover:opacity-95 disabled:opacity-60 shadow-sm"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {isImporting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FolderSearch className="w-4 h-4" />
            )}
            <span>{t('import.desktopPickFolderBtn')}</span>
          </button>
        </section>
      )}

      <div className="echo-card p-5 sm:p-6 space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-serif-editorial text-xl font-bold">
              {t('import.localDragTitle')}
            </h2>
            <p className="text-xs sm:text-sm mt-1" style={{ color: 'var(--text-secondary)' }}>
              {t('import.localDragDesc')}
            </p>
          </div>
          <span
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs shrink-0"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
          >
            <Shield className="w-3.5 h-3.5 text-[var(--success)]" />
            <span>{t('import.localOfflineBadge')}</span>
          </span>
        </div>

        {/* Drag & Drop Zone */}
        <div
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            onSetDragging(true);
          }}
          onDragLeave={() => onSetDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            onSetDragging(false);
            onProcessFiles(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          className="rounded-2xl border-2 border-dashed p-8 sm:p-10 text-center cursor-pointer transition-all hover:border-[var(--accent)]"
          style={{
            borderColor: isDragging ? 'var(--accent)' : 'var(--border-strong)',
            backgroundColor: isDragging ? 'var(--accent-soft)' : 'var(--bg-app)',
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={
              Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android'
                ? '*/*'
                : '.txt,.epub,.pdf,.docx,.mobi,.prc,.json'
            }
            onChange={(e) => {
              if (e.target.files) onProcessFiles(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />

          {isImporting ? (
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="w-8 h-8 animate-spin text-[var(--accent-text)]" />
              <p className="text-sm font-medium">
                {importProgressText || t('import.localParsingFallback')}
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3">
              <div
                className="w-14 h-14 rounded-2xl flex items-center justify-center"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
              >
                <FolderUp className="w-7 h-7" />
              </div>
              <div>
                <p className="font-semibold text-base">{t('import.localDropHeadline')}</p>
                <p className="text-xs mt-1.5" style={{ color: 'var(--text-muted)' }}>
                  {t('import.localDropFormats')}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Optional metadata overrides */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            value={customTitle}
            onChange={(e) => onChangeCustomTitle(e.target.value)}
            placeholder={t('import.customTitlePlaceholder')}
            className="w-full px-3.5 py-2 rounded-xl border text-xs outline-none"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
          <input
            type="text"
            value={customAuthor}
            onChange={(e) => onChangeCustomAuthor(e.target.value)}
            placeholder={t('import.customAuthorPlaceholder')}
            className="w-full min-w-0 px-3.5 py-2 rounded-xl border text-xs outline-none"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
        </div>

        <label
          className="flex items-start gap-2 text-xs cursor-pointer select-none"
          style={{ color: 'var(--text-secondary)' }}
        >
          <input
            type="checkbox"
            checked={normalizeText}
            onChange={(e) => onChangeNormalizeText(e.target.checked)}
            className="mt-0.5 accent-[var(--accent)] cursor-pointer shrink-0"
          />
          <span>{t('import.normalizeTextLabel')}</span>
        </label>

        {/* Quick Capabilities */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="p-3.5 rounded-2xl" style={{ backgroundColor: 'var(--bg-elevated)' }}>
            <div className="flex items-center gap-2 font-medium text-xs mb-1">
              <FileText className="w-4 h-4 text-[var(--accent-text)]" />
              <span>{t('import.capFormatsTitle')}</span>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {t('import.capFormatsDesc')}
            </p>
          </div>
          <div className="p-3.5 rounded-2xl" style={{ backgroundColor: 'var(--bg-elevated)' }}>
            <div className="flex items-center gap-2 font-medium text-xs mb-1">
              <Sparkles className="w-4 h-4 text-[var(--accent-text)]" />
              <span>{t('import.capAiTitle')}</span>
            </div>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              {t('import.capAiDesc')}
            </p>
          </div>
        </div>
      </div>

      <ImportCapabilityMatrix t={t} />
    </div>
  );
};
