import { getPluginSecurityPolicy, verifyPluginSha256Sync } from '../pluginSecurity';
import { appendPluginLog } from '../plugin/PluginRegistry';

/**
 * Host globals that third-party plugins must NEVER access directly.
 * Shadowing them as `undefined` inside the sandbox closure prevents malicious scripts
 * from reading localStorage secrets, touching IndexedDB, mutating DOM, or calling Tauri/Capacitor IPC.
 */
export const BLOCKED_HOST_GLOBALS = [
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'document',
  '__TAURI__',
  '__TAURI_INTERNALS__',
  'Capacitor',
  'webkit',
  'process',
  'fs',
  'child_process',
] as const;

export interface SandboxExecutionOptions {
  sourceId: string;
  sourceName: string;
  action: 'search' | 'stream' | 'lyrics' | 'probe' | 'error';
  timeoutMs?: number;
  expectedSha256?: string;
  pluginCode?: string;
}

/**
 * Executes an isolated async plugin operation with:
 * 1. Optional SHA-256 integrity re-check before execution
 * 2. Strict timeout boundary (defaults to policy.executionTimeoutMs)
 * 3. Exception isolation + structured runtime log recording so one bad plugin
 *    can never crash the player or other plugins.
 */
export async function executeInPluginSandbox<T>(
  opts: SandboxExecutionOptions,
  task: () => Promise<T>
): Promise<T> {
  const startedAt = Date.now();
  const timeoutMs = opts.timeoutMs ?? getPluginSecurityPolicy().executionTimeoutMs;

  if (opts.pluginCode && opts.expectedSha256) {
    const intact = verifyPluginSha256Sync(opts.pluginCode, opts.expectedSha256);
    if (!intact) {
      const err = new Error(
        `Integrity check failed for plugin "${opts.sourceName}" (SHA-256 mismatch).`
      );
      appendPluginLog({
        sourceId: opts.sourceId,
        sourceName: opts.sourceName,
        action: opts.action,
        ok: false,
        latencyMs: Date.now() - startedAt,
        message: err.message,
      });
      throw err;
    }
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      task(),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new Error(
              `Plugin "${opts.sourceName}" timed out during ${opts.action} after ${Math.round(timeoutMs / 1000)}s.`
            )
          );
        }, timeoutMs);
      }),
    ]);
    return result;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    appendPluginLog({
      sourceId: opts.sourceId,
      sourceName: opts.sourceName,
      action: opts.action,
      ok: false,
      latencyMs: Date.now() - startedAt,
      message: msg,
    });
    throw err;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
