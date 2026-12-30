import { describe, expect, it } from 'vitest';
import type { Book } from '../types/book';
import { pickRandomBook } from './randomBookPicker';

describe('pickRandomBook', () => {
  it('prefers unfinished books and excludes the currently active book when possible', () => {
    const books = [
      { id: 'b1', title: 'Done', progress: { percent: 100 } },
      { id: 'b2', title: 'Active', progress: { percent: 40 } },
      { id: 'b3', title: 'Unread', progress: { percent: 0 } },
    ] as unknown as Book[];

    const picked = pickRandomBook(books, 'b2', () => 0.1);
    expect(picked?.id).toBe('b3');
  });

  it('falls back gracefully when only one book exists', () => {
    const books = [{ id: 'only', title: 'Solo', progress: { percent: 100 } }] as unknown as Book[];
    expect(pickRandomBook(books, 'only', () => 0.5)?.id).toBe('only');
    expect(pickRandomBook([], null)?.id).toBeUndefined();
  });
});
