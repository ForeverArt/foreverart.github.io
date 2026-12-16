import type { PoseLandmark as Point } from '@/platforms/figure-skating/core'
import { median } from './scale'
import { computeCenterDrift } from './motion'

export type Foot = 'left' | 'right' | 'both' | 'unknown'
export type Shape = 'upright' | 'scratch' | 'sit' | 'camel' | 'layback' | 'biellmann' | 'iSpin' | 'unknown'
export interface Form {
  foot: Foot
  shape: Shape
  knee: number | null
  height: number | null
  depth: number | null
  lean: number | null
  arms: number | null
}

const z = (p: Point) => p.z ?? 0
const distance = (a: Point, b: Point) => Math.hypot(a.x-b.x, a.y-b.y, z(a)-z(b))
const mid = (a: Point, b: Point) => ({ x:(a.x+b.x)/2, y:(a.y+b.y)/2, z:(z(a)+z(b))/2 })
const visible = (p?: Point) => p && (p.visibility ?? 1) >= 0.55 && Number.isFinite(p.x + p.y)

export function torsoSize(frame: Point[]) {
  return distance(mid(frame[11], frame[12]), mid(frame[23], frame[24]))
}

function kneeAngle(hip: Point, knee: Point, ankle: Point) {
  const a = distance(hip,knee), b = distance(knee,ankle)
  if (a*b < 1e-5) return null
  const cosine = (a*a+b*b-distance(hip,ankle)**2)/(2*a*b)
  return Math.acos(Math.max(-1,Math.min(1,cosine))) * 180/Math.PI
}

function sample(p: Point[]) {
  const scale = torsoSize(p)
  const hips = mid(p[23],p[24]), shoulders = mid(p[11],p[12])
  const diff = (p[27].y-p[28].y)/scale
  const foot: Foot = Math.abs(diff) > 0.115 ? diff > 0 ? 'left' : 'right'
    : Math.abs(diff) < 0.055 ? 'both' : 'unknown'
  const i = diff > 0 ? 0 : 1
  const hip = p[23+i], knee = p[25+i], free = p[26-i], lifted = p[28-i]
  const deep = visible(knee) && distance(hip,knee) > 0.25*scale
  const depth = deep ? (knee.y-hip.y)/scale : null
  const height = visible(free) ? (p[24-i].y-free.y)/scale : null
  const angle = deep ? kneeAngle(hip,knee,p[27+i]) : null
  const vertical = (hips.y-shoulders.y)/scale
  const visibleHands = visible(p[15]) && visible(p[16])
  const arms = visibleHands ? (distance(p[15],shoulders) + distance(p[16],shoulders))/(2*scale) : null
  // Horizontal projection onto the athlete's forward direction, perpendicular to the shoulder line.
  const dx = p[11].x-p[12].x, dz = z(p[11])-z(p[12])
  const backward = ((shoulders.z-hips.z)*dx-(shoulders.x-hips.x)*dz) / (scale*Math.max(0.01,Math.hypot(dx,dz)))
  const crossed = (p[27].x-p[28].x)*dx+(z(p[27])-z(p[28]))*dz < -0.015*scale*scale
  let shape: Shape = 'unknown'
  if (foot !== 'unknown') {
    if (lifted.y < shoulders.y && [p[15],p[16]].some(hand => visible(hand) && distance(hand,lifted) < scale*0.45)) {
      const extension = visible(free) ? kneeAngle(p[24-i],free,lifted) : null
      if (extension !== null) shape = extension >= 145 ? 'iSpin' : 'biellmann'
    } else if (height !== null && height > 0.02 && Math.abs(vertical) < 0.65) shape = 'camel'
    else if (depth !== null && depth <= 0.08 && angle !== null && angle < 120) shape = 'sit'
    else if (backward > 0.45 && vertical > 0.15) shape = 'layback'
    else if (vertical > 0.78 && (angle === null || angle >= 130)) {
      shape = arms !== null && arms < 0.85 && crossed && foot !== 'both' ? 'scratch' : 'upright'
    }
  }
  return { foot, shape, scale, depth, height, angle, arms }
}

function vote<T extends string>(values: T[]): T | 'unknown' {
  const counts = new Map<T,number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0)+1)
  for (const [value,count] of counts) if (count >= values.length * 0.65) return value
  return 'unknown'
}

export function measureForm(frames: Point[][], lean: number | null): { form: Form; drift: number | null } {
  const samples = frames.map(sample)
  const foot = vote(samples.map(s => s.foot))
  const shape = foot === 'unknown' ? 'unknown' : vote(samples.map(s => s.shape))
  const xs = frames.flatMap((p,i) => samples[i].foot !== foot ? [] : [foot === 'left' ? p[27].x : foot === 'right' ? p[28].x : (p[27].x+p[28].x)/2]).sort((a,b) => a-b)
  const trim = Math.floor(xs.length*0.05)
  const scale = median(samples.map(s => s.scale))
  const drift = foot === 'both' ? computeCenterDrift(frames)
    : foot === 'unknown' || !scale ? null : (xs[xs.length-1-trim]-xs[trim])/scale
  function stat(key: 'depth'|'angle'|'height'|'arms') {
    const values = samples.flatMap(s => s[key] === null || s.foot !== foot ? [] : [s[key]])
    return values.length >= samples.length * 0.6 ? median(values) : null
  }
  return { drift, form: { foot, shape, lean, knee: stat('angle'), height: stat('height'), depth: stat('depth'), arms: stat('arms') } }
}
