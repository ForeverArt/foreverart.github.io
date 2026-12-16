import { Camera, CircleStop, Headphones, LoaderCircle, LockKeyhole, Play, RotateCcw, Settings2, Timer, Video, Volume2, X } from 'lucide-react'
import { defaults, type Preferences, type Workout } from '@spin/hooks/useWorkout'
import { speechService } from '@spin/lib/speechService'

export interface ControlProps {
  w: Workout
  prefs: Preferences
  change: (p: Partial<Preferences>) => void
}

function Switch({ value, update, label, disabled }: { value: boolean; update: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button role="switch" aria-label={label} className="st-switch" aria-checked={value} disabled={disabled} onClick={() => update(!value)}><i/></button>
}

export function Settings({ w, prefs, change, more }: ControlProps & { more: () => void }) {
  const locked = !['idle','ready'].includes(w.phase)
  return <section className="st-settings">
    <div className="st-row"><h2>训练设置</h2><button title="更多设置" aria-label="更多设置" className="st-icon" disabled={locked} onClick={more}><Settings2 size={19}/></button></div>
    <div className="st-row"><span><Timer/>倒计时</span>
      <div className="st-choices" role="group" aria-label="倒计时">{[0,3,5,10].map(s => <button key={s} disabled={locked} aria-pressed={prefs.countdown === s} onClick={() => change({ countdown: s })}>{s ? `${s}s` : '关'}</button>)}</div>
    </div>
    <div className="st-row"><span><Volume2/>语音提示</span>{speechService.isSupported() ? <Switch label="语音提示" value={prefs.voice} update={voice => change({ voice })}/> : <small>浏览器不支持</small>}</div>
    <div className="st-row"><span><Video/>本地录像</span>{w.recorder.isSupported ? <Switch label="本地录像" value={prefs.record} disabled={locked} update={record => change({ record })}/> : <small>浏览器不支持</small>}</div>
  </section>
}

export function MoreSettings({ w, prefs, change }: ControlProps) {
  const { zoom, frameRate, setZoom, setFrameRate } = w.camera
  const limits = prefs.limits
  return <div className="st-options">
    <h3>个人提示线</h3>
    {([
      ['minRPM', '最低转速', 30, 300, 5, ' RPM'],
      ['maxWobbleDeg', '躯干晃动上限', 1, 15, 0.5, '°'],
      ['maxDrift', '双踝横移上限', 5, 80, 5, '%'],
    ] as const).map(([key, label, min, max, step, unit]) => {
      const factor = key === 'maxDrift' ? 100 : 1
      const value = +(limits[key] * factor).toFixed(1)
      return <label key={key}><span className="st-row">{label}<output>{value}{unit}</output></span>
        <input type="range" min={min} max={max} step={step} value={value} onChange={e => change({ limits: { ...limits, [key]: +e.target.value / factor } })}/></label>
    })}
    {'mediaSession' in navigator && <div className="st-row"><span><Headphones/>耳机控制</span><Switch label="耳机控制" value={prefs.headset} update={headset => change({ headset })}/></div>}
    {zoom.supported && <label>镜头变焦 · {zoom.current.toFixed(1)}×<input type="range" value={zoom.current} min={zoom.min} max={zoom.max} step={zoom.step} onChange={e => setZoom(+e.target.value)}/></label>}
    {frameRate.supported && <label>相机帧率 · {Math.round(frameRate.current)} FPS<input type="range" min={30} max={frameRate.max} value={frameRate.current} onChange={e => setFrameRate(+e.target.value)}/></label>}
    <button className="st-secondary" onClick={() => change(defaults)}><RotateCcw size={16}/>恢复默认设置</button>
  </div>
}

export function Actions({ w, prefs }: Omit<ControlProps, 'change'>) {
  const { phase } = w
  const caption = phase === 'demo' ? '模拟数据 · 不计入训练记录'
    : phase === 'running' && prefs.record && !w.recorder.isRecording ? '录像不可用 · 仅记录数据'
    : phase === 'running' ? '单组上限 3 分钟' : '本机处理，视频不上传'
  return <div className="st-actions">
    <div>
      {phase === 'idle' && <button className="st-primary" onClick={w.open}><Camera/>{w.error ? '重试开启相机' : '开启相机'}</button>}
      {phase === 'opening' && <button className="st-secondary" onClick={w.reset}><X/>取消开启</button>}
      {phase === 'ready' && <><button className="st-secondary st-close-camera" aria-label="关闭相机" title="关闭相机" onClick={w.reset}><X/></button>
        <button className="st-primary" onClick={w.prepare}><Play/>开始训练</button></>}
      {phase === 'countdown' && <button className="st-secondary" onClick={w.cancel}><X/>取消倒计时</button>}
      {w.active && <button className="st-primary st-stop" onClick={w.finish}><CircleStop/>{phase === 'demo' ? '结束演示' : '结束训练'}</button>}
      {phase === 'finishing' && <button disabled className="st-secondary"><LoaderCircle className="animate-spin"/>整理训练记录</button>}
    </div>
    <small><LockKeyhole size={13}/>{caption}</small>
  </div>
}
