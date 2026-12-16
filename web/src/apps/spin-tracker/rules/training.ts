import type { Foot, Shape } from '@spin/features/form'
import { summarize, type Turn } from '@spin/features/turns'
import type { SpinThresholds } from './thresholds'

export const actions = {
  forward: '正直立', back: '反直立', two: '双脚直立', scratch: '交叉收紧',
  sit: '正蹲转', backSit: '反蹲转', camel: '正燕式', backCamel: '反燕式',
  layback: '躬身转', biellmann: '贝尔曼', iSpin: 'I 字转',
  changeFoot: '换足旋转', changeShape: '换姿旋转', combo: '换足组合', auto: '自由练习',
}
export const positions = { upright:'直立', scratch:'交叉收紧', sit:'蹲姿', camel:'燕式', layback:'躬身', biellmann:'贝尔曼', iSpin:'I 字', unknown:'待确认' }
export const feet = { left:'左脚', right:'右脚', both:'双脚', unknown:'待确认' }
export const focuses = { all:'综合', position:'目标姿态', speed:'速度保持', axis:'支撑稳定', turns:'连续圈数' }
export const voiceModes = { coach:'技术教练', count:'计圈', data:'数据', quiet:'仅组后' }
export type Action = keyof typeof actions
export type Direction = 'ccw' | 'cw'
export interface Plan {
  direction: Direction
  action: Action
  goal: number
  hold: number
  rounds: number
  rest: number
  focus: keyof typeof focuses
}
export const defaultPlan: Plan = {direction:'ccw', action:'forward', goal:5, hold:3, rounds:0, rest:0, focus:'all'}
export const defaultAudio = {
  mode:'coach' as keyof typeof voiceModes, rate:1.1, volume:0.85, tick:true, countEvery:5, speedEvery:3,
  countdown:true, tracking:true, summary:true, goal:true,
}
export type AudioOptions = typeof defaultAudio
export type Annotation = { shape?: Shape; foot?: Foot }
export type AnnotatedTurn = Turn & { correction?: Annotation }
export const shapeOf = (t: AnnotatedTurn): Shape => t.correction?.shape ?? t.form?.shape ?? 'unknown'
export const footOf = (t: AnnotatedTurn): Foot => t.correction?.foot ?? t.form?.foot ?? 'unknown'
export const verified = (t:Turn) => !t.evidence || t.evidence.corroborated
export const channelNames = { shoulders:'肩髋', head:'头髋', leg:'腿部', depth:'肩部深度' }

export function longestVerified(turns: Turn[]) {
  let best=0, count=0
  for (const [i,t] of turns.entries()) {
    if (turns[i-1]?.end!==t.start) count=0
    count = verified(t) ? count+1 : 0
    best = Math.max(count,best)
  }
  return best
}

export function expectedFoot(plan: Plan): Foot {
  const forward = plan.direction === 'ccw' ? 'left' : 'right'
  if (plan.action === 'two') return 'both'
  if (['forward','sit','camel'].includes(plan.action)) return forward
  if (['back','backSit','backCamel'].includes(plan.action)) return forward === 'left' ? 'right' : 'left'
  return 'unknown'
}

export function actionName(t: Turn, direction: Direction) {
  const foot = footOf(t), shape = shapeOf(t)
  if (shape === 'unknown') return '待确认'
  if (foot === 'unknown') return `${positions[shape]} · 脚未定`
  if (foot === 'both') return `双脚${positions[shape]}`
  const front = (foot === 'left') === (direction === 'ccw')
  return (front ? '正' : '反') + (shape === 'sit' ? '蹲转' : positions[shape])
}

export function observedAction(t: Turn, direction: Direction): Action | null {
  const foot = footOf(t), shape = shapeOf(t)
  if (foot === 'unknown' || shape === 'unknown') return null
  if (foot === 'both') return shape === 'upright' ? 'two' : null
  const front = (foot === 'left') === (direction === 'ccw')
  if (shape === 'upright') return front ? 'forward' : 'back'
  if (shape === 'sit') return front ? 'sit' : 'backSit'
  if (shape === 'camel') return front ? 'camel' : 'backCamel'
  return shape
}

// A combination must not set a single-position personal best with its total count.
export function bestHold(turns: Turn[], action:Action, direction:Direction) {
  let best = 0, run = 0
  for (const t of turns) {
    run = verified(t) && observedAction(t,direction) === action ? run+1 : 0
    best = Math.max(best,run)
  }
  return best
}

