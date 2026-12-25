# EchoShelf（回声书架）

> 开源、隐私优先的现代有声书与文本朗读（TTS）Web / PWA 听书客户端。  
> Open-source, privacy-first web & PWA audiobook and TTS listening client.

[![Live Demo](https://img.shields.io/badge/Live_Demo-在线体验-C85A32?style=for-the-badge)](https://ahzhangjing-maker.github.io/echoshelf/)
[![Releases](https://img.shields.io/badge/Download-全平台离线安装包-2F7D57?style=for-the-badge)](https://github.com/ahzhangjing-maker/echoshelf/releases/latest)
[![CI](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/ci.yml/badge.svg)](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/ci.yml)
[![Release Build](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/release.yml/badge.svg)](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/release.yml)
[![Deploy Pages](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/deploy-pages.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-C85A32.svg)](./LICENSE)

**在线体验（免安装，支持添加到主屏幕）**：https://ahzhangjing-maker.github.io/echoshelf/  
**全平台离线安装包下载（Windows / macOS / Linux / Android / 离线网页包）**：https://github.com/ahzhangjing-maker/echoshelf/releases/latest

---

## 各平台安装与下载方式

| 平台 | 离线安装包（[GitHub Releases](https://github.com/ahzhangjing-maker/echoshelf/releases/latest)） | 免下载网页安装（PWA） |
| :--- | :--- | :--- |
| **Windows** | `.exe`（推荐）/ `.msi`（Tauri v2 原生，约 6MB） | Chrome / Edge 地址栏一键安装 |
| **macOS** | `universal.dmg`（单包原生通吃 Apple Silicon 与 Intel） | Chrome / Edge 安装，或 Safari `文件 → 添加到程序坞` |
| **Linux** | `.AppImage` / `.deb` | Chrome / Edge 一键安装 |
| **Android** | `EchoShelf-v*-android.apk`（已签名对齐，直接安装） | Chrome / Edge「安装应用」 |
| **iOS / iPadOS** | —（因苹果签名机制，推荐使用 PWA） | Safari 打开在线站 →「分享」→「添加到主屏幕」 |
| **通用离线网页版** | `EchoShelf-v*-offline-web.zip`（内置 Win/Mac/Linux 一键本地启动脚本） | — |

> **关于首次安装的系统安全提示**：所有离线安装包均由 GitHub Actions 云端从本公开源码直接构建，Release 内附 `SHA256SUMS.txt` 校验和与官方构建溯源证明。因开源项目未购买商业签名证书，Windows（SmartScreen 点「更多信息 → 仍要运行」）、macOS（右键选「打开」或终端执行 `xattr -cr /Applications/EchoShelf.app`）、Android（允许未知来源）首次安装会弹出默认提醒。详见 [代码签名、安全校验与防误报指南](./docs/CODE_SIGNING.md)；如希望完全零弹窗，推荐直接使用上方的 **在线 PWA 安装**。

---

## 核心特性

- **双引擎专业听书播放器（Audio + TTS）**
  - **原声音频模式**：支持 `0.5x ~ 3.0x` 无变调倍速调节、快退 15s / 快进 30s、断点续播、章节连播、音量控制与系统 **Media Session API**（支持锁屏与蓝牙耳机控制）。
  - **Web Speech TTS 文本朗读模式**：自动匹配并置顶推荐同语种系统自然音色，内置 Chromium 长朗读防挂起保活机制，支持 `0.6x ~ 2.25x` 语速与音调调节、逐句同步高亮跟随、**点击文稿任意一句指哪读哪**。
  - **双模无缝切换**：对于同时拥有原声和文稿的书籍，支持在沉浸听书台一键切换「原声音频」与「TTS 朗读」。
  - **睡前定时关闭**：支持 15 / 30 / 45 / 60 分钟倒计时，以及「播完当前章节自动暂停」。
  - **长篇目录增强**：支持目录关键词检索、正序/倒序切换以及一键滚动定位到当前播放章。
- **多格式纯本地离线导入（隐私安全）**
  - **本地有声书音频**：支持 `.mp3`、`.m4b`、`.m4a`、`.wav`、`.ogg`、`.flac`、`.aac`、`.opus`，多选文件自动自然排序合并为多章节专辑，持久化至本地 `IndexedDB`。
  - **TXT 电子书**：自动识别 UTF-8 / GB18030 中文编码防乱码，正则智能切分「第X章 / 回 / Chapter」生成章节目录。
  - **EPUB 电子书**：按需懒加载 `JSZip`（不拖慢首屏加载），纯客户端完整解析 EPUB 3 (`nav.xhtml`) / EPUB 2 (`toc.ncx`) 标准目录、封面、元信息与全部正文。
- **合规公版书库 & 可扩展插件化书源**
  - **LibriVox / Internet Archive 开放书库**：开箱检索全球免费公版有声书（Public Domain / CC0），一键解析真实多章节音频流。
  - **标准 RSS 2.0 播客 / 有声书订阅**：支持远程 RSS URL 及粘贴 XML 原文导入。
  - **开放 JSON 书源 & 插件接口**：提供清晰的 `BookSourceProvider` TypeScript 接口，社区可轻松扩展 **Audiobookshelf / WebDAV / Alist / OPDS** 等自建后端适配器。
- **同步文稿、书签笔记、数据备份与收听统计**
  - 文稿区支持字号切换、自动滚动跟随、悬停单句一键摘录金句。
  - 随时按键盘 `B` 键打书签写批注，点击即可精准回跳原声时间戳或朗读原句，支持**一键导出 Markdown（`.md`）**同步至 Obsidian / Notion。
  - 支持**书籍信息与自定义封面编辑**（本地图片自动压缩存储）以及**书架/进度/笔记/统计一键 JSON 备份与合并/覆盖恢复**。
  - 内置连续收听天数（Streak）、近 7 天收听趋势图与最近收听足迹。
- **多端响应式、三套护眼主题与全端应用内更新**
  - 完整 **PWA** 支持（配备 `180×180` / `192×192` / `512×512` 透明圆角与满幅 PNG 图标），同时提供 Windows / macOS / Linux（Tauri v2）与 Android（Capacitor）离线安装包。
  - **全端软件内直接更新**：桌面端支持软件内自动下载、Ed25519 验签并一键重启更新；Android 原生端支持应用内进度条下载新版 APK 并自动唤起覆盖安装；PWA 支持一键热刷新升级。
  - 提供「纸墨暖白」「护眼羊皮纸」「夜读黑胶」三套自适应主题。

---

## 架构概览

```mermaid
flowchart LR
  subgraph Sources["书源与导入层"]
    Local["本地解析 (MP3/M4B/TXT/EPUB · JSZip 懒加载)"]
    LibriVox["LibriVox / Archive API"]
    RSS["RSS 2.0 XML 解析"]
    Plugin["BookSourceProvider 插件接口"]
  end

  subgraph Core["状态与存储核心"]
    IDB["IndexedDB (离线音频/大文本)"]
    LS["LocalStorage (书架/进度/笔记/统计 + JSON 备份)"]
    Ctx["EchoShelfContext"]
  end

  subgraph Engine["双模播放引擎"]
    Audio["HTMLAudioElement + MediaSession"]
    TTS["Web Speech API 逐句朗读"]
  end

  Sources --> Ctx
  Ctx <--> IDB
  Ctx <--> LS
  Ctx --> Audio
  Ctx --> TTS
```

---

## 快速开始

### 环境要求

- Node.js >= 20
- npm >= 10

### 本地运行

```bash
# 1. 克隆仓库
git clone https://github.com/ahzhangjing-maker/echoshelf.git
cd echoshelf

# 2. 安装依赖
npm install

# 3. 启动本地开发服务器
npm run dev
```

打开浏览器访问 `http://localhost:5173` 即可使用（首次启动已内置 3 本 100% 公版经典示范书，开箱即可试听体验）。

### 测试与构建

```bash
# TypeScript 类型检查
npm run typecheck

# 运行单元测试
npm test

# 构建 PWA 生产包
npm run build

# 本地预览生产构建
npm run preview
```

---

## 键盘快捷键

| 按键 | 功能 |
| :--- | :--- |
| `Space` | 播放 / 暂停 |
| `←` / `→` | 快退 15 秒 / 快进 30 秒（TTS 模式下切换上一句 / 下一句） |
| `[` / `]` | 降低 / 提高播放倍速或朗读语速 |
| `B` | 快捷添加当前时间戳 / 当前句书签与笔记 |
| `Esc` | 关闭笔记弹窗或收起全屏沉浸播放台 |

---

## 扩展自定义书源

EchoShelf 将播放器与内容源完全解耦。你可以参考 [书源插件开发指南](./docs/SOURCE_PROVIDER_GUIDE.md) 实现一个 `BookSourceProvider`，接入 Audiobookshelf、WebDAV、OPDS、Alist 或任意合法开放书库。

---

## 版权与合规声明

- 本项目为纯粹的**开源客户端播放器与阅读工具**，不提供、不内置、不托管任何受版权保护的第三方音频或电子书内容。
- 项目中预置的示范文本与默认发现源（LibriVox / Internet Archive）均属于 **Public Domain（公版领域 / CC0）**。
- 用户导入的本地文件仅保存在用户自己的浏览器本地存储（IndexedDB）中，请确保所导入内容符合当地法律法规与版权许可。

---

## Code Signing Policy / 代码签名策略

Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

详见 [CODE_SIGNING_POLICY.md](./CODE_SIGNING_POLICY.md)、[PRIVACY.md](./PRIVACY.md) 与 [SECURITY.md](./SECURITY.md)。

---

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源，欢迎提交 Issue 与 Pull Request！
