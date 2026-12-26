# EchoShelf · Package Manager Distribution Manifests

This directory contains ready-to-use manifests for distributing **EchoShelf · 回声** through desktop package managers.

## macOS — Homebrew Cask

Manifest: [`packaging/homebrew/echoshelf.rb`](./homebrew/echoshelf.rb)

### Local / Tap Installation
```bash
# Install directly from a local clone
brew install --cask ./packaging/homebrew/echoshelf.rb
```

### Publishing to a Custom Homebrew Tap (`homebrew-tap`)
1. Create a public repo named `ahzhangjing-maker/homebrew-tap` with a `Casks/` directory.
2. Copy `packaging/homebrew/echoshelf.rb` into `Casks/echoshelf.rb`.
3. Replace `sha256 :no_check` with the exact SHA-256 of `EchoShelf_<version>_universal.dmg` published in each release's `SHA256SUMS.txt`.
4. Users can then install & upgrade with:
   ```bash
   brew install --cask ahzhangjing-maker/tap/echoshelf
   ```

---

## Windows — WinGet (`microsoft/winget-pkgs`)

Manifest: [`packaging/winget/EchoShelf.yaml`](./winget/EchoShelf.yaml)

### Local Validation & Submission
1. Download `SHA256SUMS.txt` from the target GitHub Release and copy the SHA-256 of `EchoShelf_<version>_x64-setup.exe` into `InstallerSha256`.
2. Validate locally on Windows:
   ```powershell
   winget validate --manifest .\packaging\winget\EchoShelf.yaml
   ```
3. Submit to `microsoft/winget-pkgs` using [`wingetcreate`](https://github.com/microsoft/winget-create):
   ```powershell
   wingetcreate submit .\packaging\winget\EchoShelf.yaml
   ```
4. Once merged, Windows users can install with:
   ```powershell
   winget install EchoShelf.EchoShelf
   ```
