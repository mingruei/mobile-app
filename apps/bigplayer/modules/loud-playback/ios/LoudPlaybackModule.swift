import AVFoundation
import ExpoModulesCore

public class LoudPlaybackModule: Module {
  private let engine = AVAudioEngine()
  private let player = AVAudioPlayerNode()
  private let eq = AVAudioUnitEQ(numberOfBands: 1)
  private var audioFile: AVAudioFile?
  private var durationSeconds: Double = 0
  private var startFrame: AVAudioFramePosition = 0
  private var scheduleGeneration = 0
  private var didAttach = false
  private var wantsPlaying = false

  public func definition() -> ModuleDefinition {
    Name("LoudPlayback")
    Events("onEnded")

    AsyncFunction("load") { (uri: String, volume: Double) in
      try self.load(uri: uri, volume: volume)
    }

    AsyncFunction("play") {
      try self.play()
    }

    AsyncFunction("pause") {
      self.pause()
    }

    AsyncFunction("unload") {
      self.unload()
    }

    AsyncFunction("setVolume") { (volume: Double) in
      self.player.volume = Float(max(0, min(1, volume)))
    }

    AsyncFunction("seek") { (seconds: Double) in
      try self.seek(to: seconds)
    }

    AsyncFunction("getStatus") { () -> [String: Any] in
      return self.status()
    }
  }

  private func load(uri: String, volume: Double) throws {
    unload()
    let file = try AVAudioFile(forReading: url(from: uri))
    audioFile = file
    durationSeconds = Double(file.length) / file.processingFormat.sampleRate
    player.volume = Float(max(0, min(1, volume)))
    attachIfNeeded()
    engine.connect(player, to: eq, format: file.processingFormat)
    engine.connect(eq, to: engine.mainMixerNode, format: file.processingFormat)
    try activateSession()
    try startEngine()
    startFrame = 0
    try schedule(from: 0)
  }

  private func play() throws {
    guard audioFile != nil else { return }
    try activateSession()
    try startEngine()
    if !player.isPlaying {
      player.play()
    }
    wantsPlaying = true
  }

  private func pause() {
    wantsPlaying = false
    if player.isPlaying {
      player.pause()
    }
  }

  private func unload() {
    wantsPlaying = false
    scheduleGeneration += 1
    player.stop()
    player.reset()
    audioFile = nil
    durationSeconds = 0
    startFrame = 0
  }

  private func seek(to seconds: Double) throws {
    guard audioFile != nil else { return }
    let clamped = max(0, min(seconds, durationSeconds))
    let wasPlaying = wantsPlaying || player.isPlaying
    try schedule(from: clamped)
    if wasPlaying {
      try play()
    }
  }

  private func schedule(from seconds: Double) throws {
    guard let file = audioFile else { return }
    scheduleGeneration += 1
    let generation = scheduleGeneration
    let sampleRate = file.processingFormat.sampleRate
    let frame = AVAudioFramePosition((seconds * sampleRate).rounded(.down))
    let remaining = max(0, file.length - frame)
    startFrame = frame

    player.stop()
    player.reset()

    guard remaining > 0 else {
      emitEnded(generation: generation)
      return
    }

    player.scheduleSegment(
      file,
      startingFrame: frame,
      frameCount: AVAudioFrameCount(remaining),
      at: nil
    ) { [weak self] in
      DispatchQueue.main.async {
        self?.emitEnded(generation: generation)
      }
    }
  }

  private func emitEnded(generation: Int) {
    guard generation == scheduleGeneration, audioFile != nil, wantsPlaying else { return }
    wantsPlaying = false
    sendEvent("onEnded", [:])
  }

  private func status() -> [String: Any] {
    return [
      "isLoaded": audioFile != nil,
      "isPlaying": player.isPlaying,
      "positionMillis": currentTime() * 1000,
      "durationMillis": durationSeconds * 1000,
    ]
  }

  private func currentTime() -> Double {
    guard let file = audioFile else { return 0 }
    let sampleRate = file.processingFormat.sampleRate
    if let nodeTime = player.lastRenderTime,
       let playerTime = player.playerTime(forNodeTime: nodeTime) {
      return max(0, min(durationSeconds, Double(startFrame + playerTime.sampleTime) / sampleRate))
    }
    return max(0, min(durationSeconds, Double(startFrame) / sampleRate))
  }

  private func attachIfNeeded() {
    guard !didAttach else { return }
    eq.globalGain = 9
    if !eq.bands.isEmpty {
      eq.bands[0].bypass = true
    }
    engine.attach(player)
    engine.attach(eq)
    didAttach = true
  }

  private func startEngine() throws {
    if !engine.isRunning {
      try engine.start()
    }
  }

  private func activateSession() throws {
    let session = AVAudioSession.sharedInstance()
    try session.setCategory(.playback, mode: .default, options: [])
    try session.setActive(true)
  }

  private func url(from uri: String) -> URL {
    if let parsed = URL(string: uri), parsed.scheme != nil {
      return parsed
    }
    return URL(fileURLWithPath: uri)
  }
}
