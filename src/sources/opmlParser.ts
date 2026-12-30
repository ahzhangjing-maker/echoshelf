import type { Book } from '../types/book';
import { sanitizeRemoteHttpUrl } from '../utils/remoteUrlSafety';

export interface OpmlFeedEntry {
  title: string;
  xmlUrl: string;
  htmlUrl?: string;
}

const MAX_OPML_FEEDS = 50;

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function escapeXmlAttr(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Safely parses an OPML 1.0/2.0 podcast subscription document into sanitized RSS feed entries.
 * Deduplicates by xmlUrl, blocks unsafe/non-HTTP URLs, and caps batch size to 50 feeds.
 */
export function parseOpmlFeeds(rawXml: string): OpmlFeedEntry[] {
  const xml = rawXml.trim();
  if (!xml) return [];

  const seen = new Set<string>();
  const results: OpmlFeedEntry[] = [];

  const pushEntry = (rawUrl: string, rawTitle: string, rawHtmlUrl?: string) => {
    if (results.length >= MAX_OPML_FEEDS) return;
    const safeUrl = sanitizeRemoteHttpUrl(rawUrl.trim(), { allowLocal: true });
    if (!safeUrl || seen.has(safeUrl)) return;
    seen.add(safeUrl);
    const title = rawTitle.trim() || safeUrl;
    const htmlUrl = rawHtmlUrl
      ? (sanitizeRemoteHttpUrl(rawHtmlUrl.trim(), { allowLocal: true }) ?? undefined)
      : undefined;
    results.push({ title, xmlUrl: safeUrl, htmlUrl });
  };

  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(xml, 'text/xml');
      const parserError = doc.querySelector('parsererror');
      if (!parserError) {
        const outlines = Array.from(doc.querySelectorAll('outline[xmlUrl], outline[xmlurl]'));
        for (const el of outlines) {
          const xmlUrl = el.getAttribute('xmlUrl') || el.getAttribute('xmlurl') || '';
          const title = el.getAttribute('title') || el.getAttribute('text') || '';
          const htmlUrl = el.getAttribute('htmlUrl') || el.getAttribute('htmlurl') || undefined;
          if (xmlUrl) pushEntry(xmlUrl, title, htmlUrl);
        }
        return results;
      }
    } catch {
      // Fall through to attribute regex fallback
    }
  }

  // Regex fallback for non-DOM environments or slightly malformed OPML
  const outlineRe = /<outline\b([^>]*?)\/?>/gi;
  const attrRe = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null = null;
  while (true) {
    match = outlineRe.exec(xml);
    if (!match) break;
    const attrs: Record<string, string> = {};
    let aMatch: RegExpExecArray | null = null;
    attrRe.lastIndex = 0;
    while (true) {
      aMatch = attrRe.exec(match[1]);
      if (!aMatch) break;
      attrs[aMatch[1].toLowerCase()] = decodeXmlEntities(aMatch[2] ?? aMatch[3] ?? '');
    }
    if (attrs.xmlurl) {
      pushEntry(attrs.xmlurl, attrs.title || attrs.text || '', attrs.htmlurl);
    }
  }

  return results;
}

/**
 * Exports all subscribed RSS podcasts into a standards-compliant OPML 2.0 XML document.
 */
export function exportPodcastsToOpml(books: readonly Book[]): string {
  const feeds = books.filter((b) => b.sourceKind === 'rss' && Boolean(b.sourceUrl?.trim()));
  const now = new Date().toUTCString();
  const outlines = feeds
    .map((b) => {
      const title = escapeXmlAttr(b.title);
      const xmlUrl = escapeXmlAttr(b.sourceUrl!.trim());
      return `      <outline type="rss" text="${title}" title="${title}" xmlUrl="${xmlUrl}" />`;
    })
    .join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    '    <title>EchoShelf Podcast Subscriptions</title>',
    `    <dateCreated>${escapeXmlAttr(now)}</dateCreated>`,
    '  </head>',
    '  <body>',
    '    <outline text="Podcasts" title="Podcasts">',
    outlines,
    '    </outline>',
    '  </body>',
    '</opml>',
    '',
  ].join('\n');
}
