# EchoShelf · 回声 — 社区冷启动与发版推广工具包

> 所有链接、镜像名与功能描述均基于当前仓库 `main`（标签 `v2.18.0` + 13 轮交互/无障碍打磨）。

## 0. 发布前 2 条本机一键命令

由于当前自动化环境无法直连 GitHub，请在**本机终端**先执行：

```bash
# 1) 推送 main 分支与本地标签（v2.18.0）
git push origin main --tags

# 2) 将仓库 About 的 Website 改为官方落地页 /home/
gh repo edit ahzhangjing-maker/echoshelf \
  --homepage "https://ahzhangjing-maker.github.io/echoshelf/home/"
```

发版节奏建议：
- 先推送当前 `v2.18.0` 标签让 GitHub Actions 完成全平台构建；
- 将 `v2.18.0` 之上的 13 轮 UI/键盘/无障碍打磨作为 `v2.18.1`（或攒到下一批功能一起发布），保持 **3–7 天一次有明确卖点的发版节奏**，把下载量与 Release 关注度集中起来。

---

## 1. 核心链接速查

- **官方落地页**: https://ahzhangjing-maker.github.io/echoshelf/home/
- **在线 Web / PWA 免安装体验**: https://ahzhangjing-maker.github.io/echoshelf/
- **GitHub 仓库**: https://github.com/ahzhangjing-maker/echoshelf
- **全平台安装包下载**: https://github.com/ahzhangjing-maker/echoshelf/releases/latest
- **Docker 镜像（amd64 & arm64）**: `ghcr.io/ahzhangjing-maker/echoshelf:latest`
- **macOS Homebrew**: `brew install --cask ahzhangjing-maker/tap/echoshelf`
- **iOS AltStore / SideStore 源**: `https://ahzhangjing-maker.github.io/echoshelf/altstore-source.json`
- **开源协议**: MIT

---

## 2. 中文社区文案

### 2.1 V2EX（分享创造）

**标题**：
`开源了一个本地优先的 AI 有声书 + 音乐工作台：EchoShelf · 回声（MIT / 6 平台 / Docker）`

**正文**：
```markdown
自己平时既听有声书、也看电子书、偶尔还听自建曲库，但一直没找到一个不强制登录、无遥测、还能免费离线朗读和同步高亮的跨端工具，于是写并开源了 **EchoShelf · 回声**。

**核心特点**
- **本地优先 · 零遥测**：无需登录，书稿/音频/笔记默认全留在本机；API Key 和 WebDAV 密码绝不随备份导出。
- **免费 & 开源引擎优先**：内置基础离线阅读、多格式解析、离线 AI 伴读（章节摘要、人物共现图谱、原文溯源问答）、环境白噪音。可选接入本地 **Kokoro-FastAPI / Piper / Ollama / LM Studio**，无需云端付费。
- **格式与源覆盖广**：支持 MP3 / M4B（原生内嵌章节与封面）/ M4A / WAV / OGG / FLAC / TXT / EPUB 2–3 / DOCX / PDF / MOBI，以及网页文章链接一键听；兼容 **Audiobookshelf**、**OPDS 1.2/2.0**、**RSS 2.0**、**OpenSubsonic / Navidrome** 和 **M3U / 自定义 JSON** 音乐源。
- **跨平台体验**：覆盖 Windows / macOS / Linux / Android APK / iOS IPA / 离线 Web ZIP，也提供 Docker（`linux/amd64` & `linux/arm64`）与一键 PWA 在线体验。
- **细节打磨**：系统托盘、桌面置顶迷你字幕条、`Ctrl/Cmd+K` 命令面板、全屏沉浸播放与同步逐句高亮、多音字发音词典、睡眠淡出、A-B 复读、1080×1350 金句分享卡片导出。

**链接**
- 落地页：https://ahzhangjing-maker.github.io/echoshelf/home/
- 在线体验（PWA 免安装）：https://ahzhangjing-maker.github.io/echoshelf/
- GitHub：https://github.com/ahzhangjing-maker/echoshelf
- Docker 一键部署：
  `docker run -d -p 8080:80 --name echoshelf ghcr.io/ahzhangjing-maker/echoshelf:latest`

MIT 协议开源，欢迎提 Issue 或建议～
```

---

### 2.2 阮一峰《科技爱好者周刊》自荐（GitHub Issue）

提交地址：`https://github.com/ruanyf/weekly/issues`

**标题**：
`[自荐] EchoShelf · 回声 — 本地优先的开源 AI 有声书与音乐工作台`

**正文**：
```markdown
- **项目名称**：EchoShelf · 回声
- **项目地址**：https://github.com/ahzhangjing-maker/echoshelf
- **在线体验**：https://ahzhangjing-maker.github.io/echoshelf/
- **官方落地页**：https://ahzhangjing-maker.github.io/echoshelf/home/
- **开源协议**：MIT

**简介**：
EchoShelf（回声）是一款本地优先、零遥测的开源有声书与音乐工作台。支持导入本地电子书（EPUB / TXT / PDF / DOCX / MOBI）和音频（MP3 / M4B），可对接 Audiobookshelf、OPDS、RSS 以及 OpenSubsonic / Navidrome 个人曲库。提供免费离线 AI 伴读（摘要、人物关系图谱、原文溯源问答）、多音字发音词典、同步逐句高亮、睡眠淡出、环境白噪音及可选本地 neural TTS（Kokoro / Piper / Ollama）。覆盖 Windows、macOS、Linux、Android、iOS 和 Docker（amd64/arm64）。
```

