import type React from 'react';
import { translate } from '../i18n/index';
import {
  BookOpen,
  Compass,
  Download,
  ExternalLink,
  RefreshCw,
  Scale,
  ShieldCheck,
  X,
} from 'lucide-react';
import { GithubMark } from './GithubMark';
import { BrandLogo } from './BrandLogo';
import {
  ALTSTORE_SOURCE_URL,
  APP_VERSION,
  GITHUB_REPO,
  RELEASES_LATEST_URL,
  type AvailableUpdateInfo,
} from '../utils/updater';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useModalEscape } from '../hooks/useModalEscape';

interface AboutModalProps {
  open: boolean;
  onClose: () => void;
  onCheckUpdate: () => void;
  onReplayOnboarding: () => void;
  updateInfo?: AvailableUpdateInfo | null;
  onOpenUpdate?: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({
  open,
  onClose,
  onCheckUpdate,
  onReplayOnboarding,
  updateInfo,
  onOpenUpdate,
}) => {
  const { resolvedLocale } = useEchoShelf();
  useModalEscape(open, onClose);
  if (!open) return null;

  const hasUpdate = Boolean(updateInfo?.hasUpdate && !updateInfo.ignored);
  const downloadUrl = updateInfo?.directDownloadUrl || updateInfo?.releaseUrl || RELEASES_LATEST_URL;

  return (
    <div
      className="fixed inset-0 z-[72] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={translate(resolvedLocale, 'about.aboutEchoshelf')}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="echo-modal-panel w-full max-w-md p-6 space-y-5 relative overflow-hidden"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={translate(resolvedLocale, 'about.closeAboutDialog')}
          className="absolute top-4 right-4 p-2 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer transition-colors"
          style={{ color: 'var(--text-muted)' }}
        >
          <X className="w-4 h-4" />
        </button>

        {/* Brand Identity Lockup */}
        <div className="flex flex-col items-center text-center pt-1 space-y-2.5">
          <BrandLogo size={72} className="drop-shadow-sm" />
          <div>
            <h2 className="font-brand text-2xl font-bold tracking-tight">
              EchoShelf <span style={{ color: 'var(--accent-text)' }}>{translate(resolvedLocale, 'app.brandEcho')}</span>
            </h2>
            <p className="text-xs font-medium mt-1" style={{ color: 'var(--text-secondary)' }}>
              {translate(resolvedLocale, 'about.openSourceAiAudiobookWorkspace')}
            </p>
          </div>
          <p
            className="font-serif-editorial text-sm font-medium pt-0.5"
            style={{ color: 'var(--text-primary)' }}
          >
            {translate(resolvedLocale, 'about.everyBookDeservesAVoice')}
          </p>
          <span
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold font-tabular"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
          >
            <span>v{APP_VERSION}</span>
            <span>·</span>
            <span>MIT License</span>
          </span>
        </div>

        {/* Available update notice (side-loaded iOS builds update via a new IPA) */}
        {hasUpdate && updateInfo && (
          <div
            className="rounded-2xl border p-3 space-y-2 min-w-0 max-w-full"
            style={{ backgroundColor: 'var(--accent-soft)', borderColor: 'var(--accent)' }}
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>
                发现新版本 v{updateInfo.latestVersion}
              </span>
              <span className="text-[10px] font-mono" style={{ color: 'var(--text-secondary)' }}>
                v{updateInfo.currentVersion} → v{updateInfo.latestVersion}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onOpenUpdate && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenUpdate();
                  }}
                  className="echo-btn-primary !h-8 !text-xs"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>查看更新</span>
                </button>
              )}
              <a
                href={downloadUrl}
                target="_blank"
                rel="noreferrer"
                className="echo-btn-secondary !h-8 !text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>下载新版安装包</span>
              </a>
              {updateInfo.channel === 'capacitor-ios' && (
                <a
                  href={ALTSTORE_SOURCE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="echo-btn-secondary !h-8 !text-xs"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>AltStore 源</span>
                </a>
              )}
            </div>
          </div>
        )}

        {/* Core Principles */}
        <div className="space-y-2">
          <div
            className="flex items-start gap-2.5 p-3 rounded-2xl text-xs leading-relaxed"
            style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-secondary)' }}
          >
            <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--success)' }} />
            <span>
              <strong>{translate(resolvedLocale, 'about.localFirstZeroTelemetry')}</strong>
              {translate(resolvedLocale, 'about.noSignInRequiredZero')}
            </span>
          </div>
          <div
            className="flex items-start gap-2.5 p-3 rounded-2xl text-xs leading-relaxed"
            style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-secondary)' }}
          >
            <Scale className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--accent-text)' }} />
            <span>
              <strong>{translate(resolvedLocale, 'about.freeOpenSourceArchitecture')}</strong>
              {translate(resolvedLocale, 'about.builtWithReactTypescriptTauri')}
            </span>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onCheckUpdate();
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-white cursor-pointer hover:opacity-95 transition-opacity"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{translate(resolvedLocale, 'about.checkUpdates')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onReplayOnboarding();
            }}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)] transition-colors"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-primary)' }}
          >
            <Compass className="w-3.5 h-3.5" />
            <span>{translate(resolvedLocale, 'about.quickTour')}</span>
          </button>
        </div>

        <div
          className="flex items-center justify-between pt-3 border-t text-xs"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
        >
          <a
            href={`https://github.com/${GITHUB_REPO}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 hover:text-[var(--accent-text)] transition-colors"
          >
            <GithubMark className="w-3.5 h-3.5" />
            <span>{translate(resolvedLocale, 'about.githubRepository')}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={`https://github.com/${GITHUB_REPO}/blob/main/BRAND_GUIDELINES.md`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 hover:text-[var(--accent-text)] transition-colors"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{translate(resolvedLocale, 'about.brandGuidelines')}</span>
          </a>
        </div>
      </div>
    </div>
  );
};
