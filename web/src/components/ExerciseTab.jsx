import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { ArrowLeft, Dumbbell, Play, Square, TimerReset } from 'lucide-react'
import {
  analyzeExercisePose,
  estimateWorkoutCalories,
  exercises,
  formatDuration,
  getTodayKey,
  makeId,
  skeletonConnections,
} from '../lib/fitbuddy'
import { loadPoseLandmarker } from '../lib/poseRuntime'
import { getVoiceClipPath } from '../lib/voicePrompts'

export default function ExerciseTab({ onExit, onSaveWorkout }) {
  const [selectedExercise, setSelectedExercise] = useState(exercises[0])
  const [sessionExercise, setSessionExercise] = useState(null)
  const [sessionState, setSessionState] = useState('idle')
  const [sessionSummary, setSessionSummary] = useState(null)
  const [elapsedSeconds, setElapsedSeconds] = useState(0)
  const [repCount, setRepCount] = useState(0)
  const [holdSeconds, setHoldSeconds] = useState(0)
  const [stage, setStage] = useState('ready')
  const [coachState, setCoachState] = useState(selectedExercise.coachNotes[0])
  const [cameraError, setCameraError] = useState('')
  const [cameraReady, setCameraReady] = useState(false)
  const [, setCameraStarting] = useState(false)
  const [sessionNotice, setSessionNotice] = useState('')
  const [poseReady, setPoseReady] = useState(false)
  const [poseVisible, setPoseVisible] = useState(false)
  const [voiceEnabled, setVoiceEnabled] = useState(true)
  const [voiceNotice, setVoiceNotice] = useState('')
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const poseLandmarkerRef = useRef(null)
  const animationFrameRef = useRef(null)
  const intervalRef = useRef(null)
  const lastVideoTimeRef = useRef(-1)
  const stageRef = useRef('ready')
  const sessionStateRef = useRef('idle')
  const selectedExerciseRef = useRef(selectedExercise)
  const sessionExerciseRef = useRef(null)
  const holdSecondsRef = useRef(0)
  const repCountRef = useRef(0)
  const currentAnalysisRef = useRef(selectedExercise.coachNotes[0])
  const formScoreRef = useRef(50)
  const audioContextRef = useRef(null)
  const audioBufferCacheRef = useRef(new Map())
  const activeAudioSourceRef = useRef(null)
  const lastSpokenTextRef = useRef('')
  const lastSpokenAtRef = useRef(0)
  const stageCandidateRef = useRef('ready')
  const stageCandidateFramesRef = useRef(0)
  const lastRepAtRef = useRef(0)

  function getAudioContextInstance() {
    if (typeof window === 'undefined') {
      return null
    }

    const AudioContextCtor = window.AudioContext || window.webkitAudioContext
    if (!AudioContextCtor) {
      return null
    }

    if (!audioContextRef.current) {
      audioContextRef.current = new AudioContextCtor()
    }

    return audioContextRef.current
  }

  async function playVoiceClip(message) {
    const clipPath = getVoiceClipPath(message)
    const context = getAudioContextInstance()
    if (!clipPath || !context || typeof window === 'undefined') {
      return false
    }

    if (context.state === 'suspended') {
      await context.resume()
    }

    let audioBuffer = audioBufferCacheRef.current.get(clipPath)
    if (!audioBuffer) {
      const response = await fetch(clipPath, { cache: 'no-store' })
      if (!response.ok) {
        return false
      }

      const arrayBuffer = await response.arrayBuffer()
      audioBuffer = await context.decodeAudioData(arrayBuffer.slice(0))
      audioBufferCacheRef.current.set(clipPath, audioBuffer)
    }

    activeAudioSourceRef.current?.stop()
    const source = context.createBufferSource()
    source.buffer = audioBuffer
    source.connect(context.destination)
    source.onended = () => {
      if (activeAudioSourceRef.current === source) {
        activeAudioSourceRef.current = null
      }
    }
    activeAudioSourceRef.current = source
    source.start(0)
    setVoiceNotice('')
    return true
  }

  function getTonePattern(message) {
    if (message.includes('started') || message.includes('Voice coaching is on')) {
      return [660, 880]
    }
    if (message.includes('Great') || message.includes('Good') || message.includes('Strong')) {
      return [880, 988]
    }
    if (message.includes('little') || message.includes('higher') || message.includes('wider') || message.includes('tighter')) {
      return [554, 494]
    }
    if (message.includes('not') || message.includes('blocked') || message.includes('allow') || message.includes('dropping')) {
      return [320, 240, 320]
    }
    return [740]
  }

  async function playToneCue(message) {
    const context = getAudioContextInstance()
    if (!context) {
      return false
    }
    if (context.state === 'suspended') {
      await context.resume()
    }

    const pattern = getTonePattern(message)
    const startAt = context.currentTime + 0.02

    pattern.forEach((frequency, index) => {
      const oscillator = context.createOscillator()
      const gainNode = context.createGain()
      const noteStart = startAt + index * 0.16
      const noteEnd = noteStart + 0.12

      oscillator.type = 'sine'
      oscillator.frequency.value = frequency
      gainNode.gain.setValueAtTime(0.0001, noteStart)
      gainNode.gain.exponentialRampToValueAtTime(0.18, noteStart + 0.02)
      gainNode.gain.exponentialRampToValueAtTime(0.0001, noteEnd)

      oscillator.connect(gainNode)
      gainNode.connect(context.destination)
      oscillator.start(noteStart)
      oscillator.stop(noteEnd)
    })

    setVoiceNotice(`Sound cue played: ${message}`)
    return true
  }

  async function speakMessage(message, { force = false } = {}) {
    if ((!voiceEnabled && !force) || !message) {
      return false
    }

    const clipPlayed = await playVoiceClip(message).catch(() => false)
    if (clipPlayed) {
      lastSpokenTextRef.current = message
      return true
    }

    const tonePlayed = await playToneCue(message)
    if (tonePlayed) {
      setVoiceNotice(`Voice fallback sound: ${message}`)
      lastSpokenTextRef.current = message
      return true
    }
    return false
  }

  async function speakSystemMessage(message) {
    await speakMessage(message)
  }

  function handleVoiceToggle() {
    const hasAudio = typeof window !== 'undefined' && Boolean(window.AudioContext || window.webkitAudioContext)

    if (!hasAudio) {
      setVoiceNotice('Voice assistant is not supported in this browser.')
      setVoiceEnabled(false)
      return
    }

    if (voiceEnabled) {
      activeAudioSourceRef.current?.stop()
      setVoiceEnabled(false)
      setVoiceNotice('Voice coaching is off.')
      return
    }

    void speakMessage('Voice coaching is on.', { force: true })
    setVoiceEnabled(true)
    setVoiceNotice('Voice coaching is on.')
  }

  function stopCameraStream({ keepNotice = true } = {}) {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }

    if (videoRef.current) {
      videoRef.current.pause()
      videoRef.current.srcObject = null
      videoRef.current.onloadedmetadata = null
    }

    if (canvasRef.current) {
      const context = canvasRef.current.getContext('2d')
      context?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height)
    }

    lastVideoTimeRef.current = -1
    setCameraReady(false)
    setCameraStarting(false)
    setPoseVisible(false)

    if (!keepNotice) {
      setSessionNotice('')
    }
  }

  async function openCameraStream() {
    if (streamRef.current && cameraReady) {
      return true
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('This browser does not support camera access here.')
      return false
    }

    setCameraStarting(true)
    setCameraError('')
    setPoseVisible(false)

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      })

      streamRef.current = stream

      if (!videoRef.current) {
        setCameraStarting(false)
        return false
      }

      videoRef.current.srcObject = stream

      return await new Promise((resolve) => {
        videoRef.current.onloadedmetadata = async () => {
          await videoRef.current?.play().catch(() => {})
          setCameraReady(true)
          setCameraStarting(false)
          setCameraError('')
          resolve(true)
        }
      })
    } catch {
      setCameraStarting(false)
      setCameraError(
        'Camera permission is blocked. Click the camera icon in Chrome near localhost, choose Allow, then press Start again.',
      )
      return false
    }
  }

  useEffect(() => {
    stopCameraStream()
    setCoachState(selectedExercise.coachNotes[0])
    setSessionExercise(null)
    setRepCount(0)
    setHoldSeconds(0)
    setElapsedSeconds(0)
    setStage('ready')
    setSessionState('idle')
    setSessionSummary(null)
    setSessionNotice('')
    setVoiceNotice('')
    stageRef.current = 'ready'
    repCountRef.current = 0
    holdSecondsRef.current = 0
    currentAnalysisRef.current = selectedExercise.coachNotes[0]
    formScoreRef.current = 50
    selectedExerciseRef.current = selectedExercise
    sessionExerciseRef.current = null
    stageCandidateRef.current = 'ready'
    stageCandidateFramesRef.current = 0
    lastRepAtRef.current = 0
  }, [selectedExercise])

  useEffect(() => {
    sessionStateRef.current = sessionState
  }, [sessionState])

  useEffect(() => {
    let cancelled = false

    async function initializePoseModel() {
      try {
        const poseLandmarker = await loadPoseLandmarker()

        if (cancelled) {
          poseLandmarker.close()
          return
        }

        poseLandmarkerRef.current = poseLandmarker
        setPoseReady(true)
      } catch {
        setCameraError('Camera started, but the pose model could not load. Check your internet once and refresh.')
      }
    }

    initializePoseModel()
    getAudioContextInstance()

    return () => {
      cancelled = true
      activeAudioSourceRef.current?.stop()
      poseLandmarkerRef.current?.close()
      poseLandmarkerRef.current = null
    }
  }, [])

  useEffect(
    () => () => {
      activeAudioSourceRef.current?.stop()
      stopCameraStream()
    },
    [],
  )

  const handleCoachVoice = useEffectEvent((message) => {
    void speakMessage(message).then((didSpeak) => {
      if (!didSpeak) {
        return
      }
      lastSpokenTextRef.current = message
      lastSpokenAtRef.current = Date.now()
    })
  })

  useEffect(() => {
    if (!voiceEnabled || sessionState !== 'running' || !coachState.text) {
      return
    }

    const now = Date.now()
    if (lastSpokenTextRef.current === coachState.text && now - lastSpokenAtRef.current < 4500) {
      return
    }

    const timer = window.setTimeout(() => {
      handleCoachVoice(coachState.text)
    }, 160)

    return () => window.clearTimeout(timer)
  }, [coachState.text, sessionState, voiceEnabled])

  useEffect(() => {
    if (sessionState !== 'running') {
      window.clearInterval(intervalRef.current)
      return undefined
    }

    intervalRef.current = window.setInterval(() => {
      const activeExercise = sessionExerciseRef.current || selectedExerciseRef.current
      setElapsedSeconds((seconds) => seconds + 1)
      if (activeExercise.repMode === 'hold' && currentAnalysisRef.current.posture !== 'red') {
        holdSecondsRef.current += 1
        setHoldSeconds(holdSecondsRef.current)
      }
    }, 1000)

    return () => window.clearInterval(intervalRef.current)
  }, [sessionState])

  useEffect(() => {
    if (!cameraReady || !poseReady || !videoRef.current || !canvasRef.current || !poseLandmarkerRef.current) {
      return undefined
    }

    const video = videoRef.current
    const canvas = canvasRef.current
    const context = canvas.getContext('2d')

    function renderPose() {
      if (!poseLandmarkerRef.current || !context) {
        return
      }

      if (video.readyState >= 2) {
        const displayWidth = Math.max(1, Math.round(canvas.clientWidth || video.videoWidth))
        const displayHeight = Math.max(1, Math.round(canvas.clientHeight || video.videoHeight))
        if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
          canvas.width = displayWidth
          canvas.height = displayHeight
        }

        const nowInMs = performance.now()
        if (lastVideoTimeRef.current !== video.currentTime) {
          lastVideoTimeRef.current = video.currentTime
          const result = poseLandmarkerRef.current.detectForVideo(video, nowInMs)
          const landmarks = result.landmarks?.[0] || []
          setPoseVisible(landmarks.length > 0)
          const activeExercise = sessionExerciseRef.current || selectedExerciseRef.current
          const analysis = analyzeExercisePose(activeExercise.id, landmarks)

          currentAnalysisRef.current = analysis
          formScoreRef.current = analysis.formScore
          setCoachState(analysis)
          const previousStableStage = stageRef.current
          let stableStage = previousStableStage

          if (analysis.stage === previousStableStage) {
            stageCandidateRef.current = analysis.stage
            stageCandidateFramesRef.current = 0
          } else if (analysis.stage === stageCandidateRef.current) {
            stageCandidateFramesRef.current += 1
            if (stageCandidateFramesRef.current >= 2) {
              stableStage = analysis.stage
              stageRef.current = analysis.stage
              stageCandidateFramesRef.current = 0
            }
          } else {
            stageCandidateRef.current = analysis.stage
            stageCandidateFramesRef.current = 1
          }

          setStage(stableStage)

          if (sessionStateRef.current === 'running' && activeExercise.repMode === 'reps') {
            const previousStage = previousStableStage
            const nextStage = stableStage

            const shouldCountStandardRep = previousStage === 'down' && nextStage === 'up'
            const shouldCountJackRep = activeExercise.id === 'jumping-jack' && previousStage === 'open' && nextStage === 'closed'
            const cooldownMs = activeExercise.id === 'jumping-jack' ? 500 : 850
            const now = Date.now()

            if ((shouldCountStandardRep || shouldCountJackRep) && analysis.posture !== 'red' && now - lastRepAtRef.current > cooldownMs) {
              repCountRef.current += 1
              setRepCount(repCountRef.current)
              lastRepAtRef.current = now
            }
          }

          drawPoseOnCanvas(context, landmarks, {
            canvasHeight: canvas.height,
            canvasWidth: canvas.width,
            focus: analysis.focus,
            tone: analysis.posture,
            videoHeight: video.videoHeight,
            videoWidth: video.videoWidth,
          })
        }
      }

      animationFrameRef.current = window.requestAnimationFrame(renderPose)
    }

    animationFrameRef.current = window.requestAnimationFrame(renderPose)

    return () => {
      window.cancelAnimationFrame(animationFrameRef.current)
    }
  }, [cameraReady, poseReady])

  useEffect(() => {
    if (sessionState === 'paused' || sessionState === 'idle') {
      activeAudioSourceRef.current?.stop()
      if (audioContextRef.current?.state === 'running') {
        void audioContextRef.current.suspend()
      }
    }
  }, [sessionState])

  async function startWorkout() {
    setSessionSummary(null)
    setSessionNotice('')

    const cameraOpened = await openCameraStream()
    if (!cameraOpened) {
      setSessionNotice('Camera could not start. Allow permission in Chrome, then press Start again.')
      void speakSystemMessage('Camera could not start. Please allow permission in Chrome.')
      return
    }

    if (!poseReady) {
      setSessionNotice('Camera is ready. Pose tracking is still loading. Wait a moment, then press Start again.')
      void speakSystemMessage('Pose tracking is still loading. Please wait a moment.')
      return
    }

    const exerciseForSession = selectedExercise
    setSessionExercise(exerciseForSession)
    sessionExerciseRef.current = exerciseForSession
    setSessionState('running')
    stageRef.current = stage
    stageCandidateRef.current = stage
    stageCandidateFramesRef.current = 0
    setVoiceNotice(voiceEnabled ? 'Workout voice coaching is active.' : 'Voice coaching is off.')
    if (voiceEnabled) {
      void speakMessage(`${exerciseForSession.label} workout started.`)
    }
  }

  function pauseWorkout() {
    setSessionState('paused')
  }

  async function stopWorkout() {
    if (elapsedSeconds === 0) {
      stopCameraStream({ keepNotice: false })
      setSessionExercise(null)
      sessionExerciseRef.current = null
      setSessionState('idle')
      return
    }

    const exerciseForSession = sessionExerciseRef.current || selectedExercise
    const finalRepCount = repCountRef.current
    const finalHoldSeconds = holdSecondsRef.current
    const caloriesBurned = estimateWorkoutCalories(exerciseForSession.id, elapsedSeconds, finalRepCount)
    const formScore = formScoreRef.current

    const workoutRecord = {
      id: makeId('workout'),
      exerciseType: exerciseForSession.label,
      date: getTodayKey(),
      startTime: new Date(Date.now() - elapsedSeconds * 1000).toISOString(),
      endTime: new Date().toISOString(),
      duration: elapsedSeconds,
      caloriesBurned,
      totalReps: exerciseForSession.repMode === 'reps' ? finalRepCount : 0,
      holdTime: exerciseForSession.repMode === 'hold' ? finalHoldSeconds : 0,
      averageFormScore: formScore,
      mistakesDetected: [currentAnalysisRef.current.text],
      aiFeedbackSummary: currentAnalysisRef.current.text,
      sessionStatus: 'completed',
    }

    const saveResult = await onSaveWorkout(workoutRecord)

    setSessionNotice(saveResult?.message || `Workout saved: ${exerciseForSession.label} for ${formatDuration(elapsedSeconds)}.`)
    setSessionSummary({
      averageFormScore: formScore,
      caloriesBurned,
      duration: elapsedSeconds,
      exerciseType: exerciseForSession.label,
      feedback: currentAnalysisRef.current.text,
      holdTime: exerciseForSession.repMode === 'hold' ? finalHoldSeconds : 0,
      reps: exerciseForSession.repMode === 'reps' ? finalRepCount : 0,
    })
    setSessionExercise(null)
    sessionExerciseRef.current = null
    setSessionState('idle')
    setElapsedSeconds(0)
    setRepCount(0)
    setHoldSeconds(0)
    setStage('ready')
    stopCameraStream()
    stageRef.current = 'ready'
    repCountRef.current = 0
    holdSecondsRef.current = 0
    stageCandidateRef.current = 'ready'
    stageCandidateFramesRef.current = 0
    lastRepAtRef.current = 0
  }

  async function retryCamera() {
    stopCameraStream({ keepNotice: false })
    const cameraOpened = await openCameraStream()
    if (!cameraOpened) {
      void speakSystemMessage('Camera is still blocked. Please allow camera access in Chrome.')
    }
  }

  const showLiveCamera = sessionState === 'running' || sessionState === 'paused'
  const showSummaryOverlay = Boolean(sessionSummary)
  const showIdlePanel = !showLiveCamera && !sessionSummary
  const displayStage = showLiveCamera ? stage : 'ready'
  const activeExercise = sessionExercise || selectedExercise

  return (
    <section className={`exercise-screen ${showLiveCamera ? 'is-live' : 'is-idle'}`}>
      <button type="button" className="exercise-exit-button glass-overlay" onClick={onExit}>
        <ArrowLeft size={18} />
        Exit Workout
      </button>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`camera-layer ${cameraReady && showLiveCamera ? 'is-visible' : 'is-hidden'}`}
      />
      {!cameraReady ? <div className="camera-fallback"></div> : null}
      <canvas ref={canvasRef} className={`pose-canvas ${showLiveCamera ? 'is-visible' : 'is-hidden'}`} />
      <div className={`camera-overlay ${showLiveCamera ? 'is-live' : 'is-idle'}`}></div>
      {showLiveCamera ? <FullBodyGuide /> : null}
      {showLiveCamera && !poseVisible ? <GuideSkeleton cameraBlocked={Boolean(cameraError)} /> : null}
      {showSummaryOverlay ? (
        <div className="exercise-state-overlay">
          <div className="exercise-summary-card glass-overlay">
            <p className="eyebrow">Session Summary</p>
            <h2>{sessionSummary.exerciseType}</h2>
            <div className="summary-list compact-summary">
              <div>
                <strong>{formatDuration(sessionSummary.duration)}</strong>
                <span>Duration</span>
              </div>
              <div>
                <strong>{sessionSummary.reps > 0 ? sessionSummary.reps : sessionSummary.holdTime}</strong>
                <span>{sessionSummary.reps > 0 ? 'Reps' : 'Hold Sec'}</span>
              </div>
              <div>
                <strong>{sessionSummary.caloriesBurned}</strong>
                <span>Calories</span>
              </div>
            </div>
            <div className="summary-list compact-summary summary-list-tight">
              <div>
                <strong>{sessionSummary.averageFormScore}</strong>
                <span>Form Score</span>
              </div>
            </div>
            <p className="exercise-state-copy">{sessionSummary.feedback}</p>
            <button type="button" className="primary-button" onClick={() => setSessionSummary(null)}>
              Done
            </button>
          </div>
        </div>
      ) : null}

      <div className="exercise-top-strip glass-overlay">
        <div className="exercise-selector-wrap">
          <p className="eyebrow">Select Exercise</p>
          <label className="exercise-select-field">
            <span className="sr-only">Exercise type</span>
            <select
              value={selectedExercise.id}
              disabled={showLiveCamera}
              onChange={(event) =>
                setSelectedExercise(exercises.find((exercise) => exercise.id === event.target.value) || exercises[0])
              }
            >
              {exercises.map((exercise) => (
                <option key={exercise.id} value={exercise.id}>
                  {exercise.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      <div className="exercise-right-panel glass-overlay">
        <div className="card-heading">
          <div>
            <p className="eyebrow">Workout Side Panel</p>
            <h3>{activeExercise.label}</h3>
          </div>
          <Dumbbell size={20} />
        </div>

        <button type="button" className="voice-toggle" onClick={handleVoiceToggle}>
          Voice: {voiceEnabled ? 'On' : 'Off'}
        </button>
        {voiceNotice ? <p className="camera-success">{voiceNotice}</p> : null}

        <div className="summary-list compact-summary">
          <div>
            <strong>{activeExercise.repMode === 'hold' ? holdSeconds : repCount}</strong>
            <span>{activeExercise.repMode === 'hold' ? 'Hold Sec' : 'Reps'}</span>
          </div>
          <div>
            <strong>{displayStage}</strong>
            <span>Stage</span>
          </div>
          <div>
            <strong>{formatDuration(elapsedSeconds)}</strong>
            <span>Time</span>
          </div>
        </div>

        <div className={`posture-box tone-${coachState.posture}`}>
          <strong>{coachState.posture.toUpperCase()}</strong>
          <p>{coachState.text}</p>
        </div>

        {showIdlePanel ? (
          <div className="exercise-idle-note">
            <strong>How to begin</strong>
            <p>Select the exercise, place your laptop or camera far enough to show your full body, then press Start.</p>
          </div>
        ) : null}

        {cameraError ? <p className="camera-error">{cameraError}</p> : null}
        {cameraError ? (
          <button type="button" className="secondary-button retry-button" onClick={retryCamera}>
            Retry Camera
          </button>
        ) : null}
        {sessionNotice ? <p className="camera-success">{sessionNotice}</p> : null}
      </div>

      <div className="exercise-controls glass-overlay">
        <button type="button" className="round-control" onClick={startWorkout}>
          <Play size={18} />
          Start
        </button>
        <button type="button" className="round-control" onClick={pauseWorkout}>
          <TimerReset size={18} />
          Pause
        </button>
        <button type="button" className="round-control stop" onClick={stopWorkout}>
          <Square size={18} />
          Stop
        </button>
      </div>
    </section>
  )
}

function GuideSkeleton({ cameraBlocked }) {
  return (
    <div className="guide-skeleton" aria-hidden="true">
      <div className="guide-badge">{cameraBlocked ? 'Camera access needed' : 'Stand in the center'}</div>
      <svg viewBox="0 0 240 360" className="guide-skeleton-svg">
        <line x1="120" y1="46" x2="120" y2="88" />
        <line x1="84" y1="88" x2="156" y2="88" />
        <line x1="84" y1="88" x2="64" y2="138" />
        <line x1="64" y1="138" x2="52" y2="188" />
        <line x1="156" y1="88" x2="176" y2="138" />
        <line x1="176" y1="138" x2="188" y2="188" />
        <line x1="120" y1="88" x2="98" y2="172" />
        <line x1="120" y1="88" x2="142" y2="172" />
        <line x1="98" y1="172" x2="92" y2="246" />
        <line x1="142" y1="172" x2="148" y2="246" />
        <line x1="92" y1="246" x2="88" y2="322" />
        <line x1="148" y1="246" x2="152" y2="322" />
        {[
          [120, 32],
          [84, 88],
          [156, 88],
          [64, 138],
          [176, 138],
          [52, 188],
          [188, 188],
          [98, 172],
          [142, 172],
          [92, 246],
          [148, 246],
          [88, 322],
          [152, 322],
        ].map(([x, y], index) => (
          <circle key={`${x}-${y}-${index}`} cx={x} cy={y} r="7" />
        ))}
      </svg>
      <p className="guide-text">
        {cameraBlocked
          ? 'Allow camera access in Chrome, then tap Retry Camera. After that, stand in the center so FitBuddy can track your full body.'
          : 'Stand in the center and step back slightly so your full body from head to feet appears inside the camera view.'}
      </p>
    </div>
  )
}

function FullBodyGuide() {
  return (
    <div className="body-frame-guide" aria-hidden="true">
      <div className="body-frame-box"></div>
    </div>
  )
}

function getVideoFrameMetrics(videoWidth, videoHeight, canvasWidth, canvasHeight) {
  const videoAspect = videoWidth / videoHeight
  const canvasAspect = canvasWidth / canvasHeight

  if (videoAspect > canvasAspect) {
    const drawWidth = canvasWidth
    const drawHeight = drawWidth / videoAspect
    return {
      drawHeight,
      drawWidth,
      offsetX: 0,
      offsetY: (canvasHeight - drawHeight) / 2,
    }
  }

  const drawHeight = canvasHeight
  const drawWidth = drawHeight * videoAspect
  return {
    drawHeight,
    drawWidth,
    offsetX: (canvasWidth - drawWidth) / 2,
    offsetY: 0,
  }
}

function drawPoseOnCanvas(context, landmarks, metrics) {
  const { canvasHeight, canvasWidth, focus, tone, videoHeight, videoWidth } = metrics
  context.clearRect(0, 0, canvasWidth, canvasHeight)

  if (!landmarks?.length) {
    return
  }

  const { drawHeight, drawWidth, offsetX, offsetY } = getVideoFrameMetrics(
    videoWidth,
    videoHeight,
    canvasWidth,
    canvasHeight,
  )
  const toneColor = tone === 'green' ? '#22C55E' : tone === 'yellow' ? '#F5B942' : '#EF4444'
  const focusIndexes = {
    knee: [25, 26, 27, 28],
    shoulder: [11, 12, 13, 14],
    elbow: [13, 14, 15, 16],
    hip: [23, 24, 25, 26],
    back: [11, 12, 23, 24],
    ankle: [27, 28],
  }

  const highlighted = new Set(focusIndexes[focus] || [])
  const bodyIndexes = new Set(skeletonConnections.flat())
  context.save()
  context.lineWidth = 6
  context.lineCap = 'round'
  context.strokeStyle = 'rgba(255,255,255,0.84)'

  skeletonConnections.forEach(([startIndex, endIndex]) => {
    const start = landmarks[startIndex]
    const end = landmarks[endIndex]
    if (!start || !end) {
      return
    }

    context.beginPath()
    context.moveTo(offsetX + start.x * drawWidth, offsetY + start.y * drawHeight)
    context.lineTo(offsetX + end.x * drawWidth, offsetY + end.y * drawHeight)
    context.stroke()
  })

  landmarks.forEach((landmark, index) => {
    if (!bodyIndexes.has(index)) {
      return
    }
    if (landmark.visibility !== undefined && landmark.visibility < 0.4) {
      return
    }

    context.beginPath()
    context.fillStyle = highlighted.has(index) ? toneColor : 'rgba(255,255,255,0.95)'
    context.arc(
      offsetX + landmark.x * drawWidth,
      offsetY + landmark.y * drawHeight,
      highlighted.has(index) ? 10 : 6,
      0,
      Math.PI * 2,
    )
    context.fill()
  })
  context.restore()
}
