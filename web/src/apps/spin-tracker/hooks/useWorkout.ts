import { useEffect, useRef, useState } from 'react'
import type { PoseLandmark } from '@/platforms/figure-skating/core'
import { observe, type Turn } from '@spin/features/turns'
import { SpinEngine } from '@spin/pipeline/spinEngine'
import { playStartBeep, playStopBeep, turnTone, unlockAudio } from '@spin/lib/beepService'
import { speechService } from '@spin/lib/speechService'
import { setupHeadsetControl } from '@spin/lib/headsetControl'
import { sampleDelivery, type CaptureMode, type CaptureTarget } from '@spin/lib/capture'
import { demoPose } from '@spin/pipeline/demo'
import { actions as actionLabels, defaultAudio, defaultPlan, recap, verified, type Plan, type AnnotatedTurn } from '@spin/rules/training'
import { Drill } from '@spin/pipeline/drill'
import { DEFAULT_THRESHOLDS } from '@spin/rules/thresholds'
import { useCamera } from './useCamera'
import { usePose } from './usePose'
import { useRecording } from './useRecording'

export const defaults = {
  countdown: 5, voice: true, record: false, headset: false, skeleton: true, grid: false,
  limits: DEFAULT_THRESHOLDS,
  target: 0 as CaptureTarget,
  plan: defaultPlan, audio: defaultAudio,
}
export type Preferences = typeof defaults
export interface Session {
  date: number
  elapsed: number
  turns: AnnotatedTurn[]
  plan?: Plan
  comment?: string
  demo: boolean
  note: string
  limits: Preferences['limits']
  capture?: { fps?: number; fast: boolean }
  source?: 'import' | 'recording'
  stretch?: number
}
type Phase = 'idle' | 'opening' | 'ready' | 'countdown' | 'running' | 'demo' | 'finishing' | 'review'
const initial = { points: null as PoseLandmark[] | null, fps: 0, aspect: 1, torso: false, feet: false, undersampled: false }

