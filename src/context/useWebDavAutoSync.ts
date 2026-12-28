import { useEffect, useRef } from 'react';
import { shouldTriggerAutoWebDavSync } from './backupHelpers';
import { uploadBackupToWebDav } from '../sync/webdavSync';
import type { LibraryStore } from './useLibraryStore';

/**
 * Background WebDAV auto-sync scheduler (opt-in). Kept in its own module so the
 * sync lifecycle is independent from library state and playback wiring.
 */
export function useWebDavAutoSync(store: LibraryStore) {
  const { settings, settingsRef, setSettings, exportBackupPayload } = store;

  // Opt-in silent background WebDAV auto-sync scheduler (debounced, never interrupts playback)
  const autoWebDavBusyRef = useRef(false);
  useEffect(() => {
    const dav = settings.webdavConfig;
    if (!dav?.enabled || !dav.autoSyncEnabled || !dav.endpointUrl.trim()) return;

    const runSilentPush = async () => {
      if (autoWebDavBusyRef.current) return;
      if (!shouldTriggerAutoWebDavSync(settingsRef.current.webdavConfig, Date.now())) return;
      autoWebDavBusyRef.current = true;
      try {
        const payload = exportBackupPayload();
        await uploadBackupToWebDav(settingsRef.current.webdavConfig, payload);
        setSettings((prev) => ({
          ...prev,
          webdavConfig: {
            ...prev.webdavConfig,
            lastSyncedAt: Date.now(),
          },
        }));
      } catch {
        // Silent background retry next interval; never disturb active listening
      } finally {
        autoWebDavBusyRef.current = false;
      }
    };

    const interval = window.setInterval(() => {
      void runSilentPush();
    }, 60_000);
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void runSilentPush();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [
    exportBackupPayload,
    settings.webdavConfig.autoSyncEnabled,
    settings.webdavConfig.autoSyncIntervalMin,
    settings.webdavConfig.enabled,
    settings.webdavConfig.endpointUrl,
  ]);
}
