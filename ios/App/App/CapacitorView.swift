import AVFoundation
import MediaPlayer
import SwiftUI
import Capacitor

@objc(NativeTtsPlugin)
public class NativeTtsPlugin: CAPPlugin, CAPBridgedPlugin, AVSpeechSynthesizerDelegate {
    public let identifier = "NativeTtsPlugin"
    public let jsName = "NativeTts"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "speak", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getVoices", returnType: CAPPluginReturnPromise)
    ]

    private let synthesizer = AVSpeechSynthesizer()
    /// Main-thread only: all reads/writes are dispatched to DispatchQueue.main
    /// to avoid Swift Dictionary data races with AVFAudio delegate callbacks.
    private var utteranceMap: [ObjectIdentifier: String] = [:]
    private var mediaActionObserver: NSObjectProtocol?

    /// Non-linear piecewise mapping: [0.5..1.0] -> [min..default],
    /// (1.0..2.0] -> [default..default*1.35] so 1.5x/2.0x stay intelligible.
    private func mapJsRateToAvSpeechRate(_ jsRate: Double) -> Float {
        let clamped = max(0.5, min(2.0, jsRate))
        let minRate = Double(AVSpeechUtteranceMinimumSpeechRate)
        let defaultRate = Double(AVSpeechUtteranceDefaultSpeechRate)
        let mapped: Double
        if clamped <= 1.0 {
            let t = (clamped - 0.5) / 0.5
            mapped = minRate + (defaultRate - minRate) * t
        } else {
            let t = (clamped - 1.0) / 1.0
            mapped = defaultRate + (defaultRate * 0.35) * t
        }
        return Float(max(minRate, min(Double(AVSpeechUtteranceMaximumSpeechRate), mapped)))
    }

    @objc override public func load() {
        synthesizer.delegate = self
        MediaSessionBridge.shared.registerRemoteCommands()
        mediaActionObserver = NotificationCenter.default.addObserver(
            forName: .echoShelfMediaAction,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            guard let action = notification.userInfo?["action"] as? String else { return }
            var payload: [String: Any] = ["action": action]
            if let position = notification.userInfo?["position"] as? Double {
                payload["position"] = position
            }
            self?.notifyListeners("mediaAction", data: payload)
        }
        DispatchQueue.main.async { [weak self] in
            self?.notifyListeners("ttsReady", data: [:])
        }
    }

    deinit {
        if let observer = mediaActionObserver {
            NotificationCenter.default.removeObserver(observer)
        }
    }

    @objc func getVoices(_ call: CAPPluginCall) {
        let voices = AVSpeechSynthesisVoice.speechVoices().map { voice -> [String: Any] in
            let qualityLabel: String
            switch voice.quality {
            case .premium:
                qualityLabel = " (Premium)"
            case .enhanced:
                qualityLabel = " (Enhanced)"
            default:
                qualityLabel = ""
            }
            return [
                "voiceURI": voice.identifier,
                "name": "\(voice.name)\(qualityLabel)",
                "lang": voice.language,
                "localService": true
            ]
        }
        call.resolve(["voices": voices])
    }

    @objc func speak(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        let lang = call.getString("lang") ?? "zh-CN"
        let jsRate = call.getDouble("rate") ?? 1.0
        let jsPitch = call.getDouble("pitch") ?? 1.0
        let jsVolume = call.getDouble("volume") ?? 1.0
        let voiceURI = call.getString("voiceURI") ?? ""
        let utteranceId = call.getString("utteranceId") ?? UUID().uuidString

        guard !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            call.resolve()
            notifyListeners("utteranceDone", data: ["utteranceId": utteranceId])
            return
        }

        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.resolve()
                return
            }

            if self.synthesizer.isSpeaking {
                self.synthesizer.stopSpeaking(at: .immediate)
            }

            let utterance = AVSpeechUtterance(string: text)
            if !voiceURI.isEmpty, let specificVoice = AVSpeechSynthesisVoice(identifier: voiceURI) {
                utterance.voice = specificVoice
            } else if let langVoice = AVSpeechSynthesisVoice(language: lang) {
                utterance.voice = langVoice
            }

            let mappedRate = self.mapJsRateToAvSpeechRate(jsRate)
            utterance.rate = mappedRate
            utterance.pitchMultiplier = Float(max(0.5, min(2.0, jsPitch)))
            utterance.volume = Float(max(0.0, min(1.0, jsVolume)))

            MediaSessionBridge.shared.activateAudioSession()
            let estimatedDuration = TimeInterval(text.count) / max(1.0, Double(jsRate) * 4.5)
            MediaSessionBridge.shared.updateNowPlaying(
                title: call.getString("title") ?? "EchoShelf · 回音",
                rate: Float(max(0.5, min(2.0, jsRate))),
                isPlaying: true,
                duration: estimatedDuration
            )
            self.utteranceMap[ObjectIdentifier(utterance)] = utteranceId
            self.synthesizer.speak(utterance)
            call.resolve()
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            self?.utteranceMap.removeAll()
            self?.synthesizer.stopSpeaking(at: .immediate)
            call.resolve()
        }
    }

    public func speechSynthesizer(
        _ synthesizer: AVSpeechSynthesizer,
        didFinish utterance: AVSpeechUtterance
    ) {
        // AVFAudio delegate callbacks may arrive on a background thread: marshal to main
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            guard let id = self.utteranceMap.removeValue(forKey: ObjectIdentifier(utterance)) else {
                return
            }
            if self.utteranceMap.isEmpty {
                MediaSessionBridge.shared.clearNowPlaying()
            }
            self.notifyListeners("utteranceDone", data: ["utteranceId": id])
        }
    }

    public func speechSynthesizer(
        _ synthesizer: AVSpeechSynthesizer,
        didCancel utterance: AVSpeechUtterance
    ) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.utteranceMap.removeValue(forKey: ObjectIdentifier(utterance))
            if self.utteranceMap.isEmpty {
                MediaSessionBridge.shared.clearNowPlaying()
            }
        }
    }
}

