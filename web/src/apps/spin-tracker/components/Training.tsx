import { useMemo, useState } from 'react'
import { Check, ChevronRight, Headphones, Pencil, Plus, RotateCcw, RotateCw, Trash2, UserRound, Users, Volume2 } from 'lucide-react'
import type { RosterState } from '@spin/hooks/useRoster'
import type { Preferences } from '@spin/hooks/useWorkout'
import { actions, expectedFoot, feet, focuses, longestVerified, splitAttempts, voiceModes, type AudioOptions, type Plan } from '@spin/rules/training'
import { speechService } from '@spin/lib/speechService'
import { turnTone, unlockAudio } from '@spin/lib/beepService'

type Props = { prefs:Preferences; change:(p:Partial<Preferences>)=>void }

export function People({ roster, close }: {roster:RosterState; close:()=>void}) {
  const [name,setName] = useState('')
  const [renaming,setRenaming] = useState(false)
  const [removing,setRemoving] = useState(false)
  const text = name.trim()
  const duplicate = roster.people.some(p=>p.name===text && (!renaming || p.id !== roster.active))
  const last = useMemo(()=>roster.coach ? roster.people.map(person=>{
    const recent = roster.readHistory(person.id)[0]
    if (!recent) return '暂无训练记录'
    const groups = splitAttempts(recent.turns)
    const count = longestVerified(recent.turns)
    return `最近 · ${recent.plan?actions[recent.plan.action]:'未分类'} · ${groups.length} 组 · 最佳 ${count} 圈`
  }) : [],[roster.coach,roster.people])
  return <div className="st-training">
    <div className="st-pills">
      <button aria-pressed={!roster.coach} onClick={()=>roster.update({coach:false})}><UserRound/>个人训练</button>
      <button aria-pressed={roster.coach} onClick={()=>roster.update({coach:true})}><Users/>教练模式</button>
    </div>
    <div className="st-people">{roster.people.map((p,i)=><button key={p.id} onClick={()=>{ roster.update({active:p.id}); close() }}>
      <span>{p.name}<small>{p.prefs.plan.direction==='ccw'?'逆时针':'顺时针'} · {actions[p.prefs.plan.action]}</small>{roster.coach && <small>{last[i]}</small>}</span>
      {p.id===roster.active ? <Check color="var(--mint)"/> : <ChevronRight/>}
    </button>)}</div>
    <div className="st-row"><h3>{renaming?'修改姓名':roster.coach?'添加学员':'新建档案'}</h3>
      <span><button title="编辑当前姓名" aria-label="编辑当前姓名" className="st-icon" onClick={()=>{setName(renaming?'':roster.current.name); setRenaming(!renaming)}}><Pencil size={17}/></button>
      {roster.active!=='self' && <button title="删除当前档案" aria-label="删除当前档案" className="st-icon" onClick={()=>setRemoving(!removing)}><Trash2 size={17}/></button>}</span></div>
    {removing && <div className="st-row"><span>删除{roster.current.name}和训练记录？</span><button className="st-delete" onClick={()=>{roster.remove();close()}}>确认删除</button></div>}
    <form className="st-row" onSubmit={e=>{ e.preventDefault(); if(!text || duplicate) return; if(renaming) roster.edit({name:text}); else roster.add(text); close() }}>
      <input aria-label="姓名" placeholder="姓名" value={name} maxLength={16} onChange={e=>setName(e.target.value)}/>
      <button className="st-primary" disabled={!text || duplicate}>{renaming?<Check/>:<Plus/>}{renaming?'保存':'添加'}</button>
    </form>
    {duplicate && <small>已有同名档案</small>}
  </div>
}

