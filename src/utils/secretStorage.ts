import type { PlayerSettings } from '../types/book';
import { isTauriDesktop } from './nativeFetch';

/**
 * Desktop credential storage bridge.
 *
 * Only these four whitelisted slots are ever moved out of `localStorage` into the
 * OS keychain (macOS Keychain / Windows Credential Manager / Linux Secret Service).
 * Web / PWA / mobile builds keep using localStorage as before; neither exported
 * backups nor WebDAV snapshots contain credentials.
 */
export const SECRET_KEYS = [
  'tts.compatApiKey',
  'ai.apiKey',
  'webdav.password',
  'abs.apiToken',
] as const;

export type SecretKey = (typeof SECRET_KEYS)[number];
export type SecretMap = Record<SecretKey, string>;
export interface SecretDiff {
  key: SecretKey;
  value: string;
}

interface SecretSlot {
  key: SecretKey;
  read: (settings: Partial<PlayerSettings>) => string;
  write: (settings: PlayerSettings, value: string) => PlayerSettings;
}

export const SECRET_SLOTS: readonly SecretSlot[] = [
  {
    key: 'tts.compatApiKey',
    read: (s) => s.ttsConfig?.compatApiKey ?? '',
    write: (s, value) => ({ ...s, ttsConfig: { ...s.ttsConfig, compatApiKey: value } }),
  },
  {
    key: 'ai.apiKey',
    read: (s) => s.aiConfig?.apiKey ?? '',
    write: (s, value) => ({ ...s, aiConfig: { ...s.aiConfig, apiKey: value } }),
  },
  {
    key: 'webdav.password',
    read: (s) => s.webdavConfig?.password ?? '',
    write: (s, value) => ({ ...s, webdavConfig: { ...s.webdavConfig, password: value } }),
  },
  {
    key: 'abs.apiToken',
    read: (s) => s.audiobookshelfConfig?.apiToken ?? '',
    write: (s, value) => ({
      ...s,
      audiobookshelfConfig: { ...s.audiobookshelfConfig, apiToken: value },
    }),
  },
];

export function emptySecretMap(): SecretMap {
  return {
    'tts.compatApiKey': '',
    'ai.apiKey': '',
    'webdav.password': '',
    'abs.apiToken': '',
  };
}

export function extractSettingsSecrets(settings: Partial<PlayerSettings>): SecretMap {
  const out = emptySecretMap();
  for (const slot of SECRET_SLOTS) out[slot.key] = slot.read(settings);
  return out;
}

/** Return a copy of settings with every keychain-managed secret blanked out. */
export function stripSettingsSecrets<T extends Partial<PlayerSettings>>(settings: T): T {
  let out: Partial<PlayerSettings> = settings;
  for (const slot of SECRET_SLOTS) {
    if (slot.read(out) !== '') {
      out = slot.write(out as PlayerSettings, '');
    }
  }
  return out as T;
}

/** Merge keychain secrets into settings (non-empty secrets win). */
export function applySettingsSecrets(
  settings: PlayerSettings,
  secrets: Partial<SecretMap>
): PlayerSettings {
  let out = settings;
  for (const slot of SECRET_SLOTS) {
    const value = secrets[slot.key];
    if (typeof value === 'string' && value !== '') out = slot.write(out, value);
  }
  return out;
}

/** Only the slots whose value actually changed between two settings snapshots. */
export function diffSettingsSecrets(
  previous: Partial<PlayerSettings>,
  next: Partial<PlayerSettings>
): SecretDiff[] {
  const diffs: SecretDiff[] = [];
  for (const slot of SECRET_SLOTS) {
    const prev = slot.read(previous);
    const curr = slot.read(next);
    if (prev !== curr) diffs.push({ key: slot.key, value: curr });
  }
  return diffs;
}

export interface KeychainBridge {
  get: (key: SecretKey) => Promise<string | null>;
  set: (key: SecretKey, value: string) => Promise<void>;
}

let bridgeOverride: KeychainBridge | null = null;

/** Override the native bridge (used by unit tests; pass null to restore). */
export function setKeychainBridgeForTests(bridge: KeychainBridge | null): void {
  bridgeOverride = bridge;
}

async function getBridge(): Promise<KeychainBridge | null> {
  if (bridgeOverride) return bridgeOverride;
  if (!isTauriDesktop()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return {
      get: (key) => invoke<string | null>('keychain_get_secret', { key }),
      set: (key, value) => invoke<void>('keychain_set_secret', { key, value }),
    };
  } catch {
    return null;
  }
}

/** Read all four slots from the OS keychain. Returns null when unavailable. */
export async function readKeychainSecrets(): Promise<SecretMap | null> {
  const bridge = await getBridge();
  if (!bridge) return null;
  try {
    const entries = await Promise.all(
      SECRET_KEYS.map(async (key) => [key, (await bridge.get(key)) ?? ''] as const)
    );
    const out = emptySecretMap();
    for (const [key, value] of entries) out[key] = value;
    return out;
  } catch {
    return null;
  }
}

/** Write a single secret (empty string deletes the keychain entry). */
export async function writeKeychainSecret(key: SecretKey, value: string): Promise<boolean> {
  const bridge = await getBridge();
  if (!bridge) return false;
  try {
    await bridge.set(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Persist only the secret slots that changed between two settings snapshots. */
export async function syncKeychainSecrets(
  previous: Partial<PlayerSettings>,
  next: Partial<PlayerSettings>
): Promise<boolean> {
  const diffs = diffSettingsSecrets(previous, next);
  if (diffs.length === 0) return true;
  const bridge = await getBridge();
  if (!bridge) return false;
  try {
    for (const diff of diffs) await bridge.set(diff.key, diff.value);
    return true;
  } catch {
    return false;
  }
}
