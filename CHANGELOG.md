# Changelog

All notable changes to **EchoShelf · 回音** are documented in this file.

## [Unreleased]

## [3.4.2-rc.1] - 2027-01-01

### iOS / 移动端实机视觉精修、全站分级触感与原生手势（RC 测试版）

- **iOS 安全区与全屏铺底**：`capacitor.config.ts` 将 `ios.contentInset` 调整为 `'never'` 并同步 iOS 工程，消除顶部双倍安全区空白；全屏播放器与音乐沉浸页氛围背景完整铺满 `100dvh` 至屏幕底端。
- **WebKit 进度条垂直对齐与刻度触感**：统一音频与 TTS 进度条至 `InteractiveScrubber`（36px 触控热区、圆点与轨道严格垂直居中偏差 `<= 1px`），手指拖动每跨过 5% 进度刻度触发 `selection` 震动反馈。
- **移动端排版与原生手势**：书架窄屏搜索栏独占整行（`>= 300px`）、横向导航栏右侧柔和渐隐、听书空间「继续收听」Hero 卡片改为紧凑横向布局、移动端设置隐藏桌面专属「快捷键设置」Tab；底部 5 栏支持再次点击平滑回顶（Tap-to-Top），底部抽屉弹窗统一接入跟手下拉关闭，阅读器顶底栏补齐 `pt-safe`/`pb-safe` 安全区，全局移动端补充 `overscroll-behavior-y: none` 防橡皮筋白底。

## [3.4.1] - 2026-12-31

### 移动端 360px–430px 全站防溢出、原生触感反馈打通与单手触控手感升级

- **移动端防溢出与安全区**：
  - 全局引入移动端 `16px` 输入框防 iOS 自动放大保护、`min-h-[100dvh]` 视口适配、`touch-action: manipulation` 与 `-webkit-tap-highlight-color: transparent`，彻底消除点击延迟与双击误缩放。
  - 重构音乐页移动端音源胶囊为全宽双行紧凑卡片、「播放设置」弹出层改为安全区底部浮层、音质切换组独立左对齐不挤压搜索键；清理书架、播客、歌单条、统计图表与 52 周热力图及 10 段均衡器窄屏溢出点，Playwright 实测 `375×812` 六大核心页面零横向溢出。
- **原生触感反馈（Haptics）全链路打通**：
  - Android 补充 `android.permission.VIBRATE` 权限并同步 `@capacitor/haptics` 至 Android / iOS 原生工程；升级 `src/utils/haptics.ts` 支持启动预热 `warmupHaptics()`、Capacitor 调用失败自动回退 `navigator.vibrate()` 与 `selection` 25ms 节流。
  - 覆盖导航切换、设置主题/强调色/Switch、音质切换、迷你播放器与全屏播放器主控（播放/暂停、切歌/快进快退、收藏）的分级触感。
- **触控手感与底部抽屉**：
  - 粗指针触控设备（`@media (pointer: coarse)`）自动放大进度滑块拇指至 `20px`、轨道增高至 `6px`；按钮增加轻量按压微缩放反馈。
  - 命令面板、10 段均衡器、速记笔记与编辑书籍弹窗在移动端升级为贴底圆角抽屉（Bottom Sheet + 拖拽横条 + `pb-safe`）；移动端 MiniPlayer 增高至 `62px` 并支持左右轻滑切歌/切集。

## [3.4.0] - 2026-12-31

### 全站 UI/UX 精细化重构、统一源管理、桌面端系统集成与核心稳定性升级

- **界面与宽屏体验**：
  - 听书/播客/音乐沉浸全屏播放器支持桌面宽屏（`lg+`）两栏分屏布局，左侧常驻封面与播控，右侧常驻可切换的文稿/章节/歌词/队列面板；播客沉浸页反转主副标题权重、补齐桌面端音量与切章控件，并柔化浅色模式氛围底。
  - `MiniPlayer` 常规桌面宽度（`1024px+`）下恢复音量/队列/画中画控件，移除混色渐变与重复静态倍速徽章；侧边栏修正播客播放指示点错位、「阅读」角标计数及品牌副标题防截断。
  - 设置页移除冗余主题/强调色下拉框、修复 `wave`/`terracotta` 强调色映射、浅色主题圆点增加高对比度描边、统一自定义 Toggle Switch 开关并隔离「危险操作」分区；命令面板指令按类别分组；Toast 堆叠限制最多同时显示 3 条；电子书阅读器进度条适配阅读主题并优化词典锚定与返回浮条避让。
- **源管理重构**：
  - 音乐页「音源中心」与「添加音源」改为互斥面板，新增虚线本地 `.js`/`.json` 拖拽导入区，高级大小限制与安全说明收纳为手风琴，「我的音源」单行精简为启用/测试 + `…` 更多操作菜单。
  - 播客添加面板重构为「搜索播客节目 → 精选推荐 → 粘贴 RSS/XML/OPML」三标签结构，支持实时订阅查重；导入中心去除重复连通性按钮、补充 OPDS 密码显隐与空状态步骤引导；统一源管理中心支持按书源/播客/音乐分类添加并放宽列表高度至 `60vh`。
- **核心稳定性与桌面端增强**：
  - **WebDAV 无损多端同步**：切换为字段级合并（保留本机 `localBlobKey`/`cachedAudioKey`/`localFilePath` 同时采纳远端最新进度与元数据），并新增 `readerState` 阅读位置与电子书高亮划线合并。
  - **Tauri 原生网络响应头透传**：`native_http_request` 完整透传 `ETag`、`Last-Modified` 等响应头，恢复桌面端 WebDAV `If-Match` 乐观并发防覆盖机制。
  - **统一活跃媒体通道**：建立 `activeMediaChannel` 统一管理听书/播客与音乐通道，系统硬件媒体键、托盘操作与非音乐页空格键统一路由至当前活跃通道。
  - **桌面端本地能力增强**：零拷贝本地文件夹授权持久化至 `authorized_dirs.json` 并在设置页提供列表、增量重扫与移除管理；对齐音乐快捷键（`D` 桌面歌词 / `L` 收藏 / `R` 循环）并修复拖动音量被淡入淡出覆盖；新增仅绑定 `127.0.0.1` 随机端口与随机 Token 的受控本地音频流代理，支持防盗链 `Referer`/`UA` 透传、`Range` 拖动与 10 段 Web Audio EQ（复用 SSRF 内网拦截）。
- **新功能**：
  - **音乐聆听时长统计**：每日统计新增向后兼容的 `musicSeconds` 字段，统计页展示「阅读估算 / 听书·播客 / 音乐聆听」三类时长与占比条。
  - **播客单集三态筛选**：新增「全部 / 未听 / 已听」快捷筛选胶囊与单集一键标记已听/未听。

## [3.3.0] - 2026-12-30

### High-Craft Player Motions, Native Taptic Haptics, 10-Band EQ, 4-Mode Voice DSP & Storage Governance

- **High-Craft Player Micro-Interactions**:
  - **Dynamic Cover Ambient Color Mesh**: Lightweight 24×24 canvas palette extraction with LRU caching and title-hash CORS fallback driving smooth 700ms multi-layer ambient backdrops across Music, Audiobooks, and Podcasts (`f538e8e`).
  - **Play/Pause Scale, Swipe-to-Switch & Lyric Focus**: Spring-animated `scale(0.85)` pause artwork contraction, 1:1 horizontal artwork swipe gesture for next/previous track or chapter (with click/drag isolation and rubber-band snap-back), and progressive distance-based opacity/scale focus for active lyrics and expanded transcripts (`f538e8e`).
  - **Interactive Scrubber Tooltip & Shared-Element Expand**: Press/drag track thickening (`4px → 7px`) with edge-clamped floating time bubble on `MiniPlayer`, `ImmersiveMusicModal`, and `PlayerWorkspace`, plus lightweight FLIP shared-element expansion from `MiniPlayer` (fully respecting `prefers-reduced-motion: reduce`) (`f538e8e`, `7112506`).
- **Cross-Platform Haptic Feedback**:
  - Integrated `@capacitor/haptics` for true iOS Taptic Engine feedback on native `.ipa` builds with graceful `navigator.vibrate()` fallback on mobile PWA and a Settings toggle (`f9e339f`).
