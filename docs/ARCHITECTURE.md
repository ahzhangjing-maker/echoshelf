# EchoShelf 架构说明（Architecture Guide）

本文档介绍 **EchoShelf（AI 有声阅读工作台）** 的核心分层架构、数据持久化与迁移回滚设计、统一语音适配层以及扩展机制；具体版本以 `package.json` 与 [CHANGELOG.md](../CHANGELOG.md) 为准。

---

## 1. 系统总体架构

```mermaid
flowchart TB
  subgraph UI["UI 视图层（React 19 + Tailwind CSS v4 + Route-Level Lazy Loading）"]
    Shelf["BookshelfView\n紧凑续听 + 流体网格"]
    Player["ImmersivePlayerView\n独立沉浸播放 + 队列"]
    Import["ImportSourcesView\n多格式导入 / RSS / JSON"]
    Voices["VoiceWorkshopView\nAI 音色工坊"]
    Studio["StudioView\n有声书制作工坊"]
    Drama["DramaView\nAI 广播剧演播台"]
    Companion["CompanionView\nAI 智能伴读"]
    Stats["StatsView\n统计 / 迁移回滚 / WebDAV"]
  end

  subgraph Core["状态与调度核心（EchoShelfContext）"]
    PlayerCtrl["Audio + Multi-Backend TTS\n预加载 / 离线缓存 / 指数退避重连"]
    Queue["PlayQueue 播放队列"]
    Presets["VoicePresets & 按书绑定"]
    Toast["Multi-Level ToastStack"]
  end

  subgraph Engines["领域引擎层"]
    Parsers["ebookParsers / localImport\nTXT · EPUB · PDF · DOCX · MOBI"]
    TTSLayer["TTSEngineAdapter\nWeb Speech · Android Native · OpenAI-Compat"]
    Packer["textCleaner · id3Writer · audiobookBuilder\nID3v2.3 MP3 · M4B ffmetadata"]
    DramaEng["scriptParser · AmbientSoundscapeEngine\n对话识别 + Web Audio 音效"]
    AIEng["offlineAnalyzer · llmClient\n离线原文抽取 + 本地 Ollama/兼容 API"]
    SyncEng["webdavSync\n可选脱敏同步"]
  end

  subgraph Storage["本地优先持久化层（Schema v2）"]
    Migrations["migrations.ts\nv1 -> v2 自动迁移 + 快照回滚"]
    LS["localStorage\n书目 / 进度 / 队列 / 笔记 / 预设 / 设置"]
    IDB["IndexedDB (echoshelf_media_v1)\n音频 Blob / 离线缓存 / 章节大文本"]
  end

  UI --> Core
  Core --> Engines
  Core <--> Storage
  Migrations --> LS
```

---

## 2. 数据结构版本迁移与回滚设计（`src/storage/migrations.ts`）

1. **版本标记**：`localStorage` 中通过 `echoshelf_schema_version` 记录当前库版本（当前为 `2`）。
2. **迁移前全量快照**：从 v1 升级至 v2 时，系统首先将原有 `echoshelf_books_v1`、`echoshelf_notes_v1`、`echoshelf_daily_stats_v1`、`echoshelf_history_v1`、`echoshelf_settings_v1` 原始字符串完整备份至 `echoshelf_migration_snapshot_v1`。
3. **幂等升级**：
   - `migrateBooksV1ToV2` 为每本旧书自动推断并补齐 `copyrightStatus`（`public-domain` / `personal-local` / `custom-source`）及数组字段防御。
   - `migrateSettingsV1ToV2` 深度合并新增的 `shortcuts`、`ttsConfig`、`aiConfig`、`webdavConfig` 与 `accentPreset`，完全保留用户原有主题、倍速、音色和音量设置。
4. **安全回滚**：若用户需要回退，可在「统计与同步 → 本地存储健康度与数据结构迁移」点击「回滚至 v1 迁移前快照」，调用 `rollbackStorageToV1()` 原子恢复所有原始键与版本号。
5. **备份脱敏**：`createLibraryBackup()` 在导出 JSON 或执行 WebDAV 上传前，自动清空 `ttsConfig.compatApiKey`、`aiConfig.apiKey` 与 `webdavConfig.password`，防止凭据意外泄露。

---

## 3. 统一 TTS 引擎适配层（`src/tts/`）

所有语音能力均通过 `TTSEngineAdapter` 接口解耦：

- `browser-web-speech`：零配置系统语音，支持实时逐句高亮；明确声明 `supportsAudioExport: false`。
- `android-native`：通过 Capacitor `NativeTtsPlugin` 调用 Android 系统 `TextToSpeech`。
- `openai-compat`：标准 `POST /audio/speech` + `GET /audio/voices` / `/models` 适配，开箱兼容本地开源 **Kokoro-FastAPI**、**OpenedAI-Speech (Piper)**、**Edge-TTS 本地代理**以及可选云端接口；支持实时音频播放（带下一句预取）和有声书批量 MP3 合成。

调度器 `src/tts/manager.ts` 提供：
- `auditionWithFallback()`：主引擎失败时按 `maxRetries` 重试，仍失败则无缝切换至 `fallbackEngine`。
- `synthesizeAudioWithRetry()`：支持 `AbortSignal` 与指数退避重试，保障长篇有声书批量合成稳定完成。

---

## 4. 性能与跨平台策略

- **懒加载隔离大依赖**：`pdfjs-dist`（含本地 `pdf.worker.min.mjs`）和 `jszip` 均采用动态 `import()`，仅在用户导入 PDF / EPUB / DOCX 或导出 M4B 包时按需加载。
- **路由级代码分割**：除首页书架外，其余 9 个工作台视图均通过 `React.lazy` + `Suspense` + `ErrorBoundary` 按需加载，显著压缩首屏 JS 体积与冷启动内存占用。
- **三端同源**：一套 Vite 前端产出无缝适配 Web/PWA（GitHub Pages）、桌面端（Tauri v2）与移动端（Capacitor Android），原生环境自动跳过 PWA Service Worker 注册以避免双重缓存冲突。

---

## 5. 隐私与安全边界

- 默认 **零网络外发**：所有本地文件解析、音频缓存、文本清洗、ID3v2 打包、广播剧对话分析、Web Audio 音效合成及离线伴读分析均在用户本机执行。
- 仅在以下由用户主动触发的场景发起外部 HTTP 请求：
  1. 在「公版书库」检索 LibriVox / Internet Archive；
  2. 在书籍编辑中主动点击「自动获取封面」（查询 Open Library）；
  3. 用户主动配置并调用本地或兼容 TTS / LLM / WebDAV 端点；
  4. 启动静默或手动检查 GitHub Releases 新版本。
