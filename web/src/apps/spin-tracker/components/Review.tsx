import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronRight, Download, History, Minus, Plus, Trash2 } from 'lucide-react'
import type { Session } from '@spin/hooks/useWorkout'
import { getVideoExtension } from '@spin/hooks/useRecording'
import { saveVideoToCameraRoll, type SaveResult } from '@spin/lib/videoSave'
import { manualRPM, summarize } from '@spin/features/turns'
import { cue, cueText } from '@spin/rules/live'
import { clock, Metrics, Trend } from './Metrics'

function dateLabel(date: number) {
  return new Date(date).toLocaleString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function HistoryList({ history, remove }: { history: Session[]; remove: (date: number) => void }) {
  const [selected, select] = useState<Session>()
  const [confirm, setConfirm] = useState<number>()
  if (selected) return <>
    <button className="st-link" onClick={() => select(undefined)}><ArrowLeft size={17}/>{dateLabel(selected.date)}</button>
    <Review session={selected}/>
  </>
  if (!history.length) return <div className="st-empty"><History/>暂无训练记录</div>
  return <div className="st-list">
    <small>本机最近 20 组 · 仅含训练数据</small>
    {history.map(s => <div className="st-row" key={s.date}>
      <button onClick={() => select(s)}><span>{dateLabel(s.date)}<small>{s.turns.length} 圈 · {summarize(s.turns).rpm?.toFixed()} RPM · {clock(s.elapsed)}</small></span><ChevronRight size={18}/></button>
      {confirm === s.date ? <button className="st-delete" onClick={() => { remove(s.date); setConfirm(undefined) }}>确认删除</button>
        : <button title="删除记录" aria-label="删除记录" className="st-icon" onClick={() => setConfirm(s.date)}><Trash2 size={17}/></button>}
    </div>)}
  </div>
}

function Recording({ blob, date, done }: { blob: Blob; date: number; done: () => void }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [state, setState] = useState<SaveResult | 'saving'>()
  const [speed, setSpeed] = useState(1)
  const [start, setStart] = useState<number | null>(null)
  const [end, setEnd] = useState<number | null>(null)
  const [count, setCount] = useState(1)
  const rpm = manualRPM(start, end, count)
  function mark(first: boolean) {
    const video = ref.current!
    video.pause()
    if (first) setStart(video.currentTime)
    else setEnd(video.currentTime)
  }
  useEffect(() => {
    const url = URL.createObjectURL(blob)
    ref.current!.src = url
    return () => URL.revokeObjectURL(url)
  }, [blob])
  async function save() {
    setState('saving')
    const result = await saveVideoToCameraRoll(blob, `spin-${date}.${getVideoExtension(blob.type)}`).catch(() => 'failed' as const)
    setState(result)
    if (result === 'downloaded' || result === 'shared') done()
  }
  return <>
    <video controls playsInline ref={ref} onRateChange={e => setSpeed(e.currentTarget.playbackRate)}/>
    <div className="st-manual">
      <div className="st-row">回放速度<div className="st-choices">
        {[0.25, 0.5, 1].map(rate => <button key={rate} aria-pressed={speed === rate} onClick={() => { ref.current!.playbackRate = rate }}>{rate}×</button>)}
      </div></div>
      <details><summary>手动核算转速</summary>
        <small>同一朝向的两次时间点 · 原片时间</small>
        <div className="st-row">
          <button className="st-secondary" onClick={() => mark(true)}>标起点 {start !== null && `${start.toFixed(2)}s`}</button>
          <button className="st-secondary" onClick={() => mark(false)}>标终点 {end !== null && `${end.toFixed(2)}s`}</button>
        </div>
        <div className="st-row">区间整圈数<span>
          <button aria-label="减少一圈" className="st-icon" onClick={() => setCount(count-1)} disabled={count===1}><Minus size={17}/></button>{count}
          <button aria-label="增加一圈" className="st-icon" onClick={() => setCount(count+1)}><Plus size={17}/></button>
        </span></div>
        {start !== null && end !== null && <output>{rpm === null ? '终点须晚于起点' : `人工测量 · ${rpm.toFixed(1)} RPM`}</output>}
      </details>
    </div>
    <button className="st-secondary" onClick={save} disabled={state === 'saving'}>
      {state === 'downloaded' || state === 'shared' ? <><Check/>已导出</> : <><Download/>{state === 'failed' ? '导出失败，重试' : '保存录像'}</>}
    </button>
  </>
}

export function Review({ session, video, onSave }: { session: Session; video?: Blob | null; onSave?: () => void }) {
  const { turns, elapsed, note, limits } = session
  const summary = summarize(turns)
  const issue = summary.rpm ? cue({ ...summary, rpm: summary.rpm }, limits) : null
  const tips = {
    axis_wobble: '对比晃动最大的那圈，检查肩髋连线和机位是否稳定。',
    drift_detected: '回看支撑脚与自由腿，区分支撑点移动和摆腿。',
    speed_drop: '对比前后圈的收臂时机，看看转速在哪一圈开始下降。',
  }
  return <div className="st-review">
    {note && <p role="status">{note}</p>}
    {turns.length ? <>
      <Metrics data={summary} count={turns.length} summary/>
      <small>峰值 {summary.peak?.toFixed()} RPM · 有效 {(summary.duration/1000).toFixed(1)} 秒 / 全程 {(elapsed/1000).toFixed(1)} 秒</small>
      {issue && <p>{cueText[issue]}。{tips[issue]}</p>}
      <Trend turns={turns} elapsed={elapsed} review/>
      <details><summary>逐圈数据 · {turns.length} 圈</summary>
        <div><table>
          <thead><tr><th>圈</th><th>起点 s</th><th>用时 s</th><th>RPM</th><th>晃动 °</th><th>横移 %</th></tr></thead>
          <tbody>{turns.map((t,i) => <tr key={t.start}><td>{i+1}</td><td>{(t.start/1000).toFixed(2)}</td><td>{((t.end-t.start)/1000).toFixed(2)}</td><td>{t.rpm.toFixed()}</td><td>{t.wobble?.toFixed(1) ?? '–'}</td><td>{t.drift === null ? '–' : (t.drift * 100).toFixed(1)}</td></tr>)}</tbody>
        </table></div>
      </details>
    </> : <div className="st-empty"><h3>未识别到完整圈</h3><p>固定镜头，确保肩髋清晰入画，连续同向旋转至少两圈。起止的部分圈不计入。</p></div>}
    {video && onSave && <Recording blob={video} date={session.date} done={onSave}/>}
  </div>
}
