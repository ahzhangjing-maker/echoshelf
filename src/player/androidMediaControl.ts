import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { NativeTrayAction } from '../utils/desktopBridge';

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
  handler: (action: NativeTrayAction) => void
): Promise<() => void> {
  if (!isAndroidMediaServiceAvailable()) return () => {};
  try {
    const handle = await MediaControl.addListener('mediaAction', ({ action }) => {
      if (action) handler(action);
    });
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}
