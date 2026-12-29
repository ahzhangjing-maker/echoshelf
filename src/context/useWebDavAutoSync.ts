import { bi } from '../i18n/bilingual';
import { useEffect, useRef } from 'react';
import { computeWebDavBackoffMs, shouldTriggerAutoWebDavSync } from './backupHelpers';
import type { LibraryStore } from './useLibraryStore';
import type { UiShell } from './useUiShell';

/**
 * Background WebDAV auto-sync scheduler (opt-in). Kept in its own module so the
 * sync lifecycle is independent from library state and playback wiring.
 *
 * - Refs keep the interval stable so frequent playback state updates never reset it.
 * - A debounced pass after library changes + periodic interval + visibility flush (keepalive).
 * - Exponential backoff (1m -> 5m -> 15m -> 60m) after consecutive failures.
 */
export function useWebDavAutoSync(store: LibraryStore, ui: UiShell) {
  const {
    books,
    collections,
    dailyStats,
    exportBackupPayload,
    history,
    notes,
    playQueue,
    setSettings,
    settings,
    settingsRef,
    voicePresets,
  } = store;
  const { showToast } = ui;

  const autoWebDavBusyRef = useRef(false);
  const autoWebDavFailureCountRef = useRef(0);
  const autoWebDavNextAllowedAtRef = useRef(0);
  const exportBackupPayloadRef = useRef(exportBackupPayload);
  exportBackupPayloadRef.current = exportBackupPayload;
  const runSilentWebDavPushRef = useRef<
    (reason?: 'interval' | 'debounce' | 'visibility') => Promise<void>
  >(async () => {});
  const webdavAutoSyncEnabled = settings.webdavConfig.enabled;
  const webdavAutoSyncFlag = settings.webdavConfig.autoSyncEnabled;
  const webdavAutoSyncEndpoint = settings.webdavConfig.endpointUrl;
  const webdavAutoSyncIntervalMin = settings.webdavConfig.autoSyncIntervalMin;

  useEffect(() => {
    if (!webdavAutoSyncEnabled || !webdavAutoSyncFlag || !webdavAutoSyncEndpoint.trim()) return;
    let disposed = false;

    const runSilentPush = async (
      reason: 'interval' | 'debounce' | 'visibility' = 'interval'
    ) => {
      if (disposed || autoWebDavBusyRef.current) return;
      const now = Date.now();
      if (now < autoWebDavNextAllowedAtRef.current) return;
      const cfg = settingsRef.current.webdavConfig;
      if (!shouldTriggerAutoWebDavSync(cfg, now)) return;
      autoWebDavBusyRef.current = true;
      try {
        const payload = await exportBackupPayloadRef.current();
        if (disposed) return;
        const { uploadBackupToWebDav } = await import('../sync/webdavSync');
        if (disposed) return;
        await uploadBackupToWebDav(cfg, payload, { keepalive: reason === 'visibility' });
        if (disposed) return;
        autoWebDavFailureCountRef.current = 0;
        autoWebDavNextAllowedAtRef.current = 0;
        setSettings((prev) => ({
          ...prev,
          webdavConfig: {
            ...prev.webdavConfig,
            lastSyncedAt: Date.now(),
          },
        }));
      } catch (err) {
        autoWebDavFailureCountRef.current += 1;
        const failures = autoWebDavFailureCountRef.current;
        autoWebDavNextAllowedAtRef.current = Date.now() + computeWebDavBackoffMs(failures);
        if (failures === 1 && !disposed) {
          const msg = err instanceof Error && err.message ? err.message : bi('未知错误', 'Unknown error');
          showToast(
            bi(
              `WebDAV 自动同步失败：${msg}（将自动退避重试）`,
              `WebDAV auto-sync failed: ${msg} (will retry with backoff)`
            ),
            'warning'
          );
        }
      } finally {
        autoWebDavBusyRef.current = false;
      }
    };
    runSilentWebDavPushRef.current = runSilentPush;

    const interval = window.setInterval(() => {
      void runSilentPush('interval');
    }, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void runSilentPush('visibility');
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    showToast,
    settingsRef,
    setSettings,
    webdavAutoSyncEnabled,
    webdavAutoSyncEndpoint,
    webdavAutoSyncFlag,
    webdavAutoSyncIntervalMin,
  ]);

  // Debounced sync after library data settles (does not touch the sync interval above).
  useEffect(() => {
    if (!webdavAutoSyncEnabled || !webdavAutoSyncFlag || !webdavAutoSyncEndpoint.trim()) return;
    const timer = window.setTimeout(() => {
      void runSilentWebDavPushRef.current('debounce');
    }, 20_000);
    return () => window.clearTimeout(timer);
  }, [
    books,
    collections,
    dailyStats,
    history,
    notes,
    playQueue,
    voicePresets,
    webdavAutoSyncEnabled,
    webdavAutoSyncEndpoint,
    webdavAutoSyncFlag,
  ]);
}
