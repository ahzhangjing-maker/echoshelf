cask "echoshelf" do
  version "3.1.0"
  sha256 "fa5814ff67b4c91dfbaaf4fbbe08cba407777030b84b23773dae904f3c403ffb"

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
