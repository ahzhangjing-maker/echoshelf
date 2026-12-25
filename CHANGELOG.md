# Changelog

All notable changes to **EchoShelf（回声书架）** are documented in this file.

## [2.0.0] - 2026-12-25

### Major Upgrade: Open-Source, Local-First AI Audiobook & Reading Workbench

#### UI / UX & Accessibility
- **Compact Continue Listening Bar**: Reduced vertical footprint on the home bookshelf so books are visible immediately above the fold.
- **Fluid Responsive Shelf Grid**: Replaced fixed column breakpoints with DPI-adaptive `.shelf-grid` (`auto-fill, minmax(...)`).
- **Standalone Immersive Player View**: Added dedicated `player` tab/page (`ImmersivePlayerView`) alongside refactored shared `PlayerWorkspace`; `MiniPlayer` automatically hides on the player page and main views reserve safe bottom spacing so cards are never obscured.
- **Theme & Accent Customization**: Preserved `paper`, `sepia`, and `vinyl` themes + warm terracotta branding; added **Follow System** theme (`prefers-color-scheme`), 5 accent color presets, custom hex color picker, and `PreferencesModal`.
- **Lightweight Multi-Level Toast Stack**: Replaced single toast overlay with accessible stacked non-blocking `ToastStack` (`info | success | warning | error`).
- **Cover Auto-Fetch**: Added free Open Library cover search inside `EditBookModal`, complementing local image upload and default typographic cover generation.
- **Accessibility & Shortcuts**: Added skip-to-content link, `:focus-visible` rings, ARIA labels/roles, `prefers-reduced-motion` support, and customizable global keyboard shortcuts (including `F` for immersive player).

#### Player & Persistence
- **Play Queue**: Added persistent `playQueue` with enqueue, play-next, reorder up/down, clear, and automatic handoff when the current book completes.
- **Audio Resilience**: Added background next-chapter preloader, one-click remote chapter offline caching to IndexedDB (`cachedAudioKey`), and automatic exponential-backoff retry on transient network stream errors.
- **Schema v2 Migration & Rollback**: Introduced `src/storage/migrations.ts` performing idempotent `v1 → v2` migration with automatic pre-migration snapshot capture (`echoshelf_migration_snapshot_v1`) and one-click rollback UI in `StatsView`.
- **Multi-Format Ebook Parsers**: Added lazy-loaded offline parsers for **DOCX** (`word/document.xml`), **PDF** (`pdfjs-dist` with local bundled worker + scanned-PDF detection), and **DRM-free MOBI** (PalmDB + PalmDOC LZ77 decompressor + EXTH metadata), plus a transparent format capability matrix.

#### AI Voice Workshop & Audiobook Production Studio
- **Unified `TTSEngineAdapter` Layer**: Implemented `browser-web-speech`, `android-native`, and `openai-compat` (supporting local free Kokoro-FastAPI, OpenedAI-Speech/Piper, Edge-TTS local proxy, or optional OpenAI-compatible API).
- **AI Voice Workshop (`VoiceWorkshopView`)**: Live engine health checks, voice filtering/categorization, rate/pitch/volume/emotion audition, custom voice presets, per-book voice binding, and automatic retry + fallback engine switching.
- **Audiobook Production Studio (`StudioView`)**: Configurable text cleaning pipeline with before/after metrics and write-back; batch synthesis queue with Pause/Resume, per-chapter retry, and IndexedDB caching; pure TypeScript **ID3v2.3** Unicode + cover (`APIC`) MP3 export; and **M4B chapter production bundle** (`.zip` with tagged chapter MP3s, cover, `chapters.ffmetadata`, and `build-m4b.sh / .ps1`).

#### AI Radio Drama Mode, AI Reading Companion & WebDAV Sync
- **AI Radio Drama (`DramaView`)**: Bilingual dialogue & speaker attribution parser with multi-turn alternation, role voice/pitch casting, manual per-line speaker editor, single-line audition preview, multi-voice playback, and pure Web Audio offline procedural ambient soundscapes (rain, fireplace, night wind, tranquil pad).
- **AI Reading Companion (`CompanionView`)**: Works 100% offline via extractive summarization, interactive SVG character co-occurrence graph, key takeaways, grounded passage retrieval Q&A, and Markdown note organization; optionally connects to local Ollama / LM Studio or compatible LLMs while clearly separating verbatim source quotes from AI-generated text.
- **Optional WebDAV Sync**: Opt-in privacy-first manual WebDAV backup push/pull (disabled by default; strips API keys and passwords from backups).

#### Engineering & Performance
- Added route-level `React.lazy` code splitting + `ErrorBoundary` around workbench views.
- Expanded Vitest automated test suite from 13 to 24 unit tests covering migrations, rollback, PalmDOC decompression, text cleaning, ID3v2 writer, TTS failover, drama parsing, offline companion, and WebDAV helpers.
- Added bilingual `README.md` / `README.en.md`, `CHANGELOG.md`, and `docs/ARCHITECTURE.md`.

---

## [1.3.0] - 2026-12-25
- Added cross-platform in-app updater (Tauri Ed25519 signed auto-update & relaunch, Android native `AppUpdaterPlugin` with persistent PKCS12 signing, PWA hot reload).
- Redesigned transparent-corner headphone-book app icon across Web, Windows `.ico`, macOS `.icns`, Linux PNG, and Android adaptive mipmaps.
- Added SignPath Foundation Windows code-signing policy (`CODE_SIGNING_POLICY.md`, `PRIVACY.md`, `SECURITY.md`) and automated CI signing workflow integration.

## [1.2.0] - 2026-12-24
- Added Tauri v2 desktop builds (Windows `.exe`/`.msi`, macOS Universal `.dmg`, Linux `.deb`/`.AppImage`), Capacitor Android `.apk` build with native `TextToSpeech` plugin, and offline standalone web ZIP package.

## [1.0.0] - 2026-12-24
- Initial open-source release of EchoShelf with dual-mode Audio + Web Speech TTS player, local MP3/M4B/TXT/EPUB import, LibriVox public-domain catalog, RSS 2.0 importer, synced transcripts, bookmarks/Markdown export, and 3 reading themes.
