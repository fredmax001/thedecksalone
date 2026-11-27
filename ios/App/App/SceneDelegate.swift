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

// MARK: - Native iOS Audio Session & Lock-Screen Media Control Plugin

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

    private var remoteTargetsRegistered = false
    private var artworkCache: [String: UIImage] = [:]
    private var currentArtworkUrl: String?
    private var artworkTask: URLSessionDataTask?
    private var latestNowPlayingInfo: [String: Any] = [:]
    private var hiddenVolumeView: MPVolumeView?
    private var volumeObservation: NSKeyValueObservation?
    private var lastJsVolumeSetAt: TimeInterval = 0
    private var lastJsVolumeValue: Float = -1

    override public func load() {
        super.load()
        configureAudioSession(active: true)
        observeAudioSessionNotifications()
        DispatchQueue.main.async { [weak self] in
            self?.registerRemoteCommands()
            self?.setupHiddenVolumeControl()
            self?.observeSystemVolume()
        }
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
        volumeObservation?.invalidate()
        volumeObservation = nil
        artworkTask?.cancel()
        unregisterRemoteCommands()
        let vv = hiddenVolumeView
        DispatchQueue.main.async {
            vv?.removeFromSuperview()
        }
    }

    // MARK: - Plugin Methods

    @objc func activateSession(_ call: CAPPluginCall) {
        let ok = configureAudioSession(active: true)
        call.resolve(["active": ok])
    }

    @objc func deactivateSession(_ call: CAPPluginCall) {
        do {
            try AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
            call.resolve(["active": false])
        } catch {
            call.resolve(["active": false, "error": error.localizedDescription])
        }
    }

    @objc func updateNowPlaying(_ call: CAPPluginCall) {
        let title = call.getString("title") ?? "Deck Salone"
        let artist = call.getString("artist") ?? "Deck Salone"
        let album = call.getString("album") ?? "Deck Salone"
        let artworkUrl = call.getString("artworkUrl")
        let duration = call.getDouble("duration") ?? 0
        let currentTime = call.getDouble("currentTime") ?? 0
        let playbackRate = call.getDouble("playbackRate") ?? 1.0
        let isPlaying = call.getBool("isPlaying") ?? false
        let canNext = call.getBool("canNext") ?? false
        let canPrev = call.getBool("canPrev") ?? false

        if isPlaying {
            _ = configureAudioSession(active: true)
        }

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }

            let commandCenter = MPRemoteCommandCenter.shared()
            commandCenter.nextTrackCommand.isEnabled = canNext
            commandCenter.previousTrackCommand.isEnabled = canPrev
            commandCenter.changePlaybackPositionCommand.isEnabled = duration > 0

            var info = self.latestNowPlayingInfo
            info[MPMediaItemPropertyTitle] = title
            info[MPMediaItemPropertyArtist] = artist
            info[MPMediaItemPropertyAlbumTitle] = album
            if duration > 0 && duration.isFinite {
                info[MPMediaItemPropertyPlaybackDuration] = duration
            }
            if currentTime >= 0 && currentTime.isFinite {
                info[MPNowPlayingInfoPropertyElapsedPlaybackTime] = currentTime
            }
            info[MPNowPlayingInfoPropertyDefaultPlaybackRate] = 1.0
            info[MPNowPlayingInfoPropertyPlaybackRate] = isPlaying ? playbackRate : 0.0

            if let urlStr = artworkUrl, !urlStr.isEmpty {
                if let cached = self.artworkCache[urlStr] {
                    info[MPMediaItemPropertyArtwork] = MPMediaItemArtwork(boundsSize: cached.size) { _ in cached }
                } else if self.currentArtworkUrl != urlStr {
                    info.removeValue(forKey: MPMediaItemPropertyArtwork)
                    self.fetchArtwork(urlString: urlStr)
                }
                self.currentArtworkUrl = urlStr
            } else {
                self.currentArtworkUrl = nil
                info.removeValue(forKey: MPMediaItemPropertyArtwork)
            }

            self.latestNowPlayingInfo = info
            let center = MPNowPlayingInfoCenter.default()
            center.nowPlayingInfo = info
            center.playbackState = isPlaying ? .playing : .paused

            call.resolve(["updated": true])
        }
    }

    @objc func clearNowPlaying(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.artworkTask?.cancel()
            self.currentArtworkUrl = nil
            self.latestNowPlayingInfo = [:]
            let center = MPNowPlayingInfoCenter.default()
            center.nowPlayingInfo = nil
            center.playbackState = .stopped
            call.resolve(["cleared": true])
        }
    }

    @objc func getSystemVolume(_ call: CAPPluginCall) {
        _ = configureAudioSession(active: true)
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

    // MARK: - Native System Volume Control (MPVolumeView + KVO)

    private func setupHiddenVolumeControl() {
        guard let hostView = bridge?.viewController?.view else { return }
        if let existing = hiddenVolumeView {
            if existing.superview == nil {
                hostView.addSubview(existing)
            }
            return
        }
        // Must remain attached to the view hierarchy with non-zero alpha (never isHidden = true)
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
            // Avoid echoing back our own JS-initiated slider write immediately
            if now - self.lastJsVolumeSetAt < 0.2 && abs(newVol - self.lastJsVolumeValue) < 0.03 {
                return
            }
            self.notifyListeners("volumeChange", data: [
                "volume": Double(newVol)
            ])
        }
    }

    // MARK: - AVAudioSession Configuration & Interruptions

    @discardableResult
    private func configureAudioSession(active: Bool) -> Bool {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playback, mode: .default, options: [])
            if active {
                try session.setActive(true)
            }
            return true
        } catch {
            CAPLog.print("DeckAudioSession: AVAudioSession error: \(error.localizedDescription)")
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
            if shouldResume {
                _ = configureAudioSession(active: true)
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

        // Standard iOS audio UX: pause when wired headphones or Bluetooth output disconnects.
        if reason == .oldDeviceUnavailable {
            notifyListeners("audioRouteChange", data: [
                "reason": "oldDeviceUnavailable",
                "shouldPause": true,
            ])
        }
    }

    // MARK: - MPRemoteCommandCenter

    private func registerRemoteCommands() {
        guard !remoteTargetsRegistered else { return }
        remoteTargetsRegistered = true

        UIApplication.shared.beginReceivingRemoteControlEvents()
        let commandCenter = MPRemoteCommandCenter.shared()

        commandCenter.playCommand.isEnabled = true
        commandCenter.playCommand.addTarget { [weak self] _ in
            self?.configureAudioSession(active: true)
            self?.notifyListeners("remoteCommand", data: ["command": "play"])
            return .success
        }

        commandCenter.pauseCommand.isEnabled = true
        commandCenter.pauseCommand.addTarget { [weak self] _ in
            self?.notifyListeners("remoteCommand", data: ["command": "pause"])
            return .success
        }

        commandCenter.togglePlayPauseCommand.isEnabled = true
        commandCenter.togglePlayPauseCommand.addTarget { [weak self] _ in
            self?.notifyListeners("remoteCommand", data: ["command": "togglePlayPause"])
            return .success
        }

        commandCenter.nextTrackCommand.isEnabled = false
        commandCenter.nextTrackCommand.addTarget { [weak self] _ in
            self?.notifyListeners("remoteCommand", data: ["command": "next"])
            return .success
        }

        commandCenter.previousTrackCommand.isEnabled = false
        commandCenter.previousTrackCommand.addTarget { [weak self] _ in
            self?.notifyListeners("remoteCommand", data: ["command": "previous"])
            return .success
        }

        commandCenter.changePlaybackPositionCommand.isEnabled = true
        commandCenter.changePlaybackPositionCommand.addTarget { [weak self] event in
            guard let positionEvent = event as? MPChangePlaybackPositionCommandEvent else {
                return .commandFailed
            }
            self?.notifyListeners("remoteCommand", data: [
                "command": "seek",
                "positionTime": positionEvent.positionTime,
            ])
            return .success
        }
    }

    private func unregisterRemoteCommands() {
        guard remoteTargetsRegistered else { return }
        remoteTargetsRegistered = false
        let commandCenter = MPRemoteCommandCenter.shared()
        commandCenter.playCommand.removeTarget(nil)
        commandCenter.pauseCommand.removeTarget(nil)
        commandCenter.togglePlayPauseCommand.removeTarget(nil)
        commandCenter.nextTrackCommand.removeTarget(nil)
        commandCenter.previousTrackCommand.removeTarget(nil)
        commandCenter.changePlaybackPositionCommand.removeTarget(nil)
    }

    // MARK: - Artwork Loader

    private func fetchArtwork(urlString: String) {
        artworkTask?.cancel()
        guard let url = URL(string: urlString) else { return }

        var request = URLRequest(url: url)
        request.timeoutInterval = 12
        request.cachePolicy = .returnCacheDataElseLoad

        artworkTask = URLSession.shared.dataTask(with: request) { [weak self] data, _, _ in
            guard let self = self,
                  let data = data,
                  let image = UIImage(data: data) else {
                return
            }

            DispatchQueue.main.async {
                // Keep cache bounded to avoid unbounded memory growth
                if self.artworkCache.count >= 24 {
                    self.artworkCache.removeAll()
                }
                self.artworkCache[urlString] = image

                guard self.currentArtworkUrl == urlString else { return }
                let artwork = MPMediaItemArtwork(boundsSize: image.size) { _ in image }
                self.latestNowPlayingInfo[MPMediaItemPropertyArtwork] = artwork
                MPNowPlayingInfoCenter.default().nowPlayingInfo = self.latestNowPlayingInfo
            }
        }
        artworkTask?.resume()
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
