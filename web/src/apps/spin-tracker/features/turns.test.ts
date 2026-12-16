import { describe, expect, it } from 'vitest'
import { manualRPM, observe, summarize, TurnDetector, type Turn } from './turns'

function sample(t: number, rpm = 120, aspect = 1, feet = true, depth = true) {
  const angle = 2 * Math.PI * t * rpm / 60000
  const x = 0.09 * Math.cos(angle) / aspect
  const z = depth ? 0.04 * Math.sin(angle) / aspect : undefined
  const p = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0 as number | undefined, visibility: 1 }))
  p[11] = { x: 0.5 + x, y: 0.25, z, visibility: 1 }
  p[12] = { x: 0.5 - x, y: 0.25, z, visibility: 1 }
  p[27].x = p[28].x = 0.5 + 0.025 * Math.cos(angle) / aspect
  p[27].visibility = feet ? 1 : 0.1
  return observe(p, aspect)
}

function run(get: (t: number) => ReturnType<typeof sample>, step = 25, duration = 3100) {
  const detector = new TurnDetector()
  const turns: Turn[] = []
  for (let t = 0; t < duration; t += step) {
    const turn = detector.push(t, get(t))
    if (turn) turns.push(turn)
  }
  return { detector, turns }
}

describe('live turn boundaries', () => {
  it('checks manual markers in source seconds, without rounding or counting partial turns', () => {
    expect(manualRPM(0.35, 1.85, 3)).toBe(120)
    expect(manualRPM(2, 2, 1)).toBeNull()
    expect(manualRPM(null, 1, 1)).toBeNull()
    expect(manualRPM(0, 1, 1.5)).toBeNull()
  })

  it.each([60, 90, 120, 180, 240])('recovers %i rpm from uneven timestamps with duplicate callbacks', rpm => {
    const d = new TurnDetector()
    const turns: Turn[] = []
    for (let t = 0; t < 4200; t += t % 2 ? 29 : 35) {
      const turn = d.push(t, sample(t, rpm))
      if (turn) turns.push(turn)
      expect(d.push(t, sample(t, rpm))).toBeNull()
    }
    expect(turns.length).toBeGreaterThanOrEqual(Math.floor(rpm / 15) - 1)
    for (const turn of turns) expect(Math.abs(turn.rpm - rpm)).toBeLessThan(2)
  })

  it('counts only complete periods, correcting portrait and landscape geometry', () => {
    const portrait = run(t => sample(t, 120, 9 / 16)).turns
    const landscape = run(t => sample(t, 120, 16 / 9)).turns
    expect(portrait).toHaveLength(5)
    expect(portrait[0].drift).toBeCloseTo(0.2)
    expect(portrait[0].drift).toBeCloseTo(landscape[0].drift!)
    expect(portrait[0].wobble).toBeCloseTo(landscape[0].wobble!)
  })

  it('rejects standing jitter and undersampled turns', () => {
    expect(run(t => ({ ...sample(t)!, signal: Math.sin(t) / 10 })).turns).toHaveLength(0)
    expect(run(t => sample(t, 240), 50).turns).toHaveLength(0)
  })

  it('does not bridge tracking loss or retain stale speed', () => {
    const { detector, turns } = run(t => t === 800 || t > 2000 ? null : sample(t))
    expect(turns).toHaveLength(2)
    expect(detector.current).toBeNull()
    const d = new TurnDetector()
    for (let t = 0; t <= 700; t += 25) d.push(t, sample(t))
    expect(d.current).not.toBeNull()
    expect(d.push(1140, sample(1140))).toBeNull()
    expect(d.current).toBeNull()
  })

  it('preserves rpm without assuming perfect stability on missing depth or feet', () => {
    const { turns } = run(t => sample(t, 120, 1, false, false))
    expect(summarize(turns)).toMatchObject({ rpm: 120, drift: null, wobble: null })
  })

  it('uses the measured duration only, not the arithmetic mean of each turn', () => {
    const { turns } = run(t => sample(t))
    expect(summarize([turns[0], { ...turns[1], start: 4000, end: 5000, rpm: 60 }]).rpm).toBe(80)
    expect(summarize([]).rpm).toBeNull()
  })
})
