import UIKit
import WebKit
import AVFoundation
import MediaPlayer
import Capacitor

// MARK: - Custom Capacitor Bridge ViewController

/// Subclasses CAPBridgeViewController to configure WKWebView for uninterrupted
/// inline/background audio playback and register the native DeckAudioSession plugin.
class DeckBridgeViewController: CAPBridgeViewController {

    override open func webView(with frame: CGRect, configuration: WKWebViewConfiguration) -> WKWebView {
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        if #available(iOS 15.0, *) {
            configuration.upgradeKnownHostsToHTTPS = false
        }
        return super.webView(with: frame, configuration: configuration)
    }

    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(DeckAudioSessionPlugin())
    }
}

// MARK: - Native iOS Audio Session & Hardware Volume Bridge Plugin
//
// Important iOS WKWebView architecture note:
// WKWebView executes HTML5 <audio> in WebKit's out-of-process GPU/Media process,
// which natively integrates navigator.mediaSession with MPNowPlayingInfoCenter &
// MPRemoteCommandCenter. If the main app process ALSO writes MPNowPlayingInfoCenter
// or claims MPRemoteCommandCenter / AVAudioSession.setActive(true), iOS mediaserverd
// interrupts WKWebView's AVPlayer and blocks audio playback.
//
// Therefore this plugin:
// 1. Ensures AVAudioSession category is `.playback` (enabling background & lock-screen audio).
// 2. Bridges real hardware volume control via Apple's MPVolumeView + outputVolume KVO.
// 3. Passively observes AVAudioSession interruptions & route changes (headphone unplug)
//    so the JS UI stays 100% synchronized with real audio state.

@objc(DeckAudioSessionPlugin)
public class DeckAudioSessionPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "DeckAudioSessionPlugin"
    public let jsName = "DeckAudioSession"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "activateSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deactivateSession", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "updateNowPlaying", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearNowPlaying", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getSystemVolume", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setSystemVolume", returnType: CAPPluginReturnPromise),
    ]

    private var hiddenVolumeView: MPVolumeView?
    private var volumeObservation: NSKeyValueObservation?
    private var lastJsVolumeSetAt: TimeInterval = 0
    private var lastJsVolumeValue: Float = -1

    override public func load() {
        super.load()
        ensurePlaybackCategory()
        observeAudioSessionNotifications()
        DispatchQueue.main.async { [weak self] in
            self?.setupHiddenVolumeControl()
            self?.observeSystemVolume()
        }
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
        volumeObservation?.invalidate()
        volumeObservation = nil
        let vv = hiddenVolumeView
        DispatchQueue.main.async {
            vv?.removeFromSuperview()
        }
    }

    // MARK: - Plugin Methods

    @objc func activateSession(_ call: CAPPluginCall) {
        let ok = ensurePlaybackCategory()
        call.resolve(["active": ok])
    }

    @objc func deactivateSession(_ call: CAPPluginCall) {
        // Do not forcibly deactivate the shared session while WKWebView owns media playback.
        call.resolve(["active": false])
    }

    @objc func updateNowPlaying(_ call: CAPPluginCall) {
        // Let WKWebView's native MediaSession bridge own MPNowPlayingInfoCenter &
        // MPRemoteCommandCenter so main process never interrupts WebKit's AVPlayer.
        _ = ensurePlaybackCategory()
        call.resolve(["updated": true])
    }

    @objc func clearNowPlaying(_ call: CAPPluginCall) {
        call.resolve(["cleared": true])
    }

    @objc func getSystemVolume(_ call: CAPPluginCall) {
        let current = Double(AVAudioSession.sharedInstance().outputVolume)
        call.resolve(["volume": current])
    }

    @objc func setSystemVolume(_ call: CAPPluginCall) {
        let requested = call.getDouble("volume") ?? Double(AVAudioSession.sharedInstance().outputVolume)
        let clamped = Float(max(0.0, min(1.0, requested)))

        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.resolve(["volume": Double(clamped), "applied": false])
                return
            }
            self.setupHiddenVolumeControl()
            guard let slider = self.findVolumeSlider() else {
                call.resolve(["volume": Double(clamped), "applied": false])
                return
            }
            self.lastJsVolumeSetAt = Date().timeIntervalSince1970
            self.lastJsVolumeValue = clamped
            slider.setValue(clamped, animated: false)
            slider.sendActions(for: .valueChanged)
            slider.sendActions(for: .touchUpInside)
            call.resolve(["volume": Double(clamped), "applied": true])
        }
    }

    // MARK: - AVAudioSession Category & Passive Observers

    @discardableResult
    private func ensurePlaybackCategory() -> Bool {
        let session = AVAudioSession.sharedInstance()
        if session.category == .playback {
            return true
        }
        do {
            try session.setCategory(.playback, mode: .default, options: [])
            return true
        } catch {
            CAPLog.print("DeckAudioSession: AVAudioSession category error: \(error.localizedDescription)")
            return false
        }
    }

    private func observeAudioSessionNotifications() {
        let nc = NotificationCenter.default
        nc.addObserver(
            self,
            selector: #selector(handleAudioInterruption(_:)),
            name: AVAudioSession.interruptionNotification,
            object: AVAudioSession.sharedInstance()
        )
        nc.addObserver(
            self,
            selector: #selector(handleAudioRouteChange(_:)),
            name: AVAudioSession.routeChangeNotification,
            object: AVAudioSession.sharedInstance()
        )
    }

    @objc private func handleAudioInterruption(_ notification: Notification) {
        guard let userInfo = notification.userInfo,
              let typeValue = userInfo[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: typeValue) else {
            return
        }

        switch type {
        case .began:
            notifyListeners("audioInterruption", data: [
                "type": "began",
                "shouldResume": false,
            ])
        case .ended:
            var shouldResume = false
            if let optionsValue = userInfo[AVAudioSessionInterruptionOptionKey] as? UInt {
                let options = AVAudioSession.InterruptionOptions(rawValue: optionsValue)
                shouldResume = options.contains(.shouldResume)
            }
            notifyListeners("audioInterruption", data: [
                "type": "ended",
                "shouldResume": shouldResume,
            ])
        @unknown default:
            break
        }
    }

    @objc private func handleAudioRouteChange(_ notification: Notification) {
        guard let userInfo = notification.userInfo,
              let reasonValue = userInfo[AVAudioSessionRouteChangeReasonKey] as? UInt,
              let reason = AVAudioSession.RouteChangeReason(rawValue: reasonValue) else {
            return
        }

        if reason == .oldDeviceUnavailable {
            notifyListeners("audioRouteChange", data: [
                "reason": "oldDeviceUnavailable",
                "shouldPause": true,
            ])
        }
    }

    // MARK: - Native System Volume Control (MPVolumeView + KVO)

    private func setupHiddenVolumeControl() {
        guard let hostView = bridge?.viewController?.view else { return }
        if let existing = hiddenVolumeView {
            if existing.superview == nil {
                hostView.addSubview(existing)
            }
            return
        }
        // Keep attached to the view hierarchy with non-zero alpha (never isHidden = true)
        // so iOS honors programmatic slider updates cleanly without popping up an intrusive HUD.
        let volumeView = MPVolumeView(frame: CGRect(x: -2000, y: -2000, width: 120, height: 40))
        volumeView.alpha = 0.01
        volumeView.isUserInteractionEnabled = false
        volumeView.clipsToBounds = true
        hostView.addSubview(volumeView)
        hiddenVolumeView = volumeView
    }

    private func findVolumeSlider() -> UISlider? {
        guard let volumeView = hiddenVolumeView else { return nil }
        for subview in volumeView.subviews {
            if let slider = subview as? UISlider {
                return slider
            }
        }
        return nil
    }

    private func observeSystemVolume() {
        volumeObservation?.invalidate()
        let session = AVAudioSession.sharedInstance()
        volumeObservation = session.observe(\.outputVolume, options: [.new, .initial]) { [weak self] _, change in
            guard let self = self, let newVol = change.newValue else { return }
            let now = Date().timeIntervalSince1970
            if now - self.lastJsVolumeSetAt < 0.2 && abs(newVol - self.lastJsVolumeValue) < 0.03 {
                return
            }
            self.notifyListeners("volumeChange", data: [
                "volume": Double(newVol)
            ])
        }
    }
}

