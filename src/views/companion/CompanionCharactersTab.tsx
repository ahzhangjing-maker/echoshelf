import { Sparkles } from 'lucide-react';
import type React from 'react';
import { useMemo } from 'react';
import type { CharacterGraphData } from '../../ai/offlineAnalyzer';
import type { I18nKey } from '../../i18n';

interface CompanionCharactersTabProps {
  bookTitle: string;
  modelName: string;
  characterGraph: CharacterGraphData;
  selectedCharacterName: string | null;
  onSelectCharacter: (name: string) => void;
  isGeneratingAi: boolean;
  aiCharactersAnalysis: string | null;
  onGenerateAiAnalysis: () => void;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
}

export const CompanionCharactersTab: React.FC<CompanionCharactersTabProps> = ({
  modelName,
  characterGraph,
  selectedCharacterName,
  onSelectCharacter,
  isGeneratingAi,
  aiCharactersAnalysis,
  onGenerateAiAnalysis,
  t,
}) => {
  const characterGraphLayout = useMemo(() => {
    const cx = 230;
    const cy = 160;
    const radius = 112;
    const count = characterGraph.nodes.length;
    const positions = new Map<string, { x: number; y: number }>();
    let maxMentions = 1;
    characterGraph.nodes.forEach((n, idx) => {
      if (n.mentions > maxMentions) maxMentions = n.mentions;
      const angle = (idx / Math.max(1, count)) * Math.PI * 2 - Math.PI / 2;
      positions.set(n.name, {
        x: count === 1 ? cx : cx + Math.cos(angle) * radius,
        y: count === 1 ? cy : cy + Math.sin(angle) * radius,
      });
    });
    return { positions, maxMentions };
  }, [characterGraph.nodes]);

  return (
    <section
      className="rounded-3xl border p-5 sm:p-6 space-y-5"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold text-base">{t('companion.charactersTitle')}</h3>
          <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
            {t('companion.charactersSubtitle')}
          </p>
        </div>
        <button
          type="button"
          disabled={isGeneratingAi || characterGraph.nodes.length === 0}
          onClick={onGenerateAiAnalysis}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
          style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent-text)' }}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{t('companion.charactersLlmBtn')}</span>
        </button>
      </div>

      {characterGraph.nodes.length === 0 ? (
        <div className="py-12 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
          {t('companion.charactersEmpty')}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          {/* Adaptive SVG Radial Relationship Graph */}
          <div
            className="lg:col-span-7 rounded-2xl border p-3"
            style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
          >
            <svg
              viewBox="0 0 460 320"
              className="w-full h-72"
              role="img"
              aria-label={t('companion.charactersGraphAria')}
            >
              {characterGraph.edges.map((edge) => {
                const p1 = characterGraphLayout.positions.get(edge.source);
                const p2 = characterGraphLayout.positions.get(edge.target);
                if (!p1 || !p2) return null;
                const highlighted =
                  selectedCharacterName === edge.source ||
                  selectedCharacterName === edge.target;
                return (
                  <line
                    key={`${edge.source}-${edge.target}`}
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke={highlighted ? 'var(--accent)' : 'var(--border-strong)'}
                    strokeWidth={Math.min(5, 1.2 + edge.weight * 0.7)}
                    strokeOpacity={highlighted ? 0.9 : 0.55}
                  />
                );
              })}
              {characterGraph.nodes.map((node) => {
                const pos = characterGraphLayout.positions.get(node.name);
                if (!pos) return null;
                const r =
                  16 + Math.round((node.mentions / characterGraphLayout.maxMentions) * 14);
                const active = selectedCharacterName === node.name;
                return (
                  <g
                    key={node.name}
                    onClick={() => onSelectCharacter(node.name)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={r}
                      fill={active ? 'var(--accent)' : 'var(--bg-surface)'}
                      stroke="var(--accent)"
                      strokeWidth={active ? 3 : 1.8}
                    />
                    <text
                      x={pos.x}
                      y={pos.y + 4}
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight="600"
                      fill={active ? '#fff' : 'var(--text-primary)'}
                    >
                      {node.name.slice(0, 6)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Character Details List */}
          <div className="lg:col-span-5 space-y-2 max-h-72 overflow-y-auto pr-1">
            {characterGraph.nodes.map((node) => {
              const active = selectedCharacterName === node.name;
              return (
                <button
                  key={node.name}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectCharacter(node.name)}
                  className="w-full text-left p-3 rounded-2xl border cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-app)',
                    borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span>{node.name}</span>
                    <span style={{ color: 'var(--text-muted)' }}>
                      {t('companion.characterStats', {
                        mentions: node.mentions,
                        dialogue: node.dialogueLines,
                      })}
                    </span>
                  </div>
                  {node.sampleQuote && (
                    <p
                      className="text-[11px] mt-1 line-clamp-2 font-serif-editorial"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      📖 “{node.sampleQuote}”
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {aiCharactersAnalysis && (
        <div
          className="p-4 rounded-2xl border space-y-2"
          style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--accent)' }}
        >
          <span
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
            style={{ backgroundColor: 'var(--accent)', color: '#fff' }}
          >
            <Sparkles className="w-2.5 h-2.5" />
            {t('companion.aiCharactersBadge', { model: modelName })}
          </span>
          <div className="text-xs sm:text-sm whitespace-pre-wrap leading-relaxed">
            {aiCharactersAnalysis}
          </div>
        </div>
      )}
    </section>
  );
};
