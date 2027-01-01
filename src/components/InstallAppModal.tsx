import {
  Download,
  ExternalLink,
  Laptop,
  Package,
  Share,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import type React from 'react';
import { useMemo, useRef } from 'react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useModalEscape } from '../hooks/useModalEscape';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { RELEASES_LATEST_URL } from '../utils/updater';

interface InstallAppModalProps {
  open: boolean;
  onClose: () => void;
  canPromptPwa: boolean;
  onPromptPwa: () => void;
}

function detectPlatform(): 'ios' | 'android' | 'macos' | 'windows' | 'linux' {
  if (typeof navigator === 'undefined') return 'macos';
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua) || (ua.includes('mac') && 'ontouchend' in document)) {
    return 'ios';
  }
  if (ua.includes('android')) return 'android';
  if (ua.includes('win')) return 'windows';
  if (ua.includes('mac')) return 'macos';
  return 'linux';
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  open,
  onClose,
  canPromptPwa,
  onPromptPwa,
}) => {
  const { t } = useEchoShelf();
  const platform = useMemo(() => detectPlatform(), []);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalEscape(open, onClose);
  useModalFocusTrap(open, dialogRef);

  if (!open) return null;

  const installers = [
    {
      id: 'windows',
      name: t('installModal.windowsName'),
      formats: t('installModal.windowsFormats'),
      icon: Laptop,
    },
    {
      id: 'macos',
      name: t('installModal.macosName'),
      formats: t('installModal.macosFormats'),
      icon: Laptop,
    },
    {
      id: 'linux',
      name: t('installModal.linuxName'),
      formats: t('installModal.linuxFormats'),
      icon: Laptop,
    },
    {
      id: 'ios',
      name: t('installModal.iosName'),
      formats: t('installModal.iosFormats'),
      icon: Smartphone,
    },
    {
      id: 'android',
      name: t('installModal.androidName'),
      formats: t('installModal.androidFormats'),
      icon: Smartphone,
    },
    {
      id: 'offline-web',
      name: t('installModal.offlineWebName'),
      formats: t('installModal.offlineWebFormats'),
      icon: Package,
    },
  ];

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('installModal.title')}
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="echo-modal-panel relative overflow-hidden w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-5"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-serif-editorial font-bold text-lg">
            <Download className="w-5 h-5 text-[var(--accent-text)]" />
            <span>{t('installModal.title')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('installModal.close')}
            className="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Instant PWA Installation Section */}
        <section
          className="rounded-2xl border p-4 space-y-3"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="w-4 h-4 text-[var(--accent-text)]" />
            <span>{t('installModal.pwaTitle')}</span>
          </div>

          {canPromptPwa ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {t('installModal.pwaPromptDesc')}
              </p>
              <button
                type="button"
                onClick={onPromptPwa}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white shrink-0 cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {t('installModal.pwaInstallNow')}
              </button>
            </div>
          ) : platform === 'ios' ? (
            <div
              className="space-y-2 text-xs leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              <p className="font-medium" style={{ color: 'var(--text-primary)' }}>
                {t('installModal.iosSafariTitle')}
              </p>
              <ol className="list-decimal list-inside space-y-1">
                <li>
                  {t('installModal.iosSafariStep1Before')}{' '}
                  <Share className="inline w-3.5 h-3.5 mx-0.5 text-[var(--accent-text)]" />{' '}
                  {t('installModal.iosSafariStep1After')}
                </li>
                <li>{t('installModal.iosSafariStep2')}</li>
                <li>{t('installModal.iosSafariStep3')}</li>
              </ol>
            </div>
          ) : (
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              {t('installModal.desktopBrowserHint')}
            </p>
          )}
        </section>

        {/* Native Offline Installers via GitHub Releases */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">{t('installModal.nativeTitle')}</h3>
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {t('installModal.officialBuilds')}
            </span>
          </div>

          <div className="space-y-2">
            {installers.map((item) => {
              const Icon = item.icon;
              const isCurrentPlatform = item.id === platform;
              return (
                <a
                  key={item.id}
                  href={RELEASES_LATEST_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-3 p-3 rounded-2xl border transition-colors hover:border-[var(--accent)]"
                  style={{
                    backgroundColor: isCurrentPlatform ? 'var(--accent-soft)' : 'var(--bg-app)',
                    borderColor: isCurrentPlatform ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--accent-text)',
                      }}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs sm:text-sm font-semibold truncate">
                          {item.name}
                        </span>
                        {isCurrentPlatform && (
                          <span
                            className="px-1.5 py-0.5 rounded text-[10px] font-medium text-white shrink-0"
                            style={{ backgroundColor: 'var(--accent)' }}
                          >
                            {t('installModal.currentPlatform')}
                          </span>
                        )}
                      </div>
                      <div
                        className="text-[11px] truncate mt-0.5"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {item.formats}
                      </div>
                    </div>
                  </div>
                  <ExternalLink className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
                </a>
              );
            })}
          </div>

          <div
            className="rounded-2xl border p-3.5 text-[11px] leading-relaxed space-y-1.5"
            style={{
              backgroundColor: 'var(--bg-app)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              {t('installModal.warningTitle')}
            </div>
            <p>
              {t('installModal.warningIntroBefore')}{' '}
              <code className="font-mono">SHA256SUMS.txt</code>{' '}
              {t('installModal.warningIntroAfter')}
            </p>
            <ul className="list-disc list-inside space-y-0.5">
              <li>
                <strong>Windows</strong>: {t('installModal.warningWin')}
              </li>
              <li>
                <strong>macOS</strong>: {t('installModal.warningMacBefore')}{' '}
                <code className="font-mono">xattr -cr /Applications/EchoShelf.app</code>
              </li>
              <li>
                <strong>iOS</strong>: {t('installModal.warningIos')}
              </li>
              <li>
                <strong>Android</strong>: {t('installModal.warningAndroid')}
              </li>
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
};
