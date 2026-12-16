export type CaptureMode = 'live' | 'fast'
export type CaptureTarget = 0 | 60 | 120 | 240

interface ImageSettings {
  exposureMode?: string
  exposureTime?: number
  focusMode?: string
  focusDistance?: number
}

interface CameraCapabilities extends MediaTrackCapabilities {
  exposureMode?: string[]
  exposureTime?: { min: number; max: number; step?: number }
  focusMode?: string[]
}

export function capabilities(track: MediaStreamTrack): CameraCapabilities {
  try { return track.getCapabilities() } catch { return {} }
}

export function captureSettings(track: MediaStreamTrack) {
  const settings: MediaTrackSettings & ImageSettings = track.getSettings()
  const caps = capabilities(track)
  const range = caps.exposureTime
  // Image Capture reports exposureTime in 100 microsecond units.
  const shutters = range && caps.exposureMode?.includes('manual') && caps.exposureMode.includes('continuous')
    ? [250, 500, 1000, 2000].filter(v => 10000 / v >= range.min && 10000 / v <= range.max && v >= (settings.frameRate ?? 0))
    : []
  return {
    width: settings.width, height: settings.height, fps: settings.frameRate,
    max: caps.frameRate?.max, shutters,
    shutter: settings.exposureTime ? Math.round(10000 / settings.exposureTime) : undefined,
    manual: settings.exposureMode === 'manual',
    focusLock: caps.focusMode?.includes('continuous') && caps.focusMode.includes('manual') && settings.focusDistance !== undefined,
    locked: settings.focusMode === 'manual',
  }
}

export function videoBitrate({ width = 1280, height = 720, frameRate = 30 }: MediaTrackSettings) {
  return Math.round(Math.min(60e6, Math.max(5e6, width * height * frameRate * 0.115)))
}

// Short preview-only sample. The browser may expose this API only in workers.
export function sampleDelivery(track: MediaStreamVideoTrack, report: (fps: number) => void) {
  if (typeof MediaStreamTrackProcessor === 'undefined') return
  let reader: ReadableStreamDefaultReader<VideoFrame>
  try {
    reader = new MediaStreamTrackProcessor({ track, maxBufferSize: 2 }).readable.getReader()
  } catch { return }
  let cancelled = false
  const stop = () => {
    if (cancelled) return
    cancelled = true
    void reader.cancel().catch(() => {})
  }
  async function sample() {
    let first: number | undefined
    let count = 0
    while (!cancelled) {
      const {value} = await reader.read()
      if (!value) break
      const time = value.timestamp
      value.close()
      first ??= time
      if (time - first >= 1000000) {
        if (!cancelled) report(count * 1000000 / (time - first))
        break
      }
      count++
    }
  }
  void sample().catch(() => {}).finally(stop)
  return stop
}

export function rateCandidates(target: CaptureTarget, maximum?: number) {
  const top = Math.min(target || maximum || 240, maximum || Infinity)
  return [top, ...[240, 120, 60, 30].filter(rate => rate < top)]
}

/** A reported maximum need not coexist with the camera's current resolution. */
export async function negotiateRate(track: MediaStreamTrack, target: CaptureTarget) {
  const candidates = rateCandidates(target, capabilities(track).frameRate?.max)
  for (const rate of candidates) {
    if (track.readyState === 'ended') return
    const actual = track.getSettings().frameRate
    if (actual && actual >= rate * 0.99 && (!target || actual <= target * 1.01)) return
    for (const height of [1080, 720]) {
      try {
        await track.applyConstraints({
          frameRate: { min: rate * 0.99, ideal: rate, max: rate * 1.01 },
          width: { ideal: height * 16 / 9 }, height: { ideal: height },
        })
        const granted = track.getSettings().frameRate
        if (!granted || granted >= rate * 0.99) return
      } catch { /* Try a smaller frame or a lower rate on this same camera. */ }
    }
  }
}
