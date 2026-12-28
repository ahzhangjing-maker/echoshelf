import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export interface NativeVoiceInfo {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
}

interface NativeTtsPluginInterface {
  speak(options: {
    text: string;
    lang: string;
    rate: number;
    pitch: number;
    volume: number;
    voiceURI?: string;
    utteranceId: string;
    title?: string;
  }): Promise<void>;
  stop(): Promise<void>;
  getVoices(): Promise<{ voices: NativeVoiceInfo[] }>;
  addListener(
    eventName: 'utteranceDone',
    listenerFunc: (data: { utteranceId: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'utteranceError',
    listenerFunc: (data: { utteranceId: string; error: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'mediaAction',
    listenerFunc: (data: { action: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'ttsReady',
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
}

const NativeTts = registerPlugin<NativeTtsPluginInterface>('NativeTts');

export function isMobileNativeTtsAvailable(): boolean {
  if (!Capacitor.isNativePlatform()) return false;
  const platform = Capacitor.getPlatform();
  return platform === 'android' || platform === 'ios';
}

/** Backward-compatible alias covering both Android TextToSpeech and iOS AVSpeechSynthesizer */
export function isAndroidNativeTtsAvailable(): boolean {
  return isMobileNativeTtsAvailable();
}

export { NativeTts };