- **Audio DSP, Music & Library Efficiency**:
  - **10-Band Web Audio Graphic EQ**: Upgraded music EQ to 10 bands (`31Hz–16kHz`) with 8 presets, interactive modal, and full WebDAV cross-device sync (`0206a8c`, `91111d2`).
  - **4-Mode Vocal DSP Profiles**: Added Original / Clear Voice / Late Night / Commute vocal profiles for Audiobooks & Podcasts (`9244a35`).
  - **Smart Track Deduplication, Sleep Menu, Playlist M3U Export & Lucky Pick**: One-click music library deduplication preserving favorites/playlist refs, full-screen music sleep timer popover (stop after track / 15m / 30m / 60m with live countdown), per-playlist `.m3u` export, and "Surprise Me" random book picker on Reading & Audiobooks shelves (`9244a35`, `91111d2`).
- **Reader, Storage, Analytics & CI Hardening**:
  - **PDF Cleaner & Typography Controls**: Automatic repeated running header/footer/page-number removal on PDF import, plus toggleable First-Line Indent and CJK-Latin spacing (`4107ef4`).
  - **Storage Quota Governance & Cross-Pillar Analytics**: Local storage quota bar, one-click clear all regenerable audio caches, and Cross-Pillar distribution + Top 5 Artists/Podcasts analytics card (`38a1bd2`).
  - **CI & Mobile Regression Gates**: Fixed `release.yml` `.sig` completeness check, eliminated modal `Escape` race condition, added `375×812` & `390×844` mobile zero-overflow E2E regression tests, and modularized core player/view components (`464cbcf`, `7112506`, `012063a`).

## [3.2.0] - 2026-12-30

### Unified Players, LX-Style Music Experience, Native iOS/Docker Networking & Cross-Device WebDAV Sync

- **Networking, iOS & Docker**:
  - **Native iOS HTTP & Docker CORS Proxy**: Enabled `CapacitorHttp` native requests on iOS to bypass WKWebView CORS (`Load failed`) and wired `docker/cors-proxy.mjs` + `/__proxy` into the production Nginx `Dockerfile` (`b6b9bca`).
  - **iPhone Safe-Area, Overflow Audit & Side-Load Update Check**: Full-app `env(safe-area-inset-top/bottom)` & narrow-screen overflow hardening across Reading, Audiobooks, Podcasts, Music, Settings, and MiniPlayer; added GitHub Releases `.ipa` & AltStore/SideStore update check (`b6b9bca`, `414d393`).
- **Music (LX-Style Experience Phases 1–3)**:
  - **Single `.js` Flow, Platform Toggles & Hot Re-Resolve**: Intuitive drag-drop single LX `.js` import, per-platform enable/disable & priority promotion, fault-tolerant `plugins.json` bundle import, plain-language error diagnostics, silent quality-downgrade/source fallback, and expired-stream hot re-resolve (`b6b9bca`, `5cc5924`).
  - **Decoupled Charts/Search, Speed Probe & Bilingual Lyrics**: Browse Hot/Rising/New charts and search without a playback source, persisted search history + hot keywords + Songs/Artists/Albums/Playlists tabs, concurrent 1-click speed test & auto-sort, click-to-seek lyrics & original/bilingual toggle (`f54c85c`).
  - **Playlist Sync/Repair, Batch Download, Media Session & LX Migration**: Incremental remote playlist sync, whole-playlist source auto-match repair, 1-click playlist download queue, LX playlist JSON (`playList` / `allData`) migration, enhanced Media Session lock-screen controls, one-click session resume, desktop shortcuts toggle, Liked Music playlist card, and optional smooth crossfade (`df8a1fa`, `95e98db`).
- **Unified Full-Screen Players & MiniPlayer**:
  - **Single `100dvh` Skeleton Across Audiobooks, Podcasts & Music**: Collapsed bulky subtitle/transcript lists into a clean 1–2 line tappable preview with smooth Cover ↔ Full-Screen Transcript/Shownotes/Lyrics switching, swipe-down dismiss gesture, unified 5-icon bottom toolbars (`>= 44×44px` hit targets), tightened ~62px `MiniPlayer`, and mutually exclusive full-screen overlays (`ca62b95`).
  - **Drive / Sport Mode**: High-contrast oversized-button overlay with optional Screen Wake Lock across Music, Audiobooks, and Podcasts (`95e98db`).
- **Cross-Device WebDAV Sync, Podcasts, Reader & Knowledge Tools**:
  - **Expanded WebDAV Sync**: Unified music sources (LX platforms/priority), custom playlists, podcast intro/outro settings, books, notes, and reader preferences into timestamp-merged WebDAV sync with conflict notices and opt-in secrets (`414d393`).
  - **Podcasts Up Next, Intro/Outro Skip & Auto-Refresh**: Per-show `skipIntroSec` / `skipOutroSec` presets + custom seconds, end-of-episode 5-second sleep fade-out, Podcast Up Next queue with reordering, and debounced silent RSS auto-refresh with unread red-dot badges (`414d393`, `95e98db`).
  - **Global Search, Cross-Pillar Resume, Lyric Poster, Daily Review & Reader Polish**: Expanded `Cmd/Ctrl+K` (and mobile header search) to podcast episodes, music playlists, and reader highlights; added Cross-Pillar Continue Reading/Listening strip, 1–4 line Lyric Quote Poster sharing, Daily Review notes card, per-book remembered TTS voice (`boundVoiceId`), and TXT/EPUB auto-normalization (`414d393`, `95e98db`).

## [3.1.0] - 2026-12-30

### Music Phases 1–5, Audiobooks, Podcasts, E-Ink Reader & Editorial UI Polish

- **Music (Phases 1–5 & Charts)**:
  - **Quality Auto-Downgrade & Source Fallback**: Automatic audio quality downgrade and loop-protected multi-source fallback (`0ba900b`).
  - **Source Priority, Live Probe & Plugin Updates**: Configurable source priority ordering, live resolve probing, and plugin update checks (`b1d8ec6`).
  - **Multi-Source Search Deduplication**: Merged cross-source search results with platform/source filter pills (`523ac89`).
  - **External Playlist Import**: Import playlists from URL, JSON, M3U, or `Title - Artist` text lists with auto-match playback (`3fc0f79`).
  - **Desktop Lyrics & Download Queue**: Click-through lyrics lock/tray unlock, customization controls, track download queue, and LRC export (`3ca0144`).
  - **Hot Charts, Spectrum & CSP Fix**: Added Music Hot Charts, source capability badges, live audio spectrum visualizer, 1-click lyrics copy/font scale, album wall hover animations, and `'unsafe-eval'` CSP support for JS plugins (`241c74a`, `7a25f93`, `2a9b8c4`, `8044935`, `10bfa1f`).
- **Audiobooks**:
  - **Continue Listening Hero & Safe `.zip` Import**: Hero continue-listening UI, per-book speed & auto-ramp, safe `.zip` audiobook import with zip-bomb/path-traversal guards, offline chapter caching, and scrubber bookmark pins (`55abe1c`).
  - **LibriVox & Chinese Classics**: Fixed LibriVox search hangs/fallback and expanded Chinese public-domain classics tab (`d6f296d`).
- **Podcasts**:
  - **Directory Search & Subscribe**: Apple Podcasts / iTunes search by show name with safe URL normalization and 1-click subscribe (`ff66227`).
  - **Latest Inbox & Shownotes Timestamps**: Added `Shows / Latest Inbox` view switcher, expandable plain-text Shownotes with clickable `HH:MM:SS` / `MM:SS` timestamp jumps, `Mark All Played` / `Unplayed Only` filters (`0991c41`, `ff66227`).
  - **AI Transcription & Quick Timestamp Notes**: Added cached/local episode AI transcription (`transcribeAudioWithAi`) with copyable transcript view and render-isolated timestamp note saving (`5b187e7`).
- **Reader & Knowledge Tools**:
  - **E-Ink Theme, Reading Ruler & Search Snippets**: Added high-contrast `E-Ink` theme, pointer-tracking horizontal reading ruler, `loadReaderPrefs()` persistence fix for `focusDimming` / `bionicReading` / `customFontId`, cross-chapter `searchBookChapters` snippets, custom local font import (`.ttf`/`.otf`/`.woff2`), and `Cmd/Ctrl+F` search shortcut (`3870d7f`, `db2dd95`, `ff66227`).
  - **Mind Map & Portable Bundles**: Offline Book Mind Map outline with Markmap/XMind export, single-book `.echoshelf.json` portable bundles, and `Cmd/Ctrl+K` note/bookmark search (`97fc8b3`, `b8af553`, `4991b01`).
- **Layout, Exports & Stability**:
  - Eliminated desktop right-edge overflow, added MiniPlayer bottom scrim/clipping, editorial glass/hardcover UI polish, cross-platform `exportTextFile` / `exportBinaryFile` routing, and Playwright E2E regression tests (`241c74a`, `697653d`–`3ac380c`, `42139fd`).

## [3.0.0] - 2026-12-30

