// Configurable size policy, SHA-256 integrity verification, timeout control,
// and Worker-based sandbox isolation for third-party JS music source plugins.

export const PLUGIN_POLICY_STORAGE_KEY = 'echoshelf_music_plugin_policy_v1';

export const DEFAULT_PLUGIN_WARN_SIZE_BYTES = 512 * 1024; // 512 KB soft warning threshold
export const DEFAULT_PLUGIN_MAX_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB default hard limit
export const MIN_PLUGIN_MAX_SIZE_BYTES = 512 * 1024; // 512 KB minimum configurable limit
export const MAX_CONFIGURABLE_PLUGIN_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB upper safety ceiling
export const DEFAULT_PLUGIN_INIT_TIMEOUT_MS = 5_000;
export const DEFAULT_PLUGIN_EXEC_TIMEOUT_MS = 25_000;
export const PLUGIN_SIZE_PRESET_MB = [1, 2, 5, 10] as const;

export type PluginIsolationMode = 'worker' | 'shadow-sandbox';

export interface PluginSecurityPolicy {
  /** Soft warning threshold in bytes (default: 512 KB). Exceeding emits a warning without rejecting. */
  warnSizeBytes: number;
  /** Configurable hard limit in bytes (default: 2 MB). Exceeding blocks import. */
  maxSizeBytes: number;
  /** Timeout for initial plugin evaluation / sandbox verification (default: 5s). */
  initTimeoutMs: number;
  /** Timeout for runtime async plugin calls like search/stream/lyric (default: 25s). */
  executionTimeoutMs: number;
}

export interface PluginSizeWarning {
  code: 'large-plugin';
  stage: 'pre-download' | 'file' | 'decoded';
  sizeBytes: number;
  warnThresholdBytes: number;
  maxSizeBytes: number;
  sourceName?: string;
  message: string;
}

export interface PluginSizeCheckResult {
  ok: boolean;
  sizeBytes: number;
  warning?: PluginSizeWarning;
  errorMessage?: string;
}

