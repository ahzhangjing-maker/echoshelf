import type { Book } from '../types/book';

export type SourceCapability = 'featured' | 'search' | 'audio' | 'text' | 'rss';

export interface CatalogBookItem {
  id: string;
  providerId: string;
  title: string;
  author: string;
  description: string;
  language: string;
  tags: string[];
  coverUrl?: string;
  coverPalette: [string, string, string];
  durationLabel?: string;
  /** External identifier such as Internet Archive item identifier or RSS URL */
  externalId: string;
  sourceUrl?: string;
  license: string;
}

/**
 * Standard open-source plugin interface for EchoShelf book sources.
 * Contributors can implement this interface and register it in `src/sources/registry.ts`
 * to support Audiobookshelf, WebDAV, OPDS, Alist, or any lawful public catalog.
 */
export interface BookSourceProvider {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly homepage?: string;
  readonly licenseNote: string;
  readonly capabilities: SourceCapability[];

  getFeatured(): Promise<CatalogBookItem[]>;
  search(query: string): Promise<CatalogBookItem[]>;
  resolveBook(item: CatalogBookItem): Promise<Book>;
}

/**
 * JSON schema for user-supplied open catalog feeds (e.g. self-hosted WebDAV/Alist playlists).
 */
export interface CustomJsonBookSpec {
  title: string;
  author?: string;
  narrator?: string;
  description?: string;
  language?: string;
  coverUrl?: string;
  tags?: string[];
  chapters: {
    title: string;
    audioUrl?: string;
    durationSec?: number;
    textContent?: string;
  }[];
}
