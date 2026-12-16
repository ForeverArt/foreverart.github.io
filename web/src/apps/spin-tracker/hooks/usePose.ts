import { useEffect, useRef, type RefObject } from 'react'
import type { PoseLandmark } from '@/platforms/figure-skating/core'
import { MediaPipePoseProvider } from '@spin/lib/mediapipePoseProvider'
import { makeSampler, type GrayFrame } from '@spin/features/visualPeriod'

export function usePose(videoRef: RefObject<HTMLVideoElement>, active: boolean,
  onFrame: (t: number, points: PoseLandmark[] | null, aspect: number, fps: number) => void,
  onError: (error: string) => void,
  onImage?: (t: number, image: GrayFrame) => void) {
  const handlers = useRef({ onFrame, onError, onImage })
  handlers.current = { onFrame, onError, onImage }
  useEffect(() => {
    const video = videoRef.current
    if (!active || !video) return
    const provider = new MediaPipePoseProvider()
    const sample = makeSampler()
    let busy = false
    let lastImage = -Infinity
    let closed = false
    let frameId = 0
    let lastTime = -1
    let count = 0
    let fps = 0
    let epoch = 0
    let origin = 0
    let watchdog = window.setTimeout(() => fail('姿态模型加载超时，请检查网络后重试。'), 30000)
    const useVideoTime = typeof video.requestVideoFrameCallback === 'function'
    function fail(message: string) {
      if (!closed) handlers.current.onError(message)
    }
    function schedule() {
      if (closed || !video) return
      frameId = useVideoTime
        ? video.requestVideoFrameCallback((now, info) => void infer(now, info.mediaTime * 1000))
        : requestAnimationFrame(now => void infer(now, video.currentTime * 1000))
    }
    async function infer(now: number, mediaTime: number) {
      if (closed || !video) return
      if (mediaTime <= lastTime || video.readyState < 2) return schedule()
      if (lastTime < 0) {
        origin = now - mediaTime
        epoch = now
      }
      lastTime = mediaTime
      const t = origin + mediaTime
      const aspect = video.videoWidth / video.videoHeight
      // One in-flight pose. While it runs we can still sample the preview clock.
      schedule()
      if (handlers.current.onImage && t-lastImage>=15) {
        const gray = sample(video,aspect)
        if (gray) handlers.current.onImage(t,gray)
        lastImage=t
      }
      if (busy) return
      busy = true
      try {
        const pose = await provider.detect(video, { t })
        if (closed) return
        count++
        if (now - epoch >= 1000) {
          fps = Math.round(count * 1000 / (now - epoch))
          count = 0
          epoch = now
        }
        clearTimeout(watchdog)
        watchdog = window.setTimeout(() => fail('相机画面已停滞，请重新开启。'), 5000)
        handlers.current.onFrame(t, pose?.landmarks ?? null, aspect, fps)
      } catch {
        fail('姿态识别中断，请关闭其他占用相机的应用后重试。')
      } finally { busy = false }
    }
    provider.initialize().then(() => {
      if (closed) void provider.close()
      else schedule()
    }).catch(() => fail('无法加载姿态模型。请检查网络及浏览器的硬件加速设置。'))
    return () => {
      closed = true
      clearTimeout(watchdog)
      if (useVideoTime) video.cancelVideoFrameCallback(frameId)
      else cancelAnimationFrame(frameId)
      void provider.close()
    }
  }, [active, videoRef])
}