### Milestone Release: AI Bilingual Reader, Director Mode, PKM Export, OPML 2.0 & OS-Level PWA (69 commits since v2.18.0)

- **Reading & Study Experience**:
  - **AI Bilingual Paragraph Translation**: 1-click inline translation per paragraph in the reader using local Ollama or any OpenAI-compatible LLM, with auto zh↔en detection and 200-paragraph local caching (`src/reader/paragraphTranslate.ts`).
  - **Instant English Dictionary Lookup + Vocab Save**: Select any English word in the reader to view phonetics, audio pronunciation, and definitions via open `dictionaryapi.dev`, with 1-click save to vocabulary notes (`src/reader/dictionaryLookup.ts`).
  - **Focus Dimming, Bionic Reading & Hands-Free Auto-Scroll**: Added distraction-free paragraph dimming, English Bionic Reading (`src/reader/bionicReading.ts`), 3-speed hands-free teleprompter auto-scroll, remaining-minutes HUD, TOC active-chapter auto-centering, and cross-chapter **Jump Back** origin pill.
  - **Bookshelf Status Filter**: Quick filter pills for `All / Reading / Unread / Finished` with live counts.
- **Audio, Playback & Acoustics**:
  - **Two-Way Book ↔ Music Audio Focus**: Playing audiobooks/podcasts now automatically pauses music (and vice versa), plus 1-tap speed cycler in `MiniPlayer`.
  - **Clickable Bookmark Timeline Pins**: Audio seek bar renders clickable coral pins for every timestamped note in the current chapter (`PlayerWorkspace.tsx`).
  - **Trim-Silence Time-Saved Tracker & Bedtime Shake-to-Extend**: Tracks cumulative wall-clock time saved by `trimSilence`, and supports mobile/PWA `DeviceMotion` shake-to-extend sleep timer (`+10m`) with haptic feedback (`src/player/shakeToExtend.ts`).
  - **Live TTS Smart Text Sanitizer**: Automatically strips awkward inline URLs, footnote markers (`[1]`/`①`), and decorative dividers from spoken utterances while keeping transcript alignment 100% intact (`src/studio/textCleaner.ts`).
- **AI Director Mode, Studio & PKM Export**:
  - **AI Radio Drama Director Mode**: 1-click auto-casting of distinct voices & pacing per role (`src/drama/autoCastVoices.ts`) plus per-role audition buttons.
  - **Exact-Paragraph Companion Jump**: Clicking verbatim citations in AI Companion now scrolls directly to the matched paragraph.
  - **Audiobook Studio Pre-Synthesis Estimator & Subtitle Export**: Live pending character count, estimated audio duration, and local `$0` vs cloud API cost estimator before synthesis, plus 1-click synced **`.srt` / `.vtt`** subtitle export (`src/studio/subtitleExport.ts`).
  - **Obsidian, Anki & Listening Report Poster**: 1-click **Obsidian Markdown** (YAML frontmatter + `> [!quote]` callouts), **Anki Flashcards TSV** (`src/utils/pkmExport.ts`), **1080×1350 Listening Report Poster PNG** (`src/utils/listeningReportPoster.ts`), and JSON import/export for TTS pronunciation rule packs.
- **Podcasts, Cache Management & OS-Level PWA Integration**:
  - **Podcast OPML 2.0 & Episode Queue**: Batch OPML 2.0 import/export (`src/sources/opmlParser.ts`), episode search/pagination/sort, Play Next queue button, and Mark All Played.
  - **Per-Book Offline Cache Breakdown & Safe Cleanup**: Visualizes IndexedDB `cache:*` usage per book (including orphan cache) with 1-click cleanup that strictly preserves user-imported `aud:*` audio (`src/storage/mediaDb.ts`).
  - **OS-Level PWA & Cmd+K Power Flows**: Added manifest `shortcuts`, `file_handlers` (`launchQueue` double-click open), `share_target` auto-prefill, and pasted `http(s)://` URL quick-listen directly inside `Cmd/Ctrl + K`.
- **Performance, Modularity & Test Coverage**:
  - Lazy-loaded i18n dictionaries (`-55%` initial load), recorded 18s palette-optimized `demo.gif` (855 KB), extracted modular sub-components (`PlayerControlSheets`, `ReaderFooterNav`, `MusicFilterBar`, `pluginManifestParser`, `pluginRuntimeShims`), and expanded automated verification to **102 unit test files** + **13 Playwright E2E specs** (desktop + `390×844` mobile portrait).

## [2.18.0] - 2026-12-30

### Life Guide Revision Summary & Toast, Boot Bundle Split & Five-Module Refactoring

- **《高性价比人生指南》 Upstream Update UX**: Added `formatLifeGuideVersionLabel` and `hasLifeGuideUpstreamUpdate`, surfaced the first line of the upstream `commitMessage` inside the book description (`src/data/howToLiveBetter.ts`), triggered a bilingual toast notification when existing readers receive an upstream SHA update (`src/context/useLibraryStore.ts`), and expanded `src/data/howToLiveBetter.test.ts`.
- **Bundle Splitting & Lazy Loading**: Split `/src/i18n/` into a dedicated `i18n` Rollup chunk (`108K` / gzip `38.82 kB`) in `vite.config.ts` and dynamically imported `src/data/seedBooks.ts` (`9.43 kB`) inside `restoreSeedBooks()`. Reduced the `EchoShelfContext` chunk from **196K → 80K (-116K / -59%)**.
- **Large-File Modularization (5 Extractions)**:
  - `src/components/reader/ReaderTopBar.tsx` (273 lines) — shrank `BookReaderModal.tsx` **1,671 → 1,492 lines** (-560 lines / -27.3% from original 2,052).
  - `src/music/pluginCryptoShims.ts` (174 lines) & `src/music/pluginTrackNormalizer.ts` (240 lines) — shrank `pluginEngine.ts` **1,756 → 1,368 lines** (-388 lines / -22.1%).
  - `src/views/import/LocalEbookImportPanel.tsx` (222 lines) — shrank `ImportSourcesView.tsx` **1,408 → 1,239 lines** (-169 lines).
  - `src/context/musicPlayerStorage.ts` (160 lines) — shrank `MusicPlayerContext.tsx` **1,393 → 1,255 lines** (-138 lines).
  - `src/views/settings/SettingsAiApiSection.tsx` (405 lines) — shrank `SettingsView.tsx` **1,339 → 951 lines** (-388 lines / -29%).
- **Verification**: `check:versions` OK, `biome lint src/` 237 files / 0 issues, `typecheck` 0 errors, `npm test` 63/63 files (392/392 tests) passing, `npm run build` OK.

## [2.17.0] - 2026-12-30

### Built-In *HowToLiveBetter* Guide (Auto-Synced), Reader & Music Modularization, In-App Cloud Consent & Full A11y Pass

- **Built-In 《高性价比人生指南》 (`eternity4719/HowToLiveBetter`, CC BY 4.0)**: Bundled all 35 chapters as a lazy-loaded static JSON (`public/books/how-to-live-better.json`, 2.44 MB, excluded from install-time PWA precache with `NetworkFirst` runtime caching). Auto-appears on the Reading bookshelf and refreshes seamlessly when upstream commits advance while preserving reading progress, favorites, and collections (`src/data/howToLiveBetter.ts`, `src/studio/audiobookBuilder.ts`, `src/context/useLibraryStore.ts`). Added `npm run sync:life-guide` (`scripts/sync-how-to-live-better.mjs`) and a daily GitHub Actions sync workflow (`.github/workflows/sync-life-guide.yml`).
- **`MusicView` & `BookReaderModal` Refactoring**: Extracted `MusicTrackRow`, `MusicPlaylistsStrip`, `MusicOnlineSearchBar`, `MusicAlbumWall`, and `MusicAddSourcePanel` (shrinking `MusicView.tsx` by 43.7%, 2,272 → 1,279 lines); extracted `ReaderParagraphRow` and `ReaderBottomBar` (shrinking `BookReaderModal.tsx` by 18.6%, 2,052 → 1,671 lines).
- **Source Diagnostics & In-App Cloud Consent**: Added `异常 (N)` failure filter pill (`aria-pressed`), one-click `复制诊断` report export, and empty-state `清空筛选` reset in `SourceManagementCenter`. Replaced native `window.confirm` in `llmClient` and `tts/adapters` with global in-app `CloudConsentDialog` (`ensureCloudConsentAsync`).
- **Accessibility & Keyboard Polish**: Added `Escape` one-key clear (with `stopPropagation()` inside modals/drawers), `aria-label`, and inline clear buttons across `BookshelfView`, `AudiobooksView`, `PodcastsView`, `ReaderDrawer`, `PlayerSearchPane`, `PlayerChaptersPane`, `VoiceWorkshopView`, `ImportSourcesView`, and `SourceManagementCenter`. Added `aria-pressed` to reader toolbar/bottom-bar toggles and highlight swatches. Added missing `aria-label="关闭"` to the final 5 icon-only close buttons (`InstallAppModal`, `UpdateModal`, `AmbientSoundPopover`, `ReaderDrawer`, `ReaderSettingsPopover`).
- **Tests**: Added `src/data/howToLiveBetter.test.ts`; expanded `tests/sourceManagementCenter.test.tsx` and `src/utils/cloudConsent.test.ts`; updated `tests/uxRegression.test.tsx` for extracted `ReaderParagraphRow`.