export function onTarget(t: Turn, plan: Plan) {
  if (!verified(t)) return false
  const shape = shapeOf(t), foot = expectedFoot(plan)
  if (foot !== 'unknown' && footOf(t) !== foot) return false
  switch (plan.action) {
    case 'forward': case 'back': return shape === 'upright' || shape === 'scratch'
    case 'two': return shape === 'upright'
    case 'sit': case 'backSit': return shape === 'sit'
    case 'camel': case 'backCamel': return shape === 'camel'
    case 'auto': return true
    case 'combo': case 'changeFoot': case 'changeShape': return shape !== 'unknown' && footOf(t) !== 'unknown'
    default: return shape === plan.action
  }
}

export function splitAttempts<T extends Turn>(turns: T[]) {
  const attempts: T[][] = []
  for (const [i,turn] of turns.entries()) {
    if (turns[i-1]?.end !== turn.start) attempts.push([])
    attempts[attempts.length-1].push(turn)
  }
  return attempts
}

export function transition(a: Turn, b: Turn) {
  if (!verified(a) || !verified(b)) return {foot:false,shape:false}
  const from = footOf(a), to = footOf(b)
  const foot = (from === 'left' && to === 'right') || (from === 'right' && to === 'left')
  const shape = shapeOf(a) !== 'unknown' && shapeOf(b) !== 'unknown' && shapeOf(a) !== shapeOf(b)
  return {foot,shape}
}

export function phaseAt(turns: Turn[], index: number) {
  const prev = turns[index-1], t = turns[index]
  if (!prev) return '入转'
  const {foot,shape} = transition(prev,t)
  if (foot || shape) return foot && shape ? '换足换姿' : foot ? '换足' : '换姿'
  if (prev.form?.arms != null && t.form?.arms != null && t.form.arms-prev.form.arms>0.15 && t.rpm < prev.rpm*0.92) return '展开减速'
  if (t.rpm > prev.rpm * 1.08) return '加速'
  if (t.rpm < prev.rpm * 0.92) return '减速'
  return index === 1 ? '找中心' : '保持'
}

export function attemptResult(turns: Turn[], plan: Plan, limits: SpinThresholds) {
  let run = 0, hold = 0, valid = 0, changes = 0, switches = 0
  const usable = turns.filter(verified)
  const summary = summarize(usable)
  const events: {index:number; label:string; loss:number; duration:number}[] = []
  for (const [i,t] of turns.entries()) {
    const prev = turns[i-1]
    if (prev) {
      const {foot,shape} = transition(prev,t)
      if (foot) switches++
      if (shape) changes++
      if (foot || shape) {
        events.push({ index:i, label:phaseAt(turns,i), loss:Math.round(100*(1-t.rpm/prev.rpm)), duration:t.end-t.start })
        run = 0
      }
    }
    if (onTarget(t,plan)) { valid++; run++ } else run = 0
    hold = Math.max(run,hold)
  }
  const requiredChanges = (plan.action !== 'changeFoot' && plan.action !== 'combo' || switches > 0)
    && (plan.action !== 'changeShape' && plan.action !== 'combo' || changes > 0)
  const confirmed = longestVerified(turns)
  const reached = requiredChanges && confirmed >= plan.goal && hold >= plan.hold && (summary.rpm ?? 0) >= limits.minRPM
  const last = usable[usable.length-1]
  const decay = last && summary.peak ? Math.round(100 * (1-last.rpm / summary.peak)) : null
  return { ...summary, hold, valid, switches, changes, events, reached, decay, confirmed, usable: usable.length }
}

function technique(t: Turn, plan: Plan, limits: SpinThresholds) {
  const f = t.form, shape = shapeOf(t), foot = footOf(t)
  const expected = expectedFoot(plan)
  const position = plan.focus === 'all' || plan.focus === 'position'
  if (position && f && foot !== 'unknown' && f.basis!=='geometry' && shape!=='unknown') {
    if (expected !== 'unknown' && foot !== expected) return `核对支撑脚，目标${feet[expected]}`
    if ((plan.action === 'sit' || plan.action === 'backSit') && f.depth !== null && f.depth > 0.12) return '支撑侧髋偏高'
    if ((plan.action === 'camel' || plan.action === 'backCamel') && f.height !== null && f.height < -0.04) return '自由膝低于髋部'
    if (plan.action === 'scratch' && f.arms !== null && f.arms > 0.9) return '双手离躯干较远'
    if (!onTarget(t,plan)) return `当前${positions[shape]}，核对目标姿态`
  }
  if (plan.focus === 'all' || plan.focus === 'axis') {
    if (foot !== 'unknown' && t.drift !== null && t.drift > limits.maxDrift) return `${feet[foot]}横移较大`
    if (['upright','scratch'].includes(shape) && t.wobble !== null && t.wobble > limits.maxWobbleDeg) return '肩髋倾角变化较大'
  }
  return null
}

