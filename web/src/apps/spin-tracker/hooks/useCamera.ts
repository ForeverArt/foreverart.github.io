import { useEffect, useRef, useState, useCallback } from 'react'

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

export interface FrameRateState {
  supported: boolean
  max: number
  current: number
}

const ZOOM_OFF: ZoomState = { supported: false, min: 1, max: 1, step: 0.1, current: 1 }
const FPS_OFF: FrameRateState = { supported: false, max: 30, current: 30 }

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

/** 读取设备支持的最高帧率 */
function readFrameRateState(track: MediaStreamTrack): FrameRateState {
  try {
    const caps = track.getCapabilities()
    const max = caps.frameRate?.max
    if (!max || max <= 30) return { ...FPS_OFF, current: track.getSettings().frameRate ?? 30 }
    return { supported: true, max, current: track.getSettings().frameRate ?? 30 }
  } catch {
    return FPS_OFF
  }
}

export function useCamera() {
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
  const [frameRate, setFrameRateState] = useState<FrameRateState>(FPS_OFF)

  const startCamera = useCallback(async (facingMode: 'environment' | 'user' = 'environment') => {
    release()
    const id = generation.current

    setState(s => ({ ...s, isReady: false, error: null, facingMode }))
    setZoomState(ZOOM_OFF)
    setFrameRateState(FPS_OFF)

    if (!navigator.mediaDevices?.getUserMedia) {
      setState(s => ({ ...s, error: '相机不可用。请用系统浏览器通过 HTTPS 或 localhost 打开。' }))
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
          frameRate: { ideal: 60 },
        },
        audio: false,
      })

      if (id !== generation.current || !videoRef.current) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      streamRef.current = stream

      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
        if (id !== generation.current) return
        const track = stream.getVideoTracks()[0]
        if (track) {
          track.onended = () => {
            if (id === generation.current) setState(s => ({ ...s, isReady: false, error: '相机连接已中断，请重新开启。' }))
          }
          const facing = track.getSettings().facingMode
          setState(s => ({ ...s, isReady: true, facingMode: facing === 'user' || facing === 'environment' ? facing : facingMode }))
          setZoomState(readZoomState(track))
          setFrameRateState(readFrameRateState(track))
        }
      }
    } catch (err) {
      if (id !== generation.current) return
      release()
      const name = err instanceof Error ? err.name : ''
      const error = name === 'NotAllowedError' ? '未获得相机权限。请在浏览器的网站设置中允许使用相机，再重试。'
        : name === 'NotFoundError' ? '未找到相机。请连接设备，或先体验演示。'
        : '无法启动相机。请关闭其他占用相机的应用，再重试。'
      setState(s => ({ ...s, isReady: false, error }))
    }
  }, [release])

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
    setFrameRateState(FPS_OFF)
  }, [release])

  /** 设置变焦倍率，自动 clamp 到设备支持范围 */
  const setZoom = useCallback((value: number) => {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track) return
    const clamped = Math.min(Math.max(value, zoom.min), zoom.max)
    track.applyConstraints({ advanced: [{ zoom: clamped } as MediaTrackConstraintSet] })
      .then(() => setZoomState(s => ({ ...s, current: clamped })))
      .catch(() => {})
  }, [zoom.min, zoom.max])

  /** 切换帧率，自动 clamp 到设备支持范围 */
  const setFrameRate = useCallback((value: number) => {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track) return
    const clamped = Math.min(value, frameRate.max)
    track.applyConstraints({ advanced: [{ frameRate: clamped }] })
      .then(() => setFrameRateState(s => ({ ...s, current: clamped })))
      .catch(() => {})
  }, [frameRate.max])

  // 组件卸载时清理
  useEffect(() => release, [release])

  return { videoRef, streamRef, state, zoom, setZoom, frameRate, setFrameRate, startCamera, stopCamera, switchCamera }
}
