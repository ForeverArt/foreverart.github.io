import { describe, expect, it } from 'vitest'
import { frameAt, indexFrames, motionTime, seekTime } from './videoTime'
import { manualRPM, summarize, TurnDetector, type Turn } from './turns'

describe('source video time', () => {
  it('orders presentation timestamps and preserves long intervals rather than inventing frames', () => {
    const { times, fps, gaps, missingRate } = indexFrames([0.02,0,0.01,0.01,0.06,0.05])
    expect(times).toEqual([0,0.01,0.02,0.05,0.06])
    expect(fps).toBeCloseTo(4 / 0.06)
    expect(gaps).toBe(1)
    expect(missingRate).toBeCloseTo(2/7)
    expect(frameAt(times,0.049)).toBe(2)
    for (const i of times.keys()) expect(frameAt(times,seekTime(times,i))).toBe(i)
  })

  it.each([1, 4, 8, 16])('applies %i× file timing before checking turn duration', stretch => {
    const detector = new TurnDetector()
    const turns: Turn[] = []
    const start = 2.5
    for (let i = 0; i < 480; i++) {
      const t = motionTime(start + i * stretch / 240, start, stretch)
      const signal = Math.cos(2 * Math.PI * i / 120)
      const turn = detector.push(t * 1000, {signal, tilt:null, feet:null})
      if (turn) turns.push(turn)
    }
    expect(turns).toHaveLength(3)
    expect(summarize(turns).rpm).toBeCloseTo(120)
    expect(manualRPM(0, motionTime(start+stretch, start, stretch), 2)).toBe(120)
  })

  it('rejects unusable timelines and clock ratios', () => {
    expect(() => indexFrames([NaN,0,0])).toThrow()
    expect(() => motionTime(0,1,0)).toThrow()
  })
})
