<p align="center">
  <img src="./assets/marketing/readme-banner.png" alt="EchoShelf · 回声 — Open-source AI Audiobook Workspace" width="100%" />
</p>

# EchoShelf · 回声

Every book deserves a voice.

让每一本书，都被听见。

Open-source AI Audiobook Workspace.

> **[English](./README.en.md)** · **[简体中文](./README.md)** · **[Brand Guidelines](./BRAND_GUIDELINES.md)** · **[Architecture](./docs/ARCHITECTURE.md)** · **[Changelog](./CHANGELOG.md)**

[![Live Demo](https://img.shields.io/badge/Live_Demo-Launch_PWA-C45D35?style=for-the-badge)](https://ahzhangjing-maker.github.io/echoshelf/)
[![Releases](https://img.shields.io/badge/Download-Installers-345448?style=for-the-badge)](https://github.com/ahzhangjing-maker/echoshelf/releases/latest)
[![CI](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/ci.yml/badge.svg)](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-C45D35.svg)](./LICENSE)

- **Official Product Landing Page**: https://ahzhangjing-maker.github.io/echoshelf/home/
- **Live Web / PWA**: https://ahzhangjing-maker.github.io/echoshelf/
- **Cross-Platform Installers (Windows / macOS / Linux / Android APK / iOS IPA / Offline Web ZIP)**: https://github.com/ahzhangjing-maker/echoshelf/releases/latest
- **macOS Homebrew**: `brew install --cask ahzhangjing-maker/tap/echoshelf`
- **iOS AltStore / SideStore Source**: `https://ahzhangjing-maker.github.io/echoshelf/altstore-source.json`

> **Installer signing notice**: Official Windows installers are currently **unsigned open-source builds** compiled by GitHub Actions from public source (the SignPath Foundation free signing application is pending approval). Windows SmartScreen may show an "Unknown publisher" warning — choose **More info → Run anyway**. On macOS, if Gatekeeper reports the app is damaged, run `xattr -cr /Applications/EchoShelf.app`. Every release includes `SHA256SUMS.txt` and GitHub Build Provenance attestations; see [CODE_SIGNING_POLICY.md](./CODE_SIGNING_POLICY.md). The [Live Web / PWA](https://ahzhangjing-maker.github.io/echoshelf/) requires no installer and shows no OS warning.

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

> See [BRAND_GUIDELINES.md](./BRAND_GUIDELINES.md) for the finalized integrated Book & Wave visual identity specification, [desktop icon size audit](./assets/marketing/desktop-icon-comparison.png), WCAG contrast matrix, and Windows icon cache refresh tips.

---

## Core Design Principles

- **Local-First & Privacy by Default**: No mandatory sign-in, zero telemetry, and zero automatic uploads of books, audio, or notes. Sensitive API keys and WebDAV passwords stay strictly on-device and are stripped from exported backups.
- **Free & Open-Source First**: Full reading, multi-format parsing, offline AI companion analysis, radio drama casting, and procedural Web Audio ambient soundscapes work 100% locally for free. Local open-source engines (**Kokoro-FastAPI**, **Piper**, **Ollama**, **LM Studio**) are first-class citizens; cloud APIs remain optional.
- **Zero-Data-Loss Upgrades**: Stable app identifier (`io.github.ahzhangjing.echoshelf`), versioned `v1 → v2` storage migration, and one-click pre-migration rollback.

---

## Key Features

- **Native Desktop & Mobile Experience**: System tray with close-to-tray playback, always-on-top mini subtitle bar, single-instance guard, global media hotkeys (`Ctrl+Alt+Space`), **`Ctrl/Cmd + K` Command Palette**, **Global Drag-and-Drop** onto any view, CORS-free native HTTP bridge, zero-copy local folder streaming, and Android `MediaSessionCompat` Bluetooth/car controls.
- **Bookshelf & Studio-Grade Immersive Player**: Paper / Forest Eye-Care / Midnight Night / System themes, 100% bilingual Chinese + English UI, **Sleep Timer Smooth Fade-Out**, **Smart Rewind** after extended pause, per-book **Skip Intro / Outro**, windowed transcript for 50k+ char chapters, cross-chapter search, real-time Web Audio **Voice Boost** & **Trim Silence**, **A-B Loop Repeat**, and 1-click **1080×1350 Shareable Quote Card PNG** export.
- **Multi-Format, Web Articles & Bilingual Public-Domain Catalog**: Local `MP3`, `M4B` (native embedded chapters & cover), `M4A`, `WAV`, `OGG`, `FLAC`, `TXT`, `EPUB 2/3`, `DOCX`, text-layer `PDF`, DRM-free `MOBI`, **Web Article URL & Markdown Quick-Listen**, **Audiobookshelf**, **OPDS 1.2/2.0**, **RSS 2.0**, plus both **LibriVox** and curated **Chinese Public-Domain Classics**.
- **AI Voice Workshop, Pronunciation Lexicon & Audiobook Studio**: Zero-Docker built-in desktop neural voices, global + per-book **TTS Pronunciation & Polyphone Dictionary** (literal + regex, original transcript untouched), local Kokoro/Piper/Edge-TTS proxy & OpenAI-compatible adapters, text cleaning pipeline, resumable batch synthesis, **ID3v2.3** MP3 export, and **M4B** chapter bundle export.
- **AI Radio Drama & Grounded Offline Companion**: Automatic bilingual character/dialogue casting with manual edits and mixed MP3/WAV export; 100% offline chapter summaries, interactive SVG character graphs, verbatim-cited Q&A, plus optional local Ollama / LM Studio integration.
- **Backup, Background WebDAV Auto-Sync, 52-Week Heatmap & Package Managers**: Schema v2 JSON export/restore, opt-in background WebDAV auto-sync (preserving local secrets), 52-week listening heatmap calendar, custom book chapter editor, live **Homebrew Tap** (`brew install --cask ahzhangjing-maker/tap/echoshelf`), **AltStore/SideStore source**, and **[WinGet manifest](./packaging/README.md)**.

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

- Applied to the [SignPath.io](https://signpath.io/) / [SignPath Foundation](https://signpath.org/) free open-source signing program; approval is pending, so current Windows installers are unsigned open-source builds. See [CODE_SIGNING_POLICY.md](./CODE_SIGNING_POLICY.md).
- See [BRAND_GUIDELINES.md](./BRAND_GUIDELINES.md), [CODE_SIGNING_POLICY.md](./CODE_SIGNING_POLICY.md), [PRIVACY.md](./PRIVACY.md), [SECURITY.md](./SECURITY.md), [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md), and [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

Licensed under the [MIT License](./LICENSE).
