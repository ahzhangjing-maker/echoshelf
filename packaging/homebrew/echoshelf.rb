cask "echoshelf" do
  version "2.4.0"
  # Replace :no_check with the exact SHA-256 of EchoShelf_#{version}_universal.dmg
  # from https://github.com/ahzhangjing-maker/echoshelf/releases/download/v#{version}/SHA256SUMS.txt
  # before submitting to homebrew-cask or a public Homebrew tap.
  sha256 :no_check

  url "https://github.com/ahzhangjing-maker/echoshelf/releases/download/v#{version}/EchoShelf_#{version}_universal.dmg"
  name "EchoShelf"
  desc "Open-source local-first AI Audiobook Workspace"
  homepage "https://github.com/ahzhangjing-maker/echoshelf"

  livecheck do
    url :url
    strategy :github_latest
  end

  auto_updates true
  depends_on macos: ">= :ventura"

  app "EchoShelf.app"

  zap trash: [
    "~/Library/Application Support/io.github.ahzhangjing.echoshelf",
    "~/Library/Caches/io.github.ahzhangjing.echoshelf",
    "~/Library/Preferences/io.github.ahzhangjing.echoshelf.plist",
    "~/Library/Saved Application State/io.github.ahzhangjing.echoshelf.savedState",
    "~/Library/WebKit/io.github.ahzhangjing.echoshelf",
  ]
end
