# Security Policy / 安全政策

## Supported Versions / 支持版本

| Version | Supported |
| :--- | :--- |
| Latest stable release (`2.11.x`) | ✅ Yes |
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

## Credential Storage / 凭据存储说明

EchoShelf is local-first and keeps everything on your device:

- **Desktop builds (Tauri)**: API keys (OpenAI-compatible TTS / LLM), WebDAV passwords and
  Audiobookshelf tokens are stored in the operating system's credential store — macOS Keychain,
  Windows Credential Manager, or Linux Secret Service — via a whitelisted native bridge
  (`keychain_get_secret` / `keychain_set_secret`). They are **never** written to `localStorage`
  in plaintext; legacy plaintext values are migrated to the OS keychain on first launch and
  removed from `localStorage` only after the migration succeeds.
- **Web / PWA / mobile builds**: these platforms have no OS keychain bridge, so credentials stay
  in the app's own `localStorage` on this device. They are **never** sent anywhere except the
  endpoint you configured.
- Exported backups, WebDAV sync snapshots and shareable library exports are sanitized: API keys,
  WebDAV passwords, Audiobookshelf tokens and credential-bearing URLs are stripped before export.
- Any script running inside the app origin (for example a malicious browser extension, or an XSS
  bug) could read `localStorage` on Web/PWA/mobile builds. To limit that risk the desktop build
  ships a strict CSP, the hosted Web build injects a CSP meta tag, and all remote content
  (RSS/OPDS/EPUB) is parsed with inert DOM parsers. Do not use shared/public computers for
  accounts holding sensitive keys.

## Native Bridge Hardening / 原生桥安全边界

- `scan_local_folder`, `read_local_file_bytes` and `read_local_file_range` only read files inside
  folders the user explicitly picked through the native folder dialog (canonicalized path check).
- `write_text_file` only writes to the exact path returned by the native save dialog
  (`pick_save_file_path`); the authorization is consumed after a single write.
- `native_http_request` refuses redirects that bounce a public request to loopback, RFC1918,
  link-local, CGNAT or IPv6 ULA addresses. Catalog links (RSS/OPDS) embedded in a public feed are
  likewise rejected when they point at local or private hosts; only feeds served from a local
  address may link to local resources.
