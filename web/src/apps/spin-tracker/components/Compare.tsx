import { useEffect, useRef, useState } from 'react'
import { Crosshair, Pause, Play, RotateCcw, X } from 'lucide-react'

export const stretchOptions = [1,2,4,5,8,10,16,32]

export function Compare({primary,second,stretch,anchor,close}: {
  primary:string; second:File; stretch:number; anchor:number; close:()=>void
}) {
  const a = useRef<HTMLVideoElement>(null)
  const b = useRef<HTMLVideoElement>(null)
  const [starts,setStarts] = useState([anchor,0])
  const [other,setOther] = useState(1)
  const [playing,setPlaying] = useState(false)
  const [error,setError] = useState('')
  const rates = [stretch,other]
  const max = Math.max(stretch,other)
  const video = (i:number)=> (i===0?a:b).current!
  useEffect(()=>{
    const url = URL.createObjectURL(second)
    const left = a.current!, right = b.current!
    right.src = url
    left.currentTime = anchor
    return ()=>{left.pause();right.pause();URL.revokeObjectURL(url)}
  },[second,anchor])

  function stop() {
    a.current?.pause(); b.current?.pause(); setPlaying(false)
  }
  function rewind() {
    stop()
    starts.forEach((start,i)=>{video(i).currentTime=start})
  }
  async function play() {
    if (playing) { stop(); return }
    if (video(0).ended || video(1).ended) rewind()
    const time = Math.max(0,(video(0).currentTime-starts[0])/stretch)
    try {
      const common = Math.max(1/max,0.125/Math.min(...rates))
      for (const [i,rate] of rates.entries()) {
        video(i).currentTime = starts[i]+time*rate
        video(i).playbackRate = common*rate
      }
      setPlaying(true)
      await Promise.all([video(0).play(),video(1).play()])
    } catch { stop();setError('当前编码或倍率不支持同步播放。') }
  }
  useEffect(()=>{
    if (!playing) return
    const id = window.setInterval(()=>{
      const left = a.current!, right = b.current!
      const target = starts[1]+(left.currentTime-starts[0])*other/stretch
      if (target >= right.duration || left.ended || right.ended) stop()
      else if (!right.seeking && Math.abs(right.currentTime-target)>0.06) right.currentTime=Math.max(0,target)
    },120)
    return ()=>clearInterval(id)
  },[playing,starts,stretch,other])
  return <section className="st-compare">
    <div className="st-row"><h3>同步对比</h3><button className="st-icon" aria-label="退出对比" title="退出对比" onClick={close}><X size={19}/></button></div>
    <div className="st-pair">{[a,b].map((ref,i)=><div key={i}>
      <video ref={ref} src={i===0 ? primary : undefined} muted playsInline controls={!playing} onEnded={stop} onError={()=>{stop();setError('无法播放对比视频')}}/>
      <div className="st-row"><button aria-label={i?'设置右侧同步点':'设置左侧同步点'} title="设置同步点" disabled={playing} onClick={()=>setStarts(starts.map((s,j)=>i===j?video(i).currentTime:s))}><Crosshair size={16}/>{starts[i].toFixed(2)}s</button>
        {i===0 ? <small>{stretch}×</small> : <select aria-label="右侧减速倍率" disabled={playing} value={other} onChange={e=>setOther(+e.target.value)}>{stretchOptions.map(r=><option key={r} value={r}>{r}×</option>)}</select>}
      </div>
    </div>)}</div>
    <div className="st-row"><button className="st-icon" title="回到同步点" aria-label="回到同步点" onClick={rewind}><RotateCcw size={18}/></button><button className="st-secondary" onClick={play}>{playing?<><Pause/>暂停对比</>:<><Play/>同步播放</>}</button></div>
    {error && <p role="alert">{error}</p>}
  </section>
}
