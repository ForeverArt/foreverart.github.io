import { useState } from 'react'
import { Check, Download, Pencil, Save, Square, Volume2 } from 'lucide-react'
import type { Session } from '@spin/hooks/useWorkout'
import { getVideoExtension } from '@spin/hooks/useRecording'
import { saveVideoToCameraRoll, type SaveResult } from '@spin/lib/videoSave'
import { actionName, actions, attemptResult, channelNames, defaultPlan, feet, longestVerified, onTarget, phaseAt, positions, recap, splitAttempts, turnDetail, verified, type Annotation, type AudioOptions } from '@spin/rules/training'
import { speechService } from '@spin/lib/speechService'
import { Metrics, Trend } from './Metrics'
import { NarratedReplay, type ReplaySource } from './NarratedReplay'

export function SaveVideo({ blob, date, done }: { blob: Blob; date: number; done: () => void }) {
  const [state, setState] = useState<SaveResult | 'saving'>()
  async function save() {
    setState('saving')
    const result = await saveVideoToCameraRoll(blob, `spin-${date}.${getVideoExtension(blob.type)}`).catch(() => 'failed' as const)
    setState(result)
    if (result === 'downloaded' || result === 'shared') done()
  }
  return <button className="st-secondary" onClick={save} disabled={state === 'saving'}>
      {state === 'downloaded' || state === 'shared' ? <><Check/>已导出</> : <><Download/>{state === 'failed' ? '导出失败，重试' : '保存录像'}</>}
    </button>
}

interface ReviewProps {
  session: Session
  audio: AudioOptions
  update?: (session: Session) => void
  seek?: (ms:number) => void
  replay?: ReplaySource
}