export function useWorkout(prefs: Preferences, onComplete: (session: Session) => void) {
  const [captureMode, setCaptureMode] = useState<CaptureMode>('live')
  const fast = captureMode === 'fast'
  const camera = useCamera(captureMode, prefs.target)
  const recorder = useRecording()
  const limit = fast && (camera.profile?.fps ?? 0) > 60 ? 30000 : fast ? 60000 : prefs.record ? 180000 : 1800000
  const [phase, setPhase] = useState<Phase>('idle')
  const [delivery, setDelivery] = useState<number>()
  const mode = useRef<Phase>('idle')
  const [error, setError] = useState('')
  const [live, setLive] = useState(initial)
  const [elapsed, setElapsed] = useState(0)
  const turns = useRef<Turn[]>([])
  const [review, setReview] = useState<Session | null>(null)
  const [video, setVideo] = useState<Blob | null>(null)
  const [engine] = useState(() => new SpinEngine())
  const drill = useRef(new Drill())
  const prompts = useRef({ countdown:0, lastSpeed:0, lostAt:0, seen:false, warned:false })
  const { plan, audio } = prefs
  const sounds = prefs.voice && audio.mode !== 'quiet'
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
    engine.reset()
    drill.current = new Drill()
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
    drill.current = new Drill()
    prompts.current = { countdown:0, lastSpeed:0, lostAt:0, seen:false, warned:false }
    engine.reset()
    turns.current = []
    setError('')
    setElapsed(0)
    startTime.current = performance.now()
    if (!demo) {
      if (fast || prefs.record) {
        const stream = camera.streamRef.current
        const started = stream && recorder.startRecording(stream)
        if (fast && !started) {
          reset()
          setError('无法启动录像，请降低目标帧率或导入系统相机原片。')
          return
        }
      }
      if (prefs.voice) playStartBeep(audio.volume)
      if (sounds) speechService.say(fast ? '开始录像' : `${actionLabels[plan.action]}，目标${plan.goal}圈`, audio, 'priority')
    }
    go(demo ? 'demo' : 'running')
  }

  function prepare() {
    if (mode.current !== 'ready' || camera.adjusting) return
    if (prefs.voice) unlockAudio()
    prompts.current.countdown = prefs.countdown
    if (sounds && audio.countdown && prefs.countdown) speechService.say(`${prefs.countdown}`,audio,'priority')
    if (!prefs.countdown) return begin(false)
    startTime.current = performance.now()
    setElapsed(0)
    go('countdown')
  }

  async function finish(note = '') {
    const demo = mode.current === 'demo'
    if (!demo && mode.current !== 'running') return
    go('finishing')
    const duration = Math.min(demo ? 10000 : limit, performance.now() - startTime.current)
    setElapsed(duration)
    const pending = recorder.stopRecording()
    camera.stopCamera()
    setLive(initial)
    if (!demo && prefs.voice) {
      playStopBeep(audio.volume)
      if (audio.summary && (fast || drill.current.current.length || !turns.current.length)) {
        speechService.say(fast ? '录像结束' : recap(drill.current.current,plan,prefs.limits),audio,'priority')
      }
    }
    const blob = await pending
    if (!demo && (fast || prefs.record) && !blob) note += ' 本组没有可用录像。'
    setVideo(blob)
    const capture = demo ? undefined : { fps: camera.profile?.fps, fast }
    const session = { date: Date.now(), elapsed: duration, turns: turns.current, demo, note, limits: prefs.limits, capture, plan }
    setReview(session)
    if (!demo && !fast) onComplete(session)
    go('review')
  }

  function interrupt(message: string) {
    if (mode.current === 'running' || mode.current === 'demo') void finish(message)
    else if (['opening', 'ready', 'countdown'].includes(mode.current)) {
      reset()
      setError(message)
    }
  }

  function closeAttempt(now: number) {
    const group = drill.current.close(now,plan)
    if (!group) return
    if (audio.summary) {
      const suffix = group.done ? '。计划完成' : plan.rest ? `。休息${plan.rest}秒` : ''
      speechService.say(`第${drill.current.completed}组。${recap(group.turns,plan,prefs.limits)}${suffix}`, audio, 'priority')
    }
    if (group.done) void finish()
  }

  function accept(turn: Turn, now: number, demo = false, catchUp = false) {
    const group = drill.current
    const last = group.current[group.current.length-1]
    if (last && last.end !== turn.start) {
      closeAttempt(now)
      if (group.restUntil || mode.current !== 'running') { engine.reset(); return }
    }
    const goal = group.accept(turn,now,plan,prefs.limits)
    turns.current.push(turn)
    if (demo || !sounds || catchUp || !verified(turn)) return
    const n = group.current.filter(verified).length
    if (audio.tick || (audio.goal && goal)) turnTone(n,audio.goal && goal,audio.volume)
    if (group.tip && audio.mode === 'coach' && speechService.say(group.tip,audio,'tip')) return
    if (goal && audio.goal) speechService.say('达到目标',audio)
    else if (audio.countEvery && n % audio.countEvery === 0) speechService.say(`${n}圈`,audio)
    else if (audio.mode === 'data' && now-prompts.current.lastSpeed >= audio.speedEvery*1000) {
      if (speechService.say(`每分钟${Math.round(turn.rpm)}转`,audio)) prompts.current.lastSpeed = now
    }
  }

  function frame(t: number, points: PoseLandmark[] | null, aspect: number, fps: number) {
    if (mode.current === 'opening') go('ready')
    const observation = observe(points, aspect)
    lastFrame.current = performance.now()
    if (mode.current === 'running' && t >= startTime.current && !drill.current.restUntil) {
      const time = t - startTime.current
      const batch = engine.push(time,points,aspect,undefined,observation)
      for (const [i,turn] of batch.entries()) {
        if (mode.current !== 'running' || drill.current.restUntil) break
        accept(turn,performance.now()-startTime.current,false,i<batch.length-1)
      }
      const state = prompts.current
      if (sounds && audio.tracking && mode.current === 'running') {
        if (observation) {
          if (drill.current.current.length) state.seen = true
          else if (!state.seen || state.warned) state.seen = speechService.say('已就位',audio)
          state.lostAt = 0
          state.warned = false
        } else {
          state.lostAt ||= time
          if (time-state.lostAt > 1600 && !state.warned && (!drill.current.completed || state.seen)) {
            state.warned = speechService.say('未看清肩髋',audio)
            if (state.warned) state.seen = false
          }
        }
      }
    }
    setLive({ points, fps, aspect, torso: !!observation, feet: !!observation?.feet, undersampled: engine.undersampled })
  }
  usePose(camera.videoRef, !fast && camera.state.isReady && (preparing || phase === 'running'), frame, interrupt,
    phase==='running' && !fast ? (t,image)=>{
      if (!drill.current.restUntil) engine.pushImage(t-startTime.current,image)
    } : undefined)
  const actions = useRef({ begin, prepare, finish, interrupt, closeAttempt, accept })
  actions.current = { begin, prepare, finish, interrupt, closeAttempt, accept }

  useEffect(() => {
    if (camera.state.error) actions.current.interrupt(camera.state.error)
  }, [camera.state.error])

  useEffect(() => {
    if (fast && camera.state.isReady && phase === 'opening') go('ready')
    if (fast && phase === 'running' && !recorder.isRecording) actions.current.interrupt('录像已提前停止。')
  }, [camera.state.isReady, fast, phase, recorder.isRecording])

  useEffect(() => {
    if (phase === 'idle' || phase === 'opening') setDelivery(undefined)
    const track = camera.streamRef.current?.getVideoTracks()[0]
    if (phase === 'ready' && fast && track) {
      setDelivery(undefined)
      return sampleDelivery(track, setDelivery)
    }
  }, [phase, fast, camera.profile, camera.streamRef])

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
      if (phase === 'countdown') {
        const left = Math.ceil(prefs.countdown-time/1000)
        if (left <= 0) actions.current.begin(false)
        else if (left <= 3 && prompts.current.countdown !== left) {
          prompts.current.countdown = left
          if (sounds && audio.countdown) speechService.say(String(left),audio,'priority')
        }
      }
      if (phase === 'running' && time >= limit) void actions.current.finish('已达到单组时长上限。')
      if (!fast && mode.current === 'running' && phase === 'running') {
        const group = drill.current
        if (group.expired(time)) {
          engine.reset()
          actions.current.closeAttempt(time)
        } else if (group.restUntil && time >= group.restUntil) {
          group.restUntil = 0
          engine.reset()
          if (sounds) speechService.say(`第${group.completed+1}组，准备`,audio,'priority')
        }
      }
      if (!fast && phase === 'running' && performance.now() - lastFrame.current > 500) {
        engine.reset()
        setLive(initial)
      }
      if (phase === 'demo') {
        while (nextFrame <= Math.min(time, 10000)) {
          const batch = engine.push(nextFrame,demoPose(nextFrame),1)
          for (const turn of batch) actions.current.accept(turn,nextFrame,true)
          nextFrame += 1000 / 30
        }
        if (time >= 10000) void actions.current.finish()
      }
    }, 50)
    return () => clearInterval(timer)
  }, [phase, prefs.countdown, limit, fast])

  useEffect(() => {
    speechService.setEnabled(prefs.voice)
    return () => { speechService.setEnabled(false); speechService.stop() }
  }, [prefs.voice])

  useEffect(() => {
    if (!active || !navigator.wakeLock) return
    let lock: WakeLockSentinel | undefined, cancelled = false
    void navigator.wakeLock.request('screen').then(result => {
      if (cancelled) void result.release()
      else lock = result
    }).catch(() => {})
    return () => { cancelled = true; void lock?.release() }
  }, [active])

  useEffect(() => {
    const suspend = () => { if (document.hidden) actions.current.interrupt('页面已切到后台，训练中断。') }
    document.addEventListener('visibilitychange', suspend)
    return () => document.removeEventListener('visibilitychange', suspend)
  }, [])

  return { camera, recorder, phase, active, preparing, error, live, elapsed, turns: turns.current, review, video,
    fast, limit, delivery, group:drill.current, resting:Math.max(0,Math.ceil((drill.current.restUntil-elapsed)/1000)),
    skipRest: () => { drill.current.restUntil = 0; engine.reset() },
    selectMode: (next: CaptureMode) => { if (mode.current === 'idle') { reset(); setCaptureMode(next) } },
    current: active && engine.current && verified(engine.current) ? engine.current : null,
    confirmed:drill.current.current.filter(verified).length,
    visualRpm:active && live.torso && !engine.current ? engine.visualRpm : null,
    open, prepare, demo: () => begin(true),
    cancel: () => { speechService.stop(); go('ready'); setElapsed(0) }, finish: () => void finish(), reset,
    flip: () => {
      if (phase === 'ready') { go('opening'); setLive(initial) }
      camera.switchCamera(phase === 'ready')
    },
  }
}

export type Workout = ReturnType<typeof useWorkout>
