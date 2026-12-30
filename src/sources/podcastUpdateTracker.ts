const PODCAST_NEW_EPS_KEY = 'echoshelf_podcast_new_eps_v1';
const PODCAST_LAST_SILENT_REFRESH_KEY = 'echoshelf_podcast_last_silent_refresh_v1';

/** Minimum interval between automatic silent background RSS checks (30 minutes). */
export const PODCAST_SILENT_REFRESH_COOLDOWN_MS = 30 * 60 * 1000;

export function loadPodcastNewEpisodeCounts(): Record<string, number> {
  try {
    const raw = localStorage.getItem(PODCAST_NEW_EPS_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        out[k] = Math.floor(v);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function savePodcastNewEpisodeCounts(counts: Record<string, number>): void {
  try {
    const cleaned: Record<string, number> = {};
    for (const [k, v] of Object.entries(counts)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        cleaned[k] = Math.floor(v);
      }
    }
    localStorage.setItem(PODCAST_NEW_EPS_KEY, JSON.stringify(cleaned));
  } catch {
    // ignore storage errors
  }
}

export function shouldRunSilentPodcastRefresh(
  nowMs = Date.now(),
  cooldownMs = PODCAST_SILENT_REFRESH_COOLDOWN_MS
): boolean {
  try {
    const raw = localStorage.getItem(PODCAST_LAST_SILENT_REFRESH_KEY);
    const last = raw ? Number(raw) : 0;
    if (!Number.isFinite(last)) return true;
    return nowMs - last >= cooldownMs;
  } catch {
    return false;
  }
}

export function markSilentPodcastRefreshRan(nowMs = Date.now()): void {
  try {
    localStorage.setItem(PODCAST_LAST_SILENT_REFRESH_KEY, String(nowMs));
  } catch {
    // ignore storage errors
  }
}
