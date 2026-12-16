import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { CameraOff, CirclePlay, Grid3X3, LoaderCircle, Maximize, Minimize, ScanLine, SwitchCamera, X } from 'lucide-react'
import type { Preferences, Workout } from '@spin/hooks/useWorkout'
import { cue, cueText } from '@spin/rules/live'
import { clock } from './Metrics'
import { SkeletonOverlay } from './SkeletonOverlay'

const Skater = lazy(() => import('./Skater'))

export function Viewfinder({ w, prefs, change }: { w: Workout; prefs: Preferences; change: (p: Partial<Preferences>) => void }) {
  const { phase, camera, live, current, elapsed } = w
  const ref = useRef<HTMLElement>(null)
  const [full, setFull] = useState(false)
  const idle = phase === 'idle'
  const demo = phase === 'demo'
  const flip = camera.state.facingMode === 'user'
  const alert = current ? cue(current, prefs.limits) : null
  const hint = !live.torso ? '请让肩和髋进入画面' : !live.feet ? '请让双踝入镜' : live.undersampled || (live.fps > 0 && live.fps < 6) ? '采样不足，建议开启录像'
    : phase === 'ready' ? '肩、髋和双踝已入镜' : !current ? '等待完整旋转' : alert ? cueText[alert] : '旋转中'
  const status = idle ? '相机未开启' : demo ? '模拟演示' : phase === 'opening' ? '正在准备' : phase === 'ready' ? '相机预览'
    : phase === 'running' ? w.recorder.isRecording ? '录像中' : '训练中' : phase === 'countdown' ? '倒计时' : '训练结束'
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') setFull(false) }
    const onChange = () => setFull(document.fullscreenElement === ref.current)
    document.addEventListener('keydown', onEsc)
    document.addEventListener('fullscreenchange', onChange)
    return () => {
      document.removeEventListener('keydown', onEsc)
      document.removeEventListener('fullscreenchange', onChange)
    }
  }, [])
  useEffect(() => {
    if (phase === 'finishing' || phase === 'review' || w.error) {
      if (document.fullscreenElement === ref.current) void document.exitFullscreen()
      setFull(false)
    }
  }, [phase, w.error])
  function expand() {
    if (full) {
      if (document.fullscreenElement) void document.exitFullscreen()
      setFull(false)
    } else {
      setFull(true)
      ref.current?.requestFullscreen?.().catch(() => {})
    }
  }
  return <section className={`st-view ${full ? 'is-expanded' : ''} ${idle || demo ? 'is-art' : ''}`} ref={ref} aria-label="相机取景区">
    {(idle || demo) && !w.error && <Suspense fallback={null}><Skater time={demo ? elapsed : undefined}/></Suspense>}
    <div className="st-film" style={{ transform: flip ? 'scaleX(-1)' : undefined }}>
      <video muted autoPlay playsInline ref={camera.videoRef} hidden={!camera.state.isReady}/>
      {camera.state.isReady && prefs.skeleton && live.points && <SkeletonOverlay landmarks={live.points} aspect={live.aspect}/>}
    </div>
    {prefs.grid && <div className="st-grid"/>}
    <div className="st-corners" aria-hidden="true"><i/><i/><i/><i/></div>
    <div className="st-row st-view-top">
      <div className="st-status"><i className={w.recorder.isRecording ? 'is-red' : w.active || camera.state.isReady ? 'is-green' : ''}/>{status}<time>{clock(elapsed)}</time></div>
      {idle && <button className="st-demo" onClick={w.demo}><CirclePlay size={17}/>体验演示</button>}
      {camera.state.isReady && <span className="st-fps">{live.fps || '–'} FPS</span>}
    </div>
    {w.error && <div role="alert" className="st-message"><CameraOff size={34}/>{w.error}</div>}
    {phase === 'opening' && <div className="st-message"><LoaderCircle className="animate-spin" size={30}/>{camera.state.isReady ? '加载姿态模型…' : '等待相机授权…'}</div>}
    {phase === 'countdown' && <div className="st-count" role="timer">{Math.ceil(prefs.countdown - elapsed / 1000)}</div>}
    {(phase === 'ready' || phase === 'running') && <span className="st-hint" role="status">{hint}</span>}
    <div className="st-row st-view-bottom">
      {idle || phase === 'ready' ? <button onClick={w.flip} title="切换前后镜头" className="st-camera"><SwitchCamera size={19}/>{flip ? '前置镜头' : '后置镜头'}</button>
        : <span className="st-counter">{w.active && `${w.turns.length} 圈 · ${current?.rpm.toFixed() ?? '–'} RPM`}</span>}
      <div className="st-tools">
        {camera.state.isReady && <button title="姿态骨架" aria-label="姿态骨架" aria-pressed={prefs.skeleton} onClick={() => change({ skeleton: !prefs.skeleton })}><ScanLine/></button>}
        <button title="构图网格" aria-label="构图网格" aria-pressed={prefs.grid} onClick={() => change({ grid: !prefs.grid })}><Grid3X3/></button>
        <button title={full ? '退出全屏' : '全屏取景'} aria-label={full ? '退出全屏' : '全屏取景'} onClick={expand}>{full ? <Minimize/> : <Maximize/>}</button>
      </div>
    </div>
    {full && <button className="st-full-action" onClick={w.active ? w.finish : phase === 'ready' ? w.prepare : idle ? w.open : phase === 'countdown' ? w.cancel : w.reset}>
      {w.active ? '结束' : phase === 'ready' ? '开始训练' : idle ? '开启相机' : <X/>}
    </button>}
  </section>
}
