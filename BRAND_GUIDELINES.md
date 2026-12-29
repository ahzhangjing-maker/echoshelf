# EchoShelf · 回声 — 品牌视觉规范指南（Brand Guidelines）

> **版本**：v2.14.0  
> **适用范围**：EchoShelf · 回声桌面端（Windows / macOS / Linux）、移动端（Android / iOS）、Web / PWA 客户端、Docker 自托管版、GitHub 开源仓库及所有官方宣传物料。

---

## 1. 品牌定位与命名规范

| 维度 | 官方规范内容 |
| --- | --- |
| **英文品牌** | `EchoShelf` |
| **中文品牌** | `回声` |
| **完整品牌名称** | `EchoShelf · 回声` |
| **产品定位（中文）** | 开源全平台 AI 有声阅读与音乐工作台 |
| **产品定位（英文）** | Open-source AI Audiobook & Music Workspace |
| **中文宣传语** | 让每一本书，都被听见。 |
| **英文宣传语** | Every book and song deserves a voice. |

### 1.1 各场景统一显示规范

| 使用场景 | 标准显示文本 | 备注 |
| --- | --- | --- |
| 桌面快捷方式 / 安装包产品名 | `EchoShelf` | 保持英文简短易识别 |
| 软件窗口标题 / 系统托盘提示 | `EchoShelf · 回声` | 中间点两侧各留一个半角空格 |
| 左侧导航主标题 | `EchoShelf` | 使用 Inter / 现代无衬线粗体 |
| 左侧导航副标题 | `回声 · 阅读 · 聆听 · 音乐`（EN: `AI Audiobook & Music Workspace`） | 辅助文字色，克制留白 |
| 关于软件页面 | `EchoShelf 回声` | 展示完整品牌口号与许可证 |
| GitHub 项目名称 | `EchoShelf` | 仓库 `ahzhangjing-maker/echoshelf` |
| 中文品牌简称 | `回声` | 统一清理旧称「回音 / 回声书架」 |

### 1.2 品牌命名冲突与风险核查记录（如实披露）

在确定品牌升级前，已对公开渠道进行实际检索，结果如下：

1. **GitHub 开源同名检查（已核查）**：`ahzhangjing-maker/echoshelf` 在 GitHub 上为同名仓库中 Star 数最高项目（其余公开同名库均为 0 Star 个人练习库），在开源代码生态中辨识度明确。
2. **应用商店同名风险（已发现，需关注）**：公开搜索显示 Apple App Store 与 Google Play 已存在第三方闭源客户端「EchoShelf - Audiobook Player」（LightPointEcho 出品的 Audiobookshelf 客户端）以及「EchoShelf: Voice Notes」。若未来计划上架官方 App Store / Google Play，需提前评估商店展示副标题差异化或区域命名策略。
3. **官方注册商标库状态（待核查）**：本仓库维护环境无法直连中国国家知识产权局（CNIPA）、美国专利商标局（USPTO）及欧盟知识产权局（EUIPO）商标检索系统，中文「回声」与英文「EchoShelf」在第 9 类（计算机软件）与第 42 类（软件服务）的注册商标状态均标记为 **待核查**，商业化或上架官方商店前应委托专业渠道核验。

---

## 2. 品牌核心理念与气质

**核心理念**：将文字、声音、阅读与人工智能温和地融合在一起，让每一位读者都能自由收听、整理并创作属于自己的有声书。

**品牌气质关键词**：简约 · 温暖 · 沉浸 · 安静 · 人文 · 精致 · 现代 · 国际化 · 有温度的科技感。  
**明确回避**：廉价 AI 赛博霓虹、厚重拟物耳机、复杂 3D 质感、过度发光与模板化工具栏风格。

---

## 3. 最终定稿 Logo：墨黑书页与 5 声波一体化（Book & Soundwave Fusion）

EchoShelf · 回声最终确立 **「墨黑书页 + 5 根对称声波」** 原创几何品牌符号：在暖纸白圆角方底（`#FFFCF7`，深夜模式切换为 `#17191D`）上，以简洁舒展的墨黑书页轮廓（`#252321`，深夜模式 `#F7F3EB`）包裹 5 根竖向声波——两侧 4 根为靛蓝声波（`#4F46E5`，深夜模式 `#60A5FA`），中央书脊化作温暖的陶土橙主声波（`#C45D35`，深夜模式 `#E07A52`），兼具阅读人文感与现代音频质感。

### 3.1 精确视觉比例与防偏小规范

