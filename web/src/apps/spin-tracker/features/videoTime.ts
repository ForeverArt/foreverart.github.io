import { median } from './scale'

export function indexFrames(timestamps: number[]) {
  const times = Array.from(new Set(timestamps.filter(Number.isFinite))).sort((a,b) => a-b)
  if (times.length < 2) throw new Error('视频缺少有效的帧时间戳。')
  const intervals = times.slice(1).map((t,i) => t - times[i])
  const span = times[times.length - 1] - times[0]
  const typical = median(intervals)!
  const gaps = intervals.filter(t => t > typical * 1.5)
  const missing = gaps.reduce((sum, gap) => sum + Math.round(gap / typical) - 1, 0)
  return { times, fps: intervals.length / span, gaps: gaps.length, missingRate: missing / (missing + times.length) }
}

export type FrameIndex = ReturnType<typeof indexFrames>

export function frameAt(times: number[], timestamp: number) {
  let low = 0, high = times.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (times[middle] <= timestamp + 1e-6) low = middle
    else high = middle - 1
  }
  return low
}

// Seek inside a frame, never at the rounding boundary between adjacent pictures.
export function seekTime(times: number[], index: number) {
  const next = times[index + 1] ?? times[index] + 0.0001
  return Math.max(0, (times[index] + next) / 2)
}

export function motionTime(timestamp: number, start: number, stretch: number) {
  if (!(stretch >= 1 && stretch <= 64)) throw new Error('减速倍率应在 1 到 64 之间。')
  return (timestamp - start) / stretch
}
