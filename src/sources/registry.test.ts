import { describe, expect, it } from 'vitest';
import { sourceRegistry } from './registry';
import type { BookSourceProvider } from './types';

describe('sourceRegistry', () => {
  it('registers built-in zh-public-domain and librivox providers', () => {
    const all = sourceRegistry.getAll();
    expect(all.length).toBeGreaterThanOrEqual(2);
    expect(sourceRegistry.get('zh-public-domain')?.id).toBe('zh-public-domain');
    expect(sourceRegistry.get('librivox')?.id).toBe('librivox');
    expect(sourceRegistry.get('missing-provider')).toBeUndefined();
  });

  it('supports registering and retrieving a custom provider', () => {
    const dummy: BookSourceProvider = {
      id: 'test-custom-registry-provider',
      name: 'Test Provider',
      description: 'desc',
      licenseNote: 'CC0',
      capabilities: ['featured'],
      getFeatured: async () => [],
      search: async () => [],
      resolveBook: async () => {
        throw new Error('not implemented');
      },
    };
    sourceRegistry.register(dummy);
    expect(sourceRegistry.get(dummy.id)).toBe(dummy);
  });
});
