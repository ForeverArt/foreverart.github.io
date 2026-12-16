import { LANDMARKS as L, type PoseLandmark } from '@/platforms/figure-skating/core'
import { measureForm, torsoSize, type Form } from './form'
import { median } from './scale'
import { computeSpineTilt3D, computeTiltStats } from './spine'

export interface Turn {
  start: number
  end: number
  rpm: number
  wobble: number | null
  drift: number | null
  form?: Form
  evidence?: {
    channel: 'shoulders' | 'head' | 'leg' | 'depth'
    corroborated: boolean
    movingCamera: boolean
    recovered: boolean
  }
}

export function manualRPM(start: number | null, end: number | null, count: number) {
  if (start === null || end === null || end <= start || !Number.isInteger(count) || count < 1) return null
  return 60 * count / (end - start)
}

const torso = [L.LEFT_SHOULDER, L.RIGHT_SHOULDER, L.LEFT_HIP, L.RIGHT_HIP]
const ankles = [L.LEFT_ANKLE, L.RIGHT_ANKLE]
const visible = (p?: PoseLandmark) => !!p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 && (p.visibility ?? 1) >= 0.5

export function observe(landmarks: PoseLandmark[] | null, aspect: number) {
  if (!landmarks || !Number.isFinite(aspect) || aspect<=0 || !torso.every(id => visible(landmarks[id]))) return null
  // MediaPipe x and z are in image widths, y is in image heights.
  const frame = landmarks.map(p => ({ ...p, x: p.x * aspect, z: Number.isFinite(p.z) ? p.z! * aspect : undefined, visibility:visible(p) ? p.visibility : 0 }))
  const length = torsoSize(frame)
  if (!length || length < 0.07) return null
  return {
    signal: (frame[L.LEFT_SHOULDER].x - frame[L.RIGHT_SHOULDER].x) / length,
    tilt: computeSpineTilt3D(frame),
    feet: ankles.every(id => visible(landmarks[id])) ? frame : null,
    body: frame,
  }
}

export type Observation = ReturnType<typeof observe>
type Sample = NonNullable<Observation> & { t: number }
const GATE = 0.16
const MAX_GAP = 250

function measure(samples: Sample[], start: number, end: number): Turn {
  const minValid = Math.max(5, Math.ceil(samples.length * 0.75))
  const angles = samples.flatMap(s => s.tilt === null ? [] : [s.tilt])
  const body = samples.flatMap(s => s.body ? [s.body] : [])
  const tilt = angles.length >= minValid ? computeTiltStats(angles) : null
  const geometry = body.length >= minValid ? measureForm(body, tilt?.baselineTilt ?? null) : null
  return {
    start, end, rpm: 60000 / (end - start),
    wobble: tilt?.tiltWobble ?? null,
    drift: geometry?.drift ?? null,
    form: geometry?.form,
  }
}

export function summarize(turns: Turn[]) {
  const duration = turns.reduce((n, turn) => n + turn.end - turn.start, 0)
  return {
    duration,
    rpm: duration ? 60000 * turns.length / duration : null,
    peak: turns.length ? Math.max(...turns.map(t => t.rpm)) : null,
    wobble: median(turns.flatMap(t => t.wobble === null ? [] : [t.wobble])),
    drift: median(turns.flatMap(t => t.drift === null ? [] : [t.drift])),
  }
}

/** A missing observation ends a segment, never a partial turn. Times in ms. */
export class TurnDetector {
  private samples: Sample[] = []
  private side = 0
  private zero = 0
  private start: number | null = null
  private rising = 0
  current: Turn | null = null
  undersampled = false

  reset() {
    this.samples = []
    this.side = 0
    this.start = null
    this.current = null
    this.undersampled = false
  }

  push(t: number, observation: Observation): Turn | null {
    let prev: Sample | undefined = this.samples[this.samples.length - 1]
    if (prev && t <= prev.t) return null
    if (!observation || (prev && t - prev.t > MAX_GAP)) {
      this.reset()
      prev = undefined
    }
    if (!observation) return null
    if (this.current && t - this.current.end > 1.5 * (this.current.end - this.current.start)) this.current = null
    if (this.start !== null && t - this.start > 2250) this.reset()
    const { signal } = observation
    if (prev && (prev.signal > 0) !== (signal > 0)) {
      this.zero = prev.t + (t - prev.t) * prev.signal / (prev.signal - signal)
    }
    if (this.start === null && this.side !== 1) this.samples = []
    if (this.start === null && this.samples.length > 0 && t - this.samples[0].t > 250) this.samples.shift()
    this.samples.push({ t, ...observation })
    if (signal >= GATE && this.side !== 1) {
      this.rising = this.zero
      this.side = 1
    }
    if (signal > -GATE || this.side !== 1) return null
    this.side = -1
    const start = this.start
    const end = this.zero
    this.start = end
    // Use [start, end); tolerate numerical noise at an exact crossing.
    const samples = this.samples.filter(s => s.t < end - 1e-6)
    this.samples = this.samples.slice(samples.length)
    if (start === null) return null
    const period = end - start
    const fraction = (this.rising - start) / period
    const boundaries = [start, ...samples.map(s => s.t), end]
    this.undersampled = samples.length < 6 || boundaries.some((t, i) => i > 0 && t - boundaries[i - 1] > period * 0.35)
    if (this.undersampled || fraction < 0.22 || fraction > 0.78 || period < 75 || period > 2000.1) {
      this.current = null
      return null
    }
    this.current = measure(samples, start, end)
    return this.current
  }
}
