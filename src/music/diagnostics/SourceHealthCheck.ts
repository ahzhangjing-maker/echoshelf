import type { MusicSourceConfig } from '../../types/music';
import { createNativeOpenAdapter } from '../adapters/openMusicAdapters';
import {
  resolvePlayableResourceUnified,
  searchSourceUnified,
} from '../core/MusicService';
import type {
  SourceDiagnosticCheckItem,
  SourceDiagnosticReport,
  SourceDiagnosticStatus,
} from '../core/MusicTypes';
import { diagnoseMusicSourceError } from '../pluginDiagnostics';
import {
  checkMusicSourceUpdate,
  probeMusicSourceLive,
} from '../pluginEngine';
import { probeSourceHealth } from '../../utils/sourceHealth';
import { appendPluginLog } from '../plugin/PluginRegistry';
import { verifyPluginSha256Sync } from '../pluginSecurity';

const DEFAULT_PROBE_QUERY = 'piano';

function classifyDiagnosticStatus(checks: readonly SourceDiagnosticCheckItem[]): SourceDiagnosticStatus {
  const active = checks.filter((c) => c.state === 'pass' || c.state === 'fail');
  if (active.length === 0) return 'untested';
  const passCount = active.filter((c) => c.state === 'pass').length;
  const failCount = active.filter((c) => c.state === 'fail').length;
  if (failCount === 0 && passCount > 0) return 'healthy';
  if (passCount > 0 && failCount > 0) return 'partial';
  return 'error';
}

