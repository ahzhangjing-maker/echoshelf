# EchoShelf

> **An open-source, local-first, privacy-first AI Audiobook & TTS Reading Workbench.**  
> **[English](./README.en.md)** · **[简体中文](./README.md)** · **[Architecture](./docs/ARCHITECTURE.md)** · **[Changelog](./CHANGELOG.md)**

[![Live Demo](https://img.shields.io/badge/Live_Demo-Launch_PWA-C85A32?style=for-the-badge)](https://ahzhangjing-maker.github.io/echoshelf/)
[![Releases](https://img.shields.io/badge/Download-Installers-2F7D57?style=for-the-badge)](https://github.com/ahzhangjing-maker/echoshelf/releases/latest)
[![CI](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/ci.yml/badge.svg)](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-C85A32.svg)](./LICENSE)

- **Live Web / PWA**: https://ahzhangjing-maker.github.io/echoshelf/
- **Cross-Platform Installers (Windows / macOS / Linux / Android / Offline Web ZIP)**: https://github.com/ahzhangjing-maker/echoshelf/releases/latest

---

## Screenshots (v2.1)

| Paper Bookshelf & Custom Collections | Vinyl Dark Immersive Player & In-Book Search |
| :---: | :---: |
| ![EchoShelf Paper Bookshelf](./docs/screenshots/bookshelf-paper.png) | ![EchoShelf Vinyl Dark Player](./docs/screenshots/player-vinyl.png) |

| Sepia Eye-Care · AI Radio Drama Studio | Paper · Grounded AI Reading Companion |
| :---: | :---: |
| ![EchoShelf AI Radio Drama](./docs/screenshots/drama-sepia.png) | ![EchoShelf AI Reading Companion](./docs/screenshots/companion-summary.png) |

---

## Core Design Principles

- **Local-First & Privacy by Default**: No mandatory sign-in, zero telemetry, and zero automatic uploads of books, audio, or notes. Sensitive API keys and WebDAV passwords stay exclusively on-device and are automatically stripped from exported backups.
- **Free & Open-Source First**: Full reading, multi-format parsing, offline AI companion analysis, radio drama script casting, and procedural Web Audio ambient soundscapes work 100% locally for free. Local open-source neural engines (**Kokoro-FastAPI**, **Piper**, **Ollama**, **LM Studio**) are first-class citizens; cloud APIs remain strictly optional.
- **Safe Data Evolution**: Versioned `v1 → v2` storage schema migration with automatic pre-migration snapshot capture and one-click rollback.

---

## Highlights in v2.2

### Zero-Docker Neural Voices, Self-Hosted NAS Libraries, Bilingual UI & Native OS Integration
- **Built-In Free Desktop Neural Voices (Zero Docker)**: Native Rust `msedge-tts` integration delivers lifelike neural voices (Xiaoxiao, Yunxi, Ava, Andrew, Nanami) out of the box on Windows/macOS/Linux with zero Docker or API keys — powering live playback, MP3/M4B studio exports, and radio drama rendering with automatic offline fallback.
- **Self-Hosted NAS Libraries (Audiobookshelf & OPDS 1.2/2.0)**: Connect directly to your **Audiobookshelf** server (with cover art, multi-track & M4B chapter support) or browse **Calibre-Web / Kavita / Standard Ebooks / Project Gutenberg** OPDS catalogs with 1-click import.
- **Bilingual Chinese / English UI (`i18n`)**: Automatically follows OS language with instant 1-click toggle in the sidebar, mobile bar, and Preferences.
- **Always-On-Top Floating Mini Subtitle Bar**: Frameless always-on-top desktop mini-bar window (draggable, synced live transcript & transport controls, toggleable from Tray) plus draggable in-page floating bar on Web/PWA.
- **Bookshelf Sorting & Batch Management**: Sort by Recently Played, Date Added, Title, Progress, or Duration, plus multi-select batch collection assignment, favoriting, and removal.
- **Android Bluetooth & Car Controls (`MediaSessionCompat`)**: Native Android `MediaPlaybackService` with `MediaSessionCompat` and `MediaStyle` notifications for rock-solid background playback and headset/car controls.
- **Performance & Architecture**: High-frequency playback ticks isolated into `PlaybackProgressContext` to prevent full-tree re-renders during playback, plus Vite vendor chunk splitting (main app bundle reduced to `76 kB` gzip).

### Desktop Native Integration & Background Playback
- **System Tray & Close-to-Tray**: Native system tray icon with right-click playback menu (`Show/Hide`, `Play/Pause`, `Previous/Next Chapter`, `Quit`); closing the window keeps playback running in the tray (configurable in Preferences).
- **Single-Instance, Window State & Global Media Hotkeys**: Prevents duplicate windows, remembers window bounds across restarts, and listens to OS-wide `MediaPlayPause`, `MediaTrackPrevious`, `MediaTrackNext`, and `Ctrl+Alt+Space`.
- **CORS-Free Desktop HTTP Bridge**: Built-in Rust `reqwest` proxy removes CORS errors on Desktop for WebDAV, Ollama/LM Studio, RSS feeds, Open Library covers, and offline chapter caching.
- **Zero-Copy Desktop Folder Scanner**: Stream GB-scale local audiobook folders directly from disk via Tauri `assetProtocol` without duplicating files into IndexedDB.
- **Android Foreground Media Service**: Native `MediaPlaybackService` with notification-shade controls keeps screen-off playback stable.
- **30-Second Skippable Onboarding**: First-visit walkthrough re-openable anytime from Preferences.

### Bookshelf, Themes & Standalone Immersive Player
- **4 Reading Themes + Custom Accent Color**: Paper, Sepia, Vinyl Dark, and Follow System (`prefers-color-scheme`), plus 5 accent presets and custom color picker.
- **Custom Collections & Space-Efficient Layout**: Compact Continue Listening bar, user-managed **Custom Collections**, fluid DPI-adaptive `.shelf-grid`, copyright status badges, and non-obstructing bottom mini player.
- **Standalone Immersive Player View**: Vinyl disc cover art, **windowed rendering for 50k+ char chapters**, chapter search, **in-book cross-chapter full-text search**, **Play Queue** with reordering & auto-handoff, and per-book notes.
- **Pro Audio DSP & Precision Study**: Web Audio real-time **Voice Boost** (EQ + dynamics compressor), **Trim Silence**, and dual-mode **A-B Loop Repeat** (Audio seconds & TTS sentence ranges), plus next-chapter preloading, offline chapter caching, and customizable keyboard shortcuts.
- **Cover Management**: Automatic cover search via free **Open Library API**, local compressed image upload, and automatic typographic cover generation.

### Multi-Format Import with Transparent Capability Matrix
- **Audio Albums & Native M4B Chapters**: `MP3`, `M4B`, `M4A`, `WAV`, `OGG`, `FLAC`, `AAC`, `OPUS` — natural sorting, **pure-TS single-file M4B embedded chapter (`chpl`/`chap`) & cover extraction**, plus zero-copy disk playback on Desktop.
- **TXT**: Automatic UTF-8 / GB18030 detection and bilingual chapter heading splitting.
- **EPUB 2/3**: Lazy-loaded `JSZip` offline parser with `nav.xhtml`/`toc.ncx` TOC and cover compression (DRM-free).
- **DOCX**: Offline `word/document.xml` paragraph & Heading-level chapter splitting with core metadata.
- **PDF (Text Layer)**: Lazy-loaded local `pdf.js` worker with outline splitting and page-number cleanup (explicitly detects scanned image-only PDFs requiring OCR).
- **MOBI (DRM-Free)**: Native PalmDB + PalmDOC LZ77 decompressor with EXTH title/author extraction (rejects DRM & HUFF/CDIC with actionable Calibre guidance).
- **Open Catalogs & Feeds**: LibriVox / Internet Archive Public Domain search, RSS 2.0 Podcast/Audiobook feeds, and EchoShelf Open JSON book specs.

### AI Voice Workshop (`TTSEngineAdapter` Layer)
- Unified adapter layer supporting **Browser Web Speech**, **Android Native TextToSpeech**, and **Local/OpenAI-Compatible Neural TTS** (`Kokoro-FastAPI`, `OpenedAI-Speech / Piper`, `Edge-TTS local proxy`, or optional OpenAI-compatible API).
- One-click **Natural System Voice Auto-Pick**, parallel **Local AI Service Auto-Discovery** (Kokoro `8880`, Piper `8000`, Edge-TTS `5050`, Ollama `11434`, LM Studio `1234`), live engine health checks, categorized voice explorer, custom voice presets, per-book voice binding, and automatic retry + fallback engine switching.

### Audiobook Production Studio
- **Text Cleaning Pipeline**: Configurable rules to remove page numbers, merge hard-wrapped PDF lines, strip boilerplate watermarks, and normalize punctuation, with live stats and write-back to IndexedDB.
- **Batch Audio Synthesis**: Sentence-aware chunking, progress tracking, **Pause / Resume**, **Per-Chapter Retry**, and automatic IndexedDB caching.
- **Metadata-Rich Audio Export**:
  - **Merged MP3 Export**: Pure TypeScript **ID3v2.3** Unicode tagger embedding title, author, album, track numbers, and cover art (`APIC`).
  - **M4B Chapter Production Bundle (`.zip`)**: Per-chapter ID3v2 MP3s, cover image, standards-compliant `chapters.ffmetadata`, and one-click `build-m4b.sh` / `build-m4b.ps1` FFmpeg scripts.

### AI Radio Drama Mode
- Bilingual Chinese & English novel dialogue & character extraction with multi-turn speaker alternation, automatic Narrator separation, and role voice/pitch casting.
- Interactive pre-playback script editor allowing manual speaker reassignment and single-line audition.
- Zero-copyright offline **Web Audio API** ambient soundscapes (Rain, Fireplace, Night Wind, Tranquil Pad) plus **full-chapter mixed Radio Drama audio export** (ID3v2.3 MP3 or OfflineAudioContext-mixed WAV).

### AI Reading Companion
- Works **100% offline** out of the box (extractive summaries, SVG character co-occurrence graph, key takeaways, verbatim passage retrieval Q&A, Markdown note organizer) and optionally connects to local **Ollama / LM Studio** or OpenAI-compatible LLMs.
- Visually distinguishes **📖 Verbatim Book Quotes (click to jump to playback)** from **✨ AI-Generated Content**.

### Backup, Migration Rollback & Optional WebDAV Sync
- Export/restore `Schema v2` JSON backups (merge or replace; backward-compatible with v1 backups).
- Opt-in manual **WebDAV sync** (disabled by default; compatible with Nextcloud, Alist, Jianguoyun).
- Storage diagnostics (IndexedDB counts & usage) and one-click rollback to pre-migration v1 snapshot.

---

## Development

```bash
git clone https://github.com/ahzhangjing-maker/echoshelf.git
cd echoshelf
npm install

npm run dev        # Start local dev server (http://localhost:5173)
npm run typecheck  # Strict TypeScript check
npm test           # Run Vitest unit & integration suite
npm run build      # Type-check and build production PWA bundle
```

### Optional Local Open-Source AI Services

```bash
# Local free neural TTS (Kokoro-FastAPI -> http://localhost:8880/v1)
docker run -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-cpu:latest

# Local free LLM companion (Ollama -> http://localhost:11434/v1)
OLLAMA_ORIGINS="*" ollama serve
ollama pull qwen2.5:7b
```

---

## Code Signing & Policies

- Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).
- See [CODE_SIGNING_POLICY.md](./CODE_SIGNING_POLICY.md), [PRIVACY.md](./PRIVACY.md), [SECURITY.md](./SECURITY.md), and [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

Licensed under the [MIT License](./LICENSE).
