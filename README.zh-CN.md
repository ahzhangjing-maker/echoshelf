<p align="center">
  <img src="./assets/marketing/readme-banner.png" alt="EchoShelf · 回声 — 开源全平台 AI 听书与音乐工作台" width="100%" />
</p>

# EchoShelf · 回声

Every book and song deserves a voice.

书与音乐，都被听见。

开源全平台 AI 听书与音乐工作台。

> **[English](./README.md)** · **[简体中文](./README.zh-CN.md)** · **[品牌规范](./BRAND_GUIDELINES.md)** · **[架构设计](./docs/ARCHITECTURE.md)** · **[更新日志](./CHANGELOG.md)**

[![Live Demo](https://img.shields.io/badge/Live_Demo-在线体验-4F46E5?style=for-the-badge)](https://ahzhangjing-maker.github.io/echoshelf/)
[![Releases](https://img.shields.io/badge/Download-全平台安装包-345448?style=for-the-badge)](https://github.com/ahzhangjing-maker/echoshelf/releases/latest)
[![CI](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/ci.yml/badge.svg)](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/ci.yml)
[![Release Build](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/release.yml/badge.svg)](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-4F46E5.svg)](./LICENSE)

- **官方产品首页（中英双语）**：https://ahzhangjing-maker.github.io/echoshelf/home/
- **在线体验（免安装 PWA）**：https://ahzhangjing-maker.github.io/echoshelf/
- **全平台安装包（Win / macOS / Linux / Android / iOS IPA / 离线网页包）**：https://github.com/ahzhangjing-maker/echoshelf/releases/latest
- **Docker 一键自托管（amd64 / arm64）**：`docker run -d -p 8080:80 --name echoshelf ghcr.io/ahzhangjing-maker/echoshelf:latest`
- **macOS Homebrew 一键安装**：`brew install --cask ahzhangjing-maker/tap/echoshelf`
- **iOS AltStore / SideStore 一键订阅源**：`https://ahzhangjing-maker.github.io/echoshelf/altstore-source.json`

---

## 动态演示（18 秒核心体验）

<p align="center">
  <img src="./assets/marketing/demo.gif" alt="EchoShelf · 回声 动态演示：五大板块书架、沉浸式阅读器、AI 音色工坊与纸墨/护眼/夜读主题切换" width="100%" />
</p>

---

## 核心能力一览

<p align="center">
  <img src="./assets/marketing/features-overview.png" alt="EchoShelf · 回声 核心功能全景" width="100%" />
</p>

---

## 界面实拍（品牌视觉与旗舰工作台）

| 纸墨浅色 · 温暖宣纸与声波蓝主题 | 深夜黑夜读 · 低眩光沉浸书架 |
| :---: | :---: |
| ![EchoShelf 纸墨浅色书架](./assets/marketing/screenshot-light.png) | ![EchoShelf 深夜黑夜读主题](./assets/marketing/screenshot-dark.png) |

| 护眼森林绿 · 长时间舒缓阅读主题 | 独立沉浸播放器 · 双模文稿同步与黑胶封面台 |
| :---: | :---: |
| ![EchoShelf 护眼森林绿主题](./assets/marketing/screenshot-eyecare.png) | ![EchoShelf 独立沉浸播放器](./assets/marketing/screenshot-player.png) |

| AI 音色工坊 · 统一 TTS 适配与自然人声优选 | 品牌标识与 10 色设计体系 |
| :---: | :---: |
| ![EchoShelf AI 音色工坊](./assets/marketing/screenshot-ai-voice.png) | ![EchoShelf 品牌标识矩阵](./assets/marketing/logo-showcase.png) |

> 完整 **I2 墨线书页 + 五柱音符声波** 自适应明暗品牌标识规范、色彩对比度矩阵与 Windows 图标缓存刷新指南请查看 [BRAND_GUIDELINES.md](./BRAND_GUIDELINES.md)。

---

## 设计原则

- **本地优先 & 默认隐私保护**：不强制登录、零遥测，默认绝不上传你的本地书籍、音频、书签或笔记；API 密钥与 WebDAV 密码仅留存本机，导出备份时自动脱敏清除。
- **免费开源方案优先**：基础听书、多格式解析、离线智能伴读、广播剧角色识别与 Web Audio 环境音效**全部免费离线可用**；本地开源神经语音（Kokoro-FastAPI / Piper）与本地大模型（Ollama / LM Studio）为一等公民，付费在线 API 仅作为可选扩展。
- **升级零数据丢失**：内置 `v1 → v2` 自动迁移与迁移前快照一键回滚机制，应用唯一标识与本地存储结构稳定兼容。

---

## 功能详解

### 1. 桌面原生体验 & 全端同步
- **右下角系统托盘 & 关窗后台续播**：桌面端常驻系统托盘（左键唤醒、右键播停/切章/打开悬浮窗/完全退出），点击关闭按钮默认最小化到托盘继续听书。
- **置顶迷你悬浮字幕窗**：桌面端无边框置顶小窗实时显示当前朗读句与快捷播控；网页端提供可拖拽悬浮字幕条。
- **单实例防多开 + 窗口状态记忆 + 系统级全局热键**：支持多媒体键与 `Ctrl+Alt+Space` 跨窗口控制播停。
- **桌面零拷贝本地文件夹直读 & 无 CORS 桥接**：GB 级硬盘有声书目录秒入库不占双份空间；内置 Rust 原生网络代理，直连坚果云 WebDAV、RSS、NAS 与本地 Ollama 零跨域报错。
- **Android 蓝牙耳机 & 车载线控**：基于 `MediaSessionCompat` + `MediaStyle` 前台服务，支持锁屏保活与线控切章。

### 2. 书架管理、全局命令面板与独立沉浸播放器
- **四套主题 + 自定义强调色 + 真中英双语**：纸墨浅色（`#F7F3EB` / `#4F46E5`）、护眼森林绿（`#345448`）、夜读深夜黑（`#17191D` / `#23262B`）与跟随系统，全站支持一键中英切换，海外用户零割裂感。
- **书架、全局命令面板与任意页拖放**：按下 **`Ctrl/Cmd + K`** 呼出全局命令面板秒搜全库书籍与快捷操作；在任意页面直接把音频/电子书拖入窗口即可自动入库；支持紧凑继续收听条、书单分组、多维排序、多选批量管理与 Open Library 封面自动检索。
- **沉浸阅读、双语对照与声学打磨**：支持原声/TTS 双模无缝切换、**阅读器 AI 段落双语对照翻译**（复用本地 Ollama / 兼容大模型并本地缓存）、**睡眠定时平滑淡出 + 睡前摇一摇续时（+10 分钟）**、**久停智能回退**、**按书跳过片头/片尾**、Web Audio 实时 **人声增强 / 智能去静音（含累计省时统计）**、双模 **A-B 区间复读**，以及 **Obsidian（YAML + Callout）/ Anki 制卡 TSV / 1080×1350 金句海报** 一键导出。

### 3. 多格式本地书库、网页文章速听与公版双库（透明支持范围）

| 格式 / 书源 | 支持级别 | 实际解析能力与边界 |
| :--- | :--- | :--- |
| **MP3 / M4B / M4A / WAV / OGG / FLAC** | 完整支持 | 多选自然排序合并专辑、**单文件 M4B 原生内嵌章节与封面拆解**；桌面端支持零拷贝硬盘直读 |
| **网页文章 URL / 文本 / Markdown** | 完整支持 | 粘贴博客/长文链接（桌面端 Rust 原生无 CORS 抓取并提取正文）或剪贴板文本一键入库开听 |
| **TXT** | 完整支持 | 自动检测 UTF-8 / GB18030 防乱码、中英文章节正则切分 |
| **EPUB 2 / 3** | 完整支持 | 懒加载 `JSZip` 离线解包、`nav.xhtml`/`toc.ncx` 目录与封面压缩（不含 DRM） |
| **DOCX** | 完整支持 | 离线解析 `word/document.xml` 段落与 `Heading` 标题自动分章 |
| **PDF** | 基础支持（文字层） | 懒加载本地 `pdf.js` Worker 提取文字与大纲；纯扫描图片版需先 OCR |
| **MOBI** | 基础支持（无 DRM） | 支持无压缩及 PalmDOC LZ77 解压与 EXTH 元数据；DRM 或 HUFF/CDIC 建议转 EPUB |
| **中文公版经典 / LibriVox / ABS / OPDS / RSS / OPML** | 完整支持 | 内置中文合法公版经典与英文 LibriVox 双库，直连 Audiobookshelf、Calibre-Web/OPDS、RSS 播客，支持 **OPML 2.0 播客批量导入与导出** |
| **OpenSubsonic / Navidrome / M3U / Open JSON** | 完整支持 | 自建音乐服务器、M3U/M3U8 歌单与电台、自定义开放 JSON 音源及 `.lrc` 滚动歌词 |

### 4. AI 音色工坊、发音词典、有声书工坊、广播剧与伴读
- **AI 音色工坊、实时朗读净化 & 发音词典**：统一 `TTSEngineAdapter` 适配层（桌面内置免 Docker 神经真人声、系统自然人声优选、Android 原生 TTS、本地 Kokoro/Piper/Edge-TTS 代理与兼容 API），实时朗读自动跳过内联 URL、脚注标号与装饰分割线，支持 **全局 + 按书独立多音字/专有名词发音词典（支持正则）**。
- **有声书制作工坊 & 离线缓存管理**：文本清洗管线、**合成前字数/成片时长/费用预估**、按句分片批量语音合成（暂停/恢复/失败重试/按书缓存占用查看与安全清理），支持导出带 **ID3v2.3** 封面标签的合并 MP3 与含 `chapters.ffmetadata` 的 M4B 章节制作包。
- **AI 广播剧「一键导演配音」**：中英文小说旁白与对话角色识别、**一键导演智能分配专属音色与语速**、每角色独立试听与纯 Web Audio 离线程序化背景音效，支持整章导出 MP3 或混音 WAV。
- **AI 智能伴读**：默认 100% 离线即可生成单章总结、全文概览、SVG 人物共现关系图谱、原文引用问答（支持**点击引用直跳阅读器精确段落**）与笔记整理，可选直连本地 Ollama / LM Studio。

### 5. 音乐与开放音源（`v2.7.0` 新增）
- **纯空壳合规架构**：零内置商业/版权音乐源，严格支持用户自建 **OpenSubsonic / Navidrome** 音乐库、**M3U / M3U8** 歌单与网络电台，以及 **Custom Open JSON** 自定义开放音源（内置 SSRF 防护）。
- **独立音乐播放与滚动歌词**：内置专属音乐工作台，支持单曲/列表循环与随机播放、歌单切换及点击跳转的 `.lrc` 同步滚动歌词，与听书模块共享全站自适应主题与中英双语体验。

---

## 各平台安装与下载

| 平台 | 离线安装包（[GitHub Releases](https://github.com/ahzhangjing-maker/echoshelf/releases/latest)） | 免下载网页安装（PWA） |
| :--- | :--- | :--- |
| **Windows** | `.exe`（推荐）/ `.msi`（Tauri v2 原生） | Chrome / Edge 地址栏一键安装 |
| **macOS** | `universal.dmg`（Apple Silicon + Intel 通用）或 `brew install --cask ahzhangjing-maker/tap/echoshelf` | Chrome / Edge 或 Safari「添加到程序坞」 |
| **Linux** | `.AppImage` / `.deb` | Chrome / Edge 一键安装 |
| **Android** | `EchoShelf-v*-android.apk`（固定签名，支持应用内覆盖升级） | Chrome / Edge「安装应用」 |
| **iOS / iPadOS** | `EchoShelf-v*-ios-unsigned.ipa` 或订阅 [AltStore / SideStore 源](https://ahzhangjing-maker.github.io/echoshelf/altstore-source.json)（原生后台听书 & `AVSpeechSynthesizer`） | Safari「分享 → 添加到主屏幕」（免侧载推荐） |
| **离线网页包** | `EchoShelf-v*-offline-web.zip`（含 Win/Mac/Linux 一键本地启动脚本） | — |

全端内置**应用内检查更新**：桌面端支持验签下载一键重启更新；Android 原生端支持应用内进度条下载拉起升级；PWA 支持一键热刷新。开发者亦可使用仓库提供的 **[Homebrew Cask 与 WinGet 包管理器清单](./packaging/README.md)** 分发安装。

> **安装安全提示**：当前官方 Windows 安装包为 GitHub Actions 从公开源码构建的**未签名开源构建**（待社区规模达标后将申请开源代码签名），首次安装可能触发 SmartScreen「未知发布者」提示，请选择「更多信息 → 仍要运行」；macOS 如提示「已损坏」，可在终端执行 `xattr -cr /Applications/EchoShelf.app`。所有安装包均随 Release 提供 `SHA256SUMS.txt` 与 GitHub Build Provenance 构建溯源证明，核验方式见 [CODE_SIGNING_POLICY.md](./CODE_SIGNING_POLICY.md)。免安装的 [在线 PWA](https://ahzhangjing-maker.github.io/echoshelf/) 无系统拦截提示。

---

## Docker 自托管部署

支持 `linux/amd64` 与 `linux/arm64`（群晖 / 威联通 / Unraid / 树莓派），无需克隆仓库直接拉取预构建镜像：

```bash
docker run -d -p 8080:80 --name echoshelf --restart unless-stopped \
  ghcr.io/ahzhangjing-maker/echoshelf:latest
```

也支持 Docker Compose，或一条命令联动拉起 **EchoShelf + Kokoro-FastAPI 免费本地神经语音**：

```bash
# 仅部署 EchoShelf Web / PWA（默认 8080 端口，可用 ECHOSHELF_PORT=3000 覆盖）
docker compose up -d

# EchoShelf + Kokoro-FastAPI 本地 AI 神经语音全家桶（端口 8080 + 8880）
docker compose -f docker-compose.ai.yml up -d
```

---

## 快速开发与构建

```bash
git clone https://github.com/ahzhangjing-maker/echoshelf.git
cd echoshelf
npm install

npm run dev        # 启动本地开发服务器
npm run typecheck  # 严格 TypeScript 类型检查
npm test           # 运行 Vitest 单元测试与品牌资产完整性校验
npm run build      # 构建生产版 Web / PWA
```

### 可选：本地启动免费开源 AI 引擎（Docker）

```bash
# 本地免费神经语音（Kokoro-FastAPI -> http://localhost:8880/v1）
docker run -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-cpu:latest

# 本地免费伴读大模型（Ollama -> http://localhost:11434/v1）
OLLAMA_ORIGINS="*" ollama serve
ollama pull qwen2.5:7b
```

---

## 默认键盘快捷键（可在应用内自由自定义）

| 默认按键 | 功能 |
| :--- | :--- |
| `Ctrl/Cmd + K` | 打开全局命令面板（秒搜书籍、主题与快捷操作） |
| `Space` | 播放 / 暂停 |
| `←` / `→` | 快退 / 快进（默认 15s / 30s；TTS 模式切换上/下一句） |
| `[` / `]` | 降低 / 提高播放倍速或朗读语速 |
| `B` | 快捷添加书签与听书笔记 |
| `F` | 进入 / 退出独立沉浸式播放页面 |
| `Esc` | 关闭当前弹窗 |

---

## 文档与合规

- 品牌视觉规范：[BRAND_GUIDELINES.md](./BRAND_GUIDELINES.md) · [docs/branding/BRAND_GUIDELINES.md](./docs/branding/BRAND_GUIDELINES.md)
- 系统架构与扩展指南：[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) · [docs/SOURCE_PROVIDER_GUIDE.md](./docs/SOURCE_PROVIDER_GUIDE.md)
- 更新日志：[CHANGELOG.md](./CHANGELOG.md) · 参与贡献：[CONTRIBUTING.md](./CONTRIBUTING.md)
- 隐私与安全：[PRIVACY.md](./PRIVACY.md) · [SECURITY.md](./SECURITY.md) · [CODE_SIGNING_POLICY.md](./CODE_SIGNING_POLICY.md) · [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)

## 开源协议

基于 [MIT License](./LICENSE) 开源。欢迎提交 Issue、Feature Request 与 Pull Request！