extension Notification.Name {
    static let echoShelfOpenFile = Notification.Name("EchoShelfOpenFile")
}

/// Persists and publishes the active EchoShelf theme so SwiftUI's `.preferredColorScheme`
/// and the native WebView background match immediately on cold start (zero white flash).
public final class EchoShelfThemeStore: ObservableObject {
    public static let shared = EchoShelfThemeStore()
    private static let storageKey = "echoshelf_last_theme"

    @Published public private(set) var theme: String

    public var colorScheme: ColorScheme {
        theme == "vinyl" ? .dark : .light
    }

    private init() {
        if let saved = UserDefaults.standard.string(forKey: Self.storageKey),
           saved == "paper" || saved == "sepia" || saved == "vinyl" {
            self.theme = saved
        } else {
            self.theme = UITraitCollection.current.userInterfaceStyle == .dark ? "vinyl" : "paper"
        }
    }

    public func update(_ nextTheme: String) {
        let normalized = (nextTheme == "vinyl" || nextTheme == "sepia") ? nextTheme : "paper"
        UserDefaults.standard.set(normalized, forKey: Self.storageKey)
        if Thread.isMainThread {
            if self.theme != normalized {
                self.theme = normalized
            }
        } else {
            DispatchQueue.main.async {
                if self.theme != normalized {
                    self.theme = normalized
                }
            }
        }
    }
}

/// Thread-safe queue for files handed to EchoShelf via iOS "Open In..." / Share Sheet,
/// ensuring cold-start launches never drop a file before the WebView listener mounts.
public final class PendingOpenFileStore {
    public static let shared = PendingOpenFileStore()
    private static let maxFileBytes = 80 * 1024 * 1024 // 80 MB safety cap

    private let lock = NSLock()
    private var queue: [[String: String]] = []

    private init() {}

    public func enqueue(fileURL: URL) {
        let accessed = fileURL.startAccessingSecurityScopedResource()
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            defer {
                if accessed {
                    fileURL.stopAccessingSecurityScopedResource()
                }
            }
            guard let self = self else { return }
            if let values = try? fileURL.resourceValues(forKeys: [.fileSizeKey]),
               let fileSize = values.fileSize,
               fileSize > Self.maxFileBytes {
                return
            }
            guard let data = try? Data(contentsOf: fileURL),
                  data.count <= Self.maxFileBytes else {
                return
            }
            let name = fileURL.lastPathComponent.isEmpty ? "imported-file" : fileURL.lastPathComponent
            let ext = fileURL.pathExtension.lowercased()
            let mimeType = Self.mimeType(forExtension: ext)
            let payload: [String: String] = [
                "name": name,
                "mimeType": mimeType,
                "base64": data.base64EncodedString()
            ]
            self.lock.lock()
            self.queue.append(payload)
            self.lock.unlock()
            DispatchQueue.main.async {
                NotificationCenter.default.post(name: .echoShelfOpenFile, object: nil)
            }
        }
    }

    public func drainAll() -> [[String: String]] {
        lock.lock()
        let items = queue
        queue.removeAll()
        lock.unlock()
        return items
    }

    private static func mimeType(forExtension ext: String) -> String {
        switch ext {
        case "epub": return "application/epub+zip"
        case "pdf": return "application/pdf"
        case "txt": return "text/plain"
        case "md", "markdown": return "text/markdown"
        case "opml", "xml": return "application/xml"
        case "mp3": return "audio/mpeg"
        case "m4a", "m4b": return "audio/mp4"
        case "wav": return "audio/wav"
        case "flac": return "audio/flac"
        case "ogg": return "audio/ogg"
        default: return "application/octet-stream"
        }
    }
}

