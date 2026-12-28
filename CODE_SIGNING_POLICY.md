# Code Signing Policy / 代码签名策略

EchoShelf has applied to the [SignPath.io](https://signpath.io/) / [SignPath Foundation](https://signpath.org/) free open-source code signing program. Approval is pending; until it is approved and activated, official Windows installers are unsigned open-source builds.

> EchoShelf 已申请 [SignPath.io](https://signpath.io/) / [SignPath Foundation](https://signpath.org/) 免费开源代码签名计划。申请尚未获批启用，在此之前官方 Windows 安装包为未签名开源构建。

---

## Status / 当前状态

EchoShelf is an MIT-licensed, non-commercial open-source audiobook and TTS listening client. Windows release installers are configured to be signed via the SignPath Foundation open-source program. *(Until our SignPath Foundation application is approved and activated, Windows binaries remain unsigned and may display a Windows SmartScreen unknown-publisher prompt.)*

EchoShelf 是基于 MIT 协议的非商业开源听书与 TTS 客户端，Windows 发布安装包已对接 SignPath Foundation 开源签名计划（在申请获批启用前，Windows 安装包暂为未签名状态）。

---

## Scope: What Is Signed / 签名产物范围

Only official Windows release installers built automatically from public source code on **GitHub-hosted Actions runners** (`.github/workflows/release.yml`) are submitted to SignPath for signing:

- `EchoShelf_<version>_x64-setup.exe` (NSIS Windows installer)
- `EchoShelf_<version>_x64_en-US.msi` (MSI Windows installer)

Strictly enforced rules:
1. **CI-Only Builds**: No binary built on a developer's personal computer is ever submitted for production signing.
2. **GitHub-Hosted Runners Only**: All build jobs execute exclusively on GitHub-hosted virtual environments with immutable workflow logs and GitHub Build Provenance Attestations.
3. **No Third-Party Bundling**: No closed-source code, adware, telemetry, or unrelated third-party executables are bundled.

---

## Team Roles & Governance / 团队角色与审核机制

- **Committers & Reviewers**: [@ahzhangjing-maker](https://github.com/ahzhangjing-maker) — Authors changes and reviews all pull requests before merging into `main`.
- **Approvers**: [@ahzhangjing-maker](https://github.com/ahzhangjing-maker) — Reviews release tags (`v*`), verifies CI build logs, and approves production signing requests in SignPath.

All maintainers with repository write permissions or SignPath signing privileges protect their accounts with multi-factor authentication (MFA).

---

## Privacy & Data Transparency / 隐私与数据透明声明

During release builds, only the unsigned Windows installers and GitHub Actions build origin metadata are transmitted to SignPath.io for code signing. EchoShelf itself collects **zero** user telemetry or personal data; see [PRIVACY.md](./PRIVACY.md) for full details.