// MARK: - SceneDelegate

class SceneDelegate: UIResponder, UIWindowSceneDelegate {

    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        // Purge any stale Service Worker registrations and HTTP disk cache so WKWebView
        // always loads the latest bundled assets (while preserving localStorage & cookies).
        let cacheTypes: Set<String> = [
            WKWebsiteDataTypeDiskCache,
            WKWebsiteDataTypeMemoryCache,
            WKWebsiteDataTypeOfflineWebApplicationCache,
            WKWebsiteDataTypeServiceWorkerRegistrations
        ]
        WKWebsiteDataStore.default().removeData(
            ofTypes: cacheTypes,
            modifiedSince: Date(timeIntervalSince1970: 0)
        ) {}

        let window = UIWindow(frame: windowScene.coordinateSpace.bounds)
        window.windowScene = windowScene
        window.backgroundColor = .black
        let bridgeVC = DeckBridgeViewController()
        bridgeVC.view.frame = windowScene.coordinateSpace.bounds
        bridgeVC.view.backgroundColor = .black
        window.rootViewController = bridgeVC
        window.makeKeyAndVisible()
        self.window = window

        // Forward cold-start URL / universal-link contexts to the Capacitor proxy.
        if let urlContext = connectionOptions.urlContexts.first {
            ApplicationDelegateProxy.shared.application(UIApplication.shared, open: urlContext.url, options: [:])
        }
        if let userActivity = connectionOptions.userActivities.first {
            ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity) { _ in }
        }
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        guard let urlContext = URLContexts.first else { return }
        ApplicationDelegateProxy.shared.application(UIApplication.shared, open: urlContext.url, options: [:])
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        ApplicationDelegateProxy.shared.application(UIApplication.shared, continue: userActivity) { _ in }
    }

}
