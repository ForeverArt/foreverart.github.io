import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Play, Square } from 'lucide-react'
import { speechService } from '@spin/lib/speechService'
import type { Turn } from '@spin/features/turns'
import type { AudioOptions } from '@spin/rules/training'

export interface ReplaySource {
  video: HTMLVideoElement
  offset: number
  stretch: number
}

interface Props {
  source: ReplaySource
  turns: Turn[]
  audio: AudioOptions
  explain: (i:number)=>string
  select: (i:number)=>void
}

export function NarratedReplay({source, turns, audio, explain, select}:Props) {
  const [running,setRunning] = useState(false)
  const [error,setError] = useState('')
  const controller = useRef<AbortController>()
  const control = useRef<HTMLButtonElement>(null)
  const {video,offset,stretch} = source
  useEffect(()=>()=>controller.current?.abort(),[video,offset,stretch])
  function start() {
    if (controller.current) { controller.current.abort(); return }
    const job = new AbortController()
    controller.current = job
    const rate = video.playbackRate
    video.scrollIntoView({block:'center'})
    let frame = 0, timeout = 0, index = 0
    function stop() {
      cancelAnimationFrame(frame)
      clearTimeout(timeout)
      video.pause()
      video.playbackRate = rate
      speechService.stop()
      controller.current = undefined
      setRunning(false)
    }
    function fail() {
      if (job.signal.aborted) return
      setError('回放或语音已中断')
      job.abort()
    }
    async function next() {
      if (job.signal.aborted) return
      if (index >= turns.length) { job.abort(); return }
      const t = turns[index]
      select(index)
      const end = offset+t.end*stretch/1000
      try {
        video.currentTime = offset+t.start*stretch/1000
        video.playbackRate = Math.min(1,Math.max(0.125,(t.end-t.start)*stretch/1300))
        timeout = window.setTimeout(fail, Math.max(15000,(t.end-t.start)*stretch/video.playbackRate+5000))
        await video.play()
      } catch { fail(); return }
      function step() {
        if (job.signal.aborted) return
        if (!video.ended && video.currentTime < end) { frame = requestAnimationFrame(step);return }
        video.pause()
        clearTimeout(timeout)
        timeout = window.setTimeout(fail,45000)
        const spoken = speechService.say(explain(index),audio,'review',ok=>{
          if (job.signal.aborted) return
          clearTimeout(timeout)
          if (!ok) return fail()
          index++
          void next()
        })
        if (!spoken) fail()
      }
      step()
    }
    job.signal.addEventListener('abort',stop,{once:true})
    video.closest('dialog')?.addEventListener('click',event=>{
      if (!control.current?.contains(event.target as Node)) job.abort()
    }, {capture:true, signal:job.signal})
    speechService.stop()
    setError('')
    setRunning(true)
    void next()
  }
  const element = <div className="st-narration">
    <button ref={control} className="st-secondary" onClick={start}>{running ? <><Square/>停止逐圈回放</> : <><Play/>逐圈回放与讲解</>}</button>
    {error && <small role="status">{error}</small>}
  </div>
  return running && video.parentElement ? createPortal(element,video.parentElement) : element
}
