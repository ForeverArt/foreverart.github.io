import { useEffect, useRef, useState } from 'react'
import { BookmarkCheck, ChevronFirst, ChevronLast, Columns2, Film, LoaderCircle, Minus, Plus, RotateCcw, ScanLine, StepBack, StepForward, X } from 'lucide-react'
import { manualRPM } from '@spin/features/turns'
import { frameAt, motionTime, seekTime } from '@spin/features/videoTime'
import type { Preferences, Session } from '@spin/hooks/useWorkout'
import { actions, type Plan } from '@spin/rules/training'
import { Compare, stretchOptions } from './Compare'
import type { Clip } from '@spin/offline/videoFrames'
import { Review } from './Review'

interface Props {
  blob: Blob
  prefs: Preferences
  live?: Session
  cameraFps?: number
  save: (session: Session) => void
}

export function VideoLab({ blob, prefs, live, cameraFps, save }: Props) {
  const {limits,audio} = prefs
  const [plan,setPlan] = useState(prefs.plan)
  const [other,setOther] = useState<File>()
  const compare = useRef<HTMLInputElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const job = useRef<AbortController>()
  const [clip, setClip] = useState<Clip>()
  const [problem, setProblem] = useState('')
  const [playError, setPlayError] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [cursor, setCursor] = useState(0)
  const [start, setStart] = useState<number>()
  const [end, setEnd] = useState<number>()
  const [stretch, setStretch] = useState(1)
  const [count, setCount] = useState(1)
  const [progress, setProgress] = useState<number>()
  const [failure, setFailure] = useState('')
  const [report, setReport] = useState<Session>()
  const [saved, setSaved] = useState(false)
  const busy = progress !== undefined
  const times = clip?.times ?? []
  const first = start ?? 0, last = end ?? times.length - 1
  const duration = clip ? motionTime(times[last], times[first], stretch) : 0
  const rpm = manualRPM(0, duration, count)
  const total = last - first + 1
  const fromFile = blob instanceof File

  useEffect(() => {
    const el = video.current!
    const url = URL.createObjectURL(blob)
    const controller = new AbortController()
    el.src = url
    import('@spin/offline/videoFrames').then(module => module.openVideo(blob, controller.signal)).then(result => {
      if (!controller.signal.aborted) setClip(result)
    }).catch(error => {
      if (!controller.signal.aborted) setProblem(error instanceof Error && /[\u4e00-\u9fff]/.test(error.message)
        ? error.message : '无法读取帧时间，请选择 MP4、MOV 或 WebM 视频。')
    })
    return () => {
      job.current?.abort()
      controller.abort()
      el.pause()
      el.removeAttribute('src')
      el.load()
      URL.revokeObjectURL(url)
    }
  }, [blob])

  function move(index: number) {
    const el = video.current!
    el.pause()
    setCursor(index)
    el.currentTime = seekTime(times, index)
  }

  function invalidate() {
    setSaved(false)
    setReport(undefined)
    setFailure('')
  }

  function mark(edge: 'start' | 'end') {
    const el = video.current!
    el.pause()
    const index = frameAt(times, el.currentTime)
    setCursor(index)
    if (edge === 'start') setStart(index)
    else setEnd(index)
    invalidate()
  }

  async function analyze() {
    if (!clip || busy || !rpm || job.current) return
    invalidate()
    video.current!.pause()
    const url = video.current!.src
    const controller = new AbortController()
    job.current = controller
    setProgress(0)
    try {
      const { analyzeFrames } = await import('@spin/offline/videoFrames')
      const result = await analyzeFrames({ clip, url, first, last, stretch, signal: controller.signal, progress: setProgress })
      if (!controller.signal.aborted) setReport({
        date: Date.now(), demo: false, source: fromFile ? 'import' : 'recording', limits, stretch, plan,
        turns: result.turns, elapsed: duration * 1000,
        note: `逐帧分析 · ${stretch}× 校时 · 解码 ${result.processed}/${total} 帧 · 肩髋可见 ${result.detected} 帧`,
      })
    } catch {
      if (!controller.signal.aborted) setFailure('逐帧分析中断，请检查模型网络连接或换用 H.264 视频。')
    } finally {
      job.current = undefined
      setProgress(undefined)
    }
  }

  function locate(seconds:number) {
    if (!clip) return
    move(frameAt(times,seconds))
    video.current?.scrollIntoView({block:'center'})
  }
  return <div className="st-lab">
    {other && <Compare primary={video.current!.src} second={other} stretch={stretch} anchor={times[first]} close={()=>setOther(undefined)}/>}
    <section className="st-player" hidden={!!other}>
      <div className="st-row st-filename"><Film size={17}/><span>{fromFile ? blob.name : '本机录像'}</span><small>{(blob.size/1e6).toFixed(1)} MB</small></div>
      <video ref={video} controls muted playsInline preload="auto" onError={e => { if (e.currentTarget.hasAttribute('src')) setPlayError(true) }}
        onRateChange={e => setSpeed(e.currentTarget.playbackRate)}
        onTimeUpdate={e => { if (times.length && !e.currentTarget.seeking) setCursor(frameAt(times, e.currentTarget.currentTime)) }} />
      {playError && <p role="alert">浏览器无法播放此编码，请换用 H.264 视频。</p>}
      {problem ? <p role="alert">{problem}</p> : !clip ? <p role="status">读取帧时间…</p> : <>
        <div className="st-row st-file-data"><b>{clip.fps.toFixed(1)} FPS</b><small>{clip.width}×{clip.height} · {times.length} 帧</small></div>
        <div className="st-row st-file-data"><small>长间隔 {clip.gaps} 次 · 估计缺帧 {(clip.missingRate * 100).toFixed(1)}%</small>{!!cameraFps && <small>相机 {cameraFps.toFixed(1)} FPS</small>}</div>
        {cameraFps && clip.fps < cameraFps * 0.9 && <p>成片帧率低于相机档位。</p>}
        <div className="st-row st-jog">
          <button title="上一帧" aria-label="上一帧" disabled={!cursor || playError} className="st-icon" onClick={() => move(cursor-1)}><StepBack size={19}/></button>
          <input type="range" aria-label="定位视频帧" min={0} max={times.length-1} value={cursor} disabled={playError} onChange={e => move(+e.target.value)}/>
          <button title="下一帧" aria-label="下一帧" disabled={cursor >= times.length-1 || playError} className="st-icon" onClick={() => move(cursor+1)}><StepForward size={19}/></button>
        </div>
        <div className="st-row st-position"><span>第 {cursor+1} 帧 · {times[cursor].toFixed(4)}s</span>
          <select aria-label="回放速度" value={speed} onChange={e => { video.current!.playbackRate = +e.target.value }}>
            {[0.125, 0.25, 0.5, 1, 2].map(v => <option key={v} value={v}>回放 {v}×</option>)}
          </select>
        </div>
        <input type="file" ref={compare} hidden aria-label="选择对比视频" accept="video/*,.mov,.mp4,.webm" onChange={e=>{video.current!.pause();setOther(e.target.files?.[0]);e.target.value=''}}/>
        <button className="st-compare-link" disabled={busy||playError} onClick={()=>compare.current?.click()}><Columns2 size={17}/>添加对比录像</button>
      </>}
    </section>
    {clip && !other && <section className="st-segment">
      <fieldset disabled={busy}>
        <div className="st-row"><h3>分析区间</h3>
          <button title="重置区间" aria-label="重置区间" className="st-icon" onClick={() => { setStart(undefined); setEnd(undefined); setCount(1); invalidate() }}><RotateCcw size={17}/></button>
        </div>
        <div className="st-row st-markers">
          <button className="st-secondary" data-marked={start !== undefined} disabled={playError} onClick={() => mark('start')}><ChevronFirst/>标起点 <span>{times[first].toFixed(3)}s</span></button>
          <button className="st-secondary" data-marked={end !== undefined} disabled={playError} onClick={() => mark('end')}><ChevronLast/>标终点 <span>{times[last].toFixed(3)}s</span></button>
        </div>
        <label className="st-row st-stretch">文件减速倍率
          <select value={stretch} onChange={e => { setStretch(+e.target.value); invalidate() }}>
            <option value={1}>1× 原速</option>
            {stretchOptions.slice(1).map(v => <option key={v} value={v}>{v}× 慢动作</option>)}
          </select>
        </label>
        {duration > 0 ? <div className="st-row st-elapsed"><span>实际用时</span><b>{duration.toFixed(4)} 秒 · {total} 帧</b></div>
          : <p role="alert">终点须晚于起点。</p>}
        <div className="st-row st-turn-count">手动整圈数<span>
          <button aria-label="减少一圈" title="减少一圈" className="st-icon" onClick={() => setCount(count-1)} disabled={count===1}><Minus size={17}/></button>{count}
          <button aria-label="增加一圈" title="增加一圈" className="st-icon" onClick={() => setCount(count+1)}><Plus size={17}/></button>
        </span></div>
        <div className="st-row st-manual-result">人工测量<output>{rpm && start !== undefined && end !== undefined ? rpm.toFixed(1) : '–'} RPM</output></div>
        <label className="st-row st-video-action">分析动作<select value={plan.action} onChange={e=>{setPlan({...plan,action:e.target.value as Plan['action']}); invalidate()}}>{Object.entries(actions).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
      </fieldset>
      {busy ? <div className="st-progress" role="status">
        <progress max={total} value={progress}/>
        <div className="st-row"><span><LoaderCircle size={16} className="animate-spin"/>{progress ? `${progress} / ${total} 帧` : '载入姿态模型…'}</span>
          <button className="st-icon" title="取消分析" aria-label="取消分析" onClick={() => job.current?.abort()}><X size={18}/></button></div>
      </div> : <button className="st-primary" disabled={!rpm || total < 7 || (playError && !clip.canDecode)} onClick={analyze}><ScanLine/>逐帧分析</button>}
      {duration > 0 && total < 7 && <small>选区不足 7 帧</small>}
      {failure && <p role="alert">{failure}</p>}
    </section>}
    {report && <div hidden={!!other} className="st-analysis-result">
      <Review key={report.date} session={report} audio={audio} update={next=>{setReport(next);if(saved)save(next)}} seek={ms=>locate(times[first]+ms*stretch/1000)} replay={video.current && !playError && !other ? {video:video.current,offset:times[first],stretch} : undefined}/>
      <button className="st-secondary" disabled={saved} onClick={() => { save(report); setSaved(true) }}><BookmarkCheck/>{saved ? '已加入记录' : '加入训练记录'}</button>
    </div>}
    {live && <details hidden={!!other} className="st-live-report" open={!report && !!live.turns.length}><summary>实时训练</summary><Review session={live} audio={audio} update={save} seek={ms=>locate(ms/1000)} replay={video.current && !playError && !other ? {video:video.current,offset:0,stretch:1} : undefined}/></details>}
  </div>
}
