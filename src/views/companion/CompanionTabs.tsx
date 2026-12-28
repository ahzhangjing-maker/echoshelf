import type React from 'react';
import {
  BookOpen,
  FileText,
  Lightbulb,
  MessageSquareQuote,
  Network,
} from 'lucide-react';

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
  const items: { id: CompanionTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'summary', label: '章节与全文总结', icon: FileText },
    { id: 'characters', label: `人物关系图谱 (${characterCount})`, icon: Network },
    { id: 'takeaways', label: '核心观点提取', icon: Lightbulb },
    { id: 'qa', label: '原文溯源问答', icon: MessageSquareQuote },
    { id: 'notes', label: `笔记整理 (${noteCount})`, icon: BookOpen },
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
