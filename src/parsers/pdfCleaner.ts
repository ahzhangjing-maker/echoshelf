const PAGE_NUMBER_LINE_RE =
  /^(?:[-–—·•]\s*)?(?:page\s*\d+(?:\s*(?:of|\/)\s*\d+)?|\d+(?:\s*\/\s*\d+)?|第\s*\d+\s*页(?:\s*共\s*\d+\s*页)?)(?:\s*[-–—·•])?$/i;

function normalizeEdgeLine(line: string): string {
  return line
    .trim()
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/**
 * Strip repeated running headers/footers and standalone page numbers across extracted PDF pages.
 * Keeps short PDFs (< 3 pages) conservative: only standalone page number edges are removed.
 */
export function stripPdfHeadersAndFooters(pageTexts: readonly string[]): string[] {
  const splitPages = pageTexts.map((raw) =>
    raw
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
  );

  const nonEmptyPages = splitPages.filter((lines) => lines.length > 0);
  const topCounts = new Map<string, number>();
  const bottomCounts = new Map<string, number>();

  if (nonEmptyPages.length >= 3) {
    for (const lines of nonEmptyPages) {
      const first = lines[0];
      const last = lines[lines.length - 1];
      if (first.length <= 64) {
        const key = normalizeEdgeLine(first);
        topCounts.set(key, (topCounts.get(key) ?? 0) + 1);
      }
      if (lines.length > 1 && last.length <= 64) {
        const key = normalizeEdgeLine(last);
        bottomCounts.set(key, (bottomCounts.get(key) ?? 0) + 1);
      }
    }
  }

  const threshold = Math.max(3, Math.ceil(nonEmptyPages.length * 0.4));

  return splitPages.map((lines) => {
    if (lines.length === 0) return '';
    let start = 0;
    let end = lines.length;

    if (end - start > 1) {
      const first = lines[start];
      const normFirst = normalizeEdgeLine(first);
      if (
        PAGE_NUMBER_LINE_RE.test(first) ||
        (first.length <= 64 && (topCounts.get(normFirst) ?? 0) >= threshold)
      ) {
        start += 1;
      }
    }

    if (end - start > 1) {
      const last = lines[end - 1];
      const normLast = normalizeEdgeLine(last);
      if (
        PAGE_NUMBER_LINE_RE.test(last) ||
        (last.length <= 64 && (bottomCounts.get(normLast) ?? 0) >= threshold)
      ) {
        end -= 1;
      }
    }

    return lines.slice(start, end).join('\n');
  });
}
