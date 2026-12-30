# 20 秒演示 GIF 录制脚本与压图指南

目标产出：`assets/marketing/demo.gif`（建议体积 **< 5 MB**，宽度 `1280px` 或 `960px`，12–15 fps），放在 `README.md` 与 `README.zh-CN.md` 首屏 banner 正下方，用动态画面展示核心闭环。

---

## 1. 推荐分镜（总长 18–20 秒）

录屏前准备：
- 窗口尺寸固定为 `1280 × 720`（或 `1440 × 810` 的 16:9 比例），隐藏桌面杂物；
- 提前准备一本干净的示例 EPUB / TXT（如内置示范书或公版书）；
- 关闭系统通知弹窗。

| 时间 | 动作 | 画面重点 |
| :--- | :--- | :--- |
| `0–4s` | **导入 / 打开书籍** | 拖入一本 EPUB/TXT 到书架，或点击书架中的书籍进入阅读器 |
| `4–9s` | **开始 AI 朗读** | 点击底部「从此处听 / 播放」按钮，展示音频播放状态与进度条启动 |
| `9–15s` | **同步逐句高亮** | 切换/展示播放工作台或阅读器中随朗读自动滚动与逐句高亮的字幕 |
| `15–20s` | **切换夜读主题** | 打开阅读设置，从纸感浅色（Paper）一键切换到午夜夜读（Night）或护眼绿（Forest） |

---

## 2. macOS 录屏与 `ffmpeg` 高质量压制命令

1. 使用 macOS 自带快捷键 `Cmd + Shift + 5` 仅录制应用窗口，保存为 `demo.mov`。
2. 用 `ffmpeg` 生成调色板优化的高清小体积 GIF：

```bash
# 第一步：生成最优调色板（裁剪至 1100px 宽，12fps）
ffmpeg -y -i demo.mov -t 20 \
  -vf "fps=12,scale=1100:-1:flags=lanczos,palettegen=stats_mode=diff" \
  /tmp/echoshelf-palette.png

# 第二步：合成为流畅、清晰且体积可控的 demo.gif
ffmpeg -y -i demo.mov -i /tmp/echoshelf-palette.png -t 20 \
  -lavfi "fps=12,scale=1100:-1:flags=lanczos [x]; [x][1:v] paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" \
  assets/marketing/demo.gif

# 检查文件体积（建议 < 5MB；若偏大可将 width 降到 960 或 fps 降到 10）
ls -lh assets/marketing/demo.gif
```

> 若想同时保留清晰度更高的 MP4（用于少数派、小红书、V2EX 视频外链或 GitHub README 的 `<video>`），可顺手导出：
> ```bash
> ffmpeg -y -i demo.mov -t 20 -an -vcodec libx264 -pix_fmt yuv420p -crf 24 -movflags +faststart assets/marketing/demo.mp4
> ```

---

## 3. 录完后插入 README 的片段

确认 `assets/marketing/demo.gif` 已生成并提交后，将下面这段加到 `README.md` 与 `README.zh-CN.md` 的 `Core Capabilities` / 截图区上方：

```markdown
<p align="center">
  <img src="./assets/marketing/demo.gif" alt="EchoShelf demo: import ebook, neural TTS playback, synced highlighting, and night theme switch" width="100%" />
</p>
```
