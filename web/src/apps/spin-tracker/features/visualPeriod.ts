import { median } from './scale'

export interface GrayFrame {
  width: number
  height: number
  data: Uint8Array
}

/** Downsample before readback. No full-size image is retained between frames. */
export function makeSampler() {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  return (source: HTMLCanvasElement | HTMLVideoElement, aspect: number): GrayFrame | undefined => {
    if (!ctx || !Number.isFinite(aspect) || aspect <= 0) return
    const width = Math.round(192*Math.min(1,aspect))
    const height = Math.round(192/Math.max(1,aspect))
    if (width < 24 || height < 24) return
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    ctx.drawImage(source,0,0,width,height)
    const rgba = ctx.getImageData(0,0,width,height).data
    const data = new Uint8Array(width*height)
    for (let i = 0; i < data.length; i++) data[i] = (rgba[i*4]+2*rgba[i*4+1]+rgba[i*4+2]) >> 2
    return { width, height, data }
  }
}

export interface Center { x:number; y:number; size:number }

// Median motion of textured patches away from the skater. Use as a camera-motion
// veto for drift, not a metric reconstruction of the ice plane.
export function backgroundShift(prev: GrayFrame, now: GrayFrame, subject: Center) {
  const {width:w,height:h,data} = now
  const xs:number[] = [], ys:number[] = []
  for (let y=9; y<h-9; y+=16) for (let x=9; x<w-9; x+=18) {
    if (Math.hypot(x/h-subject.x,y/h-subject.y) < 1.45*subject.size) continue
    const k = y*w+x
    if (Math.abs(prev.data[k-2]-prev.data[k+2])+Math.abs(prev.data[k-2*w]-prev.data[k+2*w]) < 30) continue
    let best = Infinity, bx=0, by=0
    for (let dy=-3;dy<=3;dy++) for (let dx=-5;dx<=5;dx++) {
      let cost = (dx*dx+dy*dy)*1.5
      for (let b=-2;b<=2;b+=2) for (let a=-2;a<=2;a+=2) {
        const j = k+b*w+a
        cost += Math.abs(prev.data[j]-data[j+dy*w+dx])
      }
      if (cost < best) { best=cost; bx=dx; by=dy }
    }
    if (best < 170) { xs.push(bx); ys.push(by) }
  }
  if (xs.length < 4) return null
  const dx = median(xs)!, dy = median(ys)!
  const agree = xs.filter((x,i)=>Math.abs(x-dx)+Math.abs(ys[i]-dy)<=1).length
  return agree >= xs.length*0.6 ? {x:dx/h,y:dy/h} : null
}

interface Feature { t:number; pixels:Float32Array }

function crop(frame: GrayFrame, center: Center) {
  const {width:w,height:h,data} = frame
  const side = 16
  const pixels = new Float32Array(side*side)
  const span = Math.max(0.25,center.size*3.3)*h
  let i = 0
  for (let row=0; row<side; row++) for (let col=0; col<side; col++) {
    const x = Math.min(w-2,Math.max(0,center.x*h+((col+0.5)/side-0.5)*span))
    const y = Math.min(h-2,Math.max(0,center.y*h+((row+0.5)/side-0.5)*span))
    const k = Math.floor(y)*w+Math.floor(x)
    const u = x%1, v = y%1
    pixels[i++] = (data[k]*(1-u)+data[k+1]*u)*(1-v)+(data[k+w]*(1-u)+data[k+w+1]*u)*v
  }
  return pixels
}

export interface PeriodEstimate { t:number; period:number; strength:number }

/** Compare two adjacent cycles to their half-period offset on the actual PTS axis.
 * Low contrast, repeated identical frames and front/back symmetry are ambiguous. */
export class VisualPeriod {
  private history:Feature[] = []
  private lastCheck = -Infinity
  private stable = 0
  estimate:PeriodEstimate | null = null

  get rpm() {
    return this.estimate && this.stable >= 3 ? 60000/this.estimate.period : null
  }

  reset() {
    this.history = []
    this.estimate = null
    this.stable = 0
    this.lastCheck = -Infinity
  }

  push(t:number, image: GrayFrame, center: Center) {
    const rows = this.history
    if (rows.length && t-rows[rows.length-1].t < 15) return
    rows.push({t,pixels:crop(image,center)})
    while (rows.length && rows[0].t < t-4300) rows.shift()
    if (rows.length < 12 || t-this.lastCheck < 100) return
    this.lastCheck = t
    const n = rows.length
    const scores:number[] = []
    const periods:number[] = []
    for (let lag=5; lag<=Math.floor(n/2); lag++) {
      const period = (t - rows[n-2*lag].t)*lag/(2*lag-1)
      if (period>2100) break
      // Nearest timestamp rather than frame index: variable input cadence.
      let j=n-1, k=n-1, error=0, opposite=0, pairs=0
      for (let i=n-1;i>=0 && rows[i].t>t-period;i--) {
        const ref = rows[i].t-period
        while (j && Math.abs(rows[j-1].t-ref)<Math.abs(rows[j].t-ref)) j--
        while (k && Math.abs(rows[k-1].t-ref-period/2)<Math.abs(rows[k].t-ref-period/2)) k--
        if (Math.abs(rows[j].t-ref)>period*0.12 || Math.abs(rows[k].t-ref-period/2)>period*0.12) continue
        const a=rows[i].pixels, b=rows[j].pixels, c=rows[k].pixels
        for (let m=0;m<a.length;m++) {
          error += (a[m]-b[m])**2
          opposite += (a[m]-c[m])**2
        }
        pairs++
      }
      scores[lag] = pairs >= lag*0.75 && opposite > pairs*256*40 ? (opposite-error)/(opposite+error) : 0
      periods[lag] = period
    }
    let best:PeriodEstimate|null=null
    for (let i=6;i<scores.length;i++) {
      const peak=scores[i]
      if (peak<0.18 || peak<scores[i-1] || peak<(scores[i+1]??0) || periods[i]>2000) continue
      if (!best || peak>best.strength+0.11) best={ t,period:periods[i],strength:peak }
    }
    const consistent = this.estimate && best && Math.abs(best.period/this.estimate.period-1)<0.14
    this.stable = best && best.strength>=0.25 ? (consistent ? this.stable+1 : 1) : 0
    this.estimate = best
  }
}
