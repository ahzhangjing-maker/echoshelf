<p align="center">
  <img src="./assets/marketing/readme-banner.png" alt="EchoShelf · 回声 — Open-source AI Audiobook & Music Workspace" width="100%" />
</p>

# EchoShelf · 回声

Every book and song deserves a voice.

书与音乐，都被听见。

Open-source AI Audiobook & Music Workspace.

> **[English](./README.md)** · **[简体中文](./README.zh-CN.md)** · **[Brand Guidelines](./BRAND_GUIDELINES.md)** · **[Architecture](./docs/ARCHITECTURE.md)** · **[Changelog](./CHANGELOG.md)**

[![Live Demo](https://img.shields.io/badge/Live_Demo-Launch_PWA-4F46E5?style=for-the-badge)](https://ahzhangjing-maker.github.io/echoshelf/)
[![Releases](https://img.shields.io/badge/Download-Installers-345448?style=for-the-badge)](https://github.com/ahzhangjing-maker/echoshelf/releases/latest)
[![CI](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/ci.yml/badge.svg)](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-4F46E5.svg)](./LICENSE)

- **Official Product Landing Page**: https://ahzhangjing-maker.github.io/echoshelf/home/
- **Live Web / PWA**: https://ahzhangjing-maker.github.io/echoshelf/
- **Cross-Platform Installers (Windows / macOS / Linux / Android APK / iOS IPA / Offline Web ZIP)**: https://github.com/ahzhangjing-maker/echoshelf/releases/latest
- **Self-Hosting (Docker, amd64 & arm64)**: `docker run -d -p 8080:80 --name echoshelf ghcr.io/ahzhangjing-maker/echoshelf:latest` (see [Self-Hosting with Docker](#self-hosting-with-docker))
- **macOS Homebrew**: `brew install --cask ahzhangjing-maker/tap/echoshelf`
- **iOS AltStore / SideStore Source**: `https://ahzhangjing-maker.github.io/echoshelf/altstore-source.json`

> **Installer signing notice**: Official Windows installers are currently **unsigned open-source builds** compiled by GitHub Actions from public source (we plan to pursue community open-source code signing once project traction meets program thresholds). Windows SmartScreen may show an "Unknown publisher" warning — choose **More info → Run anyway**. On macOS, if Gatekeeper reports the app is damaged, run `xattr -cr /Applications/EchoShelf.app`. Every release includes `SHA256SUMS.txt` and GitHub Build Provenance attestations; see [CODE_SIGNING_POLICY.md](./CODE_SIGNING_POLICY.md). The [Live Web / PWA](https://ahzhangjing-maker.github.io/echoshelf/) requires no installer and shows no OS warning.

---

## Live Preview (18s Walkthrough)

<p align="center">
  <img src="./assets/marketing/demo.gif" alt="EchoShelf walkthrough: 5-pillar bookshelf, immersive book reader, AI Voice Workshop, and Paper/Forest/Night theme switching" width="100%" />
</p>

---

## Core Capabilities

<p align="center">
  <img src="./assets/marketing/features-overview.png" alt="EchoShelf Core Capabilities" width="100%" />
</p>

---

## Screenshots (Brand Visual Identity & Workspace)

| Paper Light Theme & Fluid Bookshelf | Midnight Night Theme (`#17191D` / `#23262B`) |
| :---: | :---: |
| ![EchoShelf Paper Light Theme](./assets/marketing/screenshot-light.png) | ![EchoShelf Night Dark Theme](./assets/marketing/screenshot-dark.png) |

| Forest Eye-Care Theme (`#345448`) | Standalone Immersive Player & Synced Transcript |
| :---: | :---: |
| ![EchoShelf Forest Eye-Care Theme](./assets/marketing/screenshot-eyecare.png) | ![EchoShelf Immersive Player](./assets/marketing/screenshot-player.png) |

| AI Voice Workshop & Unified TTS Layer | Brand Identity & 10-Color Design System |
| :---: | :---: |
| ![EchoShelf AI Voice Workshop](./assets/marketing/screenshot-ai-voice.png) | ![EchoShelf Brand Identity System](./assets/marketing/logo-showcase.png) |

> See [BRAND_GUIDELINES.md](./BRAND_GUIDELINES.md) for the **I2 Ink Book + 5-Note Waveform** adaptive light/dark visual identity specification, color contrast matrix, and Windows icon cache refresh tips.

---

## Core Design Principles

- **Local-First & Privacy by Default**: No mandatory sign-in, zero telemetry, and zero automatic uploads of books, audio, or notes. Sensitive API keys and WebDAV passwords stay strictly on-device and are stripped from exported backups.
- **Free & Open-Source First**: Full reading, multi-format parsing, offline AI companion analysis, radio drama casting, and procedural Web Audio ambient soundscapes work 100% locally for free. Local open-source engines (**Kokoro-FastAPI**, **Piper**, **Ollama**, **LM Studio**) are first-class citizens; cloud APIs remain optional.
- **Zero-Data-Loss Upgrades**: Stable app identifier (`io.github.ahzhangjing.echoshelf`), versioned `v1 → v2` storage migration, and one-click pre-migration rollback.

---

## Key Features

- **Music & Open Self-Hosted Sources (`v2.7.0`)**: Dedicated Music workspace supporting **OpenSubsonic / Navidrome** personal servers, **M3U / M3U8** playlists & internet radio, and **Custom Open JSON** catalogs (zero built-in copyrighted sources, built-in SSRF guard), paired with a studio player featuring repeat/shuffle modes and click-to-seek `.lrc` synced lyrics.
- **Native Desktop & Mobile Experience**: System tray with close-to-tray playback, always-on-top mini subtitle bar, single-instance guard, global media hotkeys (`Ctrl+Alt+Space`), **`Ctrl/Cmd + K` Command Palette**, **Global Drag-and-Drop** onto any view, CORS-free native HTTP bridge, zero-copy local folder streaming, and Android `MediaSessionCompat` Bluetooth/car controls.
- **Bookshelf, Bilingual Reader & Studio-Grade Immersive Player**: Paper / Forest Eye-Care / Midnight Night / System themes, 100% lazy-loaded bilingual Chinese + English UI, **AI Bilingual Paragraph Translation** (using local Ollama or OpenAI-compatible LLM with local caching), **Sleep Timer Smooth Fade-Out & Bedtime Shake-to-Extend (+10m)**, **Smart Rewind** after extended pause, per-book **Skip Intro / Outro**, windowed transcript for 50k+ char chapters, cross-chapter search, real-time Web Audio **Voice Boost** & **Trim Silence (with cumulative time-saved tracker)**, **A-B Loop Repeat**, and 1-click **1080×1350 Shareable Quote Card PNG** export.
- **Multi-Format, Web Articles, Podcasts OPML & Public-Domain Catalog**: Local `MP3`, `M4B` (native embedded chapters & cover), `M4A`, `WAV`, `OGG`, `FLAC`, `TXT`, `EPUB 2/3`, `DOCX`, text-layer `PDF`, DRM-free `MOBI`, **Web Article URL & Markdown Quick-Listen**, **Audiobookshelf**, **OPDS 1.2/2.0**, **RSS 2.0 & OPML 2.0 batch podcast import/export**, plus both **LibriVox** and curated **Chinese Public-Domain Classics**.
- **AI Voice Workshop, Smart Speech Sanitizer & Audiobook Studio**: Zero-Docker built-in desktop neural voices, live **TTS Smart Text Sanitizer** (auto-skipping inline URLs, footnote markers, and decorative dividers), global + per-book **TTS Pronunciation & Polyphone Dictionary**, local Kokoro/Piper/Edge-TTS proxy & OpenAI-compatible adapters, text cleaning pipeline, **Pre-Synthesis Char / Duration / Cost Estimator**, resumable batch synthesis, **ID3v2.3** MP3 export, and **M4B** chapter bundle export.
- **AI Radio Drama Director Mode & Grounded Offline Companion**: **1-Click AI Director Auto-Casting** (auto-assigns distinct voices & pacing per role) with per-role audition and mixed MP3/WAV export; 100% offline chapter summaries, interactive SVG character graphs, verbatim-cited Q&A with **exact-paragraph reader jump**, plus optional local Ollama / LM Studio integration.
- **Obsidian / Anki PKM Export, Cache Manager & Cross-Device Sync**: 1-click **Obsidian Markdown (YAML frontmatter + `> [!quote]` callouts)** and **Anki Flashcards TSV** export, per-book offline audio cache usage & safe cleanup, Schema v2 JSON export/restore, opt-in background WebDAV auto-sync, 52-week listening heatmap calendar, live **Homebrew Tap** (`brew install --cask ahzhangjing-maker/tap/echoshelf`), **AltStore/SideStore source**, and **[WinGet manifest](./packaging/README.md)**.

---

## Self-Hosting with Docker

Deploy the EchoShelf Web / PWA workspace on your own server, Raspberry Pi, or NAS (`linux/amd64` & `linux/arm64`) with zero cloning:

```bash
docker run -d -p 8080:80 --name echoshelf --restart unless-stopped \
  ghcr.io/ahzhangjing-maker/echoshelf:latest
```

Or use Docker Compose (or launch the **all-in-one local AI stack** with EchoShelf + free Kokoro-FastAPI neural TTS):

```bash
# EchoShelf Web / PWA only (default port 8080; override via ECHOSHELF_PORT=3000)
docker compose up -d

# EchoShelf + Kokoro-FastAPI local neural TTS (ports 8080 + 8880)
docker compose -f docker-compose.ai.yml up -d
```

---

## Supported Formats & Sources

| Format / Source | Support | Capabilities |
| :--- | :--- | :--- |
| **MP3 / M4B / M4A / WAV / OGG / FLAC** | Full | Multi-file album merge, native M4B embedded chapters & cover, zero-copy desktop folder streaming |
| **Web Article URL / Text / Markdown** | Full | Paste article URLs (CORS-free desktop fetch) or clipboard text for instant listening |
| **TXT / EPUB 2–3 / DOCX** | Full | Auto UTF-8/GB18030 detection, offline JSZip EPUB TOC & covers (DRM-free), Heading chapter split |
| **PDF / MOBI** | Basic | Local `pdf.js` text-layer & outline extraction; DRM-free PalmDOC/LZ77 MOBI |
| **LibriVox / Chinese Classics / ABS / OPDS / RSS** | Full | Built-in public-domain catalogs plus Audiobookshelf, Calibre-Web/OPDS, and RSS podcasts |
| **OpenSubsonic / Navidrome / M3U / Open JSON** | Full | Self-hosted music libraries, M3U/M3U8 radio & playlists, custom open JSON catalogs, and `.lrc` synced lyrics |

---

## Default Keyboard Shortcuts (Customizable)

| Key | Action |
| :--- | :--- |
| `Ctrl/Cmd + K` | Open Global Command Palette |
| `Space` | Play / Pause |
| `←` / `→` | Skip Back / Forward (15s / 30s; prev/next line in TTS) |
| `[` / `]` | Decrease / Increase speed |
| `B` | Quick Bookmark & Note |
| `F` | Toggle Immersive Player |
| `Esc` | Close active modal |

---

## Development

```bash
git clone https://github.com/ahzhangjing-maker/echoshelf.git
cd echoshelf
npm install

npm run dev        # Start local dev server
npm run typecheck  # Strict TypeScript check
npm test           # Run Vitest unit & brand integrity suite
npm run build      # Build production PWA bundle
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

- **Installer Verification**: Official desktop installers are compiled transparently by GitHub Actions with `SHA256SUMS.txt` and GitHub Build Provenance attestations. See [CODE_SIGNING_POLICY.md](./CODE_SIGNING_POLICY.md).
- See [BRAND_GUIDELINES.md](./BRAND_GUIDELINES.md), [CODE_SIGNING_POLICY.md](./CODE_SIGNING_POLICY.md), [PRIVACY.md](./PRIVACY.md), [SECURITY.md](./SECURITY.md), [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md), and [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

Licensed under the [MIT License](./LICENSE).
