import React from 'react';
import { BookMarked, Check, CheckCircle2, Sparkles, Trash2 } from 'lucide-react';
import type { Book, PlayerSettings, VoicePreset } from '../../types/book';

interface VoicePresetBindingPanelProps {
  voicePresets: VoicePreset[];
  settings: PlayerSettings;
  books: Book[];
  applyVoicePreset: (presetId: string) => void;
  deleteVoicePreset: (presetId: string) => void;
  bindVoicePresetToBook: (bookId: string, presetId?: string) => void;
}

/** Saved voice presets (global activation) and per-book voice binding. */
export const VoicePresetBindingPanel: React.FC<VoicePresetBindingPanelProps> = React.memo(
  ({
    voicePresets,
    settings,
    books,
    applyVoicePreset,
    deleteVoicePreset,
    bindVoicePresetToBook,
  }) => (
<div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
  <section
    className="lg:col-span-6 rounded-3xl border p-5 space-y-3"
    style={{
      backgroundColor: 'var(--bg-surface)',
      borderColor: 'var(--border-subtle)',
    }}
  >
    <h3 className="font-semibold text-base flex items-center gap-2">
      <Sparkles className="w-4 h-4 text-[var(--accent-text)]" />
      <span>我的音色预设（{voicePresets.length}）</span>
    </h3>
    <div className="space-y-2">
      {voicePresets.map((preset) => {
        const isCurrent = settings.activeVoicePresetId === preset.id;
        return (
          <div
            key={preset.id}
            className="p-3 rounded-2xl border flex items-center justify-between gap-2"
            style={{
              backgroundColor: isCurrent ? 'var(--accent-soft)' : 'var(--bg-app)',
              borderColor: isCurrent ? 'var(--accent)' : 'var(--border-subtle)',
            }}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-xs sm:text-sm truncate">
                  {preset.name}
                </span>
                {isCurrent && (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                )}
              </div>
              <div className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--text-muted)' }}>
                {preset.engineId === 'openai-compat' ? '神经/兼容引擎' : '系统语音'} ·{' '}
                {preset.rate}x · 音调 {preset.pitch}
                {preset.emotion ? ` · ${preset.emotion}` : ''}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => applyVoicePreset(preset.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                style={
                  isCurrent
                    ? { backgroundColor: 'var(--accent)', color: '#fff' }
                    : { backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)' }
                }
              >
                {isCurrent && <Check className="w-3 h-3" />}
                <span>{isCurrent ? '已启用' : '全局启用'}</span>
              </button>
              {!preset.builtIn && (
                <button
                  type="button"
                  onClick={() => deleteVoicePreset(preset.id)}
                  aria-label="删除预设"
                  className="p-1.5 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  </section>

  {/* Per-Book Voice Binding */}
  <section
    className="lg:col-span-6 rounded-3xl border p-5 space-y-3"
    style={{
      backgroundColor: 'var(--bg-surface)',
      borderColor: 'var(--border-subtle)',
    }}
  >
    <div>
      <h3 className="font-semibold text-base flex items-center gap-2">
        <BookMarked className="w-4 h-4 text-[var(--accent-text)]" />
        <span>按书籍绑定专属音色</span>
      </h3>
      <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
        为不同题材书籍指定独立音色与语速，打开该书时自动切换。
      </p>
    </div>
    <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
      {books.map((book) => (
        <div
          key={book.id}
          className="p-3 rounded-2xl border flex items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="min-w-0">
            <div className="font-medium text-xs sm:text-sm truncate">{book.title}</div>
            <div className="text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
              {book.author} · {book.chapters.length} 章
            </div>
          </div>
          <select
            value={book.boundVoicePresetId ?? ''}
            onChange={(e) => bindVoicePresetToBook(book.id, e.target.value || undefined)}
            aria-label={`为《${book.title}》绑定音色`}
            className="px-2.5 py-1.5 rounded-xl border text-xs outline-none max-w-[165px]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <option value="">跟随全局默认</option>
            {voicePresets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  </section>
</div>
  )
);
