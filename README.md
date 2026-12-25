# EchoShelf（回声书架）

> **开源、本地优先、隐私友好的 AI 有声阅读工作台**  
> Open-source, local-first, privacy-first AI Audiobook & TTS Reading Workbench  
> **[简体中文](./README.md)** · **[English](./README.en.md)** · **[架构设计](./docs/ARCHITECTURE.md)** · **[更新日志](./CHANGELOG.md)**

[![Live Demo](https://img.shields.io/badge/Live_Demo-在线体验-C85A32?style=for-the-badge)](https://ahzhangjing-maker.github.io/echoshelf/)
[![Releases](https://img.shields.io/badge/Download-全平台安装包-2F7D57?style=for-the-badge)](https://github.com/ahzhangjing-maker/echoshelf/releases/latest)
[![CI](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/ci.yml/badge.svg)](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/ci.yml)
[![Release Build](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/release.yml/badge.svg)](https://github.com/ahzhangjing-maker/echoshelf/actions/workflows/release.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-C85A32.svg)](./LICENSE)

**在线体验（免安装 PWA）**：https://ahzhangjing-maker.github.io/echoshelf/  
**全平台离线安装包（Windows / macOS / Linux / Android / 离线网页包）**：https://github.com/ahzhangjing-maker/echoshelf/releases/latest

---

## 界面预览

| 纸墨书架与紧凑续听条 | 夜读黑胶独立沉浸播放台 |
| :---: | :---: |
| ![EchoShelf 纸墨书架](./docs/screenshots/bookshelf-paper.png) | ![EchoShelf 夜读沉浸播放台](./docs/screenshots/player-vinyl.png) |

![EchoShelf AI 智能伴读](./docs/screenshots/companion-summary.png)

---

## 核心定位与设计原则

- **本地优先 & 隐私默认**：不强制登录、零遥测，默认绝不上传你的本地书籍、音频、书签或笔记；API 密钥与 WebDAV 密码仅留存本机，导出分享备份时自动脱敏清除。
- **免费开源方案优先**：基础听书、多格式解析、离线伴读摘要、广播剧人物抽取与 Web Audio 环境音效**全部免费离线可用**；本地开源神经语音（Kokoro-FastAPI / Piper）与本地大模型（Ollama / LM Studio）为一等公民，付费在线 API 仅作为可选扩展。
- **数据结构平滑演进**：内置 `v1 → v2` 自动存储迁移与迁移前快照一键回滚机制，升级不丢历史进度与笔记。

---

## v2.0 功能全景

### 1. 书架、主题与独立沉浸播放器
- **四套主题 + 自定义强调色**：保留品牌「纸墨」「护眼」「夜读」三套经典主题与暖陶橙视觉，新增**跟随系统主题**、5 套内置强调色与任意自定义色值。
- **高效空间布局**：紧凑单行「继续收听」横条 + DPI 流体自适应书架网格 + 版权状态标记（`公版` / `CC 许可` / `个人本地` / `订阅源`）。
- **独立沉浸式播放页**：底部迷你播放条不再遮挡书架，点击即可进入独立沉浸播放工作台（黑胶封面台 + 同步文稿 + 目录检索 + **播放队列** + 本书笔记）。
- **播放可靠性升级**：支持快退/快进 `15s/30s` 可配、无变调倍速、睡眠定时、**下一章音频后台预加载**、**远程章节一键离线缓存到 IndexedDB**、远程音频异常指数退避自动重连，以及**全局可自定义快捷键**与无障碍键盘导航。
- **封面管理**：支持通过免费 **Open Library** 一键自动搜索封面、本地图片自动压缩上传与默认纸墨排版封面生成。

### 2. 多格式电子书与音频导入（透明支持范围）

| 格式 | 支持级别 | 实际解析能力与边界 |
| :--- | :--- | :--- |
| **MP3 / M4B / M4A / WAV / OGG / FLAC** | 完整支持 | 多选自然排序合并专辑、自动测时长并存入本地 IndexedDB |
| **TXT** | 完整支持 | 自动检测 UTF-8 / GB18030 防乱码、中英文章节正则切分 |
| **EPUB 2 / 3** | 完整支持 | 懒加载 `JSZip` 离线解包、`nav.xhtml`/`toc.ncx` 目录与封面压缩（不含 DRM） |
| **DOCX** | 完整支持 | 离线解析 `word/document.xml` 段落与 `Heading` 标题自动分章 |
| **PDF** | 基础支持（文字层） | 懒加载本地 `pdf.js` Worker 提取文字与大纲并去页码断行；纯扫描图片版需先 OCR |
| **MOBI** | 基础支持（无 DRM） | 支持无压缩及 PalmDOC LZ77 解压与 EXTH 标题/作者；DRM 或 HUFF/CDIC 建议转 EPUB |

同时支持 **LibriVox / Internet Archive 公版书库检索**、**标准 RSS 2.0 播客/有声书源**以及 **EchoShelf 开放 JSON 书单**。

### 3. AI 音色工坊（统一 TTS 引擎适配层）
- 统一 `TTSEngineAdapter` 适配层，支持：
  1. **系统 / 浏览器内置语音（Web Speech API）** — 零配置免费实时朗读；
  2. **Android 原生系统语音（TextToSpeech）** — 锁屏离线稳定朗读；
  3. **本地开源神经语音 / OpenAI 兼容接口** — 一键模板接入本地免费 **Kokoro-FastAPI**、**OpenedAI-Speech / Piper**、**Edge-TTS 本地代理**或可选兼容云端 API。
- 提供引擎实时健康检测（延迟/音色数/是否支持音频导出与情感指令）、音色分类检索、实时试听、语速/音调/音量/情感调节、**自定义音色预设**、**按书籍绑定专属音色**，以及**失败自动重试 + 备用引擎无缝降级**。

### 4. 有声书制作工坊
- **文本清洗管线**：去除页码行、智能合并 PDF 断行、过滤广告水印、规范标点与角标，实时统计清洗行数并一键写回本书。
- **批量语音合成**：按句安全分片调用兼容语音引擎，支持章节进度显示、**暂停 / 恢复**、**单章失败重试**与自动写入本地音频缓存。
- **带元数据导出**：
  - **合并 MP3 导出**：纯前端写入标准 **ID3v2.3** UTF-16 Unicode 标签（书名、作者、专辑、曲目编号）并内嵌书籍封面（`APIC`）。
  - **M4B 章节制作包（`.zip`）**：打包逐章 ID3v2 标注 MP3、封面图、标准 `chapters.ffmetadata` 章节时间轴与一键无损封装 `build-m4b.sh / .ps1` 脚本。

### 5. AI 广播剧演播台
- 自动识别中英文小说旁白与人物对话，追踪多轮交替发言归属，为每个角色生成独立色标、音色与音调配置。
- 支持手动新增角色、演播前逐句修正说话人、单句试听预览与导出剧本 JSON。
- 内置纯 **Web Audio API 离线程序化背景音效**（窗外细雨 / 炉火暖声 / 山谷夜风 / 静谧氛围，零版权风险、独立音量控制）。

### 6. AI 智能伴读
- **双模可用**：默认 100% 本地离线抽取分析（无需任何 API），可选接入本地 **Ollama / LM Studio** 或兼容大模型 API。
- **功能涵盖**：单章要点总结、全书脉络概览、**交互式 SVG 人物共现关系图谱**、核心观点提取、**基于书籍原文的溯源问答**与书签笔记 Markdown 整理。
- **严格区分出处**：所有分析明确标识「📖 原文引用（点击立即跳转原句播放）」与「✨ AI 生成内容」。

### 7. 本地备份恢复 & 可选 WebDAV 同步
- 一键导出/复制/导入 `Schema v2` JSON 备份（合并或覆盖恢复，向下兼容 v1 备份）。
- 提供默认关闭的**可选 WebDAV 同步**（适配坚果云 / Nextcloud / Alist），支持连接测试与手动推送/拉取。
- 统计页内置本地 IndexedDB 容量诊断与 **v1 迁移前快照一键回滚**。

---

## 各平台安装与下载方式

| 平台 | 离线安装包（[GitHub Releases](https://github.com/ahzhangjing-maker/echoshelf/releases/latest)） | 免下载网页安装（PWA） |
| :--- | :--- | :--- |
| **Windows** | `.exe`（推荐）/ `.msi`（Tauri v2 原生） | Chrome / Edge 地址栏一键安装 |
| **macOS** | `universal.dmg`（Apple Silicon + Intel 通用） | Chrome / Edge 或 Safari「添加到程序坞」 |
| **Linux** | `.AppImage` / `.deb` | Chrome / Edge 一键安装 |
| **Android** | `EchoShelf-v*-android.apk`（固定长期签名，支持应用内覆盖升级） | Chrome / Edge「安装应用」 |
| **iOS / iPadOS** | —（推荐使用 PWA） | Safari「分享 → 添加到主屏幕」 |
| **离线网页包** | `EchoShelf-v*-offline-web.zip`（含 Win/Mac/Linux 一键本地启动脚本） | — |

全端支持**软件内检查更新**：桌面端支持 Ed25519 验签下载并一键重启更新；Android 原生端支持应用内进度条下载 APK 拉起覆盖升级；PWA 支持一键热刷新。

---

## 快速开发与构建

### 环境要求
- Node.js >= 20（CI 与 Capacitor 9 推荐 Node 24+）
- npm >= 10

```bash
git clone https://github.com/ahzhangjing-maker/echoshelf.git
cd echoshelf
npm install

# 启动本地开发服务器
npm run dev

# 类型检查、单元测试与生产构建
npm run typecheck
npm test
npm run build
```

### 可选：一键本地启动免费开源 AI 引擎（Docker）

```bash
# 本地免费神经语音（Kokoro-FastAPI，对应音色工坊 http://localhost:8880/v1）
docker run -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-cpu:latest

# 本地免费伴读大模型（Ollama，对应 AI 伴读 http://localhost:11434/v1）
OLLAMA_ORIGINS="*" ollama serve
ollama pull qwen2.5:7b
```

---

## 默认键盘快捷键（可在应用内自由自定义）

| 默认按键 | 功能 |
| :--- | :--- |
| `Space` | 播放 / 暂停 |
| `←` / `→` | 快退 / 快进（默认 15s / 30s；TTS 模式切换上/下一句） |
| `[` / `]` | 降低 / 提高播放倍速或朗读语速 |
| `B` | 快捷添加书签与听书笔记 |
| `F` | 进入 / 退出独立沉浸式播放页面 |
| `Esc` | 关闭当前弹窗 |

---

## 文档与合规

- 系统架构与扩展指南：[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) · [docs/SOURCE_PROVIDER_GUIDE.md](./docs/SOURCE_PROVIDER_GUIDE.md)
- 更新日志：[CHANGELOG.md](./CHANGELOG.md)
- 参与贡献：[CONTRIBUTING.md](./CONTRIBUTING.md)
- 隐私与安全：[PRIVACY.md](./PRIVACY.md) · [SECURITY.md](./SECURITY.md) · [CODE_SIGNING_POLICY.md](./CODE_SIGNING_POLICY.md)
- Code Signing Policy: Free code signing provided by [SignPath.io](https://signpath.io/), certificate by [SignPath Foundation](https://signpath.org/).

## 开源协议

基于 [MIT License](./LICENSE) 开源。欢迎提交 Issue、Feature Request 与 Pull Request！
