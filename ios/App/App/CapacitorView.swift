import AVFoundation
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
    private var utteranceMap: [ObjectIdentifier: String] = [:]

    @objc override public func load() {
        synthesizer.delegate = self
        DispatchQueue.main.async { [weak self] in
            self?.notifyListeners("ttsReady", data: [:])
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

            let scaledRate = AVSpeechUtteranceDefaultSpeechRate * Float(max(0.5, min(2.0, jsRate)))
            utterance.rate = max(
                AVSpeechUtteranceMinimumSpeechRate,
                min(AVSpeechUtteranceMaximumSpeechRate, scaledRate)
            )
            utterance.pitchMultiplier = Float(max(0.5, min(2.0, jsPitch)))
            utterance.volume = Float(max(0.0, min(1.0, jsVolume)))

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
        let key = ObjectIdentifier(utterance)
        guard let id = utteranceMap.removeValue(forKey: key) else { return }
        notifyListeners("utteranceDone", data: ["utteranceId": id])
    }

    public func speechSynthesizer(
        _ synthesizer: AVSpeechSynthesizer,
        didCancel utterance: AVSpeechUtterance
    ) {
        utteranceMap.removeValue(forKey: ObjectIdentifier(utterance))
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