export function PlanEditor({prefs,change}:Props) {
  const {plan,limits} = prefs
  const patch = (p: Partial<Plan>) => change({plan:{...plan,...p}})
  const foot = expectedFoot(plan)
  return <div className="st-training">
    <div className="st-pills">{(['ccw','cw'] as const).map(dir=><button key={dir} aria-pressed={plan.direction===dir} onClick={()=>patch({direction:dir})}>
      {dir==='ccw'?<><RotateCcw/>逆时针</>:<><RotateCw/>顺时针</>}</button>)}</div>
    <label className="st-row">目标动作<select value={plan.action} onChange={e=>patch({action:e.target.value as Plan['action']})}>
      {Object.entries(actions).map(([id,name])=><option key={id} value={id}>{name}</option>)}
    </select></label>
    <div className="st-row">支撑脚<span>{foot==='unknown'?'自动识别':feet[foot]}</span></div>
    <label className="st-row">训练重点<select value={plan.focus} onChange={e=>patch({focus:e.target.value as Plan['focus']})}>
      {Object.entries(focuses).map(([id,name])=><option key={id} value={id}>{name}</option>)}
    </select></label>
    {([['goal','连续圈数',1,30],['hold','姿态保持',0,plan.goal],['rounds','计划组数',0,20],['rest','组间休息',0,90]] as const).map(([key,title,min,max])=><label key={key}>
      <span className="st-row">{title}<output>{plan[key]===0 ? key==='rounds'?'不限':'关' : `${plan[key]} ${key==='rest'?'秒':key==='rounds'?'组':'圈'}`}</output></span>
      <input type="range" aria-label={title} min={min} max={max} step={key==='rest'?5:1} value={plan[key]} onChange={e=>patch({[key]:+e.target.value,...(key==='goal'?{hold:Math.min(+e.target.value,plan.hold)}:{})})}/>
    </label>)}
    <label><span className="st-row">目标均速<output>{limits.minRPM} RPM</output></span><input aria-label="目标均速" type="range" min="30" max="300" step="5" value={limits.minRPM} onChange={e=>change({limits:{...limits,minRPM:+e.target.value}})}/></label>
  </div>
}

export function SoundEditor({prefs,change}:Props) {
  const {audio} = prefs
  const patch = (p:Partial<AudioOptions>)=>change({audio:{...audio,...p}})
  return <div className="st-training">
    <div className="st-pills">{Object.entries(voiceModes).map(([id,name])=><button key={id} aria-pressed={audio.mode===id} onClick={()=>patch({mode:id as AudioOptions['mode']})}>{name}</button>)}</div>
    <label><span className="st-row">语速<output>{audio.rate.toFixed(1)}×</output></span><input aria-label="语速" type="range" min="0.7" max="1.6" step="0.1" value={audio.rate} onChange={e=>patch({rate:+e.target.value})}/></label>
    <label><span className="st-row">音量<output>{Math.round(audio.volume*100)}%</output></span><input aria-label="音量" type="range" min="0.1" max="1" step="0.05" value={audio.volume} onChange={e=>patch({volume:+e.target.value})}/></label>
    {audio.mode!=='quiet' && <label className="st-row">报圈间隔<select value={audio.countEvery} onChange={e=>patch({countEvery:+e.target.value})}>{[0,1,3,5,10].map(n=><option key={n} value={n}>{n?`每 ${n} 圈`:'关'}</option>)}</select></label>}
    {audio.mode==='data' && <label className="st-row">报速间隔<select value={audio.speedEvery} onChange={e=>patch({speedEvery:+e.target.value})}>{[2,3,5,10].map(n=><option key={n} value={n}>每 {n} 秒</option>)}</select></label>}
    {([['tick','每圈短音'],['goal','达标提示'],['countdown','准备倒数'],['tracking','就位与持续丢失'],['summary','组后总结']] as const).map(([key,name])=>audio.mode==='quiet' && key!=='summary'?null:<label className="st-row" key={key}>{name}<input type="checkbox" checked={audio[key]} onChange={e=>patch({[key]:e.target.checked})}/></label>)}
    <label className="st-row"><span><Headphones size={18}/>耳机按键</span><input type="checkbox" disabled={ !('mediaSession' in navigator)} checked={prefs.headset} onChange={e=>change({headset:e.target.checked})}/></label>
    <button className="st-secondary" onClick={()=>{ unlockAudio(); if(audio.tick && audio.mode!=='quiet') turnTone(5,true,audio.volume); speechService.say(`${actions[prefs.plan.action]}，目标${prefs.plan.goal}圈。平均每分钟一百二十转`,audio,'review') }}><Volume2/>试听</button>
  </div>
}
