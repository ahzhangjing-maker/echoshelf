import React, { useMemo, useRef, useState } from 'react';
import { translate } from '../i18n/index';
import { BookMarked, Download, Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import { useEchoShelf } from '../context/EchoShelfContext';
import { exportTextFile } from '../utils/exportHelper';
import {
  applyPronunciationRules,
  createPronunciationRule,
  STARTER_PRONUNCIATION_EXAMPLES,
  validatePronunciationRule,
} from '../tts/pronunciation';

export const PronunciationManagerPanel: React.FC = React.memo(() => {
  const { books, settings, updateSettings, showToast, resolvedLocale } = useEchoShelf();
  const rules = settings.pronunciationRules ?? [];

  const bookTitleById = useMemo(() => new Map(books.map((b) => [b.id, b.title])), [books]);
  const enabledRuleCount = useMemo(
    () => rules.reduce((n, r) => n + (r.enabled ? 1 : 0), 0),
    [rules]
  );

  const [pattern, setPattern] = useState('');
  const [replacement, setReplacement] = useState('');
  const [isRegex, setIsRegex] = useState(false);
  const [scope, setScope] = useState<'global' | string>('global');
  const importFileRef = useRef<HTMLInputElement | null>(null);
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
      showToast(check.error || (translate(resolvedLocale, 'pron.invalidPattern')), 'warning');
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
    showToast(translate(resolvedLocale, 'pron.pronunciationRuleAdded'), 'success');
  };

  const handleExportJson = async () => {
    if (rules.length === 0) return;
    const payload = JSON.stringify(
      {
        version: 1,
        exportedAt: new Date().toISOString(),
        rules: rules.map(({ pattern: p, replacement: rep, isRegex: rx, scope: sc, enabled }) => ({
          pattern: p,
          replacement: rep,
          isRegex: rx,
          scope: sc,
          enabled,
        })),
      },
      null,
      2
    );
    const out = await exportTextFile(
      'echoshelf-pronunciation-rules.json',
      payload,
      'application/json;charset=utf-8'
    );
    if (out !== 'cancelled') {
      showToast(
        translate(resolvedLocale, 'pron.exportedJson', { count: rules.length }),
        'success'
      );
    }
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as
        | { rules?: unknown[] }
        | unknown[];
      const rawList = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.rules)
          ? parsed.rules
          : null;
      if (!rawList) {
        showToast(translate(resolvedLocale, 'pron.importInvalid'), 'warning');
        return;
      }
      const existingKeys = new Set(rules.map((r) => `${r.scope}:${r.pattern}`));
      const toAdd: typeof rules = [];
      let skipped = 0;
      for (const item of rawList) {
        if (!item || typeof item !== 'object') {
          skipped++;
          continue;
        }
        const rec = item as Record<string, unknown>;
        const pat = typeof rec.pattern === 'string' ? rec.pattern.trim() : '';
        const rep = typeof rec.replacement === 'string' ? rec.replacement.trim() : '';
        const rx = Boolean(rec.isRegex);
        const sc = typeof rec.scope === 'string' && rec.scope ? rec.scope : 'global';
        if (!validatePronunciationRule(pat, rx).valid || existingKeys.has(`${sc}:${pat}`)) {
          skipped++;
          continue;
        }
        existingKeys.add(`${sc}:${pat}`);
        toAdd.push(
          createPronunciationRule({
            pattern: pat,
            replacement: rep,
            isRegex: rx,
            scope: sc,
            enabled: rec.enabled !== false,
          })
        );
      }
      if (toAdd.length > 0) {
        updateSettings({ pronunciationRules: [...toAdd, ...rules] });
      }
      showToast(
        translate(resolvedLocale, 'pron.importedJson', { added: toAdd.length, skipped }),
        toAdd.length > 0 ? 'success' : 'info'
      );
    } catch {
      showToast(translate(resolvedLocale, 'pron.importInvalid'), 'warning');
    }
  };

  const handleImportExamples = () => {
    const existingKeys = new Set(rules.map((r) => `${r.scope}:${r.pattern}`));
    const toAdd = STARTER_PRONUNCIATION_EXAMPLES.filter(
      (ex) => !existingKeys.has(`${ex.scope}:${ex.pattern}`)
    ).map((ex) => createPronunciationRule(ex));
    if (toAdd.length === 0) {
      showToast(translate(resolvedLocale, 'pron.exampleRulesAlreadyAdded'), 'info');
      return;
    }
    updateSettings({ pronunciationRules: [...toAdd, ...rules] });
    showToast(
      translate(resolvedLocale, 'pron.addedStarterPronunciationExamples', { p0: toAdd.length }),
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
            <BookMarked className="w-4 h-4 text-[var(--accent-text)]" />
            <span>
              {translate(resolvedLocale, 'pron.ttsPronunciationPolyphoneDictionary')}
            </span>
          </h3>
          <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {translate(resolvedLocale, 'pron.fixMispronouncedCharacterNamesPolyphones')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={importFileRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => void handleImportJsonFile(e)}
          />
          <button
            type="button"
            onClick={() => importFileRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{translate(resolvedLocale, 'pron.importJson')}</span>
          </button>
          {rules.length > 0 && (
            <button
              type="button"
              onClick={() => void handleExportJson()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
              style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{translate(resolvedLocale, 'pron.exportJson')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleImportExamples}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border cursor-pointer hover:bg-[var(--bg-elevated)]"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--accent-text)' }}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{translate(resolvedLocale, 'pron.loadExamples')}</span>
          </button>
        </div>
      </div>

      {/* Add Rule Form */}
      <form onSubmit={handleAdd} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <input
          type="text"
          value={pattern}
          onChange={(e) => setPattern(e.target.value)}
          placeholder={translate(resolvedLocale, 'pron.originalTextRegexEG')}
          aria-label={translate(resolvedLocale, 'pron.originalTextRegexEG')}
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
          placeholder={translate(resolvedLocale, 'pron.spokenAsEGTow')}
          aria-label={translate(resolvedLocale, 'pron.spokenAsEGTow')}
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
          aria-label={translate(resolvedLocale, 'pron.scopeAllBooksGlobal')}
          className="sm:col-span-3 px-3 py-2 rounded-xl border text-xs outline-none"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          <option value="global">{translate(resolvedLocale, 'pron.scopeAllBooksGlobal')}</option>
          {books.map((b) => (
            <option key={b.id} value={b.id}>
              {translate(resolvedLocale, 'pron.book', { p0: b.title })}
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
            <span>{translate(resolvedLocale, 'pron.regex')}</span>
          </label>
          <button
            type="submit"
            className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer hover:opacity-95"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{translate(resolvedLocale, 'pron.add')}</span>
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
            {translate(resolvedLocale, 'pron.liveSpokenPreview')}
          </span>
          <span style={{ color: 'var(--text-muted)' }}>
            {translate(resolvedLocale, 'pron.activeRules', { p0: enabledRuleCount })}
          </span>
        </div>
        <input
          type="text"
          value={sampleInput}
          onChange={(e) => setSampleInput(e.target.value)}
          aria-label={translate(resolvedLocale, 'pron.liveSpokenPreview')}
          className="w-full px-3 py-1.5 rounded-lg border text-xs outline-none"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        />
        <div className="text-xs leading-relaxed">
          <span style={{ color: 'var(--text-muted)' }}>{translate(resolvedLocale, 'pron.sentToTts')}</span>
          <span className="font-medium" style={{ color: 'var(--accent-text)' }}>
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
                ? translate(resolvedLocale, 'pron.global')
                : bookTitleById.get(r.scope) || translate(resolvedLocale, 'pron.book2');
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
                    aria-label={r.pattern}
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
                  <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>
                    {r.replacement || (translate(resolvedLocale, 'pron.silence'))}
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
                  aria-label={translate(resolvedLocale, 'pron.deleteRule')}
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
});
