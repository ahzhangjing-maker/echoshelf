import type { MusicQuality, MusicSourceConfig, MusicTrack } from '../../types/music';
import { MAX_AUTO_FALLBACK_SOURCES } from '../pluginEngine';
import {
  canDynamicallyResolveSource,
  isUnifiedSearchableSource,
  resolvePlayableResourceUnified,
  searchSourceUnified,
} from './MusicService';
import { isSourceEnabled, type musicTrackToEchoSong, type PlayableResource } from './MusicTypes';
import { normalizeToEchoSong, verifySongMatchForSwitch } from './SongNormalizer';

export interface PlaybackResolveResult {
  resource: PlayableResource;
  source: MusicSourceConfig;
  matchedTrack: MusicTrack;
  switchedSource: boolean;
  downgradedFrom?: MusicQuality;
  attempts: Array<{ sourceId: string; sourceName: string; ok: boolean; error?: string }>;
}

/**
 * Unified PlaybackResolver:
 * 1. Tries primary source (with quality downgrade: lossless -> high -> standard)
 * 2. On failure, automatically cascades across enabled fallback sources in priority order
 * 3. Every fallback match passes multi-factor `verifySongMatchForSwitch` (title + artist + duration)
 * 4. Caps fallback attempts (`maxFallbackSources`) to prevent infinite loops
 */
export async function resolvePlaybackWithFallback(params: {
  track: MusicTrack;
  sources: readonly MusicSourceConfig[];
  quality: MusicQuality;
  forceRefresh?: boolean;
  maxFallbackSources?: number;
  excludeSourceIds?: readonly string[];
  onDowngrade?: (from: MusicQuality, to: MusicQuality) => void;
}): Promise<PlaybackResolveResult | null> {
  const {
    track,
    sources,
    quality,
    forceRefresh = false,
    maxFallbackSources = MAX_AUTO_FALLBACK_SOURCES,
    excludeSourceIds = [],
    onDowngrade,
  } = params;

  const excluded = new Set(excludeSourceIds);
  const attempts: PlaybackResolveResult['attempts'] = [];
  let downgradedFrom: MusicQuality | undefined;

  const handleDowngrade = (from: MusicQuality, to: MusicQuality) => {
    if (!downgradedFrom) downgradedFrom = from;
    onDowngrade?.(from, to);
  };

  // 1) Try primary source first (if not excluded)
  const primarySource = sources.find((s) => s.id === track.sourceId);
  if (primarySource && isSourceEnabled(primarySource) && !excluded.has(primarySource.id)) {
    try {
      const song = normalizeToEchoSong(track);
      const resource = await resolvePlayableResourceUnified(song, primarySource, quality, {
        forceRefresh,
        onDowngrade: handleDowngrade,
      });
      if (resource?.url) {
        attempts.push({ sourceId: primarySource.id, sourceName: primarySource.name, ok: true });
        return {
          resource,
          source: primarySource,
          matchedTrack: track,
          switchedSource: false,
          downgradedFrom,
          attempts,
        };
      }
      attempts.push({
        sourceId: primarySource.id,
        sourceName: primarySource.name,
        ok: false,
        error: 'Empty stream URL',
      });
    } catch (err) {
      attempts.push({
        sourceId: primarySource.id,
        sourceName: primarySource.name,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
    excluded.add(primarySource.id);
  }

  // 2) Try pre-matched alternateSources attached during multi-source search
  const targetSong = normalizeToEchoSong(track);
  let fallbackCount = 0;

  if (Array.isArray(track.alternateSources)) {
    for (const alt of track.alternateSources) {
      if (fallbackCount >= maxFallbackSources) break;
      if (excluded.has(alt.sourceId)) continue;
      const altSource = sources.find((s) => s.id === alt.sourceId);
      if (!altSource || !canDynamicallyResolveSource(altSource)) continue;

      const check = verifySongMatchForSwitch(targetSong, normalizeToEchoSong(alt.track));
      if (!check.matched) continue;

      fallbackCount += 1;
      excluded.add(altSource.id);
      try {
        const resource = await resolvePlayableResourceUnified(
          normalizeToEchoSong(alt.track),
          altSource,
          quality,
          { forceRefresh: true, onDowngrade: handleDowngrade }
        );
        if (resource?.url) {
          attempts.push({ sourceId: altSource.id, sourceName: altSource.name, ok: true });
          return {
            resource,
            source: altSource,
            matchedTrack: alt.track,
            switchedSource: true,
            downgradedFrom,
            attempts,
          };
        }
        attempts.push({
          sourceId: altSource.id,
          sourceName: altSource.name,
          ok: false,
          error: 'Empty stream URL',
        });
      } catch (err) {
        attempts.push({
          sourceId: altSource.id,
          sourceName: altSource.name,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  // 3) Search remaining enabled sources in priority order with strict multi-factor verification
  const query = `${track.title.trim()} ${track.artist.trim()}`.trim();
  if (!query) return null;

  for (const candSource of sources) {
    if (fallbackCount >= maxFallbackSources) break;
    if (excluded.has(candSource.id)) continue;
    if (!isSourceEnabled(candSource)) continue;
    if (!canDynamicallyResolveSource(candSource) || !isUnifiedSearchableSource(candSource)) {
      continue;
    }

    fallbackCount += 1;
    excluded.add(candSource.id);

    try {
      const songs = await searchSourceUnified(candSource, query, { page: 1, limit: 8 });
      let bestSong: ReturnType<typeof musicTrackToEchoSong> | null = null;
      let bestScore = -1;

      for (const s of songs) {
        const check = verifySongMatchForSwitch(targetSong, s);
        if (check.matched && check.score > bestScore) {
          bestScore = check.score;
          bestSong = s;
        }
      }

      if (!bestSong) {
        attempts.push({
          sourceId: candSource.id,
          sourceName: candSource.name,
          ok: false,
          error: 'No verified song match',
        });
        continue;
      }

      const resource = await resolvePlayableResourceUnified(bestSong, candSource, quality, {
        forceRefresh: true,
        onDowngrade: handleDowngrade,
      });
      if (resource?.url) {
        attempts.push({ sourceId: candSource.id, sourceName: candSource.name, ok: true });
        return {
          resource,
          source: candSource,
          matchedTrack: {
            ...track,
            id: bestSong.id,
            sourceId: candSource.id,
            sourceName: candSource.name,
            platform: bestSong.platform,
            rawTrack: bestSong.rawTrack,
            streamUrl: resource.url,
            quality: resource.quality,
            expiresAt: resource.expiresAt,
          },
          switchedSource: true,
          downgradedFrom,
          attempts,
        };
      }
      attempts.push({
        sourceId: candSource.id,
        sourceName: candSource.name,
        ok: false,
        error: 'Empty stream URL',
      });
    } catch (err) {
      attempts.push({
        sourceId: candSource.id,
        sourceName: candSource.name,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return null;
}
