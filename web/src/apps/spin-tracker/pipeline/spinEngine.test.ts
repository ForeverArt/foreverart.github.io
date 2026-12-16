import { describe, expect, it } from 'vitest'
import { SpinEngine } from './spinEngine'
import { backgroundShift, VisualPeriod } from '@spin/features/visualPeriod'
import { observe, type Turn } from '@spin/features/turns'
import { attemptResult, bestHold, defaultPlan, splitAttempts, technicalCue, verified } from '@spin/rules/training'
import { DEFAULT_THRESHOLDS } from '@spin/rules/thresholds'

function pose(t:number, x=0.5) {
  const phase = 2*Math.PI*t/500
  const p = Array.from({length:33},()=>({x,y:0.5,z:0,visibility:1}))
  for (const sign of [1,-1]) {
    const i = sign===1 ? 11 : 12
    p[i] = {x:x+sign*0.08*Math.cos(phase), y:0.3, z:sign*0.08*Math.sin(phase), visibility:1}
    p[i+12].x += sign*0.05*Math.cos(phase)
  }
  p[25].y=0.68; p[26].y=0.64
  p[27].y=0.9; p[28].y=0.73
  return p
}

function run(get:(t:number)=>ReturnType<typeof pose>|null, length=3050, step=25) {
  const engine = new SpinEngine()
  const out:Turn[] = []
  for(let t=0;t<length;t+=step) out.push(...engine.push(t,get(t),1))
  return out
}

describe('independent evidence and turn boundaries',()=>{
  it('confirms two consistent periods before publishing both and never duplicates a crossing',()=>{
    expect(run(t=>pose(t),1000)).toHaveLength(0)
    const result = run(t=>pose(t))
    expect(result).toHaveLength(5)
    expect(result.every(t=>verified(t) && Math.abs(t.rpm-120)<1)).toBe(true)
    expect(splitAttempts(result)).toHaveLength(1)
  })

  it('uses the head and lifted leg when the shoulders are foreshortened',()=>{
    const turns = run(t=>{
      const p=pose(0)
      const reach=0.18*Math.cos(t*Math.PI/250)
      p[0].x+=reach; p[28].x-=reach
      return p
    })
    expect(turns.length).toBeGreaterThanOrEqual(5)
    expect(turns.every(t=>t.evidence?.channel==='head' && verified(t))).toBe(true)
  })

  it('bridges a single missing sample, never a long disappearance or a large jump',()=>{
    const short=run(t=>t===850?null:pose(t))
    expect(splitAttempts(short)).toHaveLength(1)
    expect(short.filter(t=>t.evidence?.recovered)).toHaveLength(1)
    const long=run(t=>t>1500 && t<2100?null:pose(t),4000)
    expect(splitAttempts(long)).toHaveLength(2)
    expect(long.every(t=>t.end<1500 || t.start>=2100)).toBe(true)
    const jump=run(t=>pose(t,t<1500?0.2:0.8),3400)
    expect(splitAttempts(jump)).toHaveLength(2)
  })

  it('rejects fast travelling turns and sparse pose samples',()=>{
    expect(run(t=>pose(t,0.1+t*0.00055),1450)).toHaveLength(0)
    expect(run(t=>pose(t),3000,100)).toHaveLength(0)
  })

  it('separates support from pose, and withholds records and spoken correction on one channel',()=>{
    const turns=run(t=>{
      const p=pose(t)
      p[11].z=p[12].z=0
      p[28].visibility=0
      return p
    })
    expect(turns).toHaveLength(5)
    expect(turns[0].form).toMatchObject({shape:'upright',foot:'unknown'})
    expect(turns[0].drift).toBeNull()
    expect(turns.some(verified)).toBe(false)
    expect(bestHold(turns,'forward','ccw')).toBe(0)
    expect(attemptResult(turns,{...defaultPlan,action:'auto',hold:0},DEFAULT_THRESHOLDS)).toMatchObject({reached:false,rpm:null})
    expect(technicalCue(turns,defaultPlan,{...DEFAULT_THRESHOLDS,minRPM:200})).toBeNull()
    expect(observe(null,1)).toBeNull()
  })
})

describe('visual reference',()=>{
  const center={x:0.5,y:0.5,size:0.16}
  it('measures camera translation using patches outside the subject',()=>{
    const data=Uint8Array.from({length:96*96},(_,i)=>(i*i*19+i*11+Math.floor(i/96)*17)%251)
    const image={width:96,height:96,data}
    const moved={...image,data:data.map((_,i)=>data[i-2]??0)}
    expect(backgroundShift(image,moved,center)).toEqual({x:2/96,y:0})
  })

  it('estimates a repeating appearance without mistaking constant images for motion',()=>{
    const tracker=new VisualPeriod()
    const frame={width:64,height:64,data:new Uint8Array(4096)}
    for(let t=0;t<2000;t+=25) tracker.push(t,frame,center)
    expect(tracker.rpm).toBeNull()
    tracker.reset()
    for(let i=0;i<82;i++) {
      frame.data.fill(0)
      const angle=i*Math.PI/10
      for(let x=0;x<7;x++) for(let y=0;y<7;y++) {
        frame.data[(29+y+Math.round(Math.sin(angle)*9))*64+29+x+Math.round(Math.cos(angle)*9)]=230
      }
      tracker.push(i*25,frame,center)
    }
    expect(tracker.rpm).toBeCloseTo(120,0)
  })
})
