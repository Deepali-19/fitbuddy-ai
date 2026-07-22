export const voicePromptMessages = {
  voice_on: 'Voice coaching is on.',
  voice_test: 'This is FitBuddy voice test.',
  camera_start_failed: 'Camera could not start. Please allow permission in Chrome.',
  pose_loading: 'Pose tracking is still loading. Please wait a moment.',
  camera_still_blocked: 'Camera is still blocked. Please allow camera access in Chrome.',
  squats_started: 'Squats workout started.',
  pushups_started: 'Push-ups workout started.',
  situps_started: 'Sit-ups workout started.',
  lunges_started: 'Lunges workout started.',
  jumping_jacks_started: 'Jumping Jacks workout started.',
  plank_started: 'Plank workout started.',
  stand_in_frame: 'Stand fully inside the camera so FitBuddy can read your posture.',
  squat_green: 'Great squat depth. Keep driving through your heels.',
  squat_yellow: 'Go a little lower and keep your chest up.',
  squat_red: 'You are not going low enough. Bend the knees more.',
  pushup_green: 'Nice body line. Lower with control.',
  pushup_yellow: 'Keep the core tighter and lower a bit more.',
  pushup_red: 'Your hips are breaking the body line. Straighten the plank position.',
  situp_green: 'Good sit-up. Keep the knees bent and curl up with control.',
  situp_yellow: 'Keep the knees bent and come a little higher.',
  situp_red: 'Bend your knees more and lift your chest toward your thighs.',
  lunge_green: 'Good lunge depth and balance. Stay steady.',
  lunge_yellow: 'Try a wider stance and keep the torso more upright.',
  lunge_red: 'Step longer and bend deeper to complete the lunge.',
  jumping_jack_green: 'Strong full-body rhythm. Keep it going.',
  jumping_jack_yellow: 'Open your arms and feet a little wider.',
  jumping_jack_red: 'Raise the arms higher and jump the feet wider.',
  plank_green: 'Great plank line. Breathe and stay steady.',
  plank_yellow: 'Lift your hips slightly to level the body.',
  plank_red: 'Your hips are dropping. Tighten the core now.',
}

export const voicePromptMessageToPath = Object.fromEntries(
  Object.entries(voicePromptMessages).map(([key, message]) => [message, `/voice/${key}.wav`]),
)

export function getVoiceClipPath(message) {
  return voicePromptMessageToPath[message] || null
}