## [2.16.0] - 2026-12-29

### Unified Source Management Center, Four-Pillar UX Polish & Accessibility

- **Unified Source Management Center**: Added `SourceManagementCenter` inside Settings (Data Sources & Backup) to manage book, music, and podcast sources with category filters, batch connectivity health checks, inline rename, copy URL, 2-step safe delete, single/multi-line batch book source import (skipping comments & duplicates), and live search filtering.
- **Four-Pillar Source Onboarding & UX**: Added 3-step beginner guidance, collapsed raw code/XML panels, clipboard paste & inline clear buttons, dedupe notices, loading indicators, and empty-state quick links across Reading (`ImportSourcesView`), Music (`MusicView`), Podcasts (`PodcastsView`), and Audiobooks (`AudiobooksView`).
- **Reader, Notes, Player & Bookshelf Polish**: Added zero-dependency Simplified/Traditional Chinese toggle with synced title conversion; inline clear buttons for reader drawer search and player search/chapter filters; `Escape` cancel on bookshelf collection and notes tag inputs; one-click filter reset buttons in empty states across Bookshelf, Podcasts, OPDS catalog, and Bookmarks.
- **Audiobooks, Podcasts & Music Safety**: Wired connectivity health badges into `AudiobooksView`, `MusicView`, and `PodcastsView`; added 2-step safe delete and `Escape` cancel for music playlists; added RSS URL copy and error dismiss in Podcasts.
- **Config Backup, CORS Proxy & A11y**: Added one-click import/export for book sources, music sources, and custom AI API configs with exportable count previews; added SSRF-safe CORS proxy scripts and `/__proxy` fallback; distinguished timeout vs. CORS errors; improved dark-mode contrast and `aria-label` coverage across `SourceHealthBadge`, `App`, `ChapterEditorModal`, `PreferencesModal`, and `QuoteCardModal`.
- **Tests**: Aligned E2E smoke selectors to the 5-pillar nav and zero-default shelf; added `configBundle.test.ts` and `tests/sourceManagementCenter.test.tsx`, and expanded `sourceHealth.test.ts` and `smartBookImport.test.ts` edge-case tests.

## [2.15.0] - 2026-12-29

### LX-Style Settings Navigation, Pure Silent Reading Mode, Decoupled Audiobook Sources & Custom AI API

- **LX-Style Left-Nav Settings & Dropdown Controls**: Redesigned Settings into a left-navigation + right-panel workspace with `<select>` dropdown controls, moving appearance, language switcher (expanded to 12+ locales + `auto`), and update controls out of the sidebar/mobile header into Settings.
- **Custom AI API & AI Cover Generation**: Added a dedicated Custom AI API configuration panel (Cover Generation + Speech-to-Text) and wired real **"AI 生成封面"** cover generation into `EditBookModal`.
- **Clean Fresh Install**: Removed default built-in demo books on fresh install and added one-time cleanup for legacy `builtin-demo` records in `localStorage`.
- **Pure Silent Reading & Book-Only Import**: Purified Reading → `导入书源` to books only (8 free no-auth OPDS catalogs, zero podcasts/audiobooks), added a dev-only Vite CORS proxy (`/__dev_proxy`) for local OPDS downloads, ensured all reading imports/jumps (`BookshelfView`, `DiscoverView`, `RankingsView`, `CommandPaletteModal`, `CompanionView`, `useLibraryActions`) stay 100% silent and open the text reader, and blocked global playback shortcuts while the text reader is active.
- **Dedicated Audiobook Sources Center**: Decoupled audiobook sources into a dedicated **「专属听书源中心」** panel inside `AudiobooksView` (Audiobookshelf, LibriVox, local audio & AI studio).
- **Unified Bottom MiniPlayer**: Unified bottom `MiniPlayer` across Audiobooks, Podcasts & Music with click-to-expand overlay and folded lyrics bar.

## [2.14.0] - 2026-12-29

### Single-URL Music & Book Sources, 4-Category Rankings, Floating Desktop Lyrics, Auto Online `.lrc` Matching & Custom Playlists

- **Single-URL Music Source Engine & Audio Quality Switcher**: Added LX Music / MusicFree-style single-URL JS plugin & open JSON API manifest subscription (`src/music/pluginEngine.ts`), online dynamic search, and Standard / 320k / Lossless FLAC quality selection passed to plugins and manifests on playback (`MusicView`, `MusicPlayerContext`).
- **Auto Online `.lrc` Lyrics Matching**: Added multi-tier automatic lyrics resolver (`src/music/lyricsFetcher.ts`) checking local cache → source plugin `getLyric` → free open LRCLIB API (`/api/get` with `/api/search` fallback), running automatically on track play plus manual match triggers in `ImmersiveMusicModal` and `MusicNowPlayingBar`.
- **Custom Cross-Source Playlist Management**: Added full playlist CRUD, cross-source track collection (`AddToPlaylistButton`), track reordering (up/down), Play All, and named M3U/JSON export persisted locally (`src/music/playlistStore.ts`, `MusicView`).
- **4-Category Rankings Hub & Floating Desktop Lyrics**: Added unified Books, Audiobooks, Podcasts, and Music rankings view (`RankingsView`, `src/sources/rankingsData.ts`) and draggable floating desktop lyrics overlay (`DesktopLyricsBar`, `src/music/desktopLyrics.ts`) with Tauri window sync.
- **Smart Single-URL Book & Audiobook Importer**: Streamlined source import tabs with 1-click smart URL detection for OPDS, RSS/Podcasts, JSON catalogs, and web articles (`src/sources/smartBookImport.ts`, `ImportSourcesView`).
- **Unified Bottom MiniPlayer**: Removed the duplicate top music player bar in favor of a single unified bottom `MiniPlayer` across audiobook and music modes.

## [2.13.0] - 2026-12-29

### EchoShelf · 回声 UI/UX Upgrade, Unified Playback Bar & New App Icons

- **Brand Refresh**: Rebranded to **EchoShelf · 回声** with a new book + soundwave logo, terracotta accent tokens and refreshed app icons across web, desktop (macOS/Windows/Linux) and mobile (Android/iOS).
- **Unified Playback Bar**: Unified the audiobook and music playback bar with session persistence and a mode switcher (`MiniPlayer`, `MusicPlayerContext`, `musicSession`).
- **Comprehensive Bookshelf Home**: Upgraded the home view into a full bookshelf experience with density toggles and multi-space discovery sections (`BookshelfView`, `HomeDiscoverySections`).
- **Music Spaces**: Added a music album cover wall and a recently played filter (`MusicView`).

## [2.12.0] - 2026-12-29

### Hot-Path Performance Pass (Rounds 15–24) & Allocation Reduction

- **Parsers & Import**: O(N) EPUB leaf-block scan, zero-alloc M4B `findBox`, typed `PalmDOC` buffer, zero-regex PDF join, TreeWalker comment stripping, cached `TextDecoder` instances, and batched audio IndexedDB imports (`ebookParsers`, `localImport`, `m4bParser`, `webArticleParser`, `zipSafety`, `mediaDb`).
- **Player, Editor & ID3**: Zero-copy ID3v2 strip and single-pass tagging, batched chapter IDB writes, early-exit editor search, and memoized player panes (`PlayerWorkspace`, `PlayerTopBar`, `PlayerChaptersPane`, `PlayerNotesPane`, `PlayerSearchPane`, `ChapterEditorModal`, `id3Writer`, `audiobookBuilder`).
- **Reader, TTS & Studio**: Guarded scroll-mode pagination, cached resolved system voices, single-pass paragraph scanning, short-probe spoken-paragraph lookup, and deduplicated health probes (`BookReaderModal`, `ReaderDrawer`, `readerPrefs`, `ttsEngine`, `tts/adapters`).
- **Music, Sources & Sync**: Decoupled volume/mute from playback callbacks, coalesced music persistence, single-pass shelf statistics, hoisted hot regexes, skipped unnecessary monotonic LRC sorting, zero-alloc Audiobookshelf sanitizing, faster RSS/OPDS XML traversal, single-pass WebDAV JSON, and cached collators (`MusicPlayerContext`, `musicSources`, `Audiobookshelf/OPDS/RSS` providers, `webdavSync`, `format`, `drama/scriptParser`, `BookshelfView`).

