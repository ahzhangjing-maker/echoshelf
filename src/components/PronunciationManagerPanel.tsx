import type React from 'react';
import { useMemo, useState } from 'react';
import { BookMarked, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import {
  applyPronunciationRules,
  createPronunciationRule,
  STARTER_PRONUNCIATION_EXAMPLES,
  validatePronunciationRule,
} from '../tts/pronunciation';

export const PronunciationManagerPanel: React.FC = () => {
  const { books, settings, updateSettings, showToast, resolvedLocale } = useEchoShelf();
  const isEn = resolvedLocale === 'en';
  const rules = settings.pronunciationRules ?? [];

  const [pattern, setPattern] = useState('');
  const [replacement, setReplacement] = useState('');
  const [isRegex, setIsRegex] = useState(false);
  const [scope, setScope] = useState<'global' | string>('global');
  const [sampleInput, setSampleInput] = useState(
    '长老决定重启 SQL 引擎，带众人一起体验 Tauri 驱动的重生之旅。'
  );

  const previewSpoken = useMemo(
    () =>
      applyPronunciationRules(
        sampleInput,
        rules,
        scope === 'global' ? undefined : scope
      ),
    [rules, sampleInput, scope]
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validatePronunciationRule(pattern, isRegex);
    if (!check.valid) {
      showToast(check.error || (isEn ? 'Invalid pattern' : '匹配词条无效'), 'warning');
      return;
    }
    const nextRule = createPronunciationRule({
      pattern: pattern.trim(),
      replacement: replacement.trim(),
      isRegex,
      scope,
      enabled: true,
    });
    updateSettings({ pronunciationRules: [nextRule, ...rules] });
    setPattern('');
    setReplacement('');
    showToast(isEn ? 'Pronunciation rule added' : '已添加发音纠错词条', 'success');
  };

  const handleImportExamples = () => {
    const existingKeys = new Set(rules.map((r) => `${r.scope}:${r.pattern}`));
    const toAdd = STARTER_PRONUNCIATION_EXAMPLES.filter(
      (ex) => !existingKeys.has(`${ex.scope}:${ex.pattern}`)
    ).map((ex) => createPronunciationRule(ex));
    if (toAdd.length === 0) {
      showToast(isEn ? 'Example rules already added' : '示例词条已存在', 'info');
      return;
    }
    updateSettings({ pronunciationRules: [...toAdd, ...rules] });
    showToast(
      isEn ? `Added ${toAdd.length} starter pronunciation examples` : `已导入 ${toAdd.length} 条常见多音字 / 术语纠错示例`,
      'success'
    );
  };

  return (
    <section
      className="rounded-3xl border p-5 sm:p-6 space-y-4"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
        boxShadow: 'var(--shadow-card)',
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-serif-editorial text-lg font-bold flex items-center gap-2">
            <BookMarked className="w-4 h-4 text-[var(--accent)]" />
            <span>
              {isEn
                ? 'TTS Pronunciation & Polyphone Dictionary'
                : 'TTS 发音词典与多音字纠错'}
            </span>
          </h3>
          <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {isEn
              ? 'Fix mispronounced character names, polyphones, or technical terms across all TTS engines and Audiobook Studio without altering displayed text.'
              : '纠正人名、生僻词、中文多音字或英文专有名词读音。仅替换送入语音引擎的发音文本，屏幕高亮正文保持 100% 原字不变。'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleImportExamples}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
          style={{ borderColor: 'var(--border-subtle)', color: 'var(--accent)' }}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>{isEn ? 'Load Examples' : '导入常见示例'}</span>
        </button>
      </div>

      {/* Add Rule Form */}
      <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <input
          type="text"
          value={pattern}
          onChange={(e) => setPattern(e.target.value)}
          placeholder={isEn ? 'Original text / regex (e.g. Tauri)' : '原文词条或正则（如：长老 / 重生）'}
          className="sm:col-span-3 px-3 py-2 rounded-xl border text-xs outline-none"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        />
        <input
          type="text"
          value={replacement}
          onChange={(e) => setReplacement(e.target.value)}
          placeholder={isEn ? 'Spoken as (e.g. Tow-ree)' : '朗读为（如：掌老 / 虫生）'}
          className="sm:col-span-3 px-3 py-2 rounded-xl border text-xs outline-none"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        />
        <select
          value={scope}
          onChange={(e) => setScope(e.target.value)}
          className="sm:col-span-3 px-3 py-2 rounded-xl border text-xs outline-none"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          <option value="global">{isEn ? 'Scope: All Books (Global)' : '生效范围：全局所有书'}</option>
          {books.map((b) => (
            <option key={b.id} value={b.id}>
              {isEn ? `Book: ${b.title}` : `仅本书：《${b.title}》`}
            </option>
          ))}
        </select>
        <div className="sm:col-span-3 flex items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer shrink-0" style={{ color: 'var(--text-secondary)' }}>
            <input
              type="checkbox"
              checked={isRegex}
              onChange={(e) => setIsRegex(e.target.checked)}
              className="accent-[var(--accent)]"
            />
            <span>{isEn ? 'Regex' : '正则'}</span>
          </label>
          <button
            type="submit"
            className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer hover:opacity-95"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isEn ? 'Add' : '添加'}</span>
          </button>
        </div>
      </form>

      {/* Live Preview Box */}
      <div
        className="p-3.5 rounded-2xl border space-y-2 text-xs"
        style={{ backgroundColor: 'var(--bg-app)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
            {isEn ? 'Live Spoken Preview' : '实时发音替换预览'}
          </span>
          <span style={{ color: 'var(--text-muted)' }}>
            {isEn
              ? `${rules.filter((r) => r.enabled).length} active rules`
              : `已启用 ${rules.filter((r) => r.enabled).length} 条规则`}
          </span>
        </div>
        <input
          type="text"
          value={sampleInput}
          onChange={(e) => setSampleInput(e.target.value)}
          className="w-full px-3 py-1.5 rounded-lg border text-xs outline-none"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        />
        <div className="text-xs leading-relaxed">
          <span style={{ color: 'var(--text-muted)' }}>{isEn ? 'Sent to TTS → ' : '送入 TTS → '}</span>
          <span className="font-medium" style={{ color: 'var(--accent)' }}>
            {previewSpoken}
          </span>
        </div>
      </div>

      {/* Rules List */}
      {rules.length > 0 && (
        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
          {rules.map((r) => {
            const bookName =
              r.scope === 'global'
                ? isEn ? 'Global' : '全局'
                : books.find((b) => b.id === r.scope)?.title || (isEn ? 'Book' : '单书');
            return (
              <div
                key={r.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs"
                style={{
                  backgroundColor: 'var(--bg-app)',
                  borderColor: 'var(--border-subtle)',
                  opacity: r.enabled ? 1 : 0.55,
                }}
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <input
                    type="checkbox"
                    checked={r.enabled}
                    onChange={() =>
                      updateSettings({
                        pronunciationRules: rules.map((item) =>
                          item.id === r.id ? { ...item, enabled: !item.enabled } : item
                        ),
                      })
                    }
                    className="accent-[var(--accent)]"
                  />
                  <code className="px-1.5 py-0.5 rounded bg-[var(--bg-surface)] font-mono">
                    {r.pattern}
                  </code>
                  <span style={{ color: 'var(--text-muted)' }}>→</span>
                  <span className="font-semibold" style={{ color: 'var(--accent)' }}>
                    {r.replacement || (isEn ? '(silence)' : '（静音跳过）')}
                  </span>
                  {r.isRegex && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] font-mono">
                      RegExp
                    </span>
                  )}
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)]" style={{ color: 'var(--text-muted)' }}>
                    {bookName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateSettings({
                      pronunciationRules: rules.filter((item) => item.id !== r.id),
                    })
                  }
                  aria-label={isEn ? 'Delete rule' : '删除规则'}
                  className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
