import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { NativeTrayAction } from '../utils/desktopBridge';
import { NativeTts } from './nativeTts';

interface MediaControlPluginAPI {
  updateNotification(options: {
    title: string;
    subtitle: string;
    isPlaying: boolean;
  }): Promise<void>;
  stopNotification(): Promise<void>;
  addListener(
    eventName: 'mediaAction',
    listenerFunc: (data: { action: NativeTrayAction }) => void
  ): Promise<PluginListenerHandle>;
}

const MediaControl = registerPlugin<MediaControlPluginAPI>('MediaControl');

export function isAndroidMediaServiceAvailable(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function updateAndroidMediaNotification(params: {
  title: string;
  subtitle: string;
  isPlaying: boolean;
}): Promise<void> {
  if (!isAndroidMediaServiceAvailable()) return;
  try {
    await MediaControl.updateNotification(params);
  } catch {
    // ignore
  }
}

export async function stopAndroidMediaNotification(): Promise<void> {
  if (!isAndroidMediaServiceAvailable()) return;
  try {
    await MediaControl.stopNotification();
  } catch {
    // ignore
  }
}

export async function listenAndroidMediaActions(
  handler: (action: NativeTrayAction, position?: number) => void
): Promise<() => void> {
  return listenMobileMediaActions(handler);
}

/**
 * Unified lock-screen / headset media action bridge for both Android (MediaControl)
 * and iOS (NativeTts emits MPRemoteCommandCenter actions).
 */
export async function listenMobileMediaActions(
  handler: (action: NativeTrayAction, position?: number) => void
): Promise<() => void> {
  if (!Capacitor.isNativePlatform()) return () => {};
  const isIos = Capacitor.getPlatform() === 'ios';
  const listener = (data: { action: string; position?: number }) => {
    if (!data?.action) return;
    if (typeof data.position === 'number' && Number.isFinite(data.position)) {
      handler(data.action as NativeTrayAction, data.position);
    } else {
      handler(data.action as NativeTrayAction);
    }
  };
  try {
    const handle = isIos
      ? await NativeTts.addListener('mediaAction', listener)
      : await MediaControl.addListener('mediaAction', listener);
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}
