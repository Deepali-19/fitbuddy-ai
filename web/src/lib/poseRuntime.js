const poseModelUrl =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task'
const poseWasmUrl = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'

async function createPoseLandmarker(delegate) {
  const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision')
  const vision = await FilesetResolver.forVisionTasks(poseWasmUrl)

  return PoseLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: poseModelUrl,
      delegate,
    },
    numPoses: 1,
    runningMode: 'VIDEO',
  })
}

export async function loadPoseLandmarker() {
  try {
    return await createPoseLandmarker('GPU')
  } catch {
    return createPoseLandmarker('CPU')
  }
}
