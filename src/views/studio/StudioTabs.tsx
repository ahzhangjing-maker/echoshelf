import type React from 'react';
import { Download, Sparkles, Wand2 } from 'lucide-react';

export type StudioTab = 'clean' | 'synthesize' | 'export';

interface StudioTabsProps {
  studioTab: StudioTab;
  onSelect: (tab: StudioTab) => void;
  isEn: boolean;
}

/** Three-step pipeline switcher: clean text → batch synthesize → export MP3/M4B. */
export const StudioTabs: React.FC<StudioTabsProps> = ({ studioTab, onSelect, isEn }) => {
  const items: { id: StudioTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'clean', label: isEn ? '1. Text Cleaning' : '1. 文本清洗与分章校对', icon: Wand2 },
    { id: 'synthesize', label: isEn ? '2. Batch Synthesis' : '2. 批量语音合成与缓存', icon: Sparkles },
    { id: 'export', label: isEn ? '3. MP3 / M4B Export' : '3. MP3 / M4B 打包导出', icon: Download },
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((t) => {
        const Icon = t.icon;
        const active = studioTab === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => onSelect(t.id)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer transition-colors"
            style={
              active
                ? { backgroundColor: 'var(--accent)', color: '#fff' }
                : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-secondary)' }
            }
          >
            <Icon className="w-4 h-4" />
            <span>{t.label}</span>
          </button>
        );
      })}
    </div>
  );
};
