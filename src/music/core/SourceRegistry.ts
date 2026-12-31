import type { MusicSourceConfig } from '../../types/music';
import type { MusicSourceAdapter } from './MusicTypes';
import { isSourceEnabled } from './MusicTypes';

export type AdapterFactory = (source: MusicSourceConfig) => MusicSourceAdapter | null;

/**
 * Central registry mapping MusicSourceConfig entries to concrete MusicSourceAdapter
 * instances (LX Music, MusicFree, Native Open, Local, OpenSubsonic, M3U, JSON).
 */
export class SourceRegistry {
  private readonly factories: AdapterFactory[] = [];

  registerFactory(factory: AdapterFactory): void {
    this.factories.push(factory);
  }

  resolveAdapter(source: MusicSourceConfig): MusicSourceAdapter | null {
    for (const factory of this.factories) {
      const adapter = factory(source);
      if (adapter) return adapter;
    }
    return null;
  }

  resolveEnabledAdapters(sources: readonly MusicSourceConfig[]): Array<{
    source: MusicSourceConfig;
    adapter: MusicSourceAdapter;
  }> {
    const out: Array<{ source: MusicSourceConfig; adapter: MusicSourceAdapter }> = [];
    for (const source of sources) {
      if (!isSourceEnabled(source)) continue;
      const adapter = this.resolveAdapter(source);
      if (adapter) out.push({ source, adapter });
    }
    return out;
  }
}

export const defaultSourceRegistry = new SourceRegistry();