@objc(EchoShelfNativePlugin)
public class EchoShelfNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "EchoShelfNativePlugin"
    public let jsName = "EchoShelfNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "setThemeStyle", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "consumePendingOpenFiles", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "updateNowPlaying", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearNowPlaying", returnType: CAPPluginReturnPromise)
    ]

    private var openFileObserver: NSObjectProtocol?

    @objc override public func load() {
        openFileObserver = NotificationCenter.default.addObserver(
            forName: .echoShelfOpenFile,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            // Only drain if JS has already registered an openFile listener;
            // otherwise keep items queued for consumePendingOpenFiles() on cold start.
            guard let self = self, self.hasListeners("openFile") else { return }
            let items = PendingOpenFileStore.shared.drainAll()
            for item in items {
                self.notifyListeners("openFile", data: item)
            }
        }
    }

    deinit {
        if let observer = openFileObserver {
            NotificationCenter.default.removeObserver(observer)
        }
    }

    @objc func setThemeStyle(_ call: CAPPluginCall) {
        let theme = call.getString("theme") ?? "paper"
        DispatchQueue.main.async { [weak self] in
            EchoShelfThemeStore.shared.update(theme)
            if let vc = self?.bridge?.viewController as? EchoShelfBridgeViewController {
                vc.applyEchoShelfTheme(theme)
            }
            call.resolve()
        }
    }

    @objc func consumePendingOpenFiles(_ call: CAPPluginCall) {
        let items = PendingOpenFileStore.shared.drainAll()
        call.resolve(["files": items])
    }

    @objc func updateNowPlaying(_ call: CAPPluginCall) {
        let title = call.getString("title") ?? "EchoShelf · 回声"
        let artist = call.getString("artist") ?? "EchoShelf · 回声"
        let album = call.getString("album")
        let duration = call.getDouble("duration") ?? 1
        let elapsedTime = call.getDouble("elapsedTime") ?? 0
        let rate = Float(call.getDouble("rate") ?? 1.0)
        let isPlaying = call.getBool("isPlaying") ?? false
        let artworkUrl = call.getString("artworkUrl")
        DispatchQueue.main.async {
            if isPlaying {
                MediaSessionBridge.shared.activateAudioSession()
            }
            MediaSessionBridge.shared.updateNowPlaying(
                title: title,
                artist: artist,
                album: album,
                rate: rate,
                isPlaying: isPlaying,
                duration: duration,
                elapsedTime: elapsedTime,
                artworkUrl: artworkUrl
            )
            call.resolve()
        }
    }

    @objc func clearNowPlaying(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            MediaSessionBridge.shared.clearNowPlaying()
            call.resolve()
        }
    }
}

public class EchoShelfBridgeViewController: CAPBridgeViewController {
    private var echoStatusBarStyle: UIStatusBarStyle = .darkContent

    public override var preferredStatusBarStyle: UIStatusBarStyle {
        echoStatusBarStyle
    }

    open override func viewDidLoad() {
        super.viewDidLoad()
        applyEchoShelfTheme(EchoShelfThemeStore.shared.theme)
    }

    public func applyEchoShelfTheme(_ theme: String) {
        EchoShelfThemeStore.shared.update(theme)
        let bgColor: UIColor
        switch theme {
        case "vinyl":
            echoStatusBarStyle = .lightContent
            bgColor = UIColor(red: 20/255, green: 21/255, blue: 24/255, alpha: 1.0) // #141518
        case "sepia":
            echoStatusBarStyle = .darkContent
            bgColor = UIColor(red: 239/255, green: 244/255, blue: 238/255, alpha: 1.0) // #EFF4EE
        default:
            echoStatusBarStyle = .darkContent
            bgColor = UIColor(red: 247/255, green: 243/255, blue: 235/255, alpha: 1.0) // #F7F3EB
        }
        view.backgroundColor = bgColor
        view.window?.backgroundColor = bgColor
        webView?.isOpaque = true
        webView?.backgroundColor = bgColor
        webView?.scrollView.backgroundColor = bgColor
        setNeedsStatusBarAppearanceUpdate()
    }

    open override func capacitorDidLoad() {
        bridge?.registerPluginInstance(NativeTtsPlugin())
        bridge?.registerPluginInstance(EchoShelfNativePlugin())
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        EchoShelfBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
