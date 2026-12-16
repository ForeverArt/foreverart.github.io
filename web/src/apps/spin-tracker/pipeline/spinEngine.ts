import type { PoseLandmark } from '@/platforms/figure-skating/core'
import { observe, TurnDetector, type Observation, type Turn } from '@spin/features/turns'
import { backgroundShift, VisualPeriod, type Center, type GrayFrame } from '@spin/features/visualPeriod'

type Channel = NonNullable<Turn['evidence']>['channel']
interface Motion { t:number; x:number; y:number; pan:number; lost:boolean }

const ratio = (a:number,b:number) => Math.max(a,b)/Math.min(a,b)
const period = (t:Turn) => t.end-t.start
const channels:Channel[] = ['shoulders','head','leg','depth']

/** A channel owns its phase. Switching is allowed only after losing lock;
 * otherwise a head crossing and a shoulder crossing could count the same turn twice. */
class PhaseTrack {
  detector = new TurnDetector()
  last:Turn | null = null
  period = 0
  previous:Turn | null = null

  add(turn:Turn) {
    const gap = period(turn)
    const follows = this.last && this.last.end===turn.start && ratio(gap,this.period)<1.45
    this.previous = follows ? this.last : null
    this.last = turn
    this.period = follows ? 0.65*gap+0.35*this.period : gap
  }
  reset() {
    this.last = this.previous = null
    this.period = 0
    this.detector.reset()
  }
}

export class SpinEngine {
  private tracks = { shoulders:new PhaseTrack(), head:new PhaseTrack(), leg:new PhaseTrack(), depth:new PhaseTrack() }
  private active: Channel | null = null
  private history:Motion[] = []
  private visual = new VisualPeriod()
  private center:Center | null = null
  private image?:GrayFrame
  private shift = { x:0, y:0, distance:0 }
  private lastImage = -Infinity
  private lastPose = -Infinity
  private lastTime = -Infinity
  private aspect = 0
  private end = -Infinity
  current:Turn | null = null
  undersampled = false

  get estimate() { return this.visual.estimate }
  get visualRpm() {
    return this.estimate && Math.abs(this.lastTime-this.estimate.t)<300 ? this.visual.rpm : null
  }

  reset() {
    for (const key of channels) this.tracks[key].reset()
    this.active = null
    this.history = []
    this.visual.reset()
    this.center = this.current = null
    this.undersampled = false
    this.image = undefined
    this.shift = { x:0, y:0, distance:0 }
    this.lastImage = this.lastTime = this.lastPose = this.end = -Infinity
  }

  // This runs independently of inference on a live camera. A stale crop expires quickly.
  pushImage(t:number, image:GrayFrame) {
    if (!this.center || t-this.lastImage < 15 || t-this.lastPose>250) return
    if (this.image && this.image.width===image.width && this.image.height===image.height) {
      const delta = backgroundShift(this.image,image,this.center)
      if (delta) {
        this.shift.x += delta.x
        this.shift.y += delta.y
        this.shift.distance += Math.hypot(delta.x,delta.y)
      }
    }
    this.image = image
    this.lastImage = t
    this.visual.push(t,image,this.center)
  }

