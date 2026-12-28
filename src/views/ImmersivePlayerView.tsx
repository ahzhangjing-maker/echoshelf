import type React from 'react';
import { BookOpen, Headphones } from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { PlayerWorkspace } from '../components/PlayerWorkspace';

export const ImmersivePlayerView: React.FC = () => {
  const { activeBook, closeImmersivePlayer, setActiveTab, t } = useEchoShelf();

  if (!activeBook) {
    return (
      <div
        className="rounded-3xl border p-12 text-center space-y-3 max-w-xl mx-auto mt-10"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <Headphones className="w-11 h-11 mx-auto opacity-30" />
        <h2 className="font-serif-editorial text-xl font-bold">{t('player.emptyTitle')}</h2>
        <p className="text-xs sm:text-sm" style={{ color: 'var(--text-muted)' }}>
          {t('player.emptyHint')}
        </p>
        <button
          type="button"
          onClick={() => setActiveTab('shelf')}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white cursor-pointer"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          <BookOpen className="w-4 h-4" />
          <span>{t('player.goShelf')}</span>
        </button>
      </div>
    );
  }

  return <PlayerWorkspace variant="page" onBack={closeImmersivePlayer} />;
};