- **背景画布填充率**：**95.3%**（`122 / 128`，外围仅保留 `2.3%` 平滑抗锯齿透明边），彻底解决桌面图标视觉偏小问题，与主流桌面软件保持一致的视觉体量；
- **主体图形占背景宽度**：**80.5%**（规范区间 `78%—82%`），光学居中（略微上移平衡底部书脊 V 角）；
- **圆角比例**：**22.1%**（`rx=27 / 122`），现代克制、无厚重阴影、无玻璃拟态与多余纹理；
- **三档光学线条优化**：
  - `64px ~ 1024px`（[logo.svg](assets/brand/logo.svg)）：标准优雅线宽（书页 `6.2` / 书脊 `5.2` / 声波 `5.4`）；
  - `32px ~ 48px`（[logo-32px.svg](assets/brand/logo-32px.svg)）：任务栏与桌面中尺寸加强线宽（`7.2 / 5.8 / 6.2`），背景占比 `96.9%`；
  - `16px ~ 24px`（[logo-16px.svg](assets/brand/logo-16px.svg)）：系统托盘与极小图标加粗光学稿（`9.0 / 7.0 / 7.8`），背景占比 `98.4%`，杜绝缩小时发虚丢细节。

### 3.2 最终 Logo 变体清单

| 文件 | 适用场景 |
| --- | --- |
| `assets/brand/logo.svg` | 标准主标志（`#FFFCF7` 暖纸白圆角方底 + `#252321` 书页 + `#4F46E5`/`#C45D35` 5 声波） |
| `assets/brand/logo-32px.svg` | 中尺寸光学优化版（`32×32` / `48×48` 桌面与任务栏专用） |
| `assets/brand/logo-16px.svg` | 极小尺寸光学优化版（`16×16` / `24×24` 系统托盘与标题栏专用） |
| `assets/brand/logo-flat.svg` | 纯色版本，适用于印刷、极简徽章场景 |
| `assets/brand/logo-light.svg` | 浅色纸墨背景独立图形（`#252321` 书页 + `#4F46E5`/`#C45D35` 声波） |
| `assets/brand/logo-dark.svg` | 深色深夜背景独立图形（`#17191D` 底 + `#F7F3EB` 书页 + `#60A5FA`/`#E07A52` 声波） |
| `assets/brand/logo-mono.svg` | 单色图形（继承 CSS `currentColor`，适用于水印、反白或纯色图标系统） |
| `assets/brand/wordmark.svg` | `EchoShelf` 英文品牌文字标志 |
| `assets/brand/brand-horizontal.svg` | 横向完整品牌组合（图形 + `EchoShelf · 回声` + 双语宣传语） |
| `assets/brand/brand-vertical.svg` | 纵向完整品牌组合（适用于启动页、关于弹窗、海报居中排版） |

### 3.3 安全留白与最小尺寸

- **安全留白（Clear Space）**：以图标边长 `X` 为基准，标志四周至少保留 **`0.25X`** 的净空区域，不得侵入文字、边框或其他图标。
- **最小显示尺寸（Minimum Size）**：
  - 独立图形（系统托盘 / Favicon）：最小 **`16 × 16 px`**（`≤ 24px` 启用 `logo-16px.svg`，`32–48px` 启用 `logo-32px.svg`）；
  - 标准主图形（`logo.svg`）：用于 **`≥ 64 × 64 px`**；
  - 横向品牌组合（`brand-horizontal.svg`）：最小宽度 **`160 px`**；
  - 纵向品牌组合（`brand-vertical.svg`）：最小宽度 **`96 px`**。

---

## 4. 品牌色彩体系与对比度规范

全部色彩均由 [assets/themes/tokens.json](assets/themes/tokens.json) 与 [src/index.css](src/index.css) 统一通过 CSS Custom Properties 管理，禁止在业务页面随意硬编码未登记色值。

