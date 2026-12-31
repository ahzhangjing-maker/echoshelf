import type {
  MusicSourceConfig,
  MusicSourceProbeStatus,
  MusicSourceUpdateInfo,
} from '../../types/music';
import type { EchoMusicSource, EchoSourceStatus } from '../types';
import { isSourceEnabled, type SourceDiagnosticReport } from './MusicTypes';

const TIMEOUT_DETAIL_RE = /timeout|timed out|超时|etimedout|aborted/i;

/**
 * Derive the canonical 5-state EchoSourceStatus:
 * - disabled (已停用)
 * - outdated (待更新)
 * - timeout  (超时)
 * - error    (异常)
 * - normal   (正常)
 */
export function resolveEchoSourceStatus(params: {
  source: MusicSourceConfig;
  report?: SourceDiagnosticReport | null;
  probe?: MusicSourceProbeStatus | null;
  updateInfo?: MusicSourceUpdateInfo | null;
}): EchoSourceStatus {
  const { source, report, probe, updateInfo } = params;

  if (!isSourceEnabled(source)) {
    return 'disabled';
  }
  if (updateInfo?.hasUpdate || report?.hasUpdate) {
    return 'outdated';
  }

  const detailText = `${report?.summary ?? ''} ${probe?.resolveDetail ?? ''} ${
    report?.checks.map((c) => c.detail ?? '').join(' ') ?? ''
  }`;
  if (
    (report?.status === 'error' || probe?.resolveStatus === 'fail') &&
    TIMEOUT_DETAIL_RE.test(detailText)
  ) {
    return 'timeout';
  }

  if (report?.status === 'error' || probe?.resolveStatus === 'fail') {
    return 'error';
  }

  return 'normal';
}

export function buildEchoMusicSourceView(params: {
  source: MusicSourceConfig;
  report?: SourceDiagnosticReport | null;
  probe?: MusicSourceProbeStatus | null;
  updateInfo?: MusicSourceUpdateInfo | null;
}): EchoMusicSource {
  const { source, report, probe, updateInfo } = params;
  const status = resolveEchoSourceStatus(params);
  const protocol: EchoMusicSource['protocol'] =
    source.type === 'plugin-js'
      ? (source.pluginFormat ?? 'musicfree')
      : source.type === 'api-manifest'
        ? 'open-api'
        : source.type === 'custom-json'
          ? 'json'
          : source.type;

  return {
    id: source.id,
    name: source.name,
    type: source.type,
    protocol,
    enabled: isSourceEnabled(source),
    status,
    version: source.version,
    latestVersion: updateInfo?.latestVersion ?? report?.latestVersion,
    author: source.author,
    description: source.description,
    url: source.url,
    supportedPlatforms: source.supportedPlatforms,
    capabilities: source.capabilities ?? {},
    latencyMs: report?.latencyMs ?? probe?.resolveLatencyMs ?? probe?.urlLatencyMs,
    lastError:
      status === 'error' || status === 'timeout'
        ? report?.summary || probe?.resolveDetail
        : undefined,
    config: source,
  };
}
