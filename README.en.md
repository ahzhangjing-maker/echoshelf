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

## Screenshots

| Paper Bookshelf & Compact Continue Listening | Vinyl Dark Standalone Immersive Player |
| :---: | :---: |
| ![EchoShelf Paper Bookshelf](./docs/screenshots/bookshelf-paper.png) | ![EchoShelf Vinyl Dark Player](./docs/screenshots/player-vinyl.png) |

![EchoShelf AI Reading Companion](./docs/screenshots/companion-summary.png)

---

## Core Design Principles

- **Local-First & Privacy by Default**: No mandatory sign-in, zero telemetry, and zero automatic uploads of books, audio, or notes. Sensitive API keys and WebDAV passwords stay exclusively on-device and are automatically stripped from exported backups.
- **Free & Open-Source First**: Full reading, multi-format parsing, offline AI companion analysis, radio drama script casting, and procedural Web Audio ambient soundscapes work 100% locally for free. Local open-source neural engines (**Kokoro-FastAPI**, **Piper**, **Ollama**, **LM Studio**) are first-class citizens; cloud APIs remain strictly optional.
- **Safe Data Evolution**: Versioned `v1 → v2` storage schema migration with automatic pre-migration snapshot capture and one-click rollback.

---

## Highlights in v2.0

### Bookshelf, Themes & Standalone Immersive Player
- **4 Reading Themes + Custom Accent Color**: Paper, Sepia, Vinyl Dark, and Follow System (`prefers-color-scheme`), plus 5 accent presets and custom color picker.
- **Space-Efficient Layout**: Compact Continue Listening bar, fluid DPI-adaptive `.shelf-grid`, copyright status badges (`Public Domain`, `CC`, `Personal Local`, `External Feed`), and non-obstructing bottom mini player.
- **Standalone Immersive Player View**: Dedicated full-page listening console featuring vinyl disc cover art, synced clickable transcript, chapter search, **Play Queue** with reordering & auto-handoff, and per-book notes.
- **Audio Resilience**: Background next-chapter preloading, one-click offline chapter caching to IndexedDB, exponential backoff auto-retry for transient remote audio errors, `15s/30s` skip controls, customizable global keyboard shortcuts, and full accessibility focus states.
- **Cover Management**: Automatic cover search via free **Open Library API**, local compressed image upload, and automatic typographic cover generation.

### Multi-Format Import with Transparent Capability Matrix
- **Audio Albums**: `MP3`, `M4B`, `M4A`, `WAV`, `OGG`, `FLAC`, `AAC`, `OPUS` — natural sorting, duration probing, IndexedDB persistence.
- **TXT**: Automatic UTF-8 / GB18030 detection and bilingual chapter heading splitting.
- **EPUB 2/3**: Lazy-loaded `JSZip` offline parser with `nav.xhtml`/`toc.ncx` TOC and cover compression (DRM-free).
- **DOCX**: Offline `word/document.xml` paragraph & Heading-level chapter splitting with core metadata.
- **PDF (Text Layer)**: Lazy-loaded local `pdf.js` worker with outline splitting and page-number cleanup (explicitly detects scanned image-only PDFs requiring OCR).
- **MOBI (DRM-Free)**: Native PalmDB + PalmDOC LZ77 decompressor with EXTH title/author extraction (rejects DRM & HUFF/CDIC with actionable Calibre guidance).
- **Open Catalogs & Feeds**: LibriVox / Internet Archive Public Domain search, RSS 2.0 Podcast/Audiobook feeds, and EchoShelf Open JSON book specs.

### AI Voice Workshop (`TTSEngineAdapter` Layer)
- Unified adapter layer supporting **Browser Web Speech**, **Android Native TextToSpeech**, and **Local/OpenAI-Compatible Neural TTS** (`Kokoro-FastAPI`, `OpenedAI-Speech / Piper`, `Edge-TTS local proxy`, or optional OpenAI-compatible API).
- Live engine health checks (latency, voice counts, export & emotion capabilities), categorized voice explorer, live audition with rate/pitch/volume/style hints, custom voice presets, per-book voice binding, and automatic retry + fallback engine switching.

### Audiobook Production Studio
- **Text Cleaning Pipeline**: Configurable rules to remove page numbers, merge hard-wrapped PDF lines, strip boilerplate watermarks, and normalize punctuation, with live stats and write-back to IndexedDB.
- **Batch Audio Synthesis**: Sentence-aware chunking, progress tracking, **Pause / Resume**, **Per-Chapter Retry**, and automatic IndexedDB caching.
- **Metadata-Rich Audio Export**:
  - **Merged MP3 Export**: Pure TypeScript **ID3v2.3** Unicode tagger embedding title, author, album, track numbers, and cover art (`APIC`).
  - **M4B Chapter Production Bundle (`.zip`)**: Per-chapter ID3v2 MP3s, cover image, standards-compliant `chapters.ffmetadata`, and one-click `build-m4b.sh` / `build-m4b.ps1` FFmpeg scripts.

### AI Radio Drama Mode
- Bilingual Chinese & English novel dialogue & character extraction with multi-turn speaker alternation, automatic Narrator separation, and role voice/pitch casting.
- Interactive pre-playback script editor allowing manual speaker reassignment and single-line audition.
- Zero-copyright offline **Web Audio API** ambient soundscapes (Rain, Fireplace, Night Wind, Tranquil Pad) with independent volume control.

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
