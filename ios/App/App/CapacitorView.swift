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
            self?.notifyListeners("mediaAction", data: ["action": action])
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

public class EchoShelfBridgeViewController: CAPBridgeViewController {
    open override func capacitorDidLoad() {
        bridge?.registerPluginInstance(NativeTtsPlugin())
    }
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        EchoShelfBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
