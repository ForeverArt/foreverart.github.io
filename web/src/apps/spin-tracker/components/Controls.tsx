import { Camera, ChevronRight, CircleStop, Focus, Gauge, LoaderCircle, LockKeyhole, Play, RotateCcw, Settings2, Timer, Video, Volume2, X } from 'lucide-react'
import { voiceModes } from '@spin/rules/training'
import { videoBitrate } from '@spin/lib/capture'
import { defaults, type Preferences, type Workout } from '@spin/hooks/useWorkout'
import { speechService } from '@spin/lib/speechService'

export interface ControlProps {
  w: Workout
  prefs: Preferences
  change: (p: Partial<Preferences>) => void
}

export function CapturePanel({ w, prefs, change }: ControlProps) {
  const { profile: p, previewFps, state } = w.camera
  const fps = p?.fps
  const bitrate = p && videoBitrate({ width: p.width, height: p.height, frameRate: fps })
  return <section className="st-data st-capture">
    <div className="st-row"><h2><Gauge size={19}/>拍摄参数</h2><small>{state.isReady ? '本机录像' : '相机未开启'}</small></div>
    <div className="st-row st-target"><span>目标 FPS</span><div className="st-choices">
      {([0,60,120,240] as const).map(rate => <button key={rate} aria-pressed={rate === prefs.target} disabled={w.phase !== 'idle'} onClick={() => change({target:rate})}>{rate || '最高'}</button>)}
    </div></div>
    <dl className="st-specs">
      <div><dt>相机档位</dt><dd>{fps?.toFixed(1) ?? '–'} <small>FPS</small></dd></div>
      <div><dt>{w.delivery ? '送帧实测' : '预览呈现'}</dt><dd>{w.delivery?.toFixed(1) ?? (previewFps || '–')} <small>FPS</small></dd></div>
      <div><dt>分辨率</dt><dd>{p?.width && p.height ? `${p.width}×${p.height}` : '–'}</dd></div>
      <div><dt>目标码率</dt><dd>{bitrate ? (bitrate / 1e6).toFixed(1) : '–'} <small>Mbps</small></dd></div>
    </dl>
  </section>
}

export function CaptureQuality({ w, prefs }: ControlProps) {
  const { profile } = w.camera
  const fps = profile?.fps
  const low = fps && fps < (prefs.target || 120) * 0.99
  return <section className="st-trend st-quality">
    <h2><Focus size={18}/>采集状态</h2>
    <div className="st-row"><span>浏览器上限</span><b>{profile?.max?.toFixed(1) ?? '–'} FPS</b></div>
    <div className="st-row"><span>快门</span><b>{profile?.shutter ? `1/${profile.shutter} s` : '未报告'}</b></div>
    <small>{low ? `当前档位 ${fps?.toFixed(1)} FPS · 低于高速目标` : '录像优先 · 姿态分析暂停'}</small>
  </section>
}

function Switch({ value, update, label, disabled }: { value: boolean; update: (v: boolean) => void; label: string; disabled?: boolean }) {
  return <button role="switch" aria-label={label} className="st-switch" aria-checked={value} disabled={disabled} onClick={() => update(!value)}><i/></button>
}

export function Settings({ w, prefs, change, more, sound }: ControlProps & { more: () => void; sound:()=>void }) {
  const locked = !['idle','ready'].includes(w.phase)
  return <section className="st-settings">
    <div className="st-row"><h2>训练设置</h2><button title="更多设置" aria-label="更多设置" className="st-icon" disabled={locked} onClick={more}><Settings2 size={19}/></button></div>
    <div className="st-row"><span><Timer/>倒计时</span>
      <div className="st-choices" role="group" aria-label="倒计时">{[0,3,5,10].map(s => <button key={s} disabled={locked} aria-pressed={prefs.countdown === s} onClick={() => change({ countdown: s })}>{s ? `${s}s` : '关'}</button>)}</div>
    </div>
    <div className="st-row"><button className="st-audio-link" disabled={locked} aria-label="声音与反馈" onClick={sound}><Volume2 size={18}/>{w.fast ? '启停声音' : voiceModes[prefs.audio.mode]}<ChevronRight size={15}/></button>{speechService.isSupported() ? <Switch label="语音提示" value={prefs.voice} update={voice => change({ voice })}/> : <small>仅音效</small>}</div>
    <div className="st-row"><span><Video/>本地录像</span>{w.recorder.isSupported ? <Switch label="本地录像" value={w.fast || prefs.record} disabled={locked || w.fast} update={record => change({ record })}/> : <small>浏览器不支持</small>}</div>
  </section>
}