/** Ignore entry and transitions. A transient error should never be a spoken correction. */
export function technicalCue(turns: Turn[], plan: Plan, limits: SpinThresholds) {
  if (turns.length < 3 || plan.focus === 'turns') return null
  const [a,b,c] = turns.slice(-3)
  if ([a,b,c].some(t=>!verified(t) || t.evidence?.recovered)) return null
  if (a.end !== b.start || b.end !== c.start || [a,b].some(t => shapeOf(t) !== shapeOf(c) || footOf(t) !== footOf(c))) return null
  const opening = c.form?.arms != null && a.form?.arms != null && c.form.arms - a.form.arms > 0.15
  if (opening && c.rpm < b.rpm) return null
  const tip = technique(c,plan,limits)
  if (tip && tip === technique(b,plan,limits)) return tip
  if (plan.focus !== 'speed' && plan.focus !== 'all') return null
  if (a.rpm > b.rpm && b.rpm > c.rpm && c.rpm < a.rpm*0.85) return '连续两圈减速'
  if (b.rpm < limits.minRPM && c.rpm < limits.minRPM) return '转速低于目标'
  return null
}

export function turnDetail(turns: Turn[], index: number, plan: Plan, limits: SpinThresholds) {
  const t = turns[index], prev = turns[index-1], f = t.form
  if (!verified(t)) return `第${index+1}圈，单一信号，需核对录像`
  const parts = [`第${index+1}圈，${phaseAt(turns,index)}，${actionName(t,plan.direction)}，每分钟${Math.round(t.rpm)}转`]
  if (prev && verified(prev)) {
    const delta = Math.round((t.rpm/prev.rpm-1)*100)
    if (Math.abs(delta) >= 5) parts.push(`较上一圈${delta > 0 ? '加快' : '减慢'}百分之${Math.abs(delta)}`)
    if (f?.arms != null && prev.form?.arms != null && prev.form.arms-f.arms > 0.15) parts.push('双腕靠近肩部')
  }
  if (f?.knee != null && (shapeOf(t) === 'sit' || ['sit','backSit'].includes(plan.action))) parts.push(`支撑膝夹角约${Math.round(f.knee)}度`)
  if (t.wobble !== null && ['upright','scratch'].includes(shapeOf(t))) parts.push(`躯干晃动${t.wobble.toFixed(1)}度`)
  if (f?.height != null && (shapeOf(t) === 'camel' || ['camel','backCamel'].includes(plan.action))) parts.push(`自由膝${f.height > 0 ? '高于' : '低于'}髋部约${Math.round(Math.abs(f.height)*100)}%躯干长`)
  if (t.drift !== null && footOf(t)!=='unknown') parts.push(`${feet[footOf(t)]}横移约为躯干长的百分之${Math.round(t.drift*100)}`)
  const tip = technicalCue(turns.slice(0,index+1),plan,limits)
  if (tip) parts.push(tip)
  return parts.join('。')
}

export function recap(turns: Turn[], plan: Plan, limits: SpinThresholds, detailed = false) {
  const r = attemptResult(turns,plan,limits)
  if (!turns.length) return '未确认完整圈'
  if (!r.usable) return '本组只有待核圈'
  const parts = [r.confirmed===turns.length ? `连续${turns.length}圈，平均每分钟${Math.round(r.rpm!)}转` : `检测${turns.length}圈，连续确认${r.confirmed}圈`]
  if (plan.action !== 'auto') parts.push(`目标姿态最长${r.hold}圈`)
  if (r.reached) parts.push('达到目标')
  if (detailed) {
    parts.push(`峰值每分钟${Math.round(r.peak!)}转${r.decay ? `，末圈比峰值低百分之${r.decay}` : ''}`)
    for (const event of r.events) parts.push(`第${event.index+1}圈${event.label}`)
    const index = turns.findIndex((_,i) => technicalCue(turns.slice(Math.max(0,i-2),i+1),plan,limits))
    if (index >= 0) parts.push(turnDetail(turns,index,plan,limits))
  }
  return parts.join('。')
}
