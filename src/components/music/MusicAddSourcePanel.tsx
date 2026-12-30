import type React from 'react';
import {
  AlertCircle,
  ClipboardPaste,
  Copy,
  FileCode2,
  FileJson,
  Link2,
  Loader2,
  Radio,
  Server,
  X,
} from 'lucide-react';
import type { I18nKey } from '../../i18n';
import { SAMPLE_MUSIC_JSON } from '../../music/musicSources';
import { SAMPLE_API_MANIFEST_JSON, SAMPLE_PLUGIN_JS } from '../../music/pluginEngine';
import type { MusicSourceConfig } from '../../types/music';

export type AddMusicSourceTab = 'single-url' | 'subsonic' | 'm3u' | 'custom-json';

export interface MusicAddSourcePanelProps {
  sourceTab: AddMusicSourceTab;
  sourceName: string;
  sourceUrl: string;
  subsonicUser: string;
  subsonicPass: string;
  inlinePayload: string;
  addSourceError: string | null;
  duplicateSource: MusicSourceConfig | null | undefined;
  busy: boolean;
  pluginFileInputRef: React.RefObject<HTMLInputElement | null>;
  t: (key: I18nKey, params?: Record<string, string | number>) => string;
  onSourceTabChange: (tab: AddMusicSourceTab) => void;
  onSourceNameChange: (val: string) => void;
  onSourceUrlChange: (val: string) => void;
  onSubsonicUserChange: (val: string) => void;
  onSubsonicPassChange: (val: string) => void;
  onInlinePayloadChange: (val: string) => void;
  onClearError: () => void;
  onCopyError: (msg: string) => void;
  onPasteSourceUrl: () => void;
  onRefreshDuplicate: (src: MusicSourceConfig) => void;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export const MusicAddSourcePanel: React.FC<MusicAddSourcePanelProps> = ({
  sourceTab,
  sourceName,
  sourceUrl,
  subsonicUser,
  subsonicPass,
  inlinePayload,
  addSourceError,
  duplicateSource,
  busy,
  pluginFileInputRef,
  t,
  onSourceTabChange,
  onSourceNameChange,
  onSourceUrlChange,
  onSubsonicUserChange,
  onSubsonicPassChange,
  onInlinePayloadChange,
  onClearError,
  onCopyError,
  onPasteSourceUrl,
  onRefreshDuplicate,
  onSubmit,
  onClose,
}) => (
  <form
    onSubmit={onSubmit}
    onKeyDown={(e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    }}
    className="rounded-2xl border p-5 space-y-4 min-w-0 max-w-full overflow-hidden"
    style={{
      backgroundColor: 'var(--bg-surface)',
      borderColor: 'var(--border-subtle)',
    }}
  >
    <div className="flex flex-wrap gap-2">
      {(
        [
          { id: 'single-url', icon: Link2, label: t('music.tabSingleUrl') },
          { id: 'subsonic', icon: Server, label: t('music.tabSubsonic') },
          { id: 'm3u', icon: Radio, label: t('music.tabM3u') },
          { id: 'custom-json', icon: FileJson, label: t('music.tabJson') },
        ] as const
      ).map((tab) => {
        const Icon = tab.icon;
        const active = sourceTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            aria-pressed={active}
            onClick={() => {
              onSourceTabChange(tab.id);
              onClearError();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
            style={
              active
                ? { backgroundColor: 'var(--accent)', color: '#fff' }
                : { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }
            }
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{tab.label}</span>
          </button>
        );
      })}
    </div>

    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
      {sourceTab === 'single-url'
        ? t('music.lxPrimaryHint')
        : sourceTab === 'subsonic'
          ? '用来连接你自己搭的音乐服务器（如 Navidrome / Subsonic），需要填地址、账号和密码。'
          : sourceTab === 'm3u'
            ? '用来导入现成的 M3U 歌单链接，或者直接把歌单文本粘进来。'
            : '用来导入自定义 JSON 曲库清单（适合整理好歌曲直链的高阶用户）。'}
    </p>

    {sourceTab === 'single-url' && (
      <div className="space-y-2.5">
        <div
          className="flex flex-wrap items-center gap-2 text-[11px]"
          style={{ color: 'var(--text-muted)' }}
        >
          <span
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full"
            style={{ backgroundColor: 'var(--bg-elevated)' }}
          >
            <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>
              1
            </span>
            <span>{t('music.lxStep1')}</span>
          </span>
          <span aria-hidden="true">→</span>
          <span
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full"
            style={{ backgroundColor: 'var(--bg-elevated)' }}
          >
            <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>
              2
            </span>
            <span>{t('music.lxStep2')}</span>
          </span>
          <span aria-hidden="true">→</span>
          <span
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full"
            style={{ backgroundColor: 'var(--bg-elevated)' }}
          >
            <span className="font-semibold" style={{ color: 'var(--accent-text)' }}>
              3
            </span>
            <span>{t('music.lxStep3')}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => pluginFileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer hover:border-[var(--accent)] disabled:opacity-50 transition-colors"
            style={{
              backgroundColor: 'var(--accent-soft)',
              borderColor: 'color-mix(in srgb, var(--accent) 35%, transparent)',
              color: 'var(--accent-text)',
            }}
          >
            <FileCode2 className="w-3.5 h-3.5" />
            <span>{t('music.lxPickLocalJs')}</span>
          </button>
        </div>
      </div>
    )}

    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      <input
        type="text"
        value={sourceName}
        onChange={(e) => onSourceNameChange(e.target.value)}
        placeholder={t('music.namePlaceholder')}
        aria-label={t('music.namePlaceholder')}
        className="px-3.5 py-2 rounded-xl border text-sm"
        style={{
          backgroundColor: 'var(--bg-app)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-primary)',
        }}
      />
      <div
        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border transition-colors focus-within:border-[var(--accent)]"
        style={{
          backgroundColor: 'var(--bg-app)',
          borderColor: duplicateSource ? 'var(--brand-coral)' : 'var(--border-subtle)',
        }}
      >
        <input
          type="text"
          inputMode="url"
          value={sourceUrl}
          onChange={(e) => {
            onSourceUrlChange(e.target.value);
            if (addSourceError) onClearError();
          }}
          placeholder={
            sourceTab === 'single-url'
              ? t('music.singleUrlPlaceholder')
              : sourceTab === 'subsonic'
                ? t('music.subsonicUrlPlaceholder')
                : sourceTab === 'm3u'
                  ? t('music.m3uUrlPlaceholder')
                  : t('music.jsonUrlPlaceholder')
          }
          aria-label="音源地址"
          className="flex-1 bg-transparent text-sm outline-none min-w-0 py-0.5"
          style={{ color: 'var(--text-primary)' }}
        />
        {sourceUrl && (
          <button
            type="button"
            aria-label="清空音源地址"
            onClick={() => onSourceUrlChange('')}
            className="p-1 rounded-full hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          title="粘贴剪贴板链接"
          aria-label="粘贴剪贴板链接"
          onClick={onPasteSourceUrl}
          className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
          style={{ color: 'var(--text-secondary)' }}
        >
          <ClipboardPaste className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    {duplicateSource && (
      <div
        className="flex flex-wrap items-center gap-2 text-xs"
        style={{ color: 'var(--brand-terracotta)' }}
      >
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>已存在相同地址的音源「{duplicateSource.name}」</span>
        {duplicateSource.url && (
          <button
            type="button"
            disabled={busy}
            onClick={() => onRefreshDuplicate(duplicateSource)}
            className="underline font-medium cursor-pointer disabled:opacity-60"
            style={{ color: 'var(--accent-text)' }}
          >
            立即刷新该音源
          </button>
        )}
      </div>
    )}

    {sourceTab === 'subsonic' ? (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <input
          type="text"
          value={subsonicUser}
          onChange={(e) => onSubsonicUserChange(e.target.value)}
          placeholder={t('music.usernamePlaceholder')}
          aria-label={t('music.usernamePlaceholder')}
          required
          className="px-3.5 py-2 rounded-xl border text-sm"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        />
        <input
          type="password"
          value={subsonicPass}
          onChange={(e) => onSubsonicPassChange(e.target.value)}
          placeholder={t('music.passwordPlaceholder')}
          aria-label={t('music.passwordPlaceholder')}
          className="px-3.5 py-2 rounded-xl border text-sm"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        />
      </div>
    ) : sourceTab === 'single-url' ? (
      <details
        className="rounded-xl border px-3.5 py-2.5"
        style={{
          backgroundColor: 'var(--bg-app)',
          borderColor: 'var(--border-subtle)',
        }}
        open={inlinePayload.length > 0}
      >
        <summary
          className="text-xs font-medium cursor-pointer select-none"
          style={{ color: 'var(--text-secondary)' }}
        >
          高级选项：没有链接？粘贴脚本 / 清单内容，或上传本地 .js / .json 文件
        </summary>
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              {t('music.pastePluginLabel')}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => pluginFileInputRef.current?.click()}
                className="inline-flex items-center gap-1 text-xs font-medium cursor-pointer hover:underline"
                style={{ color: 'var(--brand-terracotta)' }}
              >
                <FileCode2 className="w-3.5 h-3.5" />
                <span>{t('music.uploadPluginFile')}</span>
              </button>
              <button
                type="button"
                onClick={() => onInlinePayloadChange(SAMPLE_API_MANIFEST_JSON)}
                className="text-xs font-medium cursor-pointer hover:underline"
                style={{ color: 'var(--accent-text)' }}
              >
                {t('music.loadSampleManifest')}
              </button>
              <button
                type="button"
                onClick={() => onInlinePayloadChange(SAMPLE_PLUGIN_JS)}
                className="text-xs font-medium cursor-pointer hover:underline"
                style={{ color: 'var(--accent-text)' }}
              >
                {t('music.loadSamplePlugin')}
              </button>
            </div>
          </div>
          <textarea
            rows={4}
            value={inlinePayload}
            onChange={(e) => {
              onInlinePayloadChange(e.target.value);
              if (addSourceError) onClearError();
            }}
            placeholder="粘贴音源脚本或 API 清单 JSON 内容..."
            className="w-full px-3.5 py-2 rounded-xl border text-xs font-mono"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
          {inlinePayload.length > 0 && (
            <div
              className="flex items-center justify-between text-[11px]"
              style={{ color: 'var(--text-muted)' }}
            >
              <span className="font-tabular">已输入 {inlinePayload.length} 字符</span>
              <button
                type="button"
                onClick={() => onInlinePayloadChange('')}
                className="cursor-pointer hover:underline"
                style={{ color: 'var(--text-secondary)' }}
              >
                清空内容
              </button>
            </div>
          )}
        </div>
      </details>
    ) : (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
            {sourceTab === 'm3u' ? t('music.pasteM3uLabel') : t('music.pasteJsonLabel')}
          </span>
          {sourceTab === 'custom-json' && (
            <button
              type="button"
              onClick={() => onInlinePayloadChange(SAMPLE_MUSIC_JSON)}
              className="text-xs font-medium cursor-pointer hover:underline"
              style={{ color: 'var(--accent-text)' }}
            >
              {t('music.loadSampleJson')}
            </button>
          )}
        </div>
        <textarea
          rows={4}
          value={inlinePayload}
          onChange={(e) => {
            onInlinePayloadChange(e.target.value);
            if (addSourceError) onClearError();
          }}
          placeholder={
            sourceTab === 'm3u'
              ? '#EXTM3U\n#EXTINF:210,歌手 - 歌名\n音频直链...'
              : '{"name":"我的歌单","tracks":[{"title":"歌名","artist":"歌手","streamUrl":"音频直链..."}]}'
          }
          className="w-full px-3.5 py-2 rounded-xl border text-xs font-mono"
          style={{
            backgroundColor: 'var(--bg-app)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        />
        {inlinePayload.length > 0 && (
          <div
            className="flex items-center justify-between text-[11px]"
            style={{ color: 'var(--text-muted)' }}
          >
            <span className="font-tabular">已输入 {inlinePayload.length} 字符</span>
            <button
              type="button"
              onClick={() => onInlinePayloadChange('')}
              className="cursor-pointer hover:underline"
              style={{ color: 'var(--text-secondary)' }}
            >
              清空内容
            </button>
          </div>
        )}
      </div>
    )}

    {addSourceError && (
      <div
        role="alert"
        className="w-full max-w-full overflow-hidden flex items-start justify-between gap-2 rounded-xl border px-3 py-2 text-xs"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--brand-coral) 8%, var(--bg-app))',
          borderColor: 'color-mix(in srgb, var(--brand-coral) 40%, transparent)',
          color: 'var(--text-primary)',
        }}
      >
        <div className="flex items-start gap-2 flex-1 min-w-0">
          <AlertCircle
            className="w-3.5 h-3.5 shrink-0 mt-0.5"
            style={{ color: 'var(--brand-coral)' }}
          />
          <span className="flex-1 min-w-0 max-h-36 overflow-y-auto pr-1 leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
            {addSourceError}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onCopyError(addSourceError)}
          title={t('music.copyErrorInfo')}
          aria-label={t('music.copyErrorInfo')}
          className="p-1 rounded-lg hover:bg-[var(--bg-elevated)] cursor-pointer shrink-0"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Copy className="w-3 h-3" />
        </button>
      </div>
    )}

    <div className="flex items-center justify-end gap-2">
      <button
        type="button"
        onClick={() => {
          onClose();
          onClearError();
        }}
        className="px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer"
        style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)' }}
      >
        {t('shelf.cancel')}
      </button>
      <button
        type="submit"
        disabled={busy}
        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
        style={{ backgroundColor: 'var(--accent)' }}
      >
        {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
        <span>{t('music.connectAndImport')}</span>
      </button>
    </div>
  </form>
);
