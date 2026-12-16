import { BlobSource, CanvasSink, EncodedPacketSink, Input, MP4, QTFF, WEBM } from 'mediabunny'
import { indexFrames, motionTime, seekTime } from '@spin/features/videoTime'
import { observe, type Turn } from '@spin/features/turns'
import { makeSampler } from '@spin/features/visualPeriod'
import { SpinEngine } from '@spin/pipeline/spinEngine'
import { MediaPipePoseProvider } from '@spin/lib/mediapipePoseProvider'

export async function openVideo(blob: Blob, signal: AbortSignal) {
  signal.throwIfAborted()
  const input = new Input({ source: new BlobSource(blob), formats: [MP4, QTFF, WEBM] })
  signal.addEventListener('abort', () => input.dispose(), { once: true })
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) throw new Error('没有找到视频轨道。')
    const packets = new EncodedPacketSink(track)
    const timestamps: number[] = []
    for await (const packet of packets.packets(undefined, undefined, { metadataOnly: true })) {
      signal.throwIfAborted()
      if (packet.timestamp >= 0) timestamps.push(packet.timestamp)
      if (timestamps.length > 300000) throw new Error('视频过长，请截取单组训练片段。')
    }
    const width = await track.getDisplayWidth()
    const height = await track.getDisplayHeight()
    const canDecode = await track.canDecode().catch(() => false)
    return { ...indexFrames(timestamps), track, width, height, canDecode }
  } catch (error) {
    input.dispose()
    throw error
  }
}

export type Clip = Awaited<ReturnType<typeof openVideo>>

// Some phones can play HEVC via HTML video but do not expose a WebCodecs decoder.
function seek(video: HTMLVideoElement, time: number, signal: AbortSignal) {
  signal.throwIfAborted()
  return new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(fail, 6000)
    function clean() {
      clearTimeout(timer)
      video.removeEventListener('seeked', done)
      video.removeEventListener('error', fail)
      signal.removeEventListener('abort', fail)
    }
    function done() { clean(); resolve() }
    function fail() { clean(); reject(new Error('视频定位失败，请使用原片或转为 H.264。')) }
    signal.addEventListener('abort', fail, { once: true })
    video.addEventListener('seeked', done, { once: true })
    video.addEventListener('error', fail, { once: true })
    try { video.currentTime = time } catch { fail() }
  })
}

interface AnalysisOptions {
  clip: Clip
  url: string
  first: number
  last: number
  stretch: number
  signal: AbortSignal
  progress: (done: number) => void
}

async function* frames({ clip, first, last, url, signal }: AnalysisOptions) {
  const { times, width, height, track } = clip
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 960 / Math.max(width, height))
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  const ctx = canvas.getContext('2d')!
  if (clip.canDecode) {
    const sink = new CanvasSink(track, { width: canvas.width, poolSize: 2 })
    const start = first === 0 ? undefined : seekTime(times, first - 1)
    const end = times[last + 1] === undefined ? undefined : seekTime(times, last)
    for await (const frame of sink.canvases(start, end)) {
      signal.throwIfAborted()
      if (frame.timestamp < times[first] - 1e-6 || frame.timestamp > times[last] + 1e-6) continue
      ctx.drawImage(frame.canvas, 0, 0, canvas.width, canvas.height)
      yield { canvas, timestamp: frame.timestamp }
    }
    return
  }

  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  video.src = url
  try {
    for (let i = first; i <= last; i++) {
      await seek(video, seekTime(times, i), signal)
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      yield { canvas, timestamp: times[i] }
    }
  } finally {
    video.removeAttribute('src')
    video.load()
  }
}

export async function analyzeFrames(options: AnalysisOptions) {
  const { clip, first, stretch, signal, progress } = options
  const detector = new SpinEngine()
  const sample = makeSampler()
  const provider = new MediaPipePoseProvider({ smoothLandmarks: false })
  const turns: Turn[] = []
  let processed = 0, detected = 0
  try {
    await provider.initialize()
    signal.throwIfAborted()
    for await (const {canvas, timestamp} of frames(options)) {
      const t = motionTime(timestamp, clip.times[first], stretch) * 1000
      const pose = await provider.detect(canvas, {t})
      signal.throwIfAborted()
      const aspect = canvas.width/canvas.height
      const points = pose?.landmarks ?? null
      const observation = observe(points,aspect)
      if (observation) detected++
      turns.push(...detector.push(t,points,aspect,sample(canvas,aspect),observation))
      progress(++processed)
    }
    if (!processed) throw new Error('无法解码选区内的视频帧。')
    return { turns, processed, detected }
  } finally {
    await provider.close()
  }
}
