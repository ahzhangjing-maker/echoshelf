import { ArrowUpRight, Copy, Download, ExternalLink, RefreshCw } from 'lucide-react';
import type React from 'react';
import { useState } from 'react';
import { useEchoShelf } from '../../context/EchoShelfContext';
import {
  ALTSTORE_SOURCE_URL,
  APP_VERSION,
  type AvailableUpdateInfo,
  checkForAppUpdate,
  detectClientChannel,
  isUpdateVersionIgnored,
  RELEASES_LATEST_URL,
  setIgnoredUpdateVersion,
} from '../../utils/updater';

interface SettingsUpdateSectionProps {
  currentUpdateInfo: AvailableUpdateInfo | null;
  onApplyUpdateInfo: (next: AvailableUpdateInfo | null) => void;
  onOpenUpdate: () => void;
  onOpenInstall?: () => void;
  renderSectionTitle: (title: string, subtitle?: string) => React.ReactNode;
}

export const SettingsUpdateSection: React.FC<SettingsUpdateSectionProps> = ({
  currentUpdateInfo,
  onApplyUpdateInfo,
  onOpenUpdate,
  onOpenInstall,
  renderSectionTitle,
}) => {
  const { settings, updateSettings, showToast, t } = useEchoShelf();
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);

  const clientChannel = detectClientChannel();
  const isIosClient = clientChannel === 'capacitor-ios';
  const updateAvailable = Boolean(currentUpdateInfo?.hasUpdate && !currentUpdateInfo?.ignored);
  const updateLatestVersion = currentUpdateInfo?.latestVersion || null;
  const updateDownloadUrl =
    currentUpdateInfo?.directDownloadUrl || currentUpdateInfo?.releaseUrl || RELEASES_LATEST_URL;

  const handleCheckUpdate = async (force = false) => {
    if (isCheckingUpdate) return;
    setIsCheckingUpdate(true);
    try {
      const res = await checkForAppUpdate({ force });
      const next: AvailableUpdateInfo = {
        ...res,
        ignored: res.hasUpdate && isUpdateVersionIgnored(res.latestVersion),
      };
      onApplyUpdateInfo(next);
      if (!next.hasUpdate) {
        showToast(t('settings.toastUpToDate', { version: APP_VERSION }), 'success');
      } else if (next.ignored) {
        showToast(t('settings.toastIgnored', { version: next.latestVersion }), 'info');
      } else {
        showToast(t('settings.toastFound', { version: next.latestVersion }), 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : t('updateModal.checkFailed'), 'error');
    } finally {
      setIsCheckingUpdate(false);
    }
  };

  const handleIgnoreUpdate = () => {
    if (!updateLatestVersion) return;
    setIgnoredUpdateVersion(updateLatestVersion);
    onApplyUpdateInfo(currentUpdateInfo ? { ...currentUpdateInfo, ignored: true } : null);
    showToast(t('settings.toastIgnored', { version: updateLatestVersion }), 'info');
  };

  const handleRestoreUpdate = () => {
    setIgnoredUpdateVersion(null);
    onApplyUpdateInfo(currentUpdateInfo ? { ...currentUpdateInfo, ignored: false } : null);
    showToast(t('settings.toastRestored'), 'info');
  };

  const handleCopyAltStoreSource = async () => {
    const { copyTextToClipboard } = await import('../../utils/exportHelper');
    const ok = await copyTextToClipboard(ALTSTORE_SOURCE_URL);
    showToast(
      ok ? t('settings.toastCopiedAltStore') : t('settings.toastCopyAltStoreFailed'),
      ok ? 'success' : 'error'
    );
  };

  return (
    <div className="space-y-5 min-w-0 max-w-full">
      {renderSectionTitle(t('settings.navUpdate'), t('settings.updateSubtitle'))}

      <div
        className="rounded-xl border p-4 space-y-3 w-full min-w-0 max-w-lg"
        style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-start justify-between gap-2 min-w-0">
          <div className="min-w-0">
            <div className="text-sm font-bold">{t('mini.title')}</div>
            <div className="text-xs mt-0.5 font-tabular" style={{ color: 'var(--text-muted)' }}>
              {t('settings.currentVersionLabel', { version: APP_VERSION })}
            </div>
          </div>
          {updateAvailable && updateLatestVersion && (
            <span
              className="text-xs px-2.5 py-1 rounded-full font-semibold shrink-0"
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent-text)',
              }}
            >
              {t('update.newVersionShort', { version: updateLatestVersion })}
            </span>
          )}
          {currentUpdateInfo?.ignored && (
            <span
              className="text-[11px] px-2 py-1 rounded-full font-medium shrink-0"
              style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
            >
              {t('settings.ignoredBadge', { version: currentUpdateInfo.latestVersion })}
            </span>
          )}
        </div>

        {isCheckingUpdate && (
          <div
            className="flex items-center gap-1.5 text-xs"
            style={{ color: 'var(--text-secondary)' }}
          >
            <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
            <span>{t('settings.checkingReleases')}</span>
          </div>
        )}

        {!isCheckingUpdate && currentUpdateInfo && (
          <div
            className="text-xs leading-relaxed break-words"
            style={{ color: 'var(--text-secondary)' }}
          >
            {updateAvailable && updateLatestVersion
              ? t('settings.updateFoundDesc', {
                  latest: updateLatestVersion,
                  current: APP_VERSION,
                })
              : currentUpdateInfo.ignored
                ? t('settings.updateIgnoredDesc', {
                    version: currentUpdateInfo.latestVersion,
                  })
                : t('settings.updateUpToDateDesc', {
                    version: currentUpdateInfo.latestVersion,
                  })}
          </div>
        )}

        {updateAvailable && updateLatestVersion && (
          <div
            className="rounded-lg border p-3 space-y-2 min-w-0 max-w-full"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="text-xs font-semibold">{t('settings.updateEntryTitle')}</div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onOpenUpdate}
                className="echo-btn-primary !h-9 !text-xs"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>{t('settings.viewUpdateDetails')}</span>
              </button>
              <a
                href={updateDownloadUrl}
                target="_blank"
                rel="noreferrer"
                className="echo-btn-secondary !h-9 !text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>
                  {isIosClient
                    ? t('updateModal.downloadLatestIpa')
                    : t('updateModal.goDownloadNew')}
                </span>
              </a>
              {isIosClient && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopyAltStoreSource()}
                    className="echo-btn-secondary !h-9 !text-xs"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{t('settings.copyAltStoreShort')}</span>
                  </button>
                  <a
                    href={ALTSTORE_SOURCE_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="echo-btn-secondary !h-9 !text-xs"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{t('updateModal.openAltStoreSource')}</span>
                  </a>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleIgnoreUpdate}
                className="text-[11px] underline cursor-pointer"
                style={{ color: 'var(--text-muted)' }}
              >
                {t('updateModal.ignoreVersion', { version: updateLatestVersion })}
              </button>
            </div>
          </div>
        )}

        {currentUpdateInfo?.ignored && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span style={{ color: 'var(--text-muted)' }}>
              {t('settings.updateIgnoredShortDesc', {
                version: currentUpdateInfo.latestVersion,
              })}
            </span>
            <button
              type="button"
              onClick={handleRestoreUpdate}
              className="underline cursor-pointer"
              style={{ color: 'var(--accent-text)' }}
            >
              {t('settings.restoreReminderShort')}
            </button>
          </div>
        )}

        {isIosClient && (
          <div
            className="rounded-lg border p-3 space-y-2 min-w-0 max-w-full"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="text-xs font-semibold">{t('updateModal.iosGuideTitle')}</div>
            <p
              className="text-[11px] leading-relaxed break-words"
              style={{ color: 'var(--text-muted)' }}
            >
              {t('settings.iosUpdateDesc')}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={updateDownloadUrl}
                target="_blank"
                rel="noreferrer"
                className="echo-btn-secondary !h-9 !text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t('updateModal.downloadLatestIpa')}</span>
              </a>
              <button
                type="button"
                onClick={() => void handleCopyAltStoreSource()}
                className="echo-btn-secondary !h-9 !text-xs"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{t('updateModal.copyAltStoreSource')}</span>
              </button>
              <a
                href={ALTSTORE_SOURCE_URL}
                target="_blank"
                rel="noreferrer"
                className="echo-btn-secondary !h-9 !text-xs"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{t('updateModal.openAltStoreSource')}</span>
              </a>
            </div>
            <div className="text-[11px] font-mono break-all" style={{ color: 'var(--text-muted)' }}>
              {ALTSTORE_SOURCE_URL}
            </div>
          </div>
        )}

        <label className="flex items-start gap-2 text-xs cursor-pointer min-w-0 max-w-full">
          <input
            type="checkbox"
            checked={settings.autoCheckUpdate ?? true}
            onChange={(e) => updateSettings({ autoCheckUpdate: e.target.checked })}
            className="w-4 h-4 accent-[var(--accent)] cursor-pointer shrink-0"
          />
          <span>{t('settings.autoCheckUpdateLabel')}</span>
        </label>

        <div className="pt-1 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isCheckingUpdate}
            onClick={() => void handleCheckUpdate(true)}
            className="echo-btn-primary !h-9 !text-xs disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
            <span>
              {isCheckingUpdate ? t('settings.checkingShort') : t('settings.checkUpdateNow')}
            </span>
          </button>
          {onOpenInstall && (
            <button
              type="button"
              onClick={onOpenInstall}
              className="echo-btn-secondary !h-9 !text-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('settings.clientDownloads')}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
