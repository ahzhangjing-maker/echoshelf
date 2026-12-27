import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ensureCloudConsent,
  grantCloudConsent,
  hasCloudConsent,
  revokeAllCloudConsents,
} from './cloudConsent';

const originalLocalStorage = globalThis.localStorage;
const originalWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');

function installMemoryStorage() {
  const store = new Map<string, string>();
  const mock = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
  Object.defineProperty(globalThis, 'localStorage', { value: mock, configurable: true });
  return mock;
}

afterEach(() => {
  Object.defineProperty(globalThis, 'localStorage', {
    value: originalLocalStorage,
    configurable: true,
  });
  if (originalWindowDesc) {
    Object.defineProperty(globalThis, 'window', originalWindowDesc);
  } else {
    delete (globalThis as { window?: unknown }).window;
  }
  vi.restoreAllMocks();
});

describe('cloud consent gate (P1-17)', () => {
  it('remembers consent per service id and can revoke all', () => {
    installMemoryStorage();
    expect(hasCloudConsent('llm:api.openai.com')).toBe(false);
    grantCloudConsent('llm:api.openai.com');
    expect(hasCloudConsent('llm:api.openai.com')).toBe(true);
    expect(hasCloudConsent('tts:other')).toBe(false);
    revokeAllCloudConsents();
    expect(hasCloudConsent('llm:api.openai.com')).toBe(false);
  });

  it('does not throw in non-browser environments', () => {
    installMemoryStorage();
    expect(() =>
      ensureCloudConsent({
        serviceId: 'tts:compat:example.com',
        serviceLabel: 'TTS',
        host: 'example.com',
        dataSummary: 'text',
      })
    ).not.toThrow();
  });

  it('prompts on first use in a browser and respects decline', () => {
    installMemoryStorage();
    const confirm = vi.fn(() => false);
    Object.defineProperty(globalThis, 'window', {
      value: { confirm },
      configurable: true,
    });

    const request = {
      serviceId: 'tts:compat:api.example.com',
      serviceLabel: '云端 TTS',
      host: 'api.example.com',
      dataSummary: '待朗读文本',
    };

    expect(() => ensureCloudConsent(request)).toThrow(/已取消/);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(hasCloudConsent(request.serviceId)).toBe(false);

    confirm.mockReturnValue(true);
    expect(() => ensureCloudConsent(request)).not.toThrow();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(hasCloudConsent(request.serviceId)).toBe(true);

    // Subsequent calls use stored consent without prompting again.
    ensureCloudConsent(request);
    expect(confirm).toHaveBeenCalledTimes(2);
  });
});
