import { useState } from 'react'
import { ArrowLeft, ChevronRight, History, Trash2, Trophy } from 'lucide-react'
import type { RosterState } from '@spin/hooks/useRoster'
import type { Session } from '@spin/hooks/useWorkout'
import { actions, attemptResult, bestHold, defaultPlan, splitAttempts, type Action } from '@spin/rules/training'
import { Review } from './Review'
import { clock } from './Metrics'
import { speechService } from '@spin/lib/speechService'

function results(session:Session) {
  return splitAttempts(session.turns).map(group=>{
    const result = attemptResult(group,session.plan??defaultPlan,session.limits)
    return {...result,count:result.confirmed}
  })
}

function Stats({history}: {history:Session[]}) {
  const groups = history.flatMap(row=>results(row).reverse()).filter(g=>g.count>0)
  if (!groups.length) return <div className="st-empty">暂无同动作整圈</div>
  const recent = groups.slice(0,7)
  const best = Math.max(...groups.map(g=>g.count))
  const avg = (fn:(g:typeof groups[number])=>number)=>recent.reduce((n,g)=>n+fn(g),0)/recent.length
  const baseline = groups.slice(1,8)
  const diff = baseline.length ? groups[0].count-baseline.reduce((sum,g)=>sum+g.count,0)/baseline.length : null
  return <div className="st-stats">
    <div className="st-row"><span><Trophy size={16}/>最佳连续 {best} 圈</span><small>近 {recent.length} 组 · 达成 {Math.round(avg(g=>Number(g.reached))*100)}%</small></div>
    <div className="st-bars">{groups.slice(0,14).reverse().map((g,i)=><span key={i} title={`${g.count} 圈 · ${g.rpm?.toFixed()} RPM`} style={{height:`${g.count/best*100}%`}} data-goal={g.reached}><b>{g.count}</b></span>)}</div>
    <div className="st-row"><small>均值 {avg(g=>g.count).toFixed(1)} 圈</small><small>保持 {avg(g=>g.hold).toFixed(1)} 圈</small><small>{avg(g=>g.rpm??0).toFixed()} RPM</small></div>
    {diff !== null && <small>最近一组较前 {baseline.length} 组均值 {diff>=0?'+':''}{diff.toFixed(1)} 圈</small>}
  </div>
}

export function HistoryList({roster}: {roster:RosterState}) {
  const { history, current, updateHistory } = roster
  const [selected,select] = useState<number>()
  const [confirm,setConfirm] = useState<number>()
  const [filter,setFilter] = useState<Action | ''>('')
  const item = history.find(s=>s.date===selected)
  const direction = current.prefs.plan.direction
  const byAction = (action:Action)=>history.filter(s=>s.plan?.action===action && s.plan.direction===direction)
  const rows = filter ? byAction(filter) : history
  function best(action:Action) {
    const values = history.filter(s=>s.plan?.direction===direction).flatMap(s=>splitAttempts(s.turns).map(g=>bestHold(g,action,direction)))
    const max = Math.max(0,...values)
    return max ? `${max} 圈` : '–'
  }
  if (item) return <>
    <button className="st-link" onClick={()=>{speechService.stop();select(undefined)}}><ArrowLeft size={17}/>{current.name} · {new Date(item.date).toLocaleString('zh-CN')}</button>
    <Review session={item} audio={current.prefs.audio} update={next=>updateHistory(history.map(row=>row===item?next:row))}/>
  </>
  if (!history.length) return <div className="st-empty"><History/>暂无训练记录</div>
  return <div className="st-history">
    <div className="st-row"><h3>{current.name} · {direction==='ccw'?'逆时针':'顺时针'}</h3><select aria-label="动作筛选" value={filter} onChange={e=>setFilter(e.target.value as Action|'')}>
      <option value="">全部记录</option>{Object.entries(actions).map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select></div>
    <div className="st-row st-best"><small>正直立最佳 {best('forward')}</small><small>反直立最佳 {best('back')}</small></div>
    <h3>{actions[filter || current.prefs.plan.action]}计划 · 个人基线</h3>
    <Stats history={byAction(filter || current.prefs.plan.action)}/>
    <div className="st-list">
      {!rows.length && <div className="st-empty">暂无同向训练记录</div>}
      {rows.map(s=>{
        const groups = results(s)
        const name = s.plan?actions[s.plan.action]:'未分类'
        return <div className="st-row" key={s.date}>
          <button onClick={()=>select(s.date)}><span>{name} · {new Date(s.date).toLocaleString('zh-CN',{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})}
            <small>{s.plan && (s.plan.direction==='ccw'?'逆时针 · ':'顺时针 · ')}{groups.length?`${groups.length} 组 · 最佳 ${Math.max(...groups.map(g=>g.count))} 圈`:'未确认整圈'} · {s.elapsed<1000?`${(s.elapsed/1000).toFixed(2)}s`:clock(s.elapsed)}{s.source && ' · 逐帧'}</small>
            {s.comment && <small>{s.comment}</small>}</span><ChevronRight size={18}/></button>
          {confirm === s.date ? <button className="st-delete" onClick={()=>{updateHistory(history.filter(row=>row!==s));setConfirm(undefined)}}>确认删除</button>
            : <button title="删除记录" aria-label="删除记录" className="st-icon" onClick={()=>setConfirm(s.date)}><Trash2 size={17}/></button>}
        </div>
      })}
    </div>
  </div>
}