---

### 2.3 少数派 / 掘金 / 小红书（短文案版）

**标题参考**：
`把书、有声书和自建音乐塞进一个免费开源工具：EchoShelf · 回声`

**正文要点**：
```text
最近把自己的数字阅读和听歌工具整理开源了 —— EchoShelf · 回声（MIT）。

为什么做它？
- 不想为了听一本本地 EPUB 或 M4B 还要注册账号、上传文件。
- 想要一个同时管好电子书阅读、TTS 朗读高亮、有声书和 Navidrome 音乐的统一工作台。

亮点速览：
1. 本地优先 + 零遥测，敏感 Key 仅存本机
2. 多格式通吃：EPUB / TXT / PDF / DOCX / MOBI / MP3 / M4B
3. 免费离线伴读：章节要点、人物共现图谱、原文溯源问答
4. 声学与交互细节：同步逐句高亮、多音字词典、环境白噪音、A-B 复读、金句卡片导出
5. 全平台 + 自托管：Win / Mac / Linux / Android / iOS / PWA / Docker

免安装体验：https://ahzhangjing-maker.github.io/echoshelf/
开源仓库：https://github.com/ahzhangjing-maker/echoshelf
```

---

## 3. 英文社区文案（Reddit）

### 3.1 `r/selfhosted`

**Title**:
`EchoShelf — Local-first, zero-telemetry open-source AI audiobook, ebook & music workspace (Docker + 6 platforms, Audiobookshelf / OPDS / OpenSubsonic)`

**Body**:
```markdown
Hi r/selfhosted,

I built and open-sourced **EchoShelf** (MIT), a local-first audiobook, ebook, and self-hosted music workspace designed to work cleanly alongside existing self-hosted stacks without mandatory accounts or telemetry.

**What it connects to**
- **Audiobookshelf**, **OPDS 1.2/2.0**, **RSS 2.0**, plus built-in LibriVox & public-domain catalogs
- **OpenSubsonic / Navidrome**, **M3U / M3U8** playlists/radio, and custom open JSON music sources (with `.lrc` synced lyrics)
- Local `MP3`, `M4B` (embedded chapters & covers), `M4A`, `WAV`, `OGG`, `FLAC`, `TXT`, `EPUB 2/3`, `DOCX`, `PDF`, DRM-free `MOBI`, and Web Article URLs

**Local-first & free open-source AI**
- No login, zero telemetry, no automatic uploads. API keys and WebDAV passwords stay strictly on-device and are stripped from exported backups.
- Optional **all-in-one local AI Docker stack** bundling EchoShelf + **Kokoro-FastAPI** neural TTS (`docker compose -f docker-compose.ai.yml up -d`).
- 100% offline chapter summaries, interactive SVG character graphs, and verbatim-cited Q&A, plus optional **Ollama / LM Studio** support.

**Quick deploy**
```bash
docker run -d -p 8080:80 --name echoshelf --restart unless-stopped \
  ghcr.io/ahzhangjing-maker/echoshelf:latest
```

- **Landing page**: https://ahzhangjing-maker.github.io/echoshelf/home/
- **Live Web / PWA**: https://ahzhangjing-maker.github.io/echoshelf/
- **GitHub**: https://github.com/ahzhangjing-maker/echoshelf
- **Installers** (Windows / macOS / Linux / Android APK / iOS IPA / Offline Web ZIP): https://github.com/ahzhangjing-maker/echoshelf/releases/latest

Would love feedback from anyone running Audiobookshelf, Navidrome, or Kokoro!
```

### 3.2 `r/audiobooks` / `r/opensource`

**Title**:
`[Open Source] EchoShelf — Free local-first audiobook player, ebook TTS reader & studio companion (MIT, 6 platforms)`

**Body**:
```markdown
I just open-sourced **EchoShelf** (MIT license), a cross-platform audiobook player and ebook-to-audio workspace built for privacy and local control.

Key features:
- **Native M4B & multi-format ebook import**: M4B embedded chapters/covers, EPUB 2/3, TXT, DOCX, text-layer PDF, DRM-free MOBI, and web articles.
- **Studio playback controls**: Sleep timer with smooth fade-out, smart rewind after pauses, per-book skip intro/outro, A-B loop repeat, real-time Voice Boost & Trim Silence, and synced sentence highlighting.
- **Free neural TTS & pronunciation lexicon**: Works locally with Kokoro-FastAPI, Piper, or desktop built-in voices, plus a global/per-book polyphone & pronunciation dictionary that leaves original text untouched.
- **Zero telemetry & cross-platform**: Windows, macOS (Homebrew tap available), Linux, Android APK, iOS IPA (AltStore/SideStore source), Docker, and an instant browser PWA.

Note: Windows builds are currently unsigned open-source builds compiled by GitHub Actions (with `SHA256SUMS.txt` and build provenance attestations); the PWA runs in any browser with zero warnings.

- Landing page: https://ahzhangjing-maker.github.io/echoshelf/home/
- Live PWA: https://ahzhangjing-maker.github.io/echoshelf/
- Source: https://github.com/ahzhangjing-maker/echoshelf
```