export function MoreSettings({ w, prefs, change }: ControlProps) {
  const { zoom, profile, adjust, adjusting, settingError } = w.camera
  const limits = prefs.limits
  return <div className="st-options">
    {profile && <>
      <h3>相机 · {profile.fps?.toFixed(1) ?? '–'} FPS</h3>
      {zoom.supported && <label>镜头变焦 · {zoom.current.toFixed(1)}×<input disabled={adjusting} type="range" value={zoom.current} min={zoom.min} max={zoom.max} step={zoom.step} onChange={e => void adjust('zoom', +e.target.value)}/></label>}
      {!w.fast && profile.max && profile.max > 30 && <label>相机帧率<input disabled={adjusting} type="range" min={30} max={profile.max} value={profile.fps ?? 30} onChange={e => void adjust('frameRate', +e.target.value)}/></label>}
      {!!profile.shutters.length && <label className="st-row">曝光时间<select disabled={adjusting} value={profile.manual ? profile.shutter : 0} onChange={e => void adjust('shutter',+e.target.value)}>
        <option value={0}>自动</option>
        {profile.manual && profile.shutter && !profile.shutters.includes(profile.shutter) && <option disabled value={profile.shutter}>1/{profile.shutter} 秒</option>}
        {profile.shutters.map(s => <option key={s} value={s}>1/{s} 秒</option>)}
      </select></label>}
      {profile.focusLock && <div className="st-row">锁定对焦<Switch label="锁定对焦" value={profile.locked} disabled={adjusting} update={v => void adjust('focus', Number(v))}/></div>}
      {settingError && <small role="status">{settingError}</small>}
    </>}
    <h3>个人提示线</h3>
    {([
      ['minRPM', '最低转速', 30, 300, 5, ' RPM'],
      ['maxWobbleDeg', '躯干晃动上限', 1, 15, 0.5, '°'],
      ['maxDrift', '支撑横移上限', 5, 80, 5, '%'],
    ] as const).map(([key, label, min, max, step, unit]) => {
      const factor = key === 'maxDrift' ? 100 : 1
      const value = +(limits[key] * factor).toFixed(1)
      return <label key={key}><span className="st-row">{label}<output>{value}{unit}</output></span>
        <input type="range" min={min} max={max} step={step} value={value} onChange={e => change({ limits: { ...limits, [key]: +e.target.value / factor } })}/></label>
    })}
    <button className="st-secondary" onClick={() => change({limits: defaults.limits})}><RotateCcw size={16}/>重置提示线</button>
  </div>
}

export function Actions({ w, prefs }: Omit<ControlProps, 'change'>) {
  const { phase } = w
  const caption = phase === 'demo' ? '模拟数据 · 不计入训练记录'
    : w.fast ? !w.recorder.isSupported ? '浏览器不支持录像，请导入原片' : `无声录像 · 单组最多 ${phase === 'idle' ? '30–60' : w.limit / 1000} 秒`
    : phase === 'running' && prefs.record && !w.recorder.isRecording ? '录像不可用 · 仅记录数据'
    : phase === 'running' ? `已完成 ${w.group.completed} 组 · 本次上限 ${w.limit/60000} 分钟` : '本机处理，视频不上传'
  return <div className="st-actions">
    <div>
      {phase === 'idle' && <button className="st-primary" disabled={w.fast && !w.recorder.isSupported} onClick={w.open}><Camera/>{w.error ? '重试开启相机' : '开启相机'}</button>}
      {phase === 'opening' && <button className="st-secondary" onClick={w.reset}><X/>取消开启</button>}
      {phase === 'ready' && <><button className="st-secondary st-close-camera" aria-label="关闭相机" title="关闭相机" onClick={w.reset}><X/></button>
        <button className="st-primary" disabled={w.camera.adjusting} onClick={w.prepare}><Play/>{w.fast ? '开始录像' : '开始训练'}</button></>}
      {phase === 'countdown' && <button className="st-secondary" onClick={w.cancel}><X/>取消倒计时</button>}
      {!!w.resting && <button className="st-secondary" onClick={w.skipRest}>跳过休息</button>}
      {w.active && <button className="st-primary st-stop" onClick={w.finish}><CircleStop/>{phase === 'demo' ? '结束演示' : w.fast ? '停止录像' : '结束训练'}</button>}
      {phase === 'finishing' && <button disabled className="st-secondary"><LoaderCircle className="animate-spin"/>整理训练记录</button>}
    </div>
    <small><LockKeyhole size={13}/>{caption}</small>
  </div>
}
