import { useEffect, useRef, useState } from 'react'
import type { PoseLandmark } from '@/platforms/figure-skating/core'
import { observe, TurnDetector, type Turn } from '@spin/features/turns'
import { playStartBeep, playStopBeep } from '@spin/lib/beepService'
import { speechService } from '@spin/lib/speechService'
import { setupHeadsetControl } from '@spin/lib/headsetControl'
import { demoPose } from '@spin/pipeline/demo'
import { cue } from '@spin/rules/live'
import { DEFAULT_THRESHOLDS } from '@spin/rules/thresholds'
import { useCamera } from './useCamera'
import { usePose } from './usePose'
import { useRecording } from './useRecording'

export const defaults = {
  countdown: 5, voice: true, record: false, headset: false, skeleton: true, grid: false,
  limits: DEFAULT_THRESHOLDS,
}
export type Preferences = typeof defaults
export interface Session {
  date: number
  elapsed: number
  turns: Turn[]
  demo: boolean
  note: string
  limits: Preferences['limits']
}
type Phase = 'idle' | 'opening' | 'ready' | 'countdown' | 'running' | 'demo' | 'finishing' | 'review'
const initial = { points: null as PoseLandmark[] | null, fps: 0, aspect: 1, torso: false, feet: false, undersampled: false }

export function useWorkout(prefs: Preferences, onComplete: (session: Session) => void) {
  const camera = useCamera()
  const recorder = useRecording()
  const [phase, setPhase] = useState<Phase>('idle')
  const mode = useRef<Phase>('idle')
  const [error, setError] = useState('')
  const [live, setLive] = useState(initial)
  const [elapsed, setElapsed] = useState(0)
  const turns = useRef<Turn[]>([])
  const [review, setReview] = useState<Session | null>(null)
  const [video, setVideo] = useState<Blob | null>(null)
  const detector = useRef(new TurnDetector())
  const startTime = useRef(0)
  const lastFrame = useRef(0)
  const active = phase === 'running' || phase === 'demo'
  const preparing = phase === 'opening' || phase === 'ready' || phase === 'countdown'
  function go(next: Phase) {
    mode.current = next
    setPhase(next)
  }

  function reset() {
    camera.stopCamera()
    detector.current.reset()
    turns.current = []
    setLive(initial)
    setReview(null)
    setError('')
    setVideo(null)
    setElapsed(0)
    go('idle')
  }

  function open() {
    reset()
    go('opening')
    void camera.startCamera(camera.state.facingMode)
  }

  function begin(demo: boolean) {
    detector.current.reset()
    turns.current = []
    setError('')
    setElapsed(0)
    startTime.current = performance.now()
    go(demo ? 'demo' : 'running')
    if (!demo) {
      if (prefs.record && camera.streamRef.current) recorder.startRecording(camera.streamRef.current)
      if (prefs.voice) playStartBeep()
      speechService.speak('detection_started')
    }
  }

  function prepare() {
    if (mode.current !== 'ready') return
    if (!prefs.countdown) return begin(false)
    startTime.current = performance.now()
    setElapsed(0)
    go('countdown')
  }

  async function finish(note = '') {
    const demo = mode.current === 'demo'
    if (!demo && mode.current !== 'running') return
    go('finishing')
    const duration = Math.min(demo ? 10000 : 180000, performance.now() - startTime.current)
    setElapsed(duration)
    const pending = recorder.stopRecording()
    camera.stopCamera()
    setLive(initial)
    if (!demo && prefs.voice) playStopBeep()
    const blob = await pending
    if (!demo && prefs.record && !blob) note += ' 本组没有可用录像。'
    setVideo(blob)
    const session = { date: Date.now(), elapsed: duration, turns: turns.current, demo, note, limits: prefs.limits }
    setReview(session)
    if (!demo && session.turns.length) onComplete(session)
    go('review')
  }

  function interrupt(message: string) {
    if (mode.current === 'running' || mode.current === 'demo') void finish(message)
    else if (['opening', 'ready', 'countdown'].includes(mode.current)) {
      reset()
      setError(message)
    }
  }

  function frame(t: number, points: PoseLandmark[] | null, aspect: number, fps: number) {
    if (mode.current === 'opening') go('ready')
    const observation = observe(points, aspect)
    lastFrame.current = performance.now()
    if (mode.current === 'running' && t >= startTime.current) {
      if (live.aspect !== aspect) detector.current.reset()
      const turn = detector.current.push(t - startTime.current, observation)
      if (turn) {
        turns.current.push(turn)
        const event = cue(turn, prefs.limits)
        if (event) speechService.speak(event)
      }
      if (live.torso !== !!observation) speechService.speak(observation ? 'tracking_acquired' : 'tracking_lost')
    }
    setLive({ points, fps, aspect, torso: !!observation, feet: !!observation?.feet, undersampled: detector.current.undersampled })
  }
  usePose(camera.videoRef, camera.state.isReady && (preparing || phase === 'running'), frame, interrupt)
  const actions = useRef({ begin, prepare, finish, interrupt })
  actions.current = { begin, prepare, finish, interrupt }

  useEffect(() => {
    if (camera.state.error) actions.current.interrupt(camera.state.error)
  }, [camera.state.error])

  const headsetActive = prefs.headset && (phase === 'ready' || phase === 'countdown' || phase === 'running')
  useEffect(() => {
    if (!headsetActive) return
    return setupHeadsetControl({
      onStart: () => actions.current.prepare(), onStop: () => void actions.current.finish(),
      isRunning: () => mode.current === 'running',
    })
  }, [headsetActive])

  useEffect(() => {
    if (phase !== 'running' && phase !== 'countdown' && phase !== 'demo') return
    let nextFrame = 0
    const timer = window.setInterval(() => {
      if (phase !== mode.current) return
      const time = performance.now() - startTime.current
      setElapsed(time)
      if (phase === 'countdown' && time >= prefs.countdown * 1000) actions.current.begin(false)
      if (phase === 'running' && time >= 180000) void actions.current.finish('已达到单组 3 分钟上限。')
      if (phase === 'running' && performance.now() - lastFrame.current > 500) {
        detector.current.reset()
        setLive(initial)
      }
      if (phase === 'demo') {
        while (nextFrame <= Math.min(time, 10000)) {
          const turn = detector.current.push(nextFrame, observe(demoPose(nextFrame), 1))
          if (turn) turns.current.push(turn)
          nextFrame += 1000 / 30
        }
        if (time >= 10000) void actions.current.finish()
      }
    }, 50)
    return () => clearInterval(timer)
  }, [phase, prefs.countdown])

  const voiceActive = prefs.voice && (phase === 'ready' || phase === 'countdown' || phase === 'running')
  useEffect(() => {
    speechService.setEnabled(voiceActive)
    return () => { speechService.setEnabled(false); speechService.resetCooldowns() }
  }, [voiceActive])

  useEffect(() => {
    const suspend = () => { if (document.hidden) actions.current.interrupt('页面已切到后台，训练中断。') }
    document.addEventListener('visibilitychange', suspend)
    return () => document.removeEventListener('visibilitychange', suspend)
  }, [])

  return { camera, recorder, phase, active, preparing, error, live, elapsed, turns: turns.current, review, video,
    current: active ? detector.current.current : null, open, prepare, demo: () => begin(true),
    cancel: () => { go('ready'); setElapsed(0) }, finish: () => void finish(), reset,
    flip: () => {
      if (phase === 'ready') { go('opening'); setLive(initial) }
      camera.switchCamera(phase === 'ready')
    },
  }
}

export type Workout = ReturnType<typeof useWorkout>