| 色彩名称 | HEX | CSS Token | 使用场景 |
| --- | :---: | --- | --- |
| **品牌暖橙** | `#C45D35` | `--brand-orange` | 主按钮、品牌图标、选中态、品牌强调 |
| **深陶土色** | `#A34128` | `--brand-terracotta-deep` | 按钮悬停态、深色渐变终点、浅底声波强调 |
| **暖杏橙** | `#E89459` | `--brand-apricot` | 辅助品牌色、渐变高光、夜读模式主强调色 |
| **纸墨白** | `#F7F3EB` | `--brand-paper` | 纸墨浅色主题画布背景 |
| **纯暖白** | `#FFFCF7` | `--brand-ivory` | 浅色主题卡片与内容区、Logo 主图形 |
| **墨黑色** | `#252321` | `--brand-ink` | 浅色模式主要文字与标题 |
| **暖灰色** | `#827D75` | `--brand-warm-gray` | 辅助说明文字、占位提示与次级图标 |
| **森林绿** | `#345448` | `--brand-forest` | 护眼主题核心标识与强调色、正向状态 |
| **深夜黑** | `#17191D` | `--brand-night` | 夜读模式画布背景 |
| **深夜卡片** | `#23262B` | `--brand-night-card` | 夜读模式卡片与弹窗表面 |

### 三套内置主题与可读性校验

| 主题模式 | 背景 / 卡片 | 主文字 / 强调色 | 对比度说明 |
| --- | --- | --- | --- |
| **纸墨浅色（Paper）** | `#F7F3EB` / `#FFFCF7` | `#252321` / `#C45D35` | 主正文对比度 `> 14:1`（AAA）；主按钮白字配 `#C45D35` 粗体与 `#A34128` 悬停（`> 5.5:1` AA）；次要正文采用 `#5B564F` 保障小字 AA 可读性 |
| **护眼森林绿（Forest）** | `#EEF2EC` / `#F9FBF7` | `#1F2B26` / `#345448` | 森林绿主色在浅护眼纸面对比度 `> 7.8:1`（AAA），大幅降低长时间阅读视觉疲劳 |
| **夜读深夜黑（Night）** | `#17191D` / `#23262B` | `#F7F3EB` / `#E89459` | 正文对比度 `> 13:1`（AAA）；暖杏橙强调色对比度 `> 7.5:1`（AAA），低眩光护眼 |

---

## 5. 字体设计规范

严格坚持 **合法开源 + 离线零外部网络依赖** 原则，不强制请求外网字体 CDN，也不引入未授权商业字体：

| 用途 | 字体栈（CSS Token / Class） | 说明 |
| --- | --- | --- |
| **英文品牌标志** | `"Inter", -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", sans-serif`（`.font-brand`） | 紧凑字距 `-0.02em`，现代独立软件质感 |
| **中文与通用界面** | `"Inter", "Source Han Sans SC", "Noto Sans CJK SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif` | 本机已装思源黑体或系统原生黑体零延迟渲染 |
| **书名与正文阅读** | `"Source Han Serif SC", "Noto Serif CJK SC", "New York", "Songti SC", Georgia, serif`（`.font-serif-editorial`） | 保留书卷气与沉浸长文阅读舒适度 |
| **时间、进度与统计数字** | `Inter` + `font-variant-numeric: tabular-nums`（`.font-tabular`） | 播放时间轴与百分比等宽对齐不抖动 |

---

## 6. 应用图标与跨平台规范

所有平台图标均基于同一套定稿方案 B 透明矢量源渲染，背景填充画布 **95.3%**，外圆角矩形之外均为 **100% 纯透明 Alpha 通道（`RGBA = 0,0,0,0`）**，杜绝 Windows 桌面出现白底方块或视觉偏小问题（修改前后实测对比见 [desktop-icon-comparison.png](assets/marketing/desktop-icon-comparison.png)）。

- **标准 PNG 全套**：`assets/icons/icon-{16,24,32,48,64,96,128,256,512,1024}.png`（`16/24` 由 `logo-16px.svg`、`32/48` 由 `logo-32px.svg`、`64..1024` 由 `logo.svg` 渲染）
- **Windows 多分辨率 ICO**：`assets/icons/icon.ico` 与 `src-tauri/icons/icon.ico`（真正包含 **8 层分辨率**：`16/24/32/48/64px` 为 Microsoft 规范 32 位 BGRA DIB + 1 位透明掩码，`96/128/256px` 为高分 PNG；同步在 `tauri.conf.json` 显式配置 NSIS 安装程序图标）
- **macOS ICNS**：`assets/icons/icon.icns` 与 `src-tauri/icons/icon.icns`（通过 macOS 原生 `iconutil -c icns` 生成全套 Retina `.iconset`）
- **Linux**：`assets/icons/icon.svg`、`src-tauri/icons/{32x32,128x128,128x128@2x,icon}.png`，Tauri 自动写入 `.desktop` Desktop Entry 与 AppImage / `.deb` 图标
- **Android**：`android/app/src/main/res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/ic_launcher{,_round,_foreground}.png` + `ic_launcher_background.xml`（`#C45D35` / `#F7F3EB`）
- **Web / PWA**：`public/favicon.svg`、`public/icons/{icon.svg,icon-192.png,icon-512.png,icon-maskable-512.png,apple-touch-icon.png}`

