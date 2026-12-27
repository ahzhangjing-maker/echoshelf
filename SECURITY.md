# Security Policy / 安全政策

## Supported Versions / 支持版本

| Version | Supported |
| :--- | :--- |
| Latest stable release (`2.5.x`) | ✅ Yes |
| Older versions | ❌ Please upgrade to the latest release |

## Reporting a Vulnerability / 报告安全漏洞

If you discover a security vulnerability in EchoShelf (such as XSS in RSS/EPUB parsing, updater verification bypass, or unsafe native bridge behavior):

1. Please **do not** disclose exploit details publicly before a fix is available.
2. Report privately via GitHub Security Advisories:  
   https://github.com/ahzhangjing-maker/echoshelf/security/advisories/new
3. We will acknowledge your report promptly and coordinate a fix and release.

## Verifying Official Releases / 核验官方安装包

Every official release on GitHub Releases includes:
- `SHA256SUMS.txt` checksums for all downloadable packages
- GitHub Artifact Build Provenance Attestations (`gh attestation verify <file> --owner ahzhangjing-maker`)
- Ed25519 updater signatures verified automatically by desktop clients (`latest.json`)
