const { withAppDelegate, withInfoPlist } = require('expo/config-plugins');

const MARKER = '// scene lifecycle (withIosSceneLifecycle.js)';

// Exact window startup block from the Expo SDK 54 AppDelegate.swift template.
const WINDOW_BLOCK = `#if os(iOS) || os(tvOS)
    window = UIWindow(frame: UIScreen.main.bounds)
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions)
#endif
`;

const DEBUG_IMPORT = `#if DEBUG
import EXDevLauncher
#endif
`;

const SCENE_CONFIG_METHOD = `
  // iPhone Duo (and Split View) can connect scenes with roles beyond the single
  // UIWindowSceneSessionRoleApplication entry in Info.plist. Always bind our SceneDelegate.
  // Not an override: ExpoAppDelegate does not implement this UIApplicationDelegate hook.
  public func application(
    _ application: UIApplication,
    configurationForConnecting connectingSceneSession: UISceneSession,
    options: UIScene.ConnectionOptions
  ) -> UISceneConfiguration {
    let configuration = UISceneConfiguration(
      name: "Default Configuration",
      sessionRole: connectingSceneSession.role
    )
    configuration.delegateClass = SceneDelegate.self
    return configuration
  }
`;

const SCENE_DELEGATE = `
${MARKER}
@objc(SceneDelegate)
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene else {
      return
    }

    guard let appDelegate = UIApplication.shared.delegate as? AppDelegate else {
      assertionFailure("SceneDelegate: UIApplication.shared.delegate is not AppDelegate")
      return
    }

    guard let factory = appDelegate.reactNativeFactory ?? appDelegate.factory else {
      assertionFailure("SceneDelegate: React Native factory is missing")
      return
    }

    // Cold-launch deep links arrive here, not in AppDelegate launch options.
    var launchOptions: [UIApplication.LaunchOptionsKey: Any] = [:]
    if let url = connectionOptions.urlContexts.first?.url {
      launchOptions[.url] = url
      _ = appDelegate.application(UIApplication.shared, open: url, options: [:])
    } else if let activity = connectionOptions.userActivities.first(where: {
      $0.activityType == NSUserActivityTypeBrowsingWeb
    }), let url = activity.webpageURL {
      launchOptions[.url] = url
      _ = appDelegate.application(
        UIApplication.shared,
        continue: activity,
        restorationHandler: { _ in })
    }

    // Duo can reconnect / activate another display. Prefer moving the existing
    // React root to the newly connecting scene instead of starting RN twice.
    if appDelegate.didStartReactNative, let existingRoot = appDelegate.window?.rootViewController {
      let window = UIWindow(windowScene: windowScene)
      window.backgroundColor = .white
      window.rootViewController = existingRoot
      window.makeKeyAndVisible()
      self.window = window
      appDelegate.window = window
      return
    }

    let window = UIWindow(windowScene: windowScene)
    window.backgroundColor = .white
    self.window = window
    appDelegate.window = window

    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions.isEmpty ? nil : launchOptions)
    window.makeKeyAndVisible()
    appDelegate.didStartReactNative = true

    // expo-dev-client installs a deferred (empty) root view during startReactNative,
    // then expects autoSetupStart(window) to show the launcher / load Metro.
    // With UIScene the AppDelegateSubscriber skips that call because the window
    // did not exist yet during didFinishLaunching — finish it here.
#if DEBUG
    EXDevLauncherController.sharedInstance().autoSetupStart(window)
    window.makeKeyAndVisible()
#endif
  }

  func sceneDidBecomeActive(_ scene: UIScene) {
    window?.makeKeyAndVisible()
  }

  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    guard let appDelegate = UIApplication.shared.delegate as? AppDelegate else { return }
    for context in URLContexts {
      _ = appDelegate.application(UIApplication.shared, open: context.url, options: [:])
    }
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    guard let appDelegate = UIApplication.shared.delegate as? AppDelegate else { return }
    _ = appDelegate.application(
      UIApplication.shared,
      continue: userActivity,
      restorationHandler: { _ in })
  }
}
`;

function patchAppDelegate(contents) {
  if (contents.includes(MARKER)) {
    return contents;
  }

  if (contents.includes('ExpoAppSceneDelegate') || contents.includes('class SceneDelegate')) {
    throw new Error(
      'withIosSceneLifecycle: AppDelegate already has scene support. Remove this plugin after upgrading to Expo SDK 57+ with enableSceneSupport, or SDK 58+.',
    );
  }

  if (!contents.includes(WINDOW_BLOCK)) {
    throw new Error(
      'withIosSceneLifecycle: the Expo SDK 54 window block was not found in AppDelegate.swift. ' +
        'If another plugin edited it, update this plugin; if Expo already adopted UIScene, remove this plugin.',
    );
  }

  let next = contents.replace(
    WINDOW_BLOCK,
    '    // Window + React Native startup happens in SceneDelegate (iOS 27 / Xcode 27).\n',
  );

  if (!next.includes('import EXDevLauncher')) {
    next = next.replace(
      'import ReactAppDependencyProvider\n',
      `import ReactAppDependencyProvider\n${DEBUG_IMPORT}`,
    );
  }

  if (!next.includes('didStartReactNative')) {
    next = next.replace(
      '  var reactNativeFactory: RCTReactNativeFactory?\n',
      '  var reactNativeFactory: RCTReactNativeFactory?\n' +
        '  /// Ensures React Native / Dev Launcher start only once across Duo cover+inner scenes.\n' +
        '  var didStartReactNative = false\n',
    );
  }

  if (!next.includes('configurationForConnecting')) {
    // Insert before Linking API open-url override when present.
    const linkingMarker = '  // Linking API\n';
    if (next.includes(linkingMarker)) {
      next = next.replace(linkingMarker, `${SCENE_CONFIG_METHOD}\n${linkingMarker}`);
    } else {
      // Fallback: append before the closing brace of AppDelegate.
      next = next.replace(
        /^}$/m,
        `${SCENE_CONFIG_METHOD}}\n`,
      );
    }
  }

  return next + SCENE_DELEGATE;
}

function withIosSceneLifecycle(config) {
  config = withInfoPlist(config, (mod) => {
    mod.modResults.UIApplicationSceneManifest = {
      // Duo can host more than one window on the inner display.
      UIApplicationSupportsMultipleScenes: true,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'Default Configuration',
            // @objc(SceneDelegate) — avoid PRODUCT_MODULE_NAME lookup failures.
            UISceneDelegateClassName: 'SceneDelegate',
          },
        ],
      },
    };
    return mod;
  });

  return withAppDelegate(config, (mod) => {
    if (mod.modResults.language !== 'swift') {
      throw new Error('withIosSceneLifecycle expects a Swift AppDelegate.');
    }
    mod.modResults.contents = patchAppDelegate(mod.modResults.contents);
    return mod;
  });
}

module.exports = withIosSceneLifecycle;
module.exports.patchAppDelegate = patchAppDelegate;