### Windows 升级后图标缓存排查与安全刷新指南

由于 Windows 资源管理器（Explorer）会持久缓存旧版快捷方式缩略图（`iconcache_*.db`），**即使安装包内嵌的 `icon.ico` 已完全更新，部分电脑在覆盖安装后桌面快捷方式仍可能短暂显示旧图标**。请按以下步骤区分原因并安全刷新：

1. **区分打包问题还是系统缓存**：右键桌面 `EchoShelf` 快捷方式 → **属性 (Properties)** → **更改图标 (Change Icon)**，若弹窗中已显示新版「书页与声波」无白边图标，则证明安装包资源完全正常，仅为 Windows 图标缓存未刷新。
2. **安全刷新 Windows 图标缓存（无需重装、不删除用户数据）**：在 Windows PowerShell 或命令提示符中依次运行：
   ```powershell
   ie4uinit.exe -show
   taskkill /IM explorer.exe /F
   Remove-Item "$env:LOCALAPPDATA\Microsoft\Windows\Explorer\iconcache*.db" -Force -ErrorAction SilentlyContinue
   Start-Process explorer.exe
   ```
   *(若系统版本不支持 `ie4uinit.exe -show`，可直接执行后三行重启资源管理器即可重建清晰透明图标。)*

---

## 7. 禁止使用方式（Don'ts）

1. **禁止**拉伸、压扁、倾斜或裁剪 Logo 比例。
2. **禁止**在 Logo 图形内部添加任何文字、字母（如 `AI`、`v2`）或版本号角标。
3. **禁止**给图标添加复杂 3D 立体、廉价玻璃拟态、厚重多层外阴影或霓虹发光特效。
4. **禁止**擅自改换非品牌色系底色或将白底矩形直接垫在图标外围。
5. **禁止**在任何新页面中继续使用旧版耳机组合图标或旧称「回音 / 回声书架」。
6. **禁止**在对外宣传物料中虚构用户数、虚构 Star 数或展示尚未实现的功能。

---

## 8. 品牌资源目录索引与维护规范

```text
assets/
├── brand/                    # 核心品牌矢量源文件（SVG，已清理旧草案）
│   ├── logo.svg              # 标准渐变主图形（64–1024px，#E88649→#B44426 / #FFF7E8）
│   ├── logo-32px.svg         # 中尺寸光学强化图形（32/48px 桌面与任务栏）
│   ├── logo-16px.svg         # 极小尺寸加粗光学图形（16/24px 托盘与标题栏）
│   ├── logo-flat.svg         # 纯色主图形
│   ├── logo-light.svg        # 浅底独立图形
│   ├── logo-dark.svg         # 深底独立图形
│   ├── logo-mono.svg         # 单色自适应图形（currentColor）
│   ├── wordmark.svg          # EchoShelf 英文文字标志
│   ├── brand-horizontal.svg  # 横向完整品牌组合
│   └── brand-vertical.svg    # 纵向完整品牌组合
├── icons/                    # 跨平台分发图标归档（SVG / 10档PNG / 8层ICO / ICNS）
├── themes/
│   └── tokens.json           # 品牌色彩、Logo 参数、主题与字体单一事实来源
└── marketing/                # GitHub 品牌横幅、视觉规范图、桌面图标对比图、实机截图与 1280×640 Social Preview
docs/
├── branding/BRAND_GUIDELINES.md  # 品牌规范文档镜像
└── screenshots/              # README 引用的最新版实机截图与社交分享图
```

### 后续维护红线（数据兼容与零破坏）

调整品牌显示名称或视觉资源时，**严禁修改**以下底层技术标识符，确保老用户升级永不丢失书架、书签、笔记与收听历史：
- Tauri 应用唯一标识：`identifier = "io.github.ahzhangjing.echoshelf"`
- Android 应用包名：`applicationId = "io.github.ahzhangjing.echoshelf"`
- IndexedDB 数据库名：`echoshelf_media_db`
- `localStorage` 数据键前缀：`echoshelf_*`（含 `echoshelf_books_v1`、`echoshelf_notes_v1` 等）
- 自动更新签名公钥（`plugins.updater.pubkey`）与发布端点。
