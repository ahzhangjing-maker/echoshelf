import type React from 'react';
import { useEffect, useState } from 'react';
import { useModalEscape } from '../hooks/useModalEscape';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import { copyTextToClipboard } from '../utils/exportHelper';
import {
  ALTSTORE_SOURCE_URL,
  APP_VERSION,
  checkForAppUpdate,
  detectClientChannel,
  installAppUpdate,
  RELEASES_LATEST_URL,
  setIgnoredUpdateVersion,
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

  useModalEscape(open && !isInstalling, onClose);

  useEffect(() => {
    setInfo(initialInfo);
  }, [initialInfo]);

  const runCheck = async () => {
    setIsChecking(true);
    setError(null);
    try {
      const res = await checkForAppUpdate({ force: true });
      setInfo(res);
      onUpdateChecked(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : '检查更新失败，请检查网络连接');
    } finally {
      setIsChecking(false);
    }
  };

  const handleIgnoreVersion = () => {
    if (!info?.latestVersion) return;
    setIgnoredUpdateVersion(info.latestVersion);
    const next: AvailableUpdateInfo = { ...info, ignored: true };
    setInfo(next);
    onUpdateChecked(next);
  };

  const handleRestoreVersion = () => {
    setIgnoredUpdateVersion(null);
    if (!info) return;
    const next: AvailableUpdateInfo = { ...info, ignored: false };
    setInfo(next);
    onUpdateChecked(next);
  };

  const handleCopyAltStoreSource = async () => {
    const ok = await copyTextToClipboard(ALTSTORE_SOURCE_URL);
    setError(ok ? null : `复制失败，请手动复制 AltStore 源地址：${ALTSTORE_SOURCE_URL}`);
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

  const isIosClient = channel === 'capacitor-ios';
  const hasVisibleUpdate = Boolean(info?.hasUpdate && !info?.ignored);

  const primaryBtnText =
    channel === 'tauri-desktop' && info?.canAutoInstall
      ? '立即下载并重启更新'
      : channel === 'capacitor-android' && info?.canAutoInstall
        ? '软件内下载并安装新版'
        : channel === 'web-pwa' && info?.pwaReady
          ? '立即刷新升级到最新版'
          : isIosClient
            ? '下载新版 IPA（AltStore / SideStore 覆盖安装）'
            : '前往下载新版安装包';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="检查与软件内更新"
      className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={() => {
        if (!isInstalling) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="echo-modal-panel relative overflow-hidden w-full max-w-lg max-h-[88vh] overflow-y-auto p-5 sm:p-6 space-y-4"
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-serif-editorial font-bold text-lg">
            <Sparkles className="w-5 h-5 text-[var(--accent-text)]" />
            <span>检查与软件内更新</span>
          </div>
          <button
            type="button"
            disabled={isInstalling}
            onClick={onClose}
            aria-label="关闭"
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
            <Loader2 className="w-6 h-6 animate-spin text-[var(--accent-text)]" />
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
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--accent-text)]" />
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
        {!isChecking && info && hasVisibleUpdate && (
          <div className="space-y-3.5">
            <div
              className="rounded-2xl border p-4 space-y-2"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent)',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-sm text-[var(--accent-text)]">
                  发现新版本 v{info.latestVersion}
                </span>
                <span className="text-[11px] font-mono" style={{ color: 'var(--text-secondary)' }}>
                  v{info.currentVersion} → v{info.latestVersion}
                </span>
              </div>
              {info.notes && (
                <div
                  className="text-xs leading-relaxed max-h-40 overflow-y-auto whitespace-pre-wrap pt-1 break-words"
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
                  <span className="font-mono text-[11px]" style={{ color: 'var(--accent-text)' }}>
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

            {isIosClient && (
              <div
                className="rounded-2xl border p-3.5 space-y-2.5 text-xs min-w-0 max-w-full"
                style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
              >
                <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  iOS 侧载版更新说明
                </div>
                <p className="text-[11px] leading-relaxed break-words" style={{ color: 'var(--text-muted)' }}>
                  iOS 侧载 .ipa 不支持静默自更新。请下载新版 IPA 后使用 AltStore / SideStore 或 iloader
                  覆盖安装；也可将下方源地址添加到 AltStore / SideStore 中直接更新。
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={info.directDownloadUrl || RELEASES_LATEST_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="echo-btn-secondary !h-8 !text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>下载最新 IPA</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyAltStoreSource()}
                    className="echo-btn-secondary !h-8 !text-xs"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>复制 AltStore 源地址</span>
                  </button>
                  <a
                    href={ALTSTORE_SOURCE_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="echo-btn-secondary !h-8 !text-xs"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>打开 AltStore 源</span>
                  </a>
                </div>
                <div className="text-[10px] font-mono break-all" style={{ color: 'var(--text-muted)' }}>
                  {ALTSTORE_SOURCE_URL}
                </div>
              </div>
            )}

            <div className="flex justify-center">
              <button
                type="button"
                onClick={handleIgnoreVersion}
                className="text-[11px] underline cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                忽略此版本（不再提醒 v{info.latestVersion}）
              </button>
            </div>
          </div>
        )}

        {/* Result: Ignored version */}
        {!isChecking && info && info.hasUpdate && info.ignored && (
          <div
            className="rounded-2xl border p-4 space-y-3 text-xs min-w-0 max-w-full"
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
          >
            <div className="font-semibold text-sm" style={{ color: 'var(--text-primary)' }}>
              已忽略新版本 v{info.latestVersion} 的提醒
            </div>
            <p className="text-[11px] leading-relaxed break-words" style={{ color: 'var(--text-muted)' }}>
              你仍可手动下载新版安装包，或恢复该版本的更新提醒。
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={info.directDownloadUrl || info.releaseUrl || RELEASES_LATEST_URL}
                target="_blank"
                rel="noreferrer"
                className="echo-btn-secondary !h-9 !text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isIosClient ? '下载最新 IPA' : '前往下载新版'}</span>
              </a>
              {isIosClient && (
                <button
                  type="button"
                  onClick={() => void handleCopyAltStoreSource()}
                  className="echo-btn-secondary !h-9 !text-xs"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>复制 AltStore 源地址</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleRestoreVersion}
                className="text-[11px] underline cursor-pointer"
                style={{ color: 'var(--accent-text)' }}
              >
                恢复更新提醒
              </button>
            </div>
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
