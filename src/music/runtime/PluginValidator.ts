import type { MusicPluginFormat } from '../../types/music';
import { isLikelyObfuscatedScript } from '../pluginDiagnostics';
import {
  checkPluginSize,
  computeSha256Hex,
  getUtf8ByteLength,
  type PluginSecurityPolicy,
  type PluginSizeCheckResult,
} from '../pluginSecurity';

export interface PluginValidationResult {
  ok: boolean;
  sizeBytes: number;
  sha256: string;
  detectedFormat: MusicPluginFormat;
  obfuscated: boolean;
  sizeCheck: PluginSizeCheckResult;
  errorMessage?: string;
}

export function detectPluginFormatFromSource(code: string): MusicPluginFormat {
  if (
    /globalThis\.lx|window\.lx|EVENT_NAMES|@name\s+.+[\r\n][\s\S]*lx\.on\s*\(/i.test(code) ||
    /\blx\.send\s*\(\s*(?:EVENT_NAMES\.inited|['"]inited['"])/i.test(code)
  ) {
    return 'lx';
  }
  if (/module\.exports|exports\.\w+\s*=|getMediaSource|getTopLists|getMusicSheetInfo/i.test(code)) {
    return 'musicfree';
  }
  return 'echoshelf';
}

/**
 * Validates a single third-party JS plugin script before sandbox instantiation:
 * - UTF-8 byte length against configurable policy (512KB advisory, 5MB default, up to 10MB max)
 * - SHA-256 integrity hash generation
 * - Obfuscation heuristic check
 * - Protocol detection (LX Music vs MusicFree vs EchoShelf)
 */
export async function validatePluginScript(
  code: string,
  opts?: {
    sourceName?: string;
    policyOverride?: Partial<PluginSecurityPolicy>;
  }
): Promise<PluginValidationResult> {
  const sizeBytes = getUtf8ByteLength(code);
  const sizeCheck = checkPluginSize(sizeBytes, 'decoded', {
    sourceName: opts?.sourceName,
    policy: opts?.policyOverride,
  });
  const sha256 = await computeSha256Hex(code);
  const detectedFormat = detectPluginFormatFromSource(code);
  const obfuscated = isLikelyObfuscatedScript(code);

  if (!sizeCheck.ok) {
    return {
      ok: false,
      sizeBytes,
      sha256,
      detectedFormat,
      obfuscated,
      sizeCheck,
      errorMessage: sizeCheck.errorMessage,
    };
  }

  return {
    ok: true,
    sizeBytes,
    sha256,
    detectedFormat,
    obfuscated,
    sizeCheck,
  };
}
