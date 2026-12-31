import type React from 'react';
import {
  BookOpen,
  FileText,
  Lightbulb,
  MessageSquareQuote,
  Network,
} from 'lucide-react';
import { useEchoShelf } from '../../context/EchoShelfContext';

export type CompanionTab = 'summary' | 'characters' | 'takeaways' | 'qa' | 'notes';

interface CompanionTabsProps {
  tab: CompanionTab;
  onSelect: (tab: CompanionTab) => void;
  characterCount: number;
  noteCount: number;
}

/** Feature tabs: summaries, character graph, takeaways, grounded Q&A, notes. */
export const CompanionTabs: React.FC<CompanionTabsProps> = ({
  tab,
  onSelect,
  characterCount,
  noteCount,
}) => {
  const { t } = useEchoShelf();
  const items: { id: CompanionTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'summary', label: t('companion.tabSummary'), icon: FileText },
    { id: 'characters', label: t('companion.tabCharacters', { count: characterCount }), icon: Network },
    { id: 'takeaways', label: t('companion.tabTakeaways'), icon: Lightbulb },
    { id: 'qa', label: t('companion.tabQa'), icon: MessageSquareQuote },
    { id: 'notes', label: t('companion.tabNotes', { count: noteCount }), icon: BookOpen },
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => {
        const Icon = item.icon;
        const active = tab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(item.id)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer transition-colors"
            style={
              active
                ? { backgroundColor: 'var(--accent)', color: '#fff' }
                : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }
            }
          >
            <Icon className="w-4 h-4" />
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
};
