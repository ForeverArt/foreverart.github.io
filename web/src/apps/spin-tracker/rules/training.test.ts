import { describe, expect, it } from 'vitest'
import { measureForm, type Foot, type Shape } from '@spin/features/form'
import { observe, TurnDetector, type Turn } from '@spin/features/turns'
import { actionName, attemptResult, bestHold, defaultPlan, expectedFoot, phaseAt, splitAttempts, technicalCue } from './training'
import { DEFAULT_THRESHOLDS as limits } from './thresholds'

function pose(i = 0) {
  const a = i*Math.PI/10
  const p = Array.from({length:33}, () => ({x:0.5,y:0.5,z:0,visibility:1}))
  for (const sign of [-1,1]) {
    const j = sign === 1 ? 11 : 12
    p[j] = {x:0.5+sign*0.08*Math.cos(a), y:0.25, z:sign*0.08*Math.sin(a), visibility:1}
  }
  p[25].y = 0.7
  p[26].y = 0.65
  p[27].y = 0.91
  p[28].y = 0.76
  p[28].x += 0.12*Math.cos(a)
  return p
}

function spin(rpms: number[], shapes: Shape[] = [], feet: Foot[] = []) {
  let time = 0
  return rpms.map((rpm,i):Turn => {
    const start = time
    time += 60000/rpm
    return { start,end:time,rpm,drift:0,wobble:0,form:{foot:feet[i] ?? 'left',shape:shapes[i] ?? 'upright',height:null,depth:null,knee:null,arms:0.5,lean:1} }
  })
}

describe('solo training observations', () => {
  it('ignores a sweeping free ankle, swaps the name for clockwise skaters', () => {
    const d = new TurnDetector()
    const turns = Array.from({length:80},(_,i)=>d.push(i*25,observe(pose(i),1))).filter((t):t is Turn=>!!t)
    expect(turns).toHaveLength(3)
    expect(turns[0].drift).toBeCloseTo(0)
    expect(actionName(turns[0],'ccw')).toBe('正直立')
    expect(actionName(turns[0],'cw')).toBe('反直立')
    expect(expectedFoot({...defaultPlan,action:'back',direction:'cw'})).toBe('left')
  })
  it('uses the support thigh for sit and the free knee for camel', () => {
    const p = pose()
    p[25].y = 0.5; p[25].x = 0.69; p[27].y = 0.72; p[28].y = 0.6
    expect(measureForm([p],0).form.shape).toBe('sit')
    const q = pose()
    q[26].y = 0.4; q[28].y = 0.36
    for (const j of [11,12]) { q[j].y=0.48; q[j].z=-0.25 }
    expect(measureForm([q],86).form.shape).toBe('camel')
  })
  it('separates two three-turn attempts and suppresses cross-gap trends', () => {
    const turns = spin([120,120,120,100,90,80])
    for (const t of turns.slice(3)) { t.start+=2000; t.end+=2000 }
    const groups = splitAttempts(turns)
    expect(groups.map(g=>g.length)).toEqual([3,3])
    expect(groups.some(g=>attemptResult(g,defaultPlan,limits).reached)).toBe(false)
    expect(technicalCue(turns.slice(0,5),defaultPlan,limits)).toBeNull()
  })
  it('scores a combo only with foot and position changes; an unknown interval breaks evidence', () => {
    const plan = {...defaultPlan,action:'combo' as const}
    const turns = spin([120,120,120,96,96],['sit','sit','sit','camel','camel'],['left','left','left','right','right'])
    expect(phaseAt(turns,3)).toBe('换足换姿')
    expect(attemptResult(turns,plan,limits)).toMatchObject({reached:true,hold:3,valid:5,switches:1,changes:1,events:[{loss:20}]})
    turns[2].form = undefined
    expect(attemptResult(turns,plan,limits)).toMatchObject({reached:false,switches:0,changes:0})
  })
  it('reports sustained speed loss above the speed floor but not while opening up', () => {
    const turns = spin([180,150,120])
    expect(technicalCue(turns,defaultPlan,limits)).toBe('连续两圈减速')
    turns[2].form!.arms = 1.2
    expect(technicalCue(turns,defaultPlan,limits)).toBeNull()
  })
  it('does not apply upright lean cues to a held camel', () => {
    const turns = spin([120,120,120],['camel','camel','camel'])
    for (const t of turns) t.wobble = 12
    expect(technicalCue(turns,{...defaultPlan,action:'camel'},limits)).toBeNull()
  })
  it('updates personal bests from corrections, preserving the declared plan', () => {
    const turns = spin([120,120,120]).map(t=>({...t,correction:{foot:'right' as const}}))
    expect(bestHold(turns,'forward','ccw')).toBe(0)
    expect(bestHold(turns,'back','ccw')).toBe(3)
    expect(attemptResult(turns,defaultPlan,limits).valid).toBe(0)
  })
  it('ignores a single spike and only alerts on repeated support travel', () => {
    const turns = spin([120,120,120])
    turns[2].drift=0.45
    expect(technicalCue(turns,defaultPlan,limits)).toBeNull()
    turns[1].drift=0.43
    expect(technicalCue(turns,defaultPlan,limits)).toContain('左脚')
    expect(technicalCue(turns,{...defaultPlan,focus:'speed'},limits)).toBeNull()
  })
  it('distinguishes variations from wrist, knee and shoulder geometry', () => {
    const p = pose()
    p[15].y = p[16].y = 0.33
    expect(measureForm([p],0).form.shape).toBe('scratch')
    p[11].z = p[12].z = 0.21
    expect(measureForm([p],40).form.shape).toBe('layback')
    p[11].z = p[12].z = 0
    p[16].y = p[28].y = 0.12; p[16].x = p[28].x
    p[26].y = 0.31; p[26].x = 0.56
    expect(measureForm([p],0).form.shape).toBe('iSpin')
    p[26].x = 0.91
    expect(measureForm([p],0).form.shape).toBe('biellmann')
  })
})