export function getDefaultPluginSecurityPolicy(): PluginSecurityPolicy {
  return {
    warnSizeBytes: DEFAULT_PLUGIN_WARN_SIZE_BYTES,
    maxSizeBytes: DEFAULT_PLUGIN_MAX_SIZE_BYTES,
    initTimeoutMs: DEFAULT_PLUGIN_INIT_TIMEOUT_MS,
    executionTimeoutMs: DEFAULT_PLUGIN_EXEC_TIMEOUT_MS,
  };
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function sanitizePluginSecurityPolicy(
  raw?: Partial<PluginSecurityPolicy> | null
): PluginSecurityPolicy {
  const defaults = getDefaultPluginSecurityPolicy();
  if (!raw || typeof raw !== 'object') return defaults;

  const maxSizeBytes = clampNumber(
    raw.maxSizeBytes,
    MIN_PLUGIN_MAX_SIZE_BYTES,
    MAX_CONFIGURABLE_PLUGIN_SIZE_BYTES,
    defaults.maxSizeBytes
  );
  const warnSizeBytes = clampNumber(
    raw.warnSizeBytes,
    64 * 1024,
    maxSizeBytes,
    Math.min(defaults.warnSizeBytes, maxSizeBytes)
  );
  const initTimeoutMs = clampNumber(raw.initTimeoutMs, 1_000, 30_000, defaults.initTimeoutMs);
  const executionTimeoutMs = clampNumber(
    raw.executionTimeoutMs,
    3_000,
    60_000,
    defaults.executionTimeoutMs
  );

  return {
    warnSizeBytes,
    maxSizeBytes,
    initTimeoutMs,
    executionTimeoutMs,
  };
}

let memoryPolicyCache: PluginSecurityPolicy | null = null;

function readStoragePolicy(): string | null {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function') {
      return localStorage.getItem(PLUGIN_POLICY_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
  return null;
}

export function getPluginSecurityPolicy(): PluginSecurityPolicy {
  const raw = readStoragePolicy();
  if (raw) {
    try {
      const parsed = sanitizePluginSecurityPolicy(
        JSON.parse(raw) as Partial<PluginSecurityPolicy>
      );
      memoryPolicyCache = parsed;
      return { ...parsed };
    } catch {
      // Ignore malformed stored JSON
    }
  }
  return memoryPolicyCache ? { ...memoryPolicyCache } : getDefaultPluginSecurityPolicy();
}

export function savePluginSecurityPolicy(
  patch: Partial<PluginSecurityPolicy>
): PluginSecurityPolicy {
  const merged = sanitizePluginSecurityPolicy({
    ...getPluginSecurityPolicy(),
    ...patch,
  });
  memoryPolicyCache = merged;
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(PLUGIN_POLICY_STORAGE_KEY, JSON.stringify(merged));
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
  return { ...merged };
}

export function resetPluginSecurityPolicy(): PluginSecurityPolicy {
  const defaults = getDefaultPluginSecurityPolicy();
  memoryPolicyCache = null;
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.removeItem === 'function') {
      localStorage.removeItem(PLUGIN_POLICY_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
  return defaults;
}

export function getUtf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

export function formatPluginSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(2)} MB`;
}

export function checkPluginSize(
  sizeBytes: number,
  stage: 'pre-download' | 'file' | 'decoded',
  opts?: { policy?: Partial<PluginSecurityPolicy>; sourceName?: string }
): PluginSizeCheckResult {
  const policy = sanitizePluginSecurityPolicy({
    ...getPluginSecurityPolicy(),
    ...(opts?.policy ?? {}),
  });

  if (sizeBytes > policy.maxSizeBytes) {
    const stageLabel =
      stage === 'pre-download'
        ? 'remote file'
        : stage === 'file'
          ? 'local file'
          : 'decoded script';
    return {
      ok: false,
      sizeBytes,
      errorMessage: `Plugin ${stageLabel} (${formatPluginSize(sizeBytes)}) exceeds configured ${formatPluginSize(policy.maxSizeBytes)} size limit.`,
    };
  }

  if (sizeBytes > policy.warnSizeBytes) {
    const label = opts?.sourceName ? `"${opts.sourceName}" ` : '';
    return {
      ok: true,
      sizeBytes,
      warning: {
        code: 'large-plugin',
        stage,
        sizeBytes,
        warnThresholdBytes: policy.warnSizeBytes,
        maxSizeBytes: policy.maxSizeBytes,
        sourceName: opts?.sourceName,
        message: `Plugin ${label}is ${formatPluginSize(sizeBytes)} (exceeds ${formatPluginSize(policy.warnSizeBytes)} advisory threshold; limit is ${formatPluginSize(policy.maxSizeBytes)}).`,
      },
    };
  }

  return { ok: true, sizeBytes };
}

// ─── FIPS 180-4 SHA-256 (Web Crypto + Synchronous Pure-JS Implementation) ────

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x: number, n: number): number {
  return (x >>> n) | (x << (32 - n));
}

export function computeSha256HexSync(input: string | Uint8Array): string {
  const data = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const bitLenHi = Math.floor((data.length * 8) / 0x100000000);
  const bitLenLo = (data.length * 8) >>> 0;
  const padLen = (((data.length + 9 + 63) >> 6) << 6);
  const padded = new Uint8Array(padLen);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padLen - 8, bitLenHi, false);
  view.setUint32(padLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);

  for (let offset = 0; offset < padLen; offset += 64) {
    for (let i = 0; i < 16; i++) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((n) => n.toString(16).padStart(8, '0'))
    .join('');
}

export async function computeSha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
      const hashBuf = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(hashBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fall back to pure-JS FIPS 180-4 SHA-256 in non-secure contexts
  }
  return computeSha256HexSync(bytes);
}

export function verifyPluginSha256Sync(
  code: string,
  expectedSha256?: string
): { sha256: string; valid: boolean } {
  const sha256 = computeSha256HexSync(code);
  if (!expectedSha256 || !expectedSha256.trim()) {
    return { sha256, valid: true };
  }
  return {
    sha256,
    valid: sha256.toLowerCase() === expectedSha256.trim().toLowerCase(),
  };
}

// ─── Web Worker Isolation & Hard Timeout Verification ────────────────────────

export interface WorkerSandboxCheckResult {
  isolationMode: PluginIsolationMode;
  durationMs: number;
}

const WORKER_BOOTSTRAP_SOURCE = `
"use strict";
self.onmessage = function(ev) {
  const payload = ev.data || {};
  const code = String(payload.code || "");
  const fallbackName = String(payload.fallbackName || "LX Custom Source");
  try {
    const moduleObj = { exports: {} };
    const noop = function() {};
    const makeAsyncNoop = function() { return Promise.resolve({}); };
    const lxShim = {
      env: "desktop",
      version: "2.0.0",
      EVENT_NAMES: { request: "request", inited: "inited", updateAlert: "updateAlert" },
      currentScriptInfo: { name: fallbackName, description: "", version: "1.0.0", author: "", homepage: "" },
      on: noop,
      send: function() { return Promise.resolve(); },
      request: function(_url, _opts, cb) {
        if (typeof _opts === "function") _opts(new Error("Network disabled during sandbox verification"), null, null);
        else if (typeof cb === "function") cb(new Error("Network disabled during sandbox verification"), null, null);
        return noop;
      },
      utils: {
        buffer: {
          from: function(v) { return typeof v === "string" ? new TextEncoder().encode(v) : new Uint8Array(v || 0); },
          bufToString: function(b) { return new TextDecoder().decode(b); }
        },
        crypto: {
          md5: function(s) { return String(s || ""); },
          randomBytes: function(n) { return new Uint8Array(Math.max(0, Math.min(Number(n) || 0, 1024))); }
        }
      }
    };
    const requireShim = function(modName) {
      if (modName === "axios") {
        const ax = function() { return makeAsyncNoop(); };
        ax.get = makeAsyncNoop;
        ax.post = makeAsyncNoop;
        ax.request = makeAsyncNoop;
        ax.create = function() { return ax; };
        return ax;
      }
      return {};
    };
    const bufferShim = {
      from: function(v) { return typeof v === "string" ? new TextEncoder().encode(v) : new Uint8Array(v || 0); },
      isBuffer: function(v) { return v instanceof Uint8Array; },
      concat: function() { return new Uint8Array(0); }
    };
    const sandboxGlobal = {
      lx: lxShim,
      Buffer: bufferShim,
      console: { log: noop, warn: noop, error: noop },
      URL: URL,
      URLSearchParams: URLSearchParams,
      TextEncoder: TextEncoder,
      TextDecoder: TextDecoder,
      atob: atob,
      btoa: btoa,
      setTimeout: setTimeout,
      clearTimeout: clearTimeout
    };
    const fn = new Function(
      "module", "exports", "require", "lx", "Buffer",
      "globalThis", "global", "self", "window", "document",
      "localStorage", "sessionStorage", "indexedDB", "caches",
      "fetch", "XMLHttpRequest", "WebSocket", "importScripts",
      "__TAURI__", "__TAURI_INTERNALS__", "navigator", "location",
      '"use strict";\\n' + code
    );
    fn(
      moduleObj, moduleObj.exports, requireShim, lxShim, bufferShim,
      sandboxGlobal, sandboxGlobal, sandboxGlobal, undefined, undefined,
      undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined
    );
    self.postMessage({ ok: true });
  } catch (err) {
    self.postMessage({ ok: false, error: err && err.message ? String(err.message) : String(err) });
  }
};
`;

/**
 * Verifies a third-party plugin script inside an isolated Web Worker with a hard
 * termination timeout so infinite loops or CPU bombs cannot freeze the main thread.
 * Falls back to `'shadow-sandbox'` only when the host runtime lacks Worker/Blob support.
 */
export async function verifyPluginInWorkerSandbox(
  code: string,
  opts?: { timeoutMs?: number; fallbackName?: string }
): Promise<WorkerSandboxCheckResult> {
  const timeoutMs = clampNumber(
    opts?.timeoutMs ?? getPluginSecurityPolicy().initTimeoutMs,
    500,
    30_000,
    DEFAULT_PLUGIN_INIT_TIMEOUT_MS
  );
  const startedAt = Date.now();

  if (
    typeof Worker === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return { isolationMode: 'shadow-sandbox', durationMs: Date.now() - startedAt };
  }

  let blobUrl: string | null = null;
  let worker: Worker | null = null;
  try {
    const blob = new Blob([WORKER_BOOTSTRAP_SOURCE], { type: 'application/javascript' });
    blobUrl = URL.createObjectURL(blob);
    worker = new Worker(blobUrl);
  } catch {
    if (blobUrl) {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // Ignore cleanup failure
      }
    }
    return { isolationMode: 'shadow-sandbox', durationMs: Date.now() - startedAt };
  }

  return new Promise<WorkerSandboxCheckResult>((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      if (worker) {
        try {
          worker.terminate();
        } catch {
          // Ignore terminate failure
        }
        worker = null;
      }
      if (blobUrl) {
        try {
          URL.revokeObjectURL(blobUrl);
        } catch {
          // Ignore revoke failure
        }
        blobUrl = null;
      }
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        new Error(
          `Plugin sandbox initialization timed out after ${Math.round(timeoutMs / 1000)}s (terminated isolated worker).`
        )
      );
    }, timeoutMs);

    worker!.onmessage = (ev: MessageEvent<{ ok?: boolean; error?: string }>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      if (ev.data?.ok) {
        resolve({ isolationMode: 'worker', durationMs: Date.now() - startedAt });
      } else {
        reject(new Error(ev.data?.error || 'Plugin failed isolated worker verification.'));
      }
    };

    worker!.onerror = (ev: ErrorEvent) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      reject(new Error(ev.message || 'Plugin crashed inside isolated worker sandbox.'));
    };

    worker!.postMessage({
      code,
      fallbackName: opts?.fallbackName || 'LX Custom Source',
    });
  });
}
