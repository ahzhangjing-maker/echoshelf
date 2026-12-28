# Privacy Policy / 隐私政策

**Effective Date / 生效日期**: 2026-12-25

EchoShelf is a **privacy-first, local-first** open-source audiobook and TTS client.

## 1. Zero Telemetry & Zero Tracking / 零遥测与零追踪
- EchoShelf **does not** collect, store, sell, or transmit personal data, analytics, crash telemetry, or listening habits to any author-operated server.
- No account registration or login is required to use any feature of EchoShelf.

## 2. Local Data Storage / 本地数据存储
- All imported local audio files (MP3/M4B/M4A/WAV/OGG/FLAC), TXT/EPUB books, playback progress, bookmarks, notes, listening statistics, and preferences are stored exclusively on your own device (`IndexedDB` and `localStorage`).
- You can export or delete your data at any time inside the application.

## 3. Optional External Network Requests / 可选外部网络请求
EchoShelf only connects to external endpoints when explicitly needed for features you use:
- **Public-Domain Catalog (Discover)**: Queries public APIs of Internet Archive / LibriVox (`archive.org`) to browse and stream public-domain (CC0) audiobooks.
- **User-Configured Feeds**: Fetches RSS feeds or custom audio URLs that you explicitly enter.
- **In-App Update Check**: Queries the public GitHub Releases API (`api.github.com/repos/ahzhangjing-maker/echoshelf/releases/latest`) and `latest.json` to check whether a newer release is available.
- **Optional Cloud AI / TTS (opt-in, first-use consent)**:
  - If you configure a cloud OpenAI-compatible LLM or TTS endpoint, the relevant chapter text/notes/question is sent to that endpoint.
  - The desktop built-in neural TTS (Microsoft Edge neural voices) sends the text being spoken to Microsoft's speech service.
  - EchoShelf asks for explicit confirmation the first time text would be sent to any such external service and shows what data is sent and to which host; declining sends nothing.

## 4. Contact / 联系方式
For privacy or security questions, please open an issue on GitHub:  
https://github.com/ahzhangjing-maker/echoshelf/issues
