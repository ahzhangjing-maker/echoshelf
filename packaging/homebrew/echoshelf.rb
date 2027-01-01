cask "echoshelf" do
  version "3.4.2"
  sha256 "192c07e3442959bb97bf622de84e5e3875836f9f39c6ea7cf1610d571c5ff7c0"

  url "https://github.com/ahzhangjing-maker/echoshelf/releases/download/v#{version}/EchoShelf_#{version}_universal.dmg"
  name "EchoShelf"
  desc "Open-source local-first AI Audiobook & Music Workspace"
  homepage "https://ahzhangjing-maker.github.io/echoshelf/home/"

  livecheck do
    url :url
    strategy :github_latest
  end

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
