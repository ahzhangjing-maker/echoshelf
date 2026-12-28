import type React from 'react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { PlayerWorkspace } from './PlayerWorkspace';

export const FullPlayerModal: React.FC = () => {
  const { isPlayerExpanded, setIsPlayerExpanded, activeBook, activeChapter } = useEchoShelf();
  if (!isPlayerExpanded || !activeBook || !activeChapter) return null;
  return <PlayerWorkspace variant="modal" onBack={() => setIsPlayerExpanded(false)} />;
};
