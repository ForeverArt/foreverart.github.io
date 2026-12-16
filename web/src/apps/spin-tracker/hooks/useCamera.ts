import { useEffect, useRef, useState, useCallback } from 'react'
import { captureSettings, negotiateRate, type CaptureMode, type CaptureTarget } from '@spin/lib/capture'

export interface CameraState {
  isReady: boolean
  error: string | null
  facingMode: 'environment' | 'user'
}

export interface ZoomState {
  supported: boolean
  min: number
  max: number
  step: number
  current: number
}

const ZOOM_OFF: ZoomState = { supported: false, min: 1, max: 1, step: 0.1, current: 1 }

/** zoom 等扩展能力不在标准 TS DOM 类型中，这里做窄化 */
interface ZoomCapable extends MediaTrackCapabilities {
  zoom?: { min: number; max: number; step?: number }
}

function readZoomState(track: MediaStreamTrack): ZoomState {
  try {
    const caps = track.getCapabilities() as ZoomCapable
    if (!caps.zoom) return ZOOM_OFF
    const settings = track.getSettings() as MediaTrackSettings & { zoom?: number }
    return {
      supported: true,
      min: caps.zoom.min,
      max: caps.zoom.max,
      step: caps.zoom.step || 0.1,
      current: settings.zoom ?? caps.zoom.min,
    }
  } catch {
    return ZOOM_OFF
  }
}

export function useCamera(mode: CaptureMode, target: CaptureTarget) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const generation = useRef(0)
  const release = useCallback(() => {
    generation.current++
    streamRef.current?.getTracks().forEach(track => track.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
  }, [])
  const [state, setState] = useState<CameraState>({
    isReady: false,
    error: null,
    facingMode: 'environment',
  })
  const [zoom, setZoomState] = useState<ZoomState>(ZOOM_OFF)
  const [profile, setProfile] = useState<ReturnType<typeof captureSettings>>()
  const [settingError, setSettingError] = useState('')
  const [adjusting, setAdjusting] = useState(false)
  const [previewFps, setPreviewFps] = useState(0)

  const startCamera = useCallback(async (facingMode: 'environment' | 'user' = 'environment') => {
    release()
    const id = generation.current

    setState(s => ({ ...s, isReady: false, error: null, facingMode }))
    setZoomState(ZOOM_OFF)
    setProfile(undefined)
    setSettingError('')
    setAdjusting(false)

    if (!navigator.mediaDevices?.getUserMedia) {
      setState(s => ({ ...s, error: '相机不可用。请用系统浏览器通过 HTTPS 或 localhost 打开。' }))
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: mode === 'fast' ? 1920 : 1280 },
          height: { ideal: mode === 'fast' ? 1080 : 720 },
          frameRate: { ideal: mode === 'fast' ? target || 240 : 60 },
        },
        audio: false,
      })

      if (id !== generation.current || !videoRef.current) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      streamRef.current = stream
      const track = stream.getVideoTracks()[0]
      if (!track) throw new Error('No video track')
      track.onended = () => {
        if (id === generation.current) setState(s => ({ ...s, isReady: false, error: '相机连接已中断，请重新开启。' }))
      }
      if (mode === 'fast') await negotiateRate(track, target)
      if (id !== generation.current) return
      videoRef.current.srcObject = stream
      await videoRef.current.play()
      if (id !== generation.current) return
      const facing = track.getSettings().facingMode
      setState(s => ({ ...s, isReady: true, facingMode: facing === 'user' || facing === 'environment' ? facing : facingMode }))
      setZoomState(readZoomState(track))
      setProfile(captureSettings(track))
    } catch (err) {
      if (id !== generation.current) return
      release()
      const name = err instanceof Error ? err.name : ''
      const error = name === 'NotAllowedError' ? '未获得相机权限。请在浏览器的网站设置中允许使用相机，再重试。'
        : name === 'NotFoundError' ? '未找到相机。请连接设备，或先体验演示。'
        : '无法启动相机。请关闭其他占用相机的应用，再重试。'
      setState(s => ({ ...s, isReady: false, error }))
    }
  }, [release, mode, target])

  const switchCamera = useCallback((isRunning: boolean) => {
    const next = state.facingMode === 'environment' ? 'user' : 'environment'
    if (isRunning) {
      startCamera(next)
    } else {
      // 未运行时只更新方向偏好，不启动摄像头
      setState(s => ({ ...s, facingMode: next }))
    }
  }, [state.facingMode, startCamera])

  const stopCamera = useCallback(() => {
    release()
    setState(s => ({ ...s, isReady: false, error: null }))
    setZoomState(ZOOM_OFF)
    setProfile(undefined)
    setSettingError('')
    setAdjusting(false)
  }, [release])

  async function adjust(key: 'zoom' | 'frameRate' | 'shutter' | 'focus', value: number) {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track || adjusting) return
    const id = generation.current
    setAdjusting(true)
    setSettingError('')
    try {
      const previous = track.getConstraints()
      if (key === 'frameRate') {
        await track.applyConstraints({ ...previous, frameRate: { ideal: value, max: value } })
      } else {
        const settings = track.getSettings() as MediaTrackSettings & { focusDistance?: number }
        const next = key === 'zoom' ? { zoom: value }
          : key === 'focus' ? (value ? { focusMode: 'manual', focusDistance: settings.focusDistance } : { focusMode: 'continuous' })
          : value ? { exposureMode: 'manual', exposureTime: 10000 / value } : { exposureMode: 'continuous' }
        const advanced = { ...previous.advanced?.[0], ...next }
        if (!value && key === 'shutter') delete advanced.exposureTime
        if (!value && key === 'focus') delete advanced.focusDistance
        await track.applyConstraints({ ...previous, advanced: [advanced as MediaTrackConstraintSet] })
      }
      if (id !== generation.current) return
      const actual = captureSettings(track)
      const zoom = readZoomState(track)
      setZoomState(zoom)
      setProfile(actual)
      const applied = key === 'focus' ? actual.locked === !!value : key === 'shutter'
        ? (value ? actual.manual && actual.shutter === value : !actual.manual)
        : key === 'zoom' ? Math.abs(zoom.current - value) < zoom.step : Math.abs((actual.fps ?? 0) - value) < 1
      if (!applied) setSettingError('设备未采用所选参数，已显示相机返回值。')
    } catch {
      if (id === generation.current) setSettingError('该组合不可用，请调整相机参数。')
    } finally {
      if (id === generation.current) setAdjusting(false)
    }
  }

  useEffect(() => {
    const video = videoRef.current
    setPreviewFps(0)
    if (!state.isReady || !video?.requestVideoFrameCallback) return
    let baseline: VideoFrameCallbackMetadata | undefined
    let handle = video.requestVideoFrameCallback(count)
    function count(_: number, info: VideoFrameCallbackMetadata) {
      baseline ??= info
      const seconds = info.mediaTime - baseline.mediaTime
      if (seconds >= 1) {
        setPreviewFps(Math.round((info.presentedFrames - baseline.presentedFrames) / seconds))
        baseline = info
      }
      handle = video!.requestVideoFrameCallback(count)
    }
    return () => video.cancelVideoFrameCallback(handle)
  }, [state.isReady])

  // 组件卸载时清理
  useEffect(() => release, [release])

  return { videoRef, streamRef, state, zoom, profile, previewFps, adjust, adjusting, settingError, startCamera, stopCamera, switchCamera }
}
