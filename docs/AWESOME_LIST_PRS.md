# Awesome 精选列表提交 PR 准备清单

> 用于长期获取自然搜索流量。提 PR 前请先确认 `v2.18.0`（或更高版本）已在 GitHub Releases 正常公开，且仓库 About 的 Website 已指向 `https://ahzhangjing-maker.github.io/echoshelf/home/`。

---

## 1. `awesome-selfhosted`

- **目标仓库**: `https://github.com/awesome-selfhosted/awesome-selfhosted`
- **推荐分类**: `Media Streaming - Audio Streaming`（或 `E-books` / `Books` 相关分类，按仓库最新目录为准）
- **常见硬性要求**:
  - 必须是可自托管（支持 Docker：`ghcr.io/ahzhangjing-maker/echoshelf:latest`）
  - 必须有活跃开源协议（`MIT`）
  - 按字母顺序插入条目（`EchoShelf` 放在 `E` 段）
  - 简短客观描述，不使用营销形容词，句尾标点遵循该仓库规范

### 推荐条目草稿（Markdown 格式，提交前对照目标文件现有行微调）

```markdown
- [EchoShelf](https://ahzhangjing-maker.github.io/echoshelf/home/) - Local-first, zero-telemetry audiobook, ebook TTS reader, and music workspace with Audiobookshelf, OPDS, RSS, and OpenSubsonic/Navidrome support. ([Source Code](https://github.com/ahzhangjing-maker/echoshelf)) `MIT` `Docker/TypeScript`
```

### PR 标题与正文

**Title**: `Add EchoShelf`

**Body**:
```markdown
Adding **EchoShelf** (`MIT`), a local-first, zero-telemetry audiobook, ebook TTS reader, and music workspace.

- **Self-hosting**: `ghcr.io/ahzhangjing-maker/echoshelf:latest` (`linux/amd64` & `linux/arm64`), plus `docker-compose.yml` and optional `docker-compose.ai.yml` (bundling Kokoro-FastAPI).
- **Source code**: https://github.com/ahzhangjing-maker/echoshelf
- **Website**: https://ahzhangjing-maker.github.io/echoshelf/home/
- **License**: MIT
```

---

## 2. `awesome-tauri`

- **目标仓库**: `https://github.com/tauri-apps/awesome-tauri`
- **推荐分类**: `Media` / `Audio` / `Reading`（按仓库 `README.md` 现有目录选择最贴切分类）
- **按字母顺序插入**: `EchoShelf`

### 推荐条目草稿

```markdown
- [EchoShelf](https://github.com/ahzhangjing-maker/echoshelf) - Local-first AI audiobook, ebook TTS reader, and self-hosted music workspace supporting M4B, EPUB, Audiobookshelf, OPDS, OpenSubsonic, and optional local neural TTS.
```

### PR 标题与正文

**Title**: `Add EchoShelf to Awesome Tauri`

**Body**:
```markdown
Adding **EchoShelf** (`MIT`), a cross-platform audiobook, ebook TTS reader, and music workspace built with Tauri, React, and TypeScript.

- **Desktop highlights**: System tray close-to-tray playback, always-on-top mini subtitle bar, global media hotkeys, `Ctrl/Cmd+K` command palette, CORS-free native HTTP bridge, and zero-copy local folder streaming.
- **Repository**: https://github.com/ahzhangjing-maker/echoshelf
- **Landing page**: https://ahzhangjing-maker.github.io/echoshelf/home/
- **Releases**: https://github.com/ahzhangjing-maker/echoshelf/releases/latest
```

---

## 3. 提交前快速自检

- [ ] `git push origin main --tags` 已执行，`releases/latest` 可正常访问
- [ ] `gh repo edit ahzhangjing-maker/echoshelf --homepage "https://ahzhangjing-maker.github.io/echoshelf/home/"` 已执行
- [ ] PR 只修改目标仓库要求的 1 行（按字母序），未改动无关行
- [ ] 目标仓库的 CI / linter（如 markdownlint / link checker）通过
