# EchoShelf · 回声 — 项目上下文摘要（AI 协作用）

- 生成：2027-01-01 ｜ 数据源：README.md / package.json / docs/ARCHITECTURE.md / CHANGELOG.md 头部 / git log（非全项目扫描）
- 用途：后续 AI 会话处理本项目时**先读本文件**，按需局部读目标文件，不扫描全项目
- 维护：项目变化时增量更新对应节；本文件不记录密钥与敏感信息

## 1. 项目定位

开源（MIT）**AI 有声书 & 音乐工作台「回声」**，local-first、零遥测。五支柱：书架 / 双语阅读 / 听书 / 播客 / 音乐，外加 AI 音色工坊、有声书制作（TTS 批量合成 + MP3/M4B 导出）、AI 广播剧导演、离线 AI 伴读。多端同源：Web/PWA（GitHub Pages）、Tauri 桌面（Win/mac/Linux）、Capacitor Android & iOS、Docker 自托管（amd64/arm64）、Homebrew/AltStore/WinGet 分发。GitHub：`ahzhangjing-maker/echoshelf`。

## 2. 技术栈

React 19.1 + TypeScript 7.1 + Vite 8.4 + Tailwind CSS 4.1 + Biome 2.6；Tauri v2.13（Rust 桌面壳）+ Capacitor 9.2（移动壳）；Vitest 5（含 coverage）+ Playwright e2e；Node ≥24；pdf.js / jszip 动态 import；vite-plugin-pwa（原生端跳过 SW 注册防双缓存）。

## 3. 核心模块（src/）

- **views**：Shelf / ImmersivePlayer / ImportSources / VoiceWorkshop / Studio / Drama / Companion / Stats 等 10 视图，路由级 React.lazy
- **context/EchoShelfContext**：状态调度核心（播放队列、音色预设、Toast 栈）
- **tts/**：TTSEngineAdapter 三后端（web-speech / android-native / openai-compat）+ manager（fallback 切换、指数退避、AbortSignal）
- **parsers / reader / music / podcasts / drama / ai（offlineAnalyzer+llmClient）/ studio（textCleaner+id3+audiobookBuilder）/ sync（WebDAV 字段级合并）/ storage（migrations）**

## 4. 数据与持久化

localStorage（书目/进度/设置，`echoshelf_schema_version=2`）+ IndexedDB（`echoshelf_media_v1` 音频缓存）。v1→v2 迁移带全量快照与一键回滚；备份导出前自动剥离 apiKey/webdav 密码。

## 5. 已完成功能（截至 v3.4.2，2027-01-01 发布）

五支柱工作台全量、双语 AI 翻译阅读、TTS 智能清洗与发音词典、广播剧自动选角、离线伴读（原文引用+SVG 人物图谱）、Obsidian/Anki 导出、WebDAV 多端无损同步、10 段 EQ、52 周热力图、公版书库（LibriVox/中文经典）、Docker/Homebrew/AltStore 分发链、多语言 UI。

## 6. 正在进行

main 分支 v3.4.2 之后已堆 7 个提交，全部为 **perf（lazy split / dynamic imports）+ a11y（focus trap）+ 单元测试扩充**。→ 当前主线 = 性能优化与可访问性。

- **2027-01-01 未提交变更**：`src/App.tsx` 微优化——侧边栏 `readingBookCount` 由支柱循环内重复计算（每渲染 5× books.filter）提升为 `useMemo`（复用 podcastCount 现有模式，语义不变）；typecheck 通过 + 相关单测 18/18 通过（fivePillarsUi/renderIsolation/uxRegression），**未提交，待复核**。
- `docs/PROJECT-CONTEXT.md` 本身为未跟踪新文件，建议随下次提交一并入库。

## 7. 已知问题 / 风险

- Windows 安装包未签名（SmartScreen 警告）、macOS 需 `xattr -cr`、iOS ipa 未签名（AltStore 侧载）；README 提到社区签名计划未落地
- 近期修复密集区：iOS 移动端（安全区双倍、Open-In 竞态、artwork 覆盖）与 360–430px 防溢出
- 存在一个已过时的旧工作副本（不随本仓库分发，提交 fc22d37 处已落后）——处理前需项目所有者确认，勿擅动

## 8. 关键技术决策

三端同源一套 Vite 前端；TTS 适配层解耦 + fallback 调度；大依赖动态 import；Schema v2 迁移+快照回滚；备份脱敏；默认零外发、仅用户主动操作出网、SSRF 内网拦截。

## 9. 下一步（推断，待用户确认）

延续 perf/a11y 主线（git log 趋势）；签名方案跟进。路线以用户指示为准。

## 10. 工程治理与测试分级（2027-01-01 起）

**变更纪律**：改前查 git status；区分用户既有修改与 AI 新增修改；不覆盖未提交工作；最小文件范围；记录原因/影响/验证；不擅自 commit/push；发现非预期改动立即停止并报告。

**Git 状态基线（2027-01-01 审查）**：main @36a3f54，**ahead 17 / behind 3（origin/main）**——本地 17 个提交未推送、远端 3 个提交未合入，下次推送前需先整合（pull --rebase 或 merge，由用户决策）；工作区变更均为 AI 会话产生（M src/App.tsx 微优化 +14/-8、?? docs/PROJECT-CONTEXT.md），已逐行核对无意外改动。

**测试分级（按改动范围选测试，不跑全量也不跳验证）**：
- L1 文案/样式/轻逻辑 → typecheck 或相关单测文件
- L2 单模块 → typecheck + 相关单测（实测：3 文件 18 用例 ≈1.2s）
- L3 跨模块 → typecheck + 全量 npm test + 相关 e2e 子集
- L4 核心/数据迁移/原生/发布 → 全量 + npm run build + npm run preflight:release + 预先风险与回滚方案
- 注：本项目单测极轻（全量约数秒），分级主要省的是 e2e 与 build（重项）。

**环境注记（Node）**：项目要求 Node.js ≥24，.nvmrc=24。2027-01-01 的本地验证实际在 Node 22.23.4 下通过，但该环境低于项目声明支持线，不构成 Node 22 兼容性承诺。后续构建与测试应在 Node 24+ 环境运行。

## 更新协议

1. 项目任务开工：读本文件 → 局部读目标文件 → 执行 → 增量更新本文件对应节。
2. 版本发布、架构变更、重大决策发生时同步更新，标注日期。
3. 不同项目的摘要放在各自项目内，跨项目不混写。
