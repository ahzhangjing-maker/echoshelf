# Changelog

All notable changes to **EchoShelf（回声书架）** are documented in this file.

## [2.2.0] - 2026-12-26

### Zero-Docker Free Desktop Neural Voices, NAS Libraries (Audiobookshelf & OPDS), Bilingual UI & Architecture Split

#### Built-In Free Neural Voices & Always-On-Top Floating Mini-Bar (Desktop)
- **Zero-Docker Built-In Desktop Neural TTS (`desktop-neural`)**: Integrated native Rust `msedge-tts` (`Sec-MS-GEC v2` + `rustls`) providing natural Chinese/English/Japanese neural voices (Xiaoxiao, Yunxi, Yunjian, Ava, Andrew, Nanami) out of the box with zero Docker or API keys — supporting live playback with sentence prefetching, Audiobook Studio MP3/M4B export, and Radio Drama audio export, with automatic fallback to system voices offline.
- **Always-On-Top Floating Mini Subtitle Bar**: Added native borderless always-on-top `"mini-bar"` window on Desktop (`?mode=mini-bar` synced via Tauri events, toggleable from Player, MiniPlayer, or System Tray menu) plus a draggable in-page Floating Subtitle Bar on Web/PWA.

#### NAS & Self-Hosted Book Libraries
- **Audiobookshelf Client (`src/sources/audiobookshelfProvider.ts`)**: Connect to self-hosted Audiobookshelf servers via Server URL + API Token (stripped from backups), browse libraries, import multi-file or single-file M4B chapter-bounded audiobooks directly to Bookshelf, and sync progress back to ABS.
- **OPDS 1.2 / 2.0 Catalog Browser (`src/sources/opdsProvider.ts`)**: Supports Atom XML 1.2 and OPDS 2.0 JSON (Calibre-Web, Kavita, Komga, Standard Ebooks, Project Gutenberg) with optional Basic Auth, hierarchical catalog browsing, and 1-click EPUB/PDF/TXT/MOBI/Audio import.

#### Bilingual i18n, Library Management & Android Bluetooth Controls
- **Chinese / English Bilingual Interface (`src/i18n/index.ts`)**: Auto-detects system language (`auto | zh | en`) with instant 1-click switching in sidebar, mobile header, and Preferences.
- **Bookshelf Multi-Dimensional Sorting & Batch Management**: Sort books by Recently Played, Date Added, Title A-Z, Progress, or Duration; toggle Batch Select mode to bulk-assign collections, favorite, or remove books.
- **Android Native `MediaSessionCompat`**: Upgraded `MediaPlaybackService` with `androidx.media` `MediaSessionCompat` and `MediaStyle` notifications for native Bluetooth earbuds, car steering-wheel, and Android lock-screen media controls.

#### Architecture Performance & CI Modernization
- **High-Frequency Progress Context Split (`PlaybackProgressContext`)**: Isolated `currentTime`, `duration`, `currentSentenceIndex`, and `sleepRemainingSec` from `EchoShelfContext` and memoized core context values so bookshelf, sidebar, and unrelated views never re-render during audio playback ticks.
- **Vite Code-Splitting**: Split `react-vendor`, `lucide-icons`, and `epub-zip` chunks, reducing main app bundle from 491 kB to 266 kB (76 kB gzip).
- **CI Modernization & Test Coverage**: Upgraded GitHub Actions to Node 24-native `actions/checkout@v5` and `actions/setup-node@v5`, and expanded automated Vitest suite to **33 unit tests**.

---

## [2.1.0] - 2026-12-25

### Desktop Native Integration, Pro Audio DSP, M4B Embedded Chapters & Library Scale

#### Desktop Native Experience (Tauri v2)
- **System Tray & Background Playback**: Added native system tray icon with left-click show/focus and right-click playback menu (`Show/Hide`, `Play/Pause`, `Previous Chapter`, `Next Chapter`, `Quit`). Closing the window minimizes to tray by default (`CloseRequested` intercept, configurable in Preferences).
- **Single-Instance & Window State Persistence**: Enabled `tauri-plugin-single-instance` (re-launching focuses existing window instead of opening duplicates) and `tauri-plugin-window-state` (remembers window size and position).
- **OS-Level Global Media Hotkeys**: Registered system-wide `MediaPlayPause`, `MediaTrackPrevious`, `MediaTrackNext`, and `Ctrl+Alt+Space` via `tauri-plugin-global-shortcut` (non-fatal if claimed by another app).
- **CORS-Free Native HTTP Bridge**: Added Rust `native_http_request` (`reqwest` + `rustls-tls`) via `src/utils/nativeFetch.ts`, eliminating CORS blocks on Desktop for WebDAV (Jianguoyun/Nextcloud), Ollama/LM Studio, local/remote TTS, RSS feeds, Open Library cover search, and remote chapter caching.
- **Zero-Copy Local Folder Scanner**: Added native directory picker + Rust `scan_local_folder` / `read_local_file_bytes` + Tauri `assetProtocol` (`convertFileSrc`) so GB-scale audio folders stream directly from disk via `localFilePath` without copying into IndexedDB.

#### Pro Audio, M4B & Library Experience
- **Native Single-File M4B Parser (`src/parsers/m4bParser.ts`)**: Pure TypeScript MP4/ISO BMFF binary parser extracting Nero `chpl` and QuickTime `chap` embedded chapters (`startSec`/`endSec`) and iTunes `ilst` metadata (`©nam`, `©ART`, `covr`), with instant zero-reload seeking across chapters within the same M4B file.
- **Web Audio Real-Time DSP (`src/player/audioProcessor.ts`)**: Added **Voice Boost** (85Hz high-pass + 2.8kHz vocal clarity boost + `DynamicsCompressor`) and **Trim Silence** (RMS monitor accelerating through long pauses), strictly guarded to CORS-safe sources to avoid muting non-CORS streams.
- **A-B Loop Repeat**: Added A-B precision repeat controls working seamlessly in both Audio (seconds) and TTS (sentence range) modes.
- **Custom Collections & In-Book Full-Text Search**: Added user-managed book collections (`书单分组`) on Bookshelf and `EditBookModal` (preserved in backups), plus cross-chapter in-book full-text keyword search (`全文搜词`) with click-to-jump playback inside `PlayerWorkspace`.
- **Windowed Long-Chapter Transcript**: Added smart windowed rendering when chapters exceed 260 sentences so 50k+ char chapters stay 60fps, with on-demand expand controls.
- **Natural Voice Auto-Pick & Local AI Auto-Discovery**: Added one-click natural system voice ranking (`pickBestNaturalSystemVoice`) and parallel local port probing (`8880` Kokoro, `8000` Piper, `5050` Edge-TTS, `11434` Ollama, `1234` LM Studio) in `VoiceWorkshopView`.
- **Radio Drama Mixed Audio Export (`src/drama/dramaRenderer.ts`)**: Render full multi-character drama chapters to ID3v2.3-tagged MP3 (no ambient) or OfflineAudioContext-mixed 16-bit WAV (with procedural ambient soundscape).
- **Android Foreground Media Service**: Added native `MediaPlaybackService` (`mediaPlayback` foreground service) + `MediaControlPlugin` with notification-shade transport controls for stable screen-off background listening.
- **30-Second Skippable Onboarding (`OnboardingModal`)**: Added first-visit guided tour (re-openable anytime from Preferences).

#### Testing
- Expanded automated Vitest suite to **28 unit tests**, adding synthetic binary MP4/M4B Nero `chpl` + `ilst` parsing tests, Web Audio DSP CORS safety guard tests, natural voice ranking tests, and collection backup round-trip tests.

---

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
