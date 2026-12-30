import type { Book } from '../types/book';
import { splitIntoSentences } from '../utils/format';

export interface MindMapChapterBranch {
  chapterIndex: number;
  title: string;
  keyPoints: string[];
}

export interface BookMindMapTree {
  bookTitle: string;
  author: string;
  branches: MindMapChapterBranch[];
}

function pickKeyPoints(rawText: string, maxPoints = 3): string[] {
  const sentences = splitIntoSentences(rawText || '')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => s.length >= 12 && s.length <= 160);
  if (sentences.length === 0) return [];
  if (sentences.length <= maxPoints) return sentences;

  // Deterministic spread: opening thesis, middle pivot, closing takeaway
  const indices = new Set<number>([
    0,
    Math.floor(sentences.length / 2),
    sentences.length - 1,
  ]);
  return Array.from(indices)
    .slice(0, maxPoints)
    .map((i) => sentences[i]);
}

/**
 * Build a deterministic, 100% offline hierarchical Mind Map tree from book chapters and texts.
 */
export function buildBookMindMapTree(
  book: Book,
  chapterTexts: ReadonlyArray<string>,
  maxChapters = 60
): BookMindMapTree {
  const branches: MindMapChapterBranch[] = [];
  const limit = Math.min(book.chapters.length, maxChapters);

  for (let i = 0; i < limit; i++) {
    const ch = book.chapters[i];
    const text = chapterTexts[i] ?? ch.textContent ?? '';
    branches.push({
      chapterIndex: i,
      title: ch.title || `Chapter ${i + 1}`,
      keyPoints: pickKeyPoints(text, 3),
    });
  }

  return {
    bookTitle: book.title,
    author: book.author,
    branches,
  };
}

/**
 * Export a BookMindMapTree as clean Markdown headings compatible with Markmap, XMind, and Obsidian Mind Map.
 */
export function exportMindMapToMarkdown(tree: BookMindMapTree): string {
  const lines: string[] = [
    '---',
    'markmap:',
    '  colorFreezeLevel: 2',
    '---',
    '',
    `# ${tree.bookTitle}${tree.author ? ` — ${tree.author}` : ''}`,
    '',
  ];

  for (const branch of tree.branches) {
    lines.push(`## ${branch.title}`);
    for (const pt of branch.keyPoints) {
      lines.push(`- ${pt}`);
    }
    lines.push('');
  }

  return `${lines.join('\n').trim()}\n`;
}
