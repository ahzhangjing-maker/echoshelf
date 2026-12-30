# Privacy Policy / 隐私政策

**Effective Date / 生效日期**: 2026-12-30 · **Applies to / 适用版本**: v2.18.x+

EchoShelf is a **privacy-first, local-first** open-source audiobook and TTS client. `src/sources/zhPublicDomainProvider.ts` is fully offline, and `index.html` contains **no third-party CDN, analytics, tracking scripts, or external fonts**.

## 1. Zero Telemetry & Zero Tracking / 零遥测与零追踪
- EchoShelf **does not** collect, store, sell, or transmit personal data, analytics, crash telemetry, or listening habits to any author-operated server.
- No account registration or login is required for any feature.

## 2. Local Data Storage / 本地数据存储
- Imported audio/ebooks, playback progress, bookmarks, notes, listening statistics, cached paragraph translations, and preferences live exclusively on your device (`localStorage` + `IndexedDB`).
- When installed as a PWA, OS file launches (`file_handlers` / `launchQueue`) and Web Share Target inputs (`share_target`) are processed entirely on-device without uploading to any EchoShelf server.
- You can inspect per-book offline audio cache usage and safely clear regenerable `cache:*` entries (without touching local imported `aud:*` audio), or export/delete your data at any time inside the application.
- Backup exports strip configured API tokens, WebDAV passwords, and URL credentials; desktop file access is restricted to user-authorized directories.

## 3. Complete List of Outbound Network Requests / 全部外部网络请求清单

EchoShelf only connects to external endpoints for the features listed below. **Nothing else leaves your device.**

| Feature / 功能 | Destination / 目标 | Data Sent / 发送数据 | Trigger / 触发方式 |
| :--- | :--- | :--- | :--- |
| **In-App Update Check** / 应用内更新检查 | `github.com/.../releases/latest/download/latest.json` and `api.github.com/repos/ahzhangjing-maker/echoshelf/releases/latest` | Standard HTTP GET (no user data) | Automatically **3.5 s after launch** and on manual check |
| **Installer Download** / 安装包下载 | GitHub Release assets (`.apk`/`.dmg`/`.exe`/`.ipa`), including CDN redirects | `User-Agent` only | Only when you click Update |
| **Public-Domain Catalog** / 公版书发现 | `archive.org/advancedsearch.php`, `archive.org/metadata/{id}`, `archive.org/services/img/*`, `archive.org/download/*` | Search keywords you enter, book identifier | Only when you search, import, or stream a LibriVox/Internet Archive book |
| **Cover Lookup** / 封面检索 | `openlibrary.org/search.json`, `covers.openlibrary.org` | Book title and author you search | Only when you manually look up a cover |
| **Audiobookshelf** / ABS 书库 | Your configured `{absServerUrl}/api/...` | `Bearer {apiToken}` and tokenized media URLs | Only when you connect your own ABS server |
| **OPDS Catalogs** / OPDS 书库 | Preset or user-configured OPDS URLs and catalog links | Optional `Authorization: Basic` (same-origin only) | Only when you browse or download from an OPDS catalog |
| **RSS / Podcasts** / RSS 播客 | User-entered RSS URL, enclosure audio, and cover URLs | No auth headers | Only when you import or play an RSS feed |
| **Web Article Fetch** / 网页正文抓取 | The article URL you paste | `Accept: text/html` | Only when you click Fetch Article |
| **English Dictionary Lookup** / 阅读器英文查词 | `api.dictionaryapi.dev/api/v2/entries/en/{word}` | The single English word you selected | Only when you manually click Define / 查词 in the reader |
| **WebDAV Sync** / WebDAV 同步 | Your configured WebDAV URL | `Basic Auth` + library/notes/stats JSON (credentials stripped) | Manual upload, or **periodic background auto-push** when you enable auto-sync |
| **AI Companion & Bilingual Translation (LLM)** / AI 伴读与段落翻译 | Your configured LLM `baseUrl` (default local Ollama `11434`, may be cloud) | Optional `Bearer {apiKey}` + up to 8,000 chars of chapter text/notes/questions or selected paragraph | Only when you manually trigger an AI task or click Translate |
| **OpenAI-Compatible TTS** / 兼容语音服务 | Your configured TTS `baseUrl` (default local `8880`, may be cloud) | Optional `Bearer {compatApiKey}` + text to speak | Only when you audition, play, or synthesize |
| **Desktop Built-in Neural TTS** / 桌面内置神经语音 | Microsoft Edge Neural TTS cloud service (`msedge-tts` HTTPS/WSS) | **Book text to speak**, voice name, rate, pitch | Only when you choose the built-in neural voice on Desktop |
| **Local Service Probe** / 本地服务探测 | Loopback only: `127.0.0.1:{8880,8000,5050,11434,1234}` | No user data | Only when you click "Probe local services" |

Third-party services above (Internet Archive, Open Library, your own ABS/WebDAV/OPDS/LLM/TTS servers, Microsoft Neural TTS) operate under their own privacy policies. Credentials are stored locally and never sent to EchoShelf's author.

## 4. Contact / 联系方式
For privacy or security questions, please open an issue on GitHub:  
https://github.com/ahzhangjing-maker/echoshelf/issues
