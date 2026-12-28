import type React from 'react';
import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  APP_VERSION,
  checkForAppUpdate,
  detectClientChannel,
  installAppUpdate,
  RELEASES_LATEST_URL,
  type AvailableUpdateInfo,
  type UpdateProgress,
} from '../utils/updater';

interface UpdateModalProps {
  open: boolean;
  onClose: () => void;
  initialInfo: AvailableUpdateInfo | null;
  onUpdateChecked: (info: AvailableUpdateInfo) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  open,
  onClose,
  initialInfo,
  onUpdateChecked,
}) => {
  const [info, setInfo] = useState<AvailableUpdateInfo | null>(initialInfo);
  const [isChecking, setIsChecking] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [progress, setProgress] = useState<UpdateProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setInfo(initialInfo);
  }, [initialInfo]);

  const runCheck = async () => {
    setIsChecking(true);
    setError(null);
    try {
      const res = await checkForAppUpdate();
      setInfo(res);
      onUpdateChecked(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : '检查更新失败，请检查网络连接');
    } finally {
      setIsChecking(false);
    }
  };

  useEffect(() => {
    if (open && !info && !isChecking) {
      void runCheck();
    }
  }, [open]);

  if (!open) return null;

  const channel = info?.channel ?? detectClientChannel();
  const channelLabel =
    channel === 'tauri-desktop'
      ? '桌面原生客户端（支持一键下载并自动重启更新）'
      : channel === 'capacitor-android'
        ? 'Android 原生客户端（支持软件内下载并拉起覆盖安装）'
        : channel === 'capacitor-ios'
          ? 'iOS 原生客户端（下载新版 IPA 并通过 AltStore / SideStore / TrollStore 更新）'
          : 'Web / PWA 客户端（支持一键刷新热升级）';

  const handleInstall = async () => {
    if (!info) return;
    if (channel === 'web-pwa' && !info.pwaReady) {
      setError('新版本正在部署中，暂不支持一键热更新；请稍后重试或前往 GitHub Release 页面手动获取。');
      return;
    }
    setIsInstalling(true);
    setError(null);
    setProgress({ percent: 0, downloadedBytes: 0, totalBytes: 0, stage: 'downloading' });
    try {
      await installAppUpdate(info, (p) => setProgress(p));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : '自动更新中断，您可以点击下方备用按钮手动下载最新版安装包。'
      );
    } finally {
      setIsInstalling(false);
    }
  };

  const primaryBtnText =
    channel === 'tauri-desktop' && info?.canAutoInstall
      ? '立即下载并重启更新'
      : channel === 'capacitor-android' && info?.canAutoInstall
        ? '软件内下载并安装新版'
        : channel === 'web-pwa' && info?.pwaReady
          ? '立即刷新升级到最新版'
          : '前往下载新版安装包';

  return (
    <div
      className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={() => {
        if (!isInstalling) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative overflow-hidden w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-3xl border p-5 sm:p-6 space-y-4"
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
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-serif-editorial font-bold text-lg">
            <Sparkles className="w-5 h-5 text-[var(--accent)]" />
            <span>检查与软件内更新</span>
          </div>
          <button
            type="button"
            disabled={isInstalling}
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer disabled:opacity-40"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Channel & Version badge */}
        <div
          className="rounded-2xl p-3.5 text-xs flex flex-col gap-1"
          style={{ backgroundColor: 'var(--bg-app)', color: 'var(--text-secondary)' }}
        >
          <div className="flex items-center justify-between">
            <span>当前运行版本</span>
            <span className="font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
              v{APP_VERSION}
            </span>
          </div>
          <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            {channelLabel}
          </div>
        </div>

        {/* Checking spinner */}
        {isChecking && (
          <div className="py-8 flex flex-col items-center justify-center gap-2.5">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--accent)]" />
            <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
              正在连接 GitHub 检查最新版本...
            </span>
          </div>
        )}

        {/* Error banner */}
        {error && (
          <div
            className="p-3.5 rounded-2xl border text-xs flex items-start gap-2 leading-relaxed"
            style={{
              backgroundColor: 'rgba(200, 90, 50, 0.1)',
              borderColor: 'rgba(200, 90, 50, 0.35)',
            }}
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--accent)]" />
            <span>{error}</span>
          </div>
        )}

        {/* Result: Up to date */}
        {!isChecking && info && !info.hasUpdate && (
          <div className="py-5 text-center space-y-2">
            <CheckCircle2 className="w-10 h-10 mx-auto" style={{ color: 'var(--success)' }} />
            <div className="font-semibold text-sm">当前已是最新版本（v{info.latestVersion}）</div>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              你的 EchoShelf 已处于最新状态，祝你听书愉快！
            </p>
          </div>
        )}

        {/* Result: New version available */}
        {!isChecking && info && info.hasUpdate && (
          <div className="space-y-3.5">
            <div
              className="rounded-2xl border p-4 space-y-2"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent)',
              }}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm text-[var(--accent)]">
                  发现新版本 v{info.latestVersion}
                </span>
                <span className="text-[11px] font-mono" style={{ color: 'var(--text-secondary)' }}>
                  v{info.currentVersion} → v{info.latestVersion}
                </span>
              </div>
              {info.notes && (
                <div
                  className="text-xs leading-relaxed max-h-40 overflow-y-auto whitespace-pre-wrap pt-1"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {info.notes.slice(0, 800)}
                </div>
              )}
            </div>

            {/* Real-time download progress bar */}
            {progress && isInstalling && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {progress.stage === 'restarting'
                      ? '安装完成，正在重启应用...'
                      : progress.stage === 'installing'
                        ? channel === 'capacitor-android'
                          ? '下载完成，正在拉起系统安装器...'
                          : '正在校验签名并写入更新...'
                        : '正在下载更新包...'}
                  </span>
                  <span className="font-mono text-[11px]" style={{ color: 'var(--accent)' }}>
                    {progress.percent >= 0 ? `${progress.percent}%` : ''}
                    {progress.totalBytes > 0
                      ? ` (${formatBytes(progress.downloadedBytes)} / ${formatBytes(progress.totalBytes)})`
                      : ''}
                  </span>
                </div>
                <div
                  className="h-2 w-full rounded-full overflow-hidden"
                  style={{ backgroundColor: 'var(--bg-subtle)' }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-200"
                    style={{
                      width: `${Math.max(4, progress.percent >= 0 ? progress.percent : 50)}%`,
                      backgroundColor: 'var(--accent)',
                    }}
                  />
                </div>
              </div>
            )}

            <button
              type="button"
              disabled={isInstalling}
              onClick={() => void handleInstall()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white cursor-pointer disabled:opacity-60 hover:opacity-95"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {isInstalling ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{isInstalling ? '更新进行中，请稍候...' : primaryBtnText}</span>
            </button>
          </div>
        )}

        {/* Footer actions */}
        <div
          className="flex items-center justify-between pt-2 border-t text-xs"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <a
            href={info?.releaseUrl || RELEASES_LATEST_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 hover:underline"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>在 GitHub Releases 查看全部包</span>
            <ExternalLink className="w-3 h-3" />
          </a>

          <button
            type="button"
            disabled={isChecking || isInstalling}
            onClick={() => void runCheck()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-medium cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
            <span>重新检查</span>
          </button>
        </div>
      </div>
    </div>
  );
};
