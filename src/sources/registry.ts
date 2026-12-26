import type { BookSourceProvider } from './types';
import { LibriVoxArchiveProvider } from './librivoxProvider';
import { ZhPublicDomainProvider } from './zhPublicDomainProvider';

/**
 * Central plugin registry for all book source providers.
 * Third-party open-source contributors can register custom providers here
 * (e.g., Audiobookshelf, WebDAV, OPDS, Alist) without touching player code.
 */
class BookSourceRegistry {
  private providers = new Map<string, BookSourceProvider>();

  register(provider: BookSourceProvider): void {
    this.providers.set(provider.id, provider);
  }

  get(id: string): BookSourceProvider | undefined {
    return this.providers.get(id);
  }

  getAll(): BookSourceProvider[] {
    return Array.from(this.providers.values());
  }
}

export const sourceRegistry = new BookSourceRegistry();
sourceRegistry.register(new ZhPublicDomainProvider());
sourceRegistry.register(new LibriVoxArchiveProvider());
