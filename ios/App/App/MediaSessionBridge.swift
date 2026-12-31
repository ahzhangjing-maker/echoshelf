import AVFoundation
import MediaPlayer

extension Notification.Name {
    static let echoShelfMediaAction = Notification.Name("echoshelf.mediaAction")
}

/// Lock-screen / AirPods playback bridge shared by AppDelegate and NativeTtsPlugin.
final class MediaSessionBridge {
    static let shared = MediaSessionBridge()
    private var commandsRegistered = false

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
    }

    func updateNowPlaying(title: String, rate: Float, isPlaying: Bool, duration: TimeInterval) {
        MPNowPlayingInfoCenter.default().nowPlayingInfo = [
            MPMediaItemPropertyTitle: title,
            MPMediaItemPropertyArtist: "EchoShelf · 回音",
            MPMediaItemPropertyPlaybackDuration: max(1, duration),
            MPNowPlayingInfoPropertyElapsedPlaybackTime: 0,
            MPNowPlayingInfoPropertyPlaybackRate: isPlaying ? Double(rate) : 0
        ]
    }

    func clearNowPlaying() {
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
    }

    func post(_ action: String) {
        DispatchQueue.main.async {
            NotificationCenter.default.post(
                name: .echoShelfMediaAction,
                object: nil,
                userInfo: ["action": action]
            )
        }
    }
}
