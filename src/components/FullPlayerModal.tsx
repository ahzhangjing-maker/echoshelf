import type React from 'react';
import { useEffect, useRef } from 'react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import { PlayerWorkspace } from './PlayerWorkspace';

export const FullPlayerModal: React.FC = () => {
  const { isPlayerExpanded, setIsPlayerExpanded, activeBook, activeChapter, t } = useEchoShelf();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useModalFocusTrap(Boolean(isPlayerExpanded && activeBook && activeChapter), dialogRef);

  useEffect(() => {
    if (!isPlayerExpanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      // If a nested modal (e.g. QuoteCardModal / QuickNoteModal) is open, let it close first
      const openDialogs = document.querySelectorAll('[role="dialog"]');
      if (openDialogs.length > 1) return;
      e.preventDefault();
      setIsPlayerExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPlayerExpanded, setIsPlayerExpanded]);

  if (!isPlayerExpanded || !activeBook || !activeChapter) return null;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label={t('mini.expandModal')}
      className="fixed inset-0 z-50 animate-player-sheet-up"
    >
      <PlayerWorkspace variant="modal" onBack={() => setIsPlayerExpanded(false)} />
    </div>
  );
};
