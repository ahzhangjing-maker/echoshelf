import AVFoundation
import MediaPlayer
import UIKit

extension Notification.Name {
    static let echoShelfMediaAction = Notification.Name("echoshelf.mediaAction")
}

/// Lock-screen / Control Center / AirPods playback bridge shared by AppDelegate,
/// NativeTtsPlugin, and EchoShelfNativePlugin.
final class MediaSessionBridge {
    static let shared = MediaSessionBridge()
    private var commandsRegistered = false
    private var attemptedArtworkUrl: String?
    private var cachedArtworkUrl: String?
    private var cachedArtwork: MPMediaItemArtwork?

    private init() {}

    func activateAudioSession() {
        let session = AVAudioSession.sharedInstance()
        do {
            // Use standard exclusive .playback + .default mode so iOS grants Lock Screen /
            // Control Center / AirPods remote ownership and cleanly pauses other audio apps
            // without .duckOthers or .spokenAudio coloration during music/audiobook playback.
            try session.setCategory(.playback, mode: .default, options: [])
            try session.setActive(true)
        } catch {
            NSLog("EchoShelf AVAudioSession activation warning: \(error.localizedDescription)")
        }
    }

    func configureSessionOnly() {
        let session = AVAudioSession.sharedInstance()
        do {
            // Do not activate on launch: avoid hijacking other music apps before playback starts
            try session.setCategory(.playback, mode: .default, options: [])
        } catch {
            NSLog("EchoShelf AVAudioSession category warning: \(error.localizedDescription)")
        }
    }

    func registerRemoteCommands() {
        guard !commandsRegistered else { return }
        commandsRegistered = true
        let center = MPRemoteCommandCenter.shared()

        center.playCommand.addTarget { [weak self] _ in
            self?.post("play")
            return .success
        }
        center.pauseCommand.addTarget { [weak self] _ in
            self?.post("pause")
            return .success
        }
        center.togglePlayPauseCommand.addTarget { [weak self] _ in
            self?.post("toggle-play")
            return .success
        }
        center.nextTrackCommand.addTarget { [weak self] _ in
            self?.post("next-chapter")
            return .success
        }
        center.previousTrackCommand.addTarget { [weak self] _ in
            self?.post("prev-chapter")
            return .success
        }
        center.stopCommand.addTarget { [weak self] _ in
            self?.post("stop")
            return .success
        }

        // Audiobook / podcast skip controls (-15s / +30s) & lock-screen scrub bar
        center.skipBackwardCommand.isEnabled = true
        center.skipBackwardCommand.preferredIntervals = [15]
        center.skipBackwardCommand.addTarget { [weak self] _ in
            self?.post("skip-back")
            return .success
        }

        center.skipForwardCommand.isEnabled = true
        center.skipForwardCommand.preferredIntervals = [30]
        center.skipForwardCommand.addTarget { [weak self] _ in
            self?.post("skip-forward")
            return .success
        }

        center.changePlaybackPositionCommand.isEnabled = true
        center.changePlaybackPositionCommand.addTarget { [weak self] event in
            guard let posEvent = event as? MPChangePlaybackPositionCommandEvent else {
                return .commandFailed
            }
            self?.post("seek-to", extra: ["position": posEvent.positionTime])
            return .success
        }
    }

    func updateNowPlaying(
        title: String,
        artist: String = "EchoShelf · 回声",
        album: String? = nil,
        rate: Float,
        isPlaying: Bool,
        duration: TimeInterval,
        elapsedTime: TimeInterval = 0,
        artworkUrl: String? = nil
    ) {
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: title,
            MPMediaItemPropertyArtist: artist.isEmpty ? "EchoShelf · 回声" : artist,
            MPMediaItemPropertyPlaybackDuration: max(1, duration),
            MPNowPlayingInfoPropertyElapsedPlaybackTime: max(0, elapsedTime),
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? Double(rate) : 0
        ]
        if let album = album, !album.isEmpty {
            info[MPMediaItemPropertyAlbumTitle] = album
        }
        let shouldLoadArtwork: Bool
        if let artworkUrl = artworkUrl, !artworkUrl.isEmpty {
            if artworkUrl == cachedArtworkUrl, let art = cachedArtwork {
                info[MPMediaItemPropertyArtwork] = art
                shouldLoadArtwork = false
            } else {
                shouldLoadArtwork = artworkUrl != attemptedArtworkUrl
            }
        } else {
            shouldLoadArtwork = false
        }

        // Write nowPlayingInfo BEFORE loading artwork so synchronous data: URI decoding
        // is never overwritten by this assignment.
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info

        if shouldLoadArtwork, let artworkUrl = artworkUrl {
            loadArtworkAsync(urlString: artworkUrl)
        }
    }

    private func loadArtworkAsync(urlString: String) {
        attemptedArtworkUrl = urlString
        cachedArtworkUrl = urlString
        cachedArtwork = nil

        if urlString.hasPrefix("data:image/"),
           let commaRange = urlString.range(of: ",") {
            let b64 = String(urlString[commaRange.upperBound...])
            if let data = Data(base64Encoded: b64), let image = UIImage(data: data) {
                applyLoadedArtwork(image, for: urlString)
            }
            return
        }

        guard let url = URL(string: urlString),
              url.scheme == "https" || url.scheme == "http" else {
            return
        }

        URLSession.shared.dataTask(with: url) { [weak self] data, _, _ in
            guard let self = self, let data = data, let image = UIImage(data: data) else { return }
            DispatchQueue.main.async {
                self.applyLoadedArtwork(image, for: urlString)
            }
        }.resume()
    }

    private func applyLoadedArtwork(_ image: UIImage, for urlString: String) {
        guard cachedArtworkUrl == urlString else { return }
        let artwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
        cachedArtwork = artwork
        var current = MPNowPlayingInfoCenter.default().nowPlayingInfo ?? [:]
        current[MPMediaItemPropertyArtwork] = artwork
        MPNowPlayingInfoCenter.default().nowPlayingInfo = current
    }

    func clearNowPlaying() {
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
    }

    func post(_ action: String, extra: [String: Any] = [:]) {
        DispatchQueue.main.async {
            var userInfo: [String: Any] = ["action": action]
            for (k, v) in extra {
                userInfo[k] = v
            }
            NotificationCenter.default.post(
                name: .echoShelfMediaAction,
                object: nil,
                userInfo: userInfo
            )
        }
    }
}
