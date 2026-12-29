import type React from 'react';
import { BookOpen, Headphones } from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { PlayerWorkspace } from '../components/PlayerWorkspace';

export const ImmersivePlayerView: React.FC = () => {
  const { activeBook, closeImmersivePlayer, setActiveTab, t } = useEchoShelf();

  if (!activeBook) {
    return (
      <div className="echo-empty-state max-w-lg mx-auto mt-10">
        <div
          className="w-11 h-11 rounded-2xl flex items-center justify-center"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
        >
          <Headphones className="w-5 h-5" />
        </div>
        <h2 className="font-serif-editorial text-lg font-bold">{t('player.emptyTitle')}</h2>
        <p className="text-xs sm:text-sm max-w-sm" style={{ color: 'var(--text-muted)' }}>
          {t('player.emptyHint')}
        </p>
        <button
          type="button"
          onClick={() => setActiveTab('shelf')}
          className="echo-btn-primary mt-1"
        >
          <BookOpen className="w-4 h-4" />
          <span>{t('player.goShelf')}</span>
        </button>
      </div>
    );
  }

  return <PlayerWorkspace variant="page" onBack={closeImmersivePlayer} />;
};