export async function diagnoseMusicSource(
  source: MusicSourceConfig,
  opts?: { checkUpdate?: boolean; probeQuery?: string }
): Promise<SourceDiagnosticReport> {
  const startedAt = Date.now();
  const checks: SourceDiagnosticCheckItem[] = [];
  let hasUpdate: boolean | undefined;
  let latestVersion: string | undefined;

  // 1. Plugin / Config Load & SHA-256 Integrity Check
  if (source.type === 'plugin-js') {
    if (!source.pluginCode) {
      checks.push({ key: 'load', state: 'fail', detail: '缺少已缓存的插件脚本' });
    } else {
      const hashCheck = verifyPluginSha256Sync(source.pluginCode, source.pluginSha256);
      checks.push({
        key: 'load',
        state: hashCheck.valid ? 'pass' : 'fail',
        detail: hashCheck.valid
          ? `SHA-256 校验通过（${hashCheck.sha256.slice(0, 10)}…）`
          : 'SHA-256 完整性校验未通过',
      });
    }
  } else {
    checks.push({ key: 'load', state: 'pass', detail: `配置有效（${source.type}）` });
  }

  // 2. Native Open API Sources (Audius / Internet Archive / Jamendo)
  if (source.type === 'native-open') {
    const probeSource: MusicSourceConfig = { ...source, enabled: true };
    const adapter = createNativeOpenAdapter(probeSource);
    if (!adapter) {
      checks.push({ key: 'network', state: 'fail', detail: '未知的内置开放音源适配器' });
      checks.push({ key: 'search', state: 'fail', detail: '适配器不可用' });
      checks.push({ key: 'stream', state: 'fail', detail: '适配器不可用' });
      checks.push({ key: 'lyrics', state: 'unsupported', detail: '暂不支持' });
      checks.push({ key: 'playlist', state: 'unsupported', detail: '暂不支持' });
    } else {
      const searchStart = Date.now();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10_000);
      try {
        const songs = await searchSourceUnified(
          probeSource,
          opts?.probeQuery ?? DEFAULT_PROBE_QUERY,
          {
            limit: 3,
            bypassCache: true,
            signal: controller.signal,
          }
        );
        const searchMs = Date.now() - searchStart;
        checks.push({ key: 'network', state: 'pass', latencyMs: searchMs, detail: `${searchMs}ms` });
        checks.push({
          key: 'search',
          state: songs.length > 0 ? 'pass' : 'fail',
          latencyMs: searchMs,
          detail: songs.length > 0 ? `命中 ${songs.length} 首` : '无匹配结果',
        });

        const probeSong = songs.find((s) => s.playable) ?? songs[0];
        if (probeSong) {
          const streamStart = Date.now();
          try {
            const res = await resolvePlayableResourceUnified(probeSong, probeSource, 'high', {
              forceRefresh: true,
              signal: controller.signal,
            });
            const streamMs = Date.now() - streamStart;
            checks.push({
              key: 'stream',
              state: res?.url ? 'pass' : 'fail',
              latencyMs: streamMs,
              detail: res?.url ? `${res.format || '音频'}已就绪` : '未返回有效播放地址',
            });
          } catch (err) {
            checks.push({
              key: 'stream',
              state: 'fail',
              latencyMs: Date.now() - streamStart,
              detail: diagnoseMusicSourceError(err),
            });
          }
        } else {
          checks.push({ key: 'stream', state: 'skipped', detail: '无可供实测解析的曲目' });
        }
      } catch (err) {
        const msg = diagnoseMusicSourceError(err);
        checks.push({
          key: 'network',
          state: 'fail',
          latencyMs: Date.now() - searchStart,
          detail: msg,
        });
        checks.push({ key: 'search', state: 'fail', detail: msg });
        checks.push({ key: 'stream', state: 'skipped', detail: '因搜索失败跳过解析' });
      } finally {
        clearTimeout(timeoutId);
      }
      checks.push({
        key: 'lyrics',
        state: adapter.capabilities.lyrics ? 'pass' : 'unsupported',
        detail: adapter.capabilities.lyrics ? '支持' : '暂不支持',
      });
      checks.push({
        key: 'playlist',
        state: adapter.capabilities.playlist ? 'pass' : 'unsupported',
        detail: adapter.capabilities.playlist ? '支持' : '暂不支持',
      });
    }
  } else if (source.type === 'plugin-js' || source.type === 'api-manifest') {
    // 3. Dynamic JS Plugins (LX / MusicFree) & Open JSON Manifests
    const probe = await probeMusicSourceLive(source);
    if (source.url) {
      checks.push({
        key: 'network',
        state: probe.urlReachable === false ? 'fail' : 'pass',
        latencyMs: probe.urlLatencyMs,
        detail:
          probe.urlReachable === false
            ? '音源远程地址不可达'
            : `${probe.urlLatencyMs ?? 0}ms`,
      });
    } else {
      checks.push({ key: 'network', state: 'pass', detail: '本地脚本' });
    }

    const searchCapable = Boolean(source.capabilities?.search);
    checks.push({
      key: 'search',
      state: !searchCapable
        ? 'unsupported'
        : probe.resolveStatus === 'ok' || probe.resolveStatus === 'search-only'
          ? 'pass'
          : 'fail',
      latencyMs: probe.resolveLatencyMs,
      detail: !searchCapable
        ? '仅解析音源（自动搭配公共曲库搜索）'
        : probe.resolveDetail || probe.resolveStatus,
    });

    checks.push({
      key: 'stream',
      state: probe.resolveStatus === 'ok' ? 'pass' : 'fail',
      latencyMs: probe.resolveLatencyMs,
      detail: probe.resolveDetail || probe.resolveStatus,
    });

    checks.push({
      key: 'lyrics',
      state: source.capabilities?.lyrics ? 'pass' : 'unsupported',
      detail: source.capabilities?.lyrics ? '插件声明支持' : '未实现',
    });

    checks.push({
      key: 'playlist',
      state: source.capabilities?.playlist ? 'pass' : 'unsupported',
      detail: source.capabilities?.playlist ? '插件声明支持' : '未实现',
    });

    if (opts?.checkUpdate && source.url) {
      try {
        const upd = await checkMusicSourceUpdate(source);
        hasUpdate = upd.hasUpdate;
        latestVersion = upd.latestVersion;
        checks.push({
          key: 'update',
          state: 'pass',
          detail: upd.hasUpdate
            ? `发现新版本：v${upd.latestVersion}`
            : `已是最新（v${upd.currentVersion}）`,
        });
      } catch (err) {
        checks.push({
          key: 'update',
          state: 'fail',
          detail: diagnoseMusicSourceError(err),
        });
      }
    }
  } else {
    // 4. Local / Subsonic / M3U / Custom JSON
    if (source.type === 'local') {
      checks.push({ key: 'network', state: 'pass', detail: '本地存储' });
    } else if (source.url?.trim()) {
      const rawUrl = source.url.trim();
      const probeUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
      const health = await probeSourceHealth(probeUrl, { timeoutMs: 8_000 });
      checks.push({
        key: 'network',
        state: health.status === 'ok' ? 'pass' : 'fail',
        latencyMs: health.latencyMs,
        detail:
          health.status === 'ok'
            ? `${health.latencyMs ?? 0}ms`
            : health.message || '无法连接',
      });
    } else {
      checks.push({ key: 'network', state: 'skipped', detail: '内联内容' });
    }
    checks.push({ key: 'search', state: 'pass', detail: `已索引 ${source.trackCount} 首曲目` });
    checks.push({
      key: 'stream',
      state: source.trackCount > 0 ? 'pass' : 'skipped',
      detail: source.trackCount > 0 ? '直链曲目已就绪' : '曲库为空',
    });
    checks.push({ key: 'lyrics', state: 'unsupported', detail: '支持同名 .lrc / 自动匹配' });
    checks.push({ key: 'playlist', state: 'pass', detail: '支持' });
  }

  const status = classifyDiagnosticStatus(checks);
  const latencyMs = Date.now() - startedAt;
  const failedChecks = checks.filter((c) => c.state === 'fail');
  const checkLabels: Record<SourceDiagnosticCheckItem['key'], string> = {
    load: '加载校验',
    network: '网络连接',
    search: '搜索接口',
    stream: '播放地址',
    lyrics: '歌词接口',
    playlist: '歌单接口',
    update: '更新状态',
  };
  const summary =
    status === 'healthy'
      ? `全部检测项通过（${latencyMs}ms）`
      : status === 'partial'
        ? `部分异常：${failedChecks.map((c) => checkLabels[c.key] ?? c.key).join('、')}失败`
        : status === 'error'
          ? failedChecks[0]?.detail || '音源不可用'
          : '尚未测试';

  appendPluginLog({
    sourceId: source.id,
    sourceName: source.name,
    action: 'probe',
    ok: status === 'healthy' || status === 'partial',
    latencyMs,
    message: `[${status}] ${summary}`,
  });

  return {
    sourceId: source.id,
    sourceName: source.name,
    status,
    latencyMs,
    checkedAt: Date.now(),
    summary,
    hasUpdate,
    latestVersion,
    checks,
  };
}

export async function diagnoseAllMusicSources(
  sources: MusicSourceConfig[],
  opts?: {
    concurrency?: number;
    checkUpdate?: boolean;
    onProgress?: (report: SourceDiagnosticReport) => void;
  }
): Promise<Record<string, SourceDiagnosticReport>> {
  const results: Record<string, SourceDiagnosticReport> = {};
  if (sources.length === 0) return results;

  const concurrency = Math.max(1, Math.min(opts?.concurrency ?? 3, sources.length));
  let cursor = 0;

  const worker = async () => {
    while (cursor < sources.length) {
      const src = sources[cursor++];
      const report = await diagnoseMusicSource(src, { checkUpdate: opts?.checkUpdate });
      results[src.id] = report;
      opts?.onProgress?.(report);
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return results;
}