## [2.11.0] - 2026-12-29

### Render Isolation, High-Frequency Tick Containment & Expanded Test Coverage

#### Render & State Isolation
- **Audio Tick Containment**: Isolated `PlayerWorkspace`, `ImmersiveMusicModal`, `MusicNowPlayingBar`, `BookReaderModal`, `FloatingMiniBar`, `MiniPlayer`, `QuickNoteModal`, `PlayerChaptersPane` and `PlayerTranscriptPane` from 4–10Hz `currentTime`/progress updates; decoupled sleep timer ticks and throttled `MediaSession` updates to 1Hz.
- **Store & Lifecycle Stability**: Stopped 5s `dailyStats` and 3s companion/notes polling from invalidating `EchoShelfContext`; bailed out unchanged progress writes, skipped mount-time music storage writes, and stabilized global `keydown`/`MediaSession` listeners.
- **Memoized Lists & Views**: Memoized `MusicTrackRow`, `TranscriptSentenceRow`, `ChapterRow`, `BookCover`, `ListeningHeatmap` (365-cell grid), `StatsOverview`, `DiscoverView` cards, note cards and drama/studio/voice list rows; replaced repeated scans with O(1) Set/Map lookups and batched IndexedDB transactions across imports, cleanup and backup.
- **Reader & Search Efficiency**: Prevented chapter IDB reload and scroll resets on progress ticks, memoized reader paragraphs, batched IDB chapter search/cleanup, single-pass offline analyzer, binary-search active lyric line, hoisted drama regexes, and combined regex scanning for pronunciation rules.

#### Quality Assurance & Release Reliability
- **Expanded Unit Coverage**: Added tests for `exportHelper` (100% coverage), `format`, `scriptParser`, and `readerPrefs` backup/merge/pagination/highlight paths (48 test files passing).
- **Reliable macOS Release Runners**: Pinned both iOS and desktop macOS release jobs to the `macos-15-intel` pool to avoid arm64 runner queue starvation.

## [2.10.0] - 2026-12-29

### Performance (-40.4% Boot Bundle), Music Render Isolation, Reader Pro & Brand Unification (`EchoShelf · 回音`)

#### Boot Bundle & Runtime Render Isolation
- **-40.4% Initial Boot Bundle**: Reduced initial entry `index.js` from `578.33 kB` (`171.05 kB` gzip) to `321.24 kB` (`101.99 kB` gzip) by lazy-loading 11 heavy modals in `App.tsx`, `EditBookModal` in `BookshelfView.tsx`, `DesktopMiniBarWindowApp`, neural TTS adapters (`src/tts/adapters.ts`), drag-and-drop ebook parsers (`GlobalDropOverlay.tsx`), and WebDAV auto-sync (`useWebDavAutoSync.ts`), plus splitting lightweight `src/music/musicStore.ts` from `musicSources.ts`.
- **Zero-Rerender Music Progress Isolation**: Extracted `src/context/MusicProgressContext.tsx` and `src/components/music/MusicNowPlayingBar.tsx` so 4–10Hz `currentTime`/`duration`/`sleepRemainingSec` updates no longer re-render `MusicView` track lists or re-bind global `keydown`/`MediaSession` listeners.
- **Navigation Render Fix**: Eliminated repeated `loadAllHighlights()` JSON parses on every `App` render.

#### Reader Pro & Audio Experience
- **Desktop 2-Page Spread & Modular Reader**: Added desktop 2-page spread reading mode and modularized `BookReaderModal` into dedicated reader sub-components.
- **Procedural Ambient Soundscapes**: Built a 100% local, zero-asset Web Audio API procedural soundscape engine (`src/audio/ambientEngine.ts`) for focus reading and listening.
- **Text-Selection Floating Bar**: Select any passage in the reader to trigger **Ask AI** (pre-filled into `CompanionView`), **Quote Card**, or **Copy**.
- **MediaSession & Offline Status Badge**: Added `setPositionState`, `seekto`, and fallback artwork to `MediaSession`, plus a `useOnlineStatus` offline indicator badge for desktop and mobile.

#### Brand Unification & Quality Assurance
- **Unified Chinese Brand Name (`EchoShelf · 回音`)**: Standardized the Chinese brand name from `回声` to **`回音`** across frontend UI, PWA manifest, Tauri/Android/iOS native shells, `altstore-source.json`, landing page, docs, design tokens, and brand integrity tests.
- **Expanded Test Coverage**: Added `ambientEngine.test.ts`, `tests/readerIntegration.test.tsx`, and `tests/renderIsolation.test.tsx` (47 test files, 287 passing tests).

## [2.9.0] - 2026-12-29

### Reader Pro, Cross-Book Highlights Hub, Daily Goal & Full-App UI Polish

#### Reader Pro & Live Listen-Along (`src/components/BookReaderModal.tsx`, `src/reader/`)
- **3-Tab Reader Drawer & Full-Text Search**: Added a dedicated Full-Text Search tab alongside TOC and Highlights with instant snippet preview and 1-click cross-chapter jump.
- **4-Color Highlight Notes & Markdown Export**: Attach personal notes to any highlighted paragraph and export all book highlights and notes as clean Markdown.
- **Live TTS Follow-Along & Cross-Chapter Auto-Follow**: Automatically highlights the currently spoken paragraph (`findSpokenParagraphIndex`), scrolls or turns pages in sync, and advances smoothly across chapter boundaries.
- **Zen Mode, Touch Gestures, Quick Controls & Scrubber**: Added distraction-free Zen mode (`f`), paged edge-tap zones and touch swipe page turning, bottom-bar progress scrubber, quick TTS speed & sleep timer cyclers, reader keyboard shortcuts (`f`, `/`, `[`, `]`), and a 2×2 `KeyboardShortcutsModal`.
- **Full Backup & WebDAV Sync Closure**: Included `readerState`, `bookSpeeds`, `lyricsOffsets`, and daily reading goal in local backup exports and WebDAV sync.

#### Cross-Book Highlights Hub & Daily Goal (`src/components/NotesView.tsx`, `src/components/StatsView.tsx`, `src/components/BookshelfView.tsx`)
- **Cross-Book Reading Highlights Hub**: Browse, filter by color/book, and search all highlights across your entire library in `NotesView`, with 1-click "Back to Passage" jump directly into `BookReaderModal` (`setPendingReaderJump`).
- **Daily Listening & Reading Goal**: Added a configurable daily goal card (`15m / 30m / 45m / 60m`) with live progress tracking in `StatsView`, merged highlight counts in KPI metrics, quick "Read" launch from listening history, and a "Readable" filter chip on `BookshelfView`.

#### 3-Pass Full-App UI Polish & CI Reliability
- **Bookshelf, MiniPlayer & Navigation**: Added dual Play + Read hover pills, de-noised secondary card controls, MiniPlayer `BookOpen` reader shortcut, active accent bars on desktop/mobile navigation, merged Notes/Highlights sidebar badge, and unified brand-gradient progress bars and `.echo-reader-slider` styling.
- **Music, Discover, Notes, Stats & Command Palette**: Added animated 3-bar EQ indicators and gradient active bars in `MusicView`, dark-safe `color-mix` highlight quotes, `font-tabular` alignment, consistent search focus/clear (`×`) controls, and refined Command Palette selection indicators (`↵` hint + read entries).
- **CI Reliability**: Pinned the iOS release workflow job to `macos-15` in `.github/workflows/release.yml`.

---

## [2.8.0] - 2026-12-29

### Persistent Music Engine, Immersive Book Reader (Scroll & Paged + 4-Color Highlights) & Full-App I2 Visual Polish

#### Immersive Book Reader (`src/components/BookReaderModal.tsx`, `src/reader/readerPrefs.ts`)
- **Dedicated Pure Reading Mode**: Launch from any readable book on Bookshelf or switch directly from the Player top bar; supports 4 paper themes (`Paper`, `Sepia`, `Sage`, `Night`), Serif/Sans typeface, font size (`14px–28px`), line height, and narrow/medium/wide page width with persistent preferences.
- **Scroll & Paginated Reading Modes**: Switch seamlessly between continuous scroll and paragraph-aware paged reading (`← / → / Space` page turns with automatic cross-chapter transitions).
- **4-Color Paragraph Highlighter & Drawer**: Mark paragraphs in yellow, green, pink, or blue (calibrated for light and night themes), browse all highlights in the dual-tab TOC/Highlights drawer with 1-click cross-chapter jump, save excerpts, generate quote cards, or start listen-along TTS from any paragraph.
- **Live Bookshelf Progress & Reading Stats Sync**: Automatically syncs pure reading progress to bookshelf cards and counts active reading time toward daily stats.