export function Review({session,audio,update,seek,replay}:ReviewProps) {
  const [index,setIndex] = useState(0)
  const [selected,select] = useState(0)
  const [editing,edit] = useState(false)
  const [comment,setComment] = useState(session.comment ?? '')
  const groups = splitAttempts(session.turns)
  const turns = groups[index] ?? []
  const {limits,plan=defaultPlan} = session
  const measured = turns.map(t => {
    const correction = t.correction
    return correction?.foot && correction.foot!==t.form?.foot ? {...t,drift:null} : t
  })
  const result = attemptResult(measured, plan, limits)
  const origin = turns[0]?.start ?? 0
  const normalized = measured.map(t=>({...t,start:t.start-origin,end:t.end-origin}))
  const target = turns[selected]
  const raw = target
  const analysis = target ? turnDetail(measured,selected,plan,limits) : ''
  const best = longestVerified(session.turns)
  const evidence = target?.evidence
  function correct(patch:Annotation,all:boolean) {
    update?.({...session,turns:session.turns.map(t=>{
      if (!(all ? turns.includes(t) : t===raw)) return t
      return {...t,correction:{...t.correction,...patch}}
    })})
  }
  function play(message:string) { speechService.say(message,audio,'review') }
  return <div className="st-review">
    {session.note && <p role="status">{session.note}</p>}
    <div className="st-row st-round-title"><h3>{session.plan ? actions[plan.action] : '未分类'} · {groups.length} 组</h3><span>最佳连续 {best} 圈</span></div>
    {groups.length>=4 && <div className="st-row st-halves">{['前半程','后半程'].map((label,i)=>{
      const n = Math.floor(groups.length/2)
      const half = i ? groups.slice(-n) : groups.slice(0,n)
      const speed = half.reduce((sum,g)=>sum+(attemptResult(g,plan,limits).rpm??0),0)/n
      return <small key={label}>{label} · {(half.flat().length/n).toFixed(1)} 圈 · {Math.round(speed)} RPM</small>
    })}</div>}
    {groups.length>1 && <div className="st-round-tabs">{groups.map((g,i)=><button key={g[0].start} aria-pressed={i===index} onClick={()=>{
      speechService.stop(); setIndex(i); select(0); edit(false); seek?.(g[0].start)
    }}>第 {i+1} 组 · {g.filter(verified).length} 圈</button>)}</div>}
    {target ? <>
      <Metrics data={result} count={result.usable} summary/>
      {result.usable<turns.length && <small role="status">待核 {turns.length-result.usable} 圈 · 连续确认 {result.confirmed} 圈</small>}
      {!!result.usable && <small>峰值 {result.peak?.toFixed()} RPM · 末圈降幅 {result.decay}% · 有效 {(result.duration/1000).toFixed(1)} 秒</small>}
      {session.plan && <div className="st-row st-hold"><span>目标姿态 {result.valid} 圈 · 连续 {result.hold} 圈</span><b>{result.reached?'已达标':`目标 ${plan.goal} 圈`}</b></div>}
      {result.events.map(event=><button className="st-event" key={event.index} onClick={()=>{select(event.index);seek?.(turns[event.index].start)}}>第 {event.index+1} 圈 · {event.label} · 该圈 {(event.duration/1000).toFixed(2)} 秒 · 转速 {event.loss<=0?'+':''}{-event.loss}%</button>)}
      <Trend key={`plot-${index}`} turns={normalized.filter(verified)} elapsed={normalized[normalized.length-1].end} review/>
      {replay && speechService.isSupported() && <NarratedReplay key={`replay-${index}`} source={replay} turns={measured} audio={audio} select={select} explain={i=>turnDetail(measured,i,plan,limits)}/>}
      {speechService.isSupported() && <div className="st-row st-listen">
        <button className="st-secondary" onClick={()=>play(recap(measured,plan,limits,true))}><Volume2/>本组讲解</button>
        <button className="st-secondary" onClick={()=>{seek?.(target.start);play(analysis)}}><Volume2/>本圈讲解</button>
        <button className="st-icon" title="停止讲解" aria-label="停止讲解" onClick={()=>speechService.stop()}><Square size={16}/></button>
      </div>}
      <div className="st-turns">{measured.map((t,i)=><button key={t.start} aria-pressed={selected===i} onClick={()=>{speechService.stop(); select(i); seek?.(t.start)}}>
        <span>{i+1}</span><span>{phaseAt(measured,i)}</span><span>{verified(t)?actionName(t,plan.direction):'待核圈'}{onTarget(t,plan) && plan.action!=='auto' && session.plan && <Check size={13}/>}</span><span>{t.rpm.toFixed()} RPM</span>
      </button>)}</div>
      <div className="st-round-detail"><div className="st-row"><small>第 {selected+1} 圈 · {raw?.correction?.shape || raw?.correction?.foot ? '人工修正' : '姿态估计'}</small>
        {update && <button className="st-icon" title="修正姿态" aria-label="修正姿态" onClick={()=>edit(!editing)}><Pencil size={16}/></button>}</div>
        {evidence && <small>{channelNames[evidence.channel]} · {evidence.corroborated?'多信号一致':'单一信号'}{target.form?.basis==='geometry'?' · 姿态推测':''}{evidence.recovered?' · 短时遮挡':''}{evidence.movingCamera?' · 镜头移动':''}</small>}
        <p>{analysis}</p>
        {editing && <div className="st-correct">
          <label>支撑脚<select value={raw?.correction?.foot??''} onChange={e=>correct({foot:(e.target.value||undefined) as Annotation['foot']},false)}><option value="">自动 · {feet[target.form?.foot??'unknown']}</option>{Object.entries(feet).map(([id,s])=><option key={id} value={id}>{s}</option>)}</select></label>
          <label>姿态<select value={raw?.correction?.shape??''} onChange={e=>correct({shape:(e.target.value||undefined) as Annotation['shape']},false)}><option value="">自动 · {positions[target.form?.shape??'unknown']}</option>{Object.entries(positions).map(([id,s])=><option key={id} value={id}>{s}</option>)}</select></label>
          <button className="st-secondary" onClick={()=>correct({foot:raw?.correction?.foot,shape:raw?.correction?.shape},true)}>应用至整组</button>
        </div>}
      </div>
      <details><summary>逐圈数据 · {turns.length} 圈</summary><div><table>
        <thead><tr><th>圈</th><th>起点 s</th><th>用时 s</th><th>RPM</th><th>晃动 °</th><th>横移 %</th></tr></thead>
        <tbody>{measured.map((t,i) => <tr key={t.start}><td>{i+1}</td><td>{(t.start/1000).toFixed(2)}</td><td>{((t.end-t.start)/1000).toFixed(2)}</td><td>{t.rpm.toFixed()}</td><td>{t.wobble?.toFixed(1) ?? '–'}</td><td>{t.drift === null ? '–' : (t.drift * 100).toFixed(1)}</td></tr>)}</tbody>
      </table></div></details>
    </> : <div className="st-empty"><h3>未识别到完整圈</h3></div>}
    {update && <div className="st-row"><textarea aria-label="训练备注" placeholder="训练备注与教练评语" rows={2} maxLength={600} value={comment} onChange={e=>setComment(e.target.value)}/><button className="st-icon" aria-label="保存备注" title="保存备注" disabled={comment===(session.comment??'')} onClick={()=>update({...session,comment})}><Save size={18}/></button></div>}
  </div>
}
