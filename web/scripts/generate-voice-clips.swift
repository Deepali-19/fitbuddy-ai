import AVFoundation
import Foundation

let messages: [(String, String)] = [
  ("voice_on", "Voice coaching is on."),
  ("voice_test", "This is FitBuddy voice test."),
  ("camera_start_failed", "Camera could not start. Please allow permission in Chrome."),
  ("pose_loading", "Pose tracking is still loading. Please wait a moment."),
  ("camera_still_blocked", "Camera is still blocked. Please allow camera access in Chrome."),
  ("squats_started", "Squats workout started."),
  ("pushups_started", "Push-ups workout started."),
  ("situps_started", "Sit-ups workout started."),
  ("lunges_started", "Lunges workout started."),
  ("jumping_jacks_started", "Jumping Jacks workout started."),
  ("plank_started", "Plank workout started."),
  ("stand_in_frame", "Stand fully inside the camera so FitBuddy can read your posture."),
  ("squat_green", "Great squat depth. Keep driving through your heels."),
  ("squat_yellow", "Go a little lower and keep your chest up."),
  ("squat_red", "You are not going low enough. Bend the knees more."),
  ("pushup_green", "Nice body line. Lower with control."),
  ("pushup_yellow", "Keep the core tighter and lower a bit more."),
  ("pushup_red", "Your hips are breaking the body line. Straighten the plank position."),
  ("situp_green", "Good sit-up. Keep the knees bent and curl up with control."),
  ("situp_yellow", "Keep the knees bent and come a little higher."),
  ("situp_red", "Bend your knees more and lift your chest toward your thighs."),
  ("lunge_green", "Good lunge depth and balance. Stay steady."),
  ("lunge_yellow", "Try a wider stance and keep the torso more upright."),
  ("lunge_red", "Step longer and bend deeper to complete the lunge."),
  ("jumping_jack_green", "Strong full-body rhythm. Keep it going."),
  ("jumping_jack_yellow", "Open your arms and feet a little wider."),
  ("jumping_jack_red", "Raise the arms higher and jump the feet wider."),
  ("plank_green", "Great plank line. Breathe and stay steady."),
  ("plank_yellow", "Lift your hips slightly to level the body."),
  ("plank_red", "Your hips are dropping. Tighten the core now."),
]

guard CommandLine.arguments.count >= 2 else {
  fputs("Usage: swift generate-voice-clips.swift /absolute/output/dir\n", stderr)
  exit(1)
}

let outputDir = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
try FileManager.default.createDirectory(at: outputDir, withIntermediateDirectories: true)

func makeVoice() -> AVSpeechSynthesisVoice? {
  let preferredNames = ["Samantha", "Alex", "Victoria", "Ava"]
  let voices = AVSpeechSynthesisVoice.speechVoices()
  for name in preferredNames {
    if let match = voices.first(where: { $0.name == name }) {
      return match
    }
  }
  return AVSpeechSynthesisVoice(language: "en-US") ?? voices.first
}

let voice = makeVoice()

func synthesize(text: String, to outputURL: URL) throws {
  let utterance = AVSpeechUtterance(string: text)
  utterance.voice = voice
  utterance.rate = 0.5

  let synthesizer = AVSpeechSynthesizer()
  var audioFile: AVAudioFile?
  var writeError: Error?
  let semaphore = DispatchSemaphore(value: 0)

  synthesizer.write(utterance) { buffer in
    guard let pcmBuffer = buffer as? AVAudioPCMBuffer else {
      return
    }

    if pcmBuffer.frameLength == 0 {
      semaphore.signal()
      return
    }

    do {
      if audioFile == nil {
        audioFile = try AVAudioFile(
          forWriting: outputURL,
          settings: pcmBuffer.format.settings,
          commonFormat: pcmBuffer.format.commonFormat,
          interleaved: pcmBuffer.format.isInterleaved
        )
      }

      try audioFile?.write(from: pcmBuffer)
    } catch {
      writeError = error
      semaphore.signal()
    }
  }

  semaphore.wait()

  if let writeError {
    throw writeError
  }
}

for (key, text) in messages {
  let outputURL = outputDir.appendingPathComponent("\(key).caf")
  try synthesize(text: text, to: outputURL)
}

print("Generated \(messages.count) voice clips in \(outputDir.path)")