  push(t:number, points:PoseLandmark[]|null, aspect:number, image?:GrayFrame, obs:Observation=observe(points,aspect)): Turn[] {
    if (!Number.isFinite(t) || t<=this.lastTime) return []
    const track = this.active && this.tracks[this.active]
    const timeout = track ? Math.min(250,track.period*0.36) : 200
    if (aspect!==this.aspect || t-this.lastPose>timeout) this.reset()
    this.aspect = aspect
    this.lastTime = t
    if (!obs || !points) {
      if (this.center) this.history.push({t,x:NaN,y:NaN,pan:this.shift.distance,lost:true})
      this.current = null
      if (image) this.pushImage(t,image)
      return []
    }
    const x = (points[23].x+points[24].x)*aspect/2
    const y = (points[23].y+points[24].y)/2
    const shoulderY = (points[11].y+points[12].y)/2
    const dx = (points[11].x+points[12].x)*aspect/2-x
    const size = Math.hypot(dx,shoulderY-y,aspect*((points[11].z??0)+(points[12].z??0)-(points[23].z??0)-(points[24].z??0))/2)
    if (this.center && Math.hypot(x-this.center.x,y-this.center.y)>1.7*this.center.size) {
      this.reset()
      this.lastTime = t
    }
    const gain = 1-Math.exp(-(t-this.lastPose)/170)
    const prev = this.center ?? {x,y,size}
    this.center = {x:prev.x+gain*(x-prev.x),y:prev.y+gain*(y-prev.y),size:prev.size+gain*(size-prev.size)}
    this.lastPose=t
    if (image) this.pushImage(t,image)
    const {size:scale} = this.center
    this.history.push({t,x:x-this.shift.x,y:y-this.shift.y,pan:this.shift.distance,lost:false})
    while (this.history[0].t < t-4600) this.history.shift()

    const hips = aspect*(points[23].x-points[24].x)/scale
    const nose = points[0]
    const a = points[27], b = points[28]
    const leg = a && b && Math.abs(a.y-b.y)>0.18*scale ? a.y<b.y ? a : b : null
    const signals = {
      shoulders: 0.8*obs.signal+0.3*hips,
      head: nose && (nose.visibility??1)>=0.35 ? (x-nose.x*aspect)/scale : -dx/scale,
      leg: leg && (leg.visibility??1)>=0.4 ? (leg.x*aspect-x)/scale : 0,
      depth: points[11].z!=null && points[12].z!=null ? (points[11].z-points[12].z)*aspect/scale : 0,
    }
    const changed:Channel[] = []
    for (const key of channels) {
      const channel = this.tracks[key]
      const candidate = channel.detector.push(t,{...obs,signal:signals[key]})
      if (candidate) { channel.add(candidate); changed.push(key) }
    }
    if (this.active && t-this.end>1.65*this.tracks[this.active].period) {
      this.active = null
      this.current = null
    }
    this.undersampled = !this.current && this.tracks.shoulders.detector.undersampled
    for (const key of changed) {
      const ch = this.tracks[key]
      const last = ch.last!
      if (this.active && key!==this.active) continue
      const continuing = this.active === key && last.start===this.end
      if (!continuing && !ch.previous) continue
      const pending = continuing ? [last] : [ch.previous!,last]
      if (pending[0].start < this.end) continue
      const start = pending[0].start
      const span = this.history.filter(h=>h.t>=start && h.t<=last.end)
      const visible = span.filter(h=>!h.lost)
      if (visible.length<5 || visible.length<span.length*0.75) continue
      const n = Math.max(2,Math.floor(visible.length/4))
      let travelX=0, travelY=0
      for(let j=0;j<n;j++) {
        travelX+=visible[visible.length-n+j].x-visible[j].x
        travelY+=visible[visible.length-n+j].y-visible[j].y
      }
      if (Math.hypot(travelX,travelY)>scale*n*(continuing?1.05:1.35)) continue
      const vision = this.estimate
      const agrees = !!vision && Math.abs(t-vision.t)<300 && ratio(vision.period,ch.period)<1.24
      const second = channels.some(other=>{
        const s = this.tracks[other]
        return other!==key && s.last && t-s.last.end < ch.period*1.25 && ratio(s.period,ch.period)<1.25
      })
      if (!continuing && (key==='leg' || key==='depth') && !agrees && !second) continue
      if (continuing && !ch.previous && !agrees && !second) continue
      for (const turn of pending) {
        const samples = span.filter(h=>h.t>=turn.start && h.t<=turn.end)
        const movingCamera = samples.length>1 && samples[samples.length-1].pan-samples[0].pan > 0.1*scale
        turn.evidence = {channel:key,corroborated:agrees || second,movingCamera,recovered:samples.some(s=>s.lost)}
        if (movingCamera) turn.drift = null
      }
      this.active=key
      this.end=last.end
      this.current=last
      this.undersampled=false
      return pending
    }
    return []
  }
}