#### Persistent Global Music Engine & Audio Upgrades (`src/context/MusicPlayerContext.tsx`, `src/music/`)
- **Background Playback & Immersive Lyrics Modal**: Music keeps playing across all tabs with a unified `MiniPlayer`, full-screen `ImmersiveMusicModal`, drag-and-drop audio/LRC import, Up Next queue, sleep timer with fade-out, M3U/JSON playlist export, and Command Palette music search.
- **CORS-Safe 3-Band Web Audio EQ Presets**: Switch between `Flat`, `Deep Bass`, `Vocal Clarity`, and `Wide Theater` (`100Hz` / `1200Hz` / `6500Hz` BiquadFilter chain) with `isCorsSafeAudioSource` protection and persisted prefs.
- **Per-Track `.lrc` Timing Offset & Global Shortcuts Cheatsheet**: Fine-tune lyrics sync in `±0.5s` steps per track, press `?` anywhere for the `KeyboardShortcutsModal`, enable Focus Reading mode in synced transcripts, and automatically remember per-book playback speed.

#### Full-App I2 Visual Polish
- Unified I2 coral accent preset, gradient hairline headers, icon badges, tactile sliders, ambient vinyl glow, and drop-overlay polish across Bookshelf, Player, Discover, Notes, Stats, Import, AI Companion, Studio, Drama, Voice Workshop, and all modals.

---

## [2.7.0] - 2026-12-29

### Music Sources (OpenSubsonic / Navidrome, M3U, Open JSON), Synced `.lrc` Lyrics & I2 Ink Book Brand Upgrade

#### Music & Custom Sources (`src/music/`, `src/views/MusicView.tsx`)
- **OpenSubsonic / Navidrome Integration**: Connect self-hosted music servers (`/rest/getRandomSongs.view`, `/rest/search3.view`, `/rest/stream.view`, `/rest/getCoverArt.view`) with local-only credentials.
- **M3U / M3U8 Playlists & Internet Radio**: Parse `#EXTINF` metadata, `tvg-logo` / `#EXTIMG` covers, relative stream URLs, and pasted playlists with SSRF protection (`sanitizeUrlFromFeed`).
- **Custom Open JSON Music Sources**: Import remote or pasted JSON music feeds with zero built-in third-party copyrighted sources, plus one-click sample schema loading.
- **Dedicated Music Player & Synced `.lrc` Lyrics**: List repeat, repeat-one, and shuffle modes, track search, source filter/refresh/remove, and click-to-seek synced `.lrc` lyrics with full Chinese/English i18n.

#### New I2 Ink Book + 5-Note Waveform Identity & GHCR Multi-Arch Docker
- **I2 Ink Book & 5-Note Waveform Logo**: Upgraded `BrandLogo.tsx` (with automatic `I2 Night Dark` switching in `vinyl` theme via CSS variables) and regenerated all 14 SVG vectors, 10 PNG sizes, 8-layer Windows `.ico`, native macOS `.icns`, PWA, Android adaptive mipmaps, iOS 1024×1024 opaque RGB AppIcon, and refreshed `README` / Social Preview visuals.
- **Automated Multi-Arch GHCR Docker & AI Stack**: Added `.github/workflows/docker-publish.yml` (`ghcr.io/ahzhangjing-maker/echoshelf:latest` for `linux/amd64` & `linux/arm64`) and `docker-compose.ai.yml` pairing EchoShelf with Kokoro-FastAPI local neural TTS.

---

## [2.6.0] - 2026-12-28

### Wave Blue Visual Identity, 1-Click Docker Self-Hosting & Global README Refresh

#### New Wave Blue Brand & Multi-Platform Icon System
- **New 5-Bar Acoustic Waveform Logo (`assets/brand/`, `assets/icons/`, `public/icons/`, `src-tauri/icons/`, `android/`, `ios/`)**: Replaced the legacy warm orange icon with a crisp 5-bar rounded waveform mark (`#8B5CF6 → #6366F1 → #38BDF8` gradient on pure white) across SVG vectors, 10 transparent PNG sizes (`16px`–`1024px`), 8-layer Windows `.ico`, macOS `.icns`, iOS opaque 1024px AppIcon, Android adaptive mipmaps, and PWA icons.
- **Wave Blue UI Design Tokens (`assets/themes/tokens.json`, `src/index.css`, `src/components/BrandLogo.tsx`, `src/context/useUiShell.ts`)**: Updated primary brand accents to Wave Blue (`#4F46E5` light, `#4338CA` hover, `#6366F1` flat highlight, `#60A5FA` luminous dark accent) across Paper, Forest Eye-Care, and Midnight Night themes, Quote Card generator, Preferences accents, official landing page (`public/home/index.html`), and AltStore source (`public/altstore-source.json`).
- **Refreshed 2× Retina Marketing Visuals (`assets/marketing/`)**: Rebuilt `readme-banner.png`, `features-overview.png`, `logo-showcase.png`, `social-preview-1280x640.png`, and all 5 live 2× Retina app screenshots (`light`, `dark`, `eyecare`, `player`, `ai-voice`) to match the Wave Blue identity.

#### 1-Click Docker Self-Hosting & Internationalization
- **Production Docker Deployment (`Dockerfile`, `docker-compose.yml`, `.dockerignore`)**: Added a multi-stage Node 22 + Nginx 1.27 Alpine container with SPA fallback, immutable asset caching, `/healthz` endpoint, and `${ECHOSHELF_PORT:-8080}:80` port mapping for 1-click self-hosting on NAS, VPS, or home servers.
- **English-First Global README & Chinese Companion (`README.md`, `README.zh-CN.md`)**: Promoted the comprehensive English README (including Docker Quick Start and updated Wave Blue visuals) to the default `README.md`, moved the full Chinese README to `README.zh-CN.md`, and aligned `scripts/check-version-sync.mjs` and `tests/brandIntegrity.test.ts`.

---

## [2.5.1] - 2026-12-28

