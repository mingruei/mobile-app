import AppIntents
import Foundation

enum PendingPlayRequest {
  static let key = "my-podcast.pendingPlay"
  static let notification = Notification.Name("my-podcast.pendingPlay")
  private static var bridgeObserver: NSObjectProtocol?

  static func mark() {
    UserDefaults.standard.set(true, forKey: key)
    NotificationCenter.default.post(name: notification, object: nil)
  }

  static func consume() -> Bool {
    let defaults = UserDefaults.standard
    guard defaults.bool(forKey: key) else { return false }
    defaults.set(false, forKey: key)
    return true
  }

  static func observe(_ handler: @escaping () -> Void) {
    if let bridgeObserver {
      NotificationCenter.default.removeObserver(bridgeObserver)
    }
    bridgeObserver = NotificationCenter.default.addObserver(
      forName: notification,
      object: nil,
      queue: .main
    ) { _ in
      handler()
    }
  }
}

/// 「嘿 Siri，用奧笛流開始播放」→ 開啟 App 並播放下一集未聽內容。
struct StartAudioFlowPlaybackIntent: AudioPlaybackIntent {
  static var title: LocalizedStringResource = "開始播放"
  static var description = IntentDescription("用奧笛流播放下一集未聽的節目")
  static var openAppWhenRun = true

  @MainActor
  func perform() async throws -> some IntentResult {
    PendingPlayRequest.mark()
    return .result()
  }
}

struct AudioFlowAppShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: StartAudioFlowPlaybackIntent(),
      phrases: [
        "用\(.applicationName)開始播放",
        "用\(.applicationName)播放",
        "開始播放\(.applicationName)",
        "\(.applicationName)開始播放",
      ],
      shortTitle: "開始播放",
      systemImageName: "play.fill"
    )
  }
}
