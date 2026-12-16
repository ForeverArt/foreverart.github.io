import { describe, expect, it } from 'vitest'
import { negotiateRate, rateCandidates, videoBitrate } from './capture'

describe('high speed capture', () => {
  it('honors nonstandard device limits and explicit user ceilings', () => {
    expect(rateCandidates(0,480)[0]).toBe(480)
    expect(rateCandidates(120,90)).toEqual([90,60,30])
    expect(rateCandidates(60,240)[0]).toBe(60)
  })

  it('checks the resulting track even if the camera silently ignored the constraint', async () => {
    let granted = 30
    const track = {
      getCapabilities: () => ({frameRate:{max:240}}),
      getSettings: () => ({frameRate:granted}),
      applyConstraints: async ({frameRate,height}: {frameRate:{ideal:number}; height:{ideal:number}}) => {
        if (height.ideal > 720) throw new Error('Unsupported format')
        if (frameRate.ideal <= 120) granted = frameRate.ideal
      },
    }
    await negotiateRate(track as unknown as MediaStreamTrack, 0)
    expect(granted).toBe(120)
  })

  it('allocates more bandwidth to high speed video within a mobile memory budget', () => {
    const fast = videoBitrate({width:1920,height:1080,frameRate:240})
    expect(fast).toBeGreaterThan(videoBitrate({width:1920,height:1080,frameRate:60}))
    expect(videoBitrate({width:3840,height:2160,frameRate:240})).toBeLessThanOrEqual(60e6)
  })
})