### Fixes
- **Native mobile builds**: `MediaSessionBridge.swift` is now registered in the iOS Xcode project sources (fixing `cannot find 'MediaSessionBridge' in scope`), and Android `NativeTtsPlugin` applies `AudioAttributes` via `setAudioAttributes()` after `TextToSpeech` initialization instead of passing it to the 3-arg constructor that expects an engine package name.
- **Chinese podcast RSS presets & compatibility (`src/sources/rssPresets.ts`, `src/sources/rssParser.ts`, `src/views/ImportSourcesView.tsx`)**: added 7 one-click public RSS presets (声东击西, 迟早更新, 故事FM, 内核恐慌, 科技早知道, 随机波动, LibriVox 最新发布). Canonicalizes non-CORS redirect aliases (e.g. `storyfm.cn/feed/episodes` → `feeds.storyfm.cn/storyfm.xml`), normalizes CDATA / invalid XML control characters before parsing, raises the RSS fetch timeout to 30s, and bounds import to the newest 200 episodes with 300-char show-note snippets so 1000-episode podcasts stay within localStorage quota. Browser CORS errors now explain the desktop-client workaround explicitly.
- **Public OPDS presets (`src/sources/opdsProvider.ts`, `src/views/ImportSourcesView.tsx`)**: replaced the 401 `https://standardebooks.org/feeds/opds` preset (Standard Ebooks now gates OPDS behind Patrons Circle, and its Atom feed's download links resolve to a token redirect page rather than a direct EPUB) with three verified direct-download catalogs: Project Gutenberg popular downloads, Project Gutenberg Chinese (`l.zh`), and CBETA 漢文大藏經. Updated OPDS description and URL placeholder accordingly, with regression tests for the preset list and Gutenberg/CBETA catalog shapes.
- **LibriVox catalog RSS import (`src/sources/rssParser.ts`, `src/views/ImportSourcesView.tsx`)**: `https://librivox.org/rss/latest_releases` lists project pages instead of `<enclosure>` audio; RSS import now resolves up to 3 project pages to their real `librivox.org/rss/<id>` audio feeds and imports each as a book. Also accepts `<media:content>` audio when `<enclosure>` is absent, with SSRF sanitization on every resolved URL.

### Security Hardening
- **Native bridge path authorization (`src-tauri/src/lib.rs`)**: `read_local_file_range` now canonicalizes the path and enforces the same `AuthorizedDirs` check as `read_local_file_bytes`; `write_text_file` only accepts paths returned by the new `pick_save_file_path` dialog command (one-time authorization); `native_http_request` blocks redirects that bounce a public request to loopback / RFC1918 / link-local / CGNAT / IPv6 ULA targets.
- **SSRF guard for remote catalogs (`src/utils/remoteUrlSafety.ts`, `rssParser.ts`, `opdsProvider.ts`)**: links embedded in a public RSS/OPDS feed that point at local or private hosts are stripped; self-hosted local feeds may still link to local resources. `sanitizeBookForExport` now also strips credential-bearing `sourceUrl` values.
- **CSP**: hosted Web/PWA builds inject a CSP meta tag; the Tauri CSP replaces `script-src 'unsafe-inline'` with the SHA-256 hash of the inline theme bootstrap script.
- **Desktop OS keychain (`src-tauri/src/lib.rs`, `Cargo.toml`, `src/utils/secretStorage.ts`, `src/storage/libraryStore.ts`)**: TTS/LLM API keys, WebDAV passwords and Audiobookshelf tokens are now stored in macOS Keychain / Windows Credential Manager / Linux Secret Service via whitelisted `keychain_get_secret` / `keychain_set_secret` commands instead of plaintext `localStorage`. Legacy plaintext credentials are migrated once on first launch and removed from `localStorage` only after every write succeeds; Web/PWA/mobile keep localStorage as before. `SECURITY.md` updated accordingly.

### Performance
- **Coalesced localStorage persistence (`src/storage/persistScheduler.ts`)**: high-frequency slices (books progress, listening stats, history) are debounced to at most one write per 5s with the latest snapshot, flushed on `pagehide` / `visibilitychange` / unmount; settings and other low-frequency slices debounce at 400ms.
- **Playback render churn**: `lastPlayedAt` is refreshed at most once per minute (plus on chapter completion); the audio event effect and the Media Session / Android notification effects no longer depend on the whole `activeBook` / `activeChapter` objects (ref-backed / primitive deps).
- **PWA precache (`vite.config.ts`)**: `mjs` added to precache globs (pdf.js worker), while the on-demand PDF engine and worker (~1.7MB) are excluded from install-time precache and cached on first use — precache drops from ~2.0MB to ~1.58MB.

### Engineering
- **Biome linter** (`biome.json`, `npm run lint` / `npm run format`) wired into CI; Node version pinned to 24 via `.nvmrc` + `engines`; `package.json` gains `repository` / `homepage` / `bugs`; Vite dev server binds to localhost unless `VITE_HOST` is set; workflows read the Node version from `.nvmrc`; `cargo clippy -- -D warnings` enforced.
- **Coverage thresholds** via `@vitest/coverage-v8` (`npm run coverage`) plus new tests for the persistence scheduler, library store (sanitization, backup round-trip, quota errors), bilingual helper, feed SSRF guards and desktop keychain migration (219 tests total).
- **Playwright E2E smoke tests** (`playwright.config.ts`, `e2e/smoke.spec.ts`, `npm run test:e2e`, CI `e2e` job): verify bookshelf hydration & navigation, local TXT import + reload persistence, credential-stripped JSON backup download, and recovery from corrupted localStorage.
- **i18n**: context hooks route their toast/error strings through a new `bi(zh, en)` helper that follows the resolved UI locale; all ~305 view/component-level `isEn ? 'EN' : '中文'` literals (including interpolated templates) are now centralized in `ZH_DICT` / `EN_DICT` and resolved via `translate(locale, key, params)`, with a regression test guarding against new hardcoded prose.
- **Dependencies**: `overrides.glob = ^15.0.17` resolves the transitive `glob` / `minimatch` advisories under `vite-plugin-pwa → workbox-build` — `npm audit` reports 0 vulnerabilities.
- **Component splits**: `BookshelfView` → `views/bookshelf/BookCards.tsx`; `ImportSourcesView` → `views/import/ImportSourceTabs.tsx`; `PlayerWorkspace` → `components/player/PlayerTopBar.tsx`; `VoiceWorkshopView` → `views/voice/*`; `CompanionView` → `views/companion/*`; `StudioView` → `views/studio/*`; `StatsView` → `views/stats/StatsOverview.tsx`.

---

## [2.5.0] - 2026-12-26

### Native iOS AVSpeechSynthesizer, 52-Week Listening Heatmap, Chapter Editor, Background WebDAV Auto-Sync, Official Landing Page, Homebrew Tap & AltStore Source

#### New `v2.5.0` Product Capabilities
- **52-Week Listening Activity Heatmap (`src/components/ListeningHeatmap.tsx`, `src/context/playbackStatsHelpers.ts`)**: Added a GitHub-style warm terracotta 52-week listening heatmap calendar in `StatsView` showing annual active days, longest streak, peak listening day, and hoverable daily detail tooltips in both Chinese and English.
- **Background Automatic WebDAV Sync (`src/context/backupHelpers.ts`, `EchoShelfContext.tsx`, `StatsView.tsx`)**: Added opt-in silent background WebDAV auto-sync with configurable interval (`15m / 30m / 60m / 3h`) and page-hide sync trigger, plus local credential preservation (`preserveLocalSecretsOnReplace`) so pulling a sanitized backup never wipes local WebDAV passwords or API keys.
- **Custom Book Chapter Editor (`src/components/ChapterEditorModal.tsx`, `src/context/bookStateHelpers.ts`)**: Rename chapters inline, reorder chapters up/down, merge adjacent chapters (joining text & hydrating IndexedDB seamlessly), delete unwanted frontmatter/ad pages, and edit chapter prose directly—with automatic progress clamping so active playback never goes out of bounds.
- **Native iOS `AVSpeechSynthesizer` Plugin (`ios/App/App/CapacitorView.swift`, `src/player/nativeTts.ts`)**: Added a native Swift Capacitor plugin (`NativeTts`) backed by Apple `AVSpeechSynthesizer` + `AVAudioSession` (`.playback` + `.spokenAudio`), enabling lock-screen/background offline speech reading and Apple Enhanced/Premium voices on iOS alongside Android.

#### Official Bilingual Landing Page & Distribution Ecosystem
- **Official Bilingual Product Landing Page (`public/home/index.html`)**: Published a fast, zero-dependency, dark/light & Chinese/English switchable product showcase at `https://ahzhangjing-maker.github.io/echoshelf/home/` with smart OS download detection, interactive 5-view screenshot switcher, Homebrew copy bar, and AltStore/SideStore 1-click subscribe links.
- **Live macOS Homebrew Tap (`ahzhangjing-maker/homebrew-tap`)**: Install & upgrade on Apple Silicon and Intel Macs with `brew install --cask ahzhangjing-maker/tap/echoshelf`.
- **AltStore / SideStore Live Source (`public/altstore-source.json`)**: Official AltStore 2.0 / SideStore JSON source hosted at `https://ahzhangjing-maker.github.io/echoshelf/altstore-source.json` for 1-click iOS subscription and seamless updates.

#### Core Architecture Refactoring
- Extracted pure, unit-tested business engines out of `EchoShelfContext.tsx` into `src/context/bookStateHelpers.ts`, `src/context/backupHelpers.ts`, and `src/context/playbackStatsHelpers.ts`, fixing edge-case chapter index clamping and sanitized replace credential preservation.

---

## [2.4.0] - 2026-12-26

### Flagship Reading Ergonomics, Web-to-Audiobook, Pronunciation Lexicon, Quote Cards & Full Bilingual Polish

#### Daily Listening & AI Speech Breakthroughs
- **Web Article URL & Quick Text/Markdown to Audiobook (`src/parsers/webArticleParser.ts`, `QuickWebTextImportPanel.tsx`)**: Paste any blog/newsletter/essay URL (fetched CORS-free via Rust native HTTP bridge on Desktop with automatic Readability-style main-content extraction) or paste raw text/Markdown to generate a chaptered audiobook in 1 click.
- **Custom TTS Pronunciation & Polyphone Dictionary (`src/tts/pronunciation.ts`, `PronunciationManagerPanel.tsx`)**: Configure global and per-book pronunciation rules (literal or regular expressions) in AI Voice Workshop. Rules transform spoken speech across live TTS playback, Audiobook Studio MP3/M4B synthesis, and AI Radio Drama while keeping displayed transcript text 100% original.
- **Four Studio-Grade Listening Ergonomics (`src/utils/audioPlaybackHelpers.ts`, `GlobalDropOverlay.tsx`)**:
  - **Sleep Timer Smooth Fade-Out**: Quadratic loudness taper over the final `10 / 15 / 30s` before pausing (and automatic volume restoration), eliminating jarring cutoffs.
  - **Smart Rewind After Pause**: Automatically rewinds `5 / 8 / 15s` when resuming after being paused ≥ 5 minutes so context picks up naturally.
  - **Per-Book Skip Intro / Outro**: Configure chapter intro/outro trim seconds in `EditBookModal` with short-chapter safety bounds.
  - **Global Drag-and-Drop**: Drop MP3/M4B/EPUB/PDF/TXT/DOCX/MOBI files onto any view to import immediately without switching tabs.

#### Global Reach, Content & Social Sharing
- **100% Bilingual Chinese + English Interface**: Completed English coverage across Bookshelf cards/badges, Preferences, Edit Book modal, Player controls & all 5 side panes, Notes, Discover, Voice Workshop, Studio, Radio Drama, AI Companion, Stats, About, and Onboarding, plus locale-aware duration and relative timestamps.
- **Built-In Curated Chinese Public-Domain Classics (`src/sources/zhPublicDomainProvider.ts`)**: Added 6 curated Chinese classical works (`道德经`, `论语精选`, `孙子兵法`, `唐诗宋词精选`, `世说新语精选`, `聊斋志异精选`) alongside LibriVox in the Discover view, auto-selecting by UI language.
- **Shareable Quote Card PNG Generator (`src/utils/quoteCardGenerator.ts`, `QuoteCardModal.tsx`)**: Export crisp `1080×1350` vertical editorial quote cards (Paper / Forest / Midnight themes with authentic integrated Book+Wave mark) straight from synced transcript lines or saved notes.
- **Global Command Palette (`Ctrl/Cmd + K`, `CommandPaletteModal.tsx`)**: Instant keyboard launcher to search your entire library, switch themes, jump to any view, or run playback commands.

#### Architecture, CI & Packaging Ecosystem
- **Modular Player Refactoring**: Extracted `PlayerWorkspace.tsx` right-hand workspace into 5 clean sub-components under `src/components/player/` (`PlayerTranscriptPane`, `PlayerChaptersPane`, `PlayerSearchPane`, `PlayerQueuePane`, `PlayerNotesPane`), cutting `PlayerWorkspace.tsx` by ~470 lines.
- **Zero-Warning Node 24 CI & Lazy PDF Chunk**: Upgraded `actions/upload-pages-artifact@v5`, `actions/deploy-pages@v5`, `actions/attest-build-provenance@v4`, `actions/upload-artifact@v7`, `softprops/action-gh-release@v3`, and `gradle/actions/setup-gradle@v6`, and isolated `pdfjs-dist` into its own `pdf-engine` Vite chunk.
- **Homebrew Cask & WinGet Manifests (`packaging/`)**: Added ready-to-use `packaging/homebrew/echoshelf.rb`, `packaging/winget/EchoShelf.yaml`, and maintainer guide `packaging/README.md`.

---

## [2.3.1] - 2026-12-26

### Confirmed Integrated Book + Soundwave Logo (Scheme B) & Full-Scale Desktop Icon Upgrade

- **Integrated Open-Book & Acoustic Waveform Brand Mark**: Formally finalized the unified **Scheme B** vector mark (`#E88649 → #B44426` rounded squircle with `#FFF7E8` continuous open-book outline, central spine, and acoustic waveform piercing across both pages), retiring all legacy floating-wave drafts.
- **Solved Small Windows Desktop Icon Footprint**: Expanded background canvas fill from `90.6%` to **`95.3%`** (`rx = 22.1%`) and inner subject width from `~62%` to **`80.5%`** with optical vertical centering so the EchoShelf icon matches standard desktop apps in visual weight with zero white outer corners.
- **3-Tier Optical Icon Grading & 8-Layer Windows ICO**: Crafted dedicated optical stroke grades (`logo-16px.svg` for `16/24px`, `logo-32px.svg` for `32/48px`, `logo.svg` for `64–1024px`), rebuilt genuine 8-layer Microsoft-spec `icon.ico` (`16/24/32/48/64` 32-bit BGRA DIB + `96/128/256` PNG), explicitly pinned NSIS `installerIcon`, rebuilt native macOS `.icns`, Linux PNG/SVG, PWA maskable/touch icons, and Android adaptive mipmaps.
- **Global In-App & GitHub Brand Replacement**: Upgraded `BrandLogo.tsx`, launch splash, sidebar, About modal, refreshed live 2× Retina app screenshots, desktop icon before/after comparison visual, README banner, and 1280×640 Social Preview while keeping `io.github.ahzhangjing.echoshelf` and all local user data 100% untouched.

---

## [2.3.0] - 2026-12-26

### Complete Brand Visual Identity & Logo Redesign (`EchoShelf · 回声`)

#### Original Vector Brand Logo & Multi-Platform Icon Suite
- **New Geometric Book + Acoustic Wave Brand Mark (Concept A)**: Replaced the legacy headphone/book icon with an original, scalable geometric vector symbol combining an open book with a 5-bar rising soundwave aligned to a negative-space center spine (evaluated across three original concepts in `assets/brand/concepts/concept-{a,b,c}.svg`).
- **Complete Vector Brand Assets (`assets/brand/`)**: Added `logo.svg`, `logo-flat.svg`, pixel-tuned `logo-16px.svg` (3-bar crisp tiny variant for 16/24px), `logo-light.svg`, `logo-dark.svg`, `logo-mono.svg`, `wordmark.svg`, `brand-horizontal.svg`, and `brand-vertical.svg`.
- **True Multi-Resolution Transparent Icons (`assets/icons/`, `src-tauri/icons/`, `public/icons/`, `android/app/src/main/res/`)**:
  - Generated all 10 transparent RGBA PNG sizes (`16×16` to `1024×1024`) with verified `RGBA=(0,0,0,0)` outer corners (eliminating white-box edges on Windows desktop shortcuts).
  - Built genuine 7-layer Microsoft-spec Windows `icon.ico` (32-bit BGRA DIB + 1-bit transparency AND-mask for `16–64px` plus HiDPI PNG for `128/256px`).
  - Built native macOS `icon.icns` via Apple `iconutil` and refreshed all Windows Store tiles, Linux PNG/SVG icons, PWA maskable/Apple Touch icons, and Android adaptive mipmaps (`mdpi`–`xxxhdpi`).

#### Unified Design Token System, Themes & Global Brand Replacement
- **Exact 10-Color Design Token System (`assets/themes/tokens.json` & `src/index.css`)**: Standardized Brand Warm Orange (`#C45D35`), Deep Terracotta (`#A34128`), Warm Apricot (`#E89459`), Paper White (`#F7F3EB`), Pure Warm White (`#FFFCF7`), Ink Black (`#252321`), Warm Gray (`#827D75`), Forest Green (`#345448` Eye-Care theme), Midnight Black (`#17191D`), and Midnight Card (`#23262B`).
- **WebKit / macOS Tauri Theme Transition Fix**: Added pre-paint synchronous theme loader in `index.html` and `.theme-switching` reflow guard in `EchoShelfContext.tsx`, eliminating WebKit/WKWebView CSS-variable repaint desync when switching between Paper, Forest Eye-Care, and Midnight Night themes.
- **Unified Brand Naming & New About Modal**: Standardized brand display across all 20 touchpoints (`EchoShelf`, `EchoShelf · 回声`, `回声 · AI有声阅读`, `让每一本书，都被听见。 / Every book deserves a voice.`), introduced inline crisp `<BrandLogo />` and dedicated `AboutModal` (`EchoShelf 回声`), while strictly preserving `io.github.ahzhangjing.echoshelf`, IndexedDB, `localStorage`, and updater keys for zero-data-loss upgrades.
- **Offline-First Typography & UI Polish**: Adopted `Inter` + `Source Han Sans / Serif` native system font stacks with `tabular-nums` numeric alignment, tighter Continue Listening strip, crisp sidebar footer layout, and refined card hover elevation.

#### Brand Guidelines & GitHub Showcase Refresh
- Added comprehensive [BRAND_GUIDELINES.md](./BRAND_GUIDELINES.md) (mirrored in `docs/branding/BRAND_GUIDELINES.md`) documenting brand voice, logo clearance/minimum sizes, color WCAG matrix, typography, honest brand name conflict audit, and safe Windows icon cache refresh steps.
- Generated full GitHub visual marketing suite in `assets/marketing/`: `readme-banner.png`, `logo-concepts-comparison.png`, `logo-showcase.png`, `features-overview.png`, refreshed 2× Retina UI screenshots across all 3 themes, and updated `1280×640` Social Preview (`social-preview-1280x640.png`).

---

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
