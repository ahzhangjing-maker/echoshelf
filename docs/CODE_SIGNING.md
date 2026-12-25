# 代码签名、安全校验与防误报指南

## 1. 为什么下载开源客户端时系统会提示“未知开发者 / 存在风险”？

EchoShelf 是完全公开透明的 MIT 开源软件，所有离线安装包均由 **GitHub Actions 官方云端环境直接从本仓库源码编译生成**。

由于 Windows SmartScreen、macOS Gatekeeper 与 Android 侧载保护默认信任付费商业数字签名证书（例如 Apple Developer Program \$99/年、Windows OV/EV 证书 \$200~500/年），未购买商业签名的开源安装包首次安装时会收到系统默认提醒，**这属于正常现象，并非软件包含恶意代码**。

### 各平台如何安全验证与放行

1. **零警告方案（推荐）**：直接通过浏览器打开 [EchoShelf 在线 PWA](https://ahzhangjing-maker.github.io/echoshelf/)，添加到桌面或手机主屏幕，全端 **0 弹窗提示**、支持离线缓存与自动更新。
2. **校验离线安装包完整性**：
   - 校验 SHA-256（下载 Release 页的 `SHA256SUMS.txt`）：
     ```bash
     # macOS / Linux
     shasum -a 256 -c SHA256SUMS.txt
     # Windows (PowerShell)
     Get-FileHash .\EchoShelf_*_x64-setup.exe -Algorithm SHA256
     ```
   - 核验 GitHub 官方构建溯源证明（Build Provenance）：
     ```bash
     gh attestation verify <下载的安装包文件名> --owner ahzhangjing-maker
     ```
3. **系统安全放行步骤**：
   - **Windows**：浏览器点击「保留 / 仍然保留」→ 运行时点「**更多信息**」→「**仍要运行**」。
   - **macOS**：将 `EchoShelf.app` 拖入应用程序后，**右键**选择「打开」；如提示“已损坏”，在终端执行：
     ```bash
     xattr -cr /Applications/EchoShelf.app
     ```
   - **Android**：下载后允许浏览器「安装未知应用」即可完成安装。

---

## 2. 仓库维护者：如何彻底消除各平台未签名提示？

本项目的 `.github/workflows/release.yml` 已经预留好了官方签名对接能力，只需在 GitHub 仓库 `Settings → Secrets and variables → Actions` 配置对应 Secrets 即可自动生效：

### A. Android 固定签名密钥（强烈推荐，支持跨版本覆盖升级并积累信誉）

1. 在本地生成一次长期签名证书（请妥善保存 `.keystore` 文件，切勿提交到 Git）：
   ```bash
   keytool -genkeypair -v -keystore echoshelf-release.keystore \
     -alias echoshelf -keyalg RSA -keysize 2048 -validity 10000
   base64 -i echoshelf-release.keystore | pbcopy
   ```
2. 在 GitHub Repository Secrets 中添加以下 4 项：
   - `ANDROID_KEYSTORE_BASE64`：上一步复制的 Base64 内容
   - `ANDROID_KEY_ALIAS`：`echoshelf`
   - `ANDROID_STORE_PASSWORD`：你设置的密钥库密码
   - `ANDROID_KEY_PASSWORD`：你设置的密钥密码

### B. Windows 开源免费签名（SignPath Foundation）

MIT 纯开源项目可免费申请 **[SignPath Foundation](https://signpath.org/)** 提供的商业级代码签名服务，审核通过后接入 GitHub Actions 即可消除 Windows SmartScreen 警告。

### C. macOS 官方签名与苹果公证（Apple Developer Program）

拥有 Apple Developer 账号后，在 Repository Secrets 中配置以下 6 项，Tauri v2 构建流水线将自动完成苹果签名与公证（Notarization）：
- `APPLE_CERTIFICATE`（Base64 编码的 `.p12` Developer ID Application 证书）
- `APPLE_CERTIFICATE_PASSWORD`
- `APPLE_SIGNING_IDENTITY`
- `APPLE_ID`
- `APPLE_PASSWORD`（App-Specific Password）
- `APPLE_TEAM_ID`
