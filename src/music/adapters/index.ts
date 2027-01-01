import { defaultSourceRegistry } from '../core/SourceRegistry';
import { createJsonPlaylistAdapter, JsonPlaylistAdapter } from './JsonPlaylistAdapter';
import { createLocalMusicAdapter, LocalMusicAdapter } from './LocalMusicAdapter';
import { createLXMusicAdapter, LXMusicAdapter } from './LXMusicAdapter';
import { createM3UAdapter, M3UAdapter } from './M3UAdapter';
import { createMusicFreeAdapter, MusicFreeAdapter } from './MusicFreeAdapter';
import { createNativeOpenAdapter } from './openMusicAdapters';
import { createOpenSubsonicAdapter, OpenSubsonicAdapter } from './OpenSubsonicAdapter';

let registered = false;

export function ensureDefaultMusicAdaptersRegistered(): void {
  if (registered) return;
  registered = true;
  defaultSourceRegistry.registerFactory(createLXMusicAdapter);
  defaultSourceRegistry.registerFactory(createMusicFreeAdapter);
  defaultSourceRegistry.registerFactory(createNativeOpenAdapter);
  defaultSourceRegistry.registerFactory(createLocalMusicAdapter);
  defaultSourceRegistry.registerFactory(createOpenSubsonicAdapter);
  defaultSourceRegistry.registerFactory(createM3UAdapter);
  defaultSourceRegistry.registerFactory(createJsonPlaylistAdapter);
}

ensureDefaultMusicAdaptersRegistered();

export {
  createJsonPlaylistAdapter,
  createLocalMusicAdapter,
  createLXMusicAdapter,
  createM3UAdapter,
  createMusicFreeAdapter,
  createNativeOpenAdapter,
  createOpenSubsonicAdapter,
  JsonPlaylistAdapter,
  LocalMusicAdapter,
  LXMusicAdapter,
  M3UAdapter,
  MusicFreeAdapter,
  OpenSubsonicAdapter,
};
