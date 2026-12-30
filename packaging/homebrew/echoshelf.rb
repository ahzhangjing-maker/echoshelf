cask "echoshelf" do
  version "2.18.0"
  sha256 "469091a542cda49a16a3d2e0bdad46b5339483443c509fcc8be58e8fd5b73cb3"

  url "https://github.com/ahzhangjing-maker/echoshelf/releases/download/v#{version}/EchoShelf_#{version}_universal.dmg"
  name "EchoShelf"
  desc "Open-source local-first AI Audiobook & Music Workspace"
  homepage "https://ahzhangjing-maker.github.io/echoshelf/home/"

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
