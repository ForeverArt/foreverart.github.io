import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Activity, ArrowLeft, ChartNoAxesColumn, CircleHelp, Film, History, RotateCcw, Target, UserRound, Users, Video, X } from 'lucide-react'
import { useWorkout } from './hooks/useWorkout'
import { useRoster } from './hooks/useRoster'
import { People, PlanEditor, SoundEditor } from './components/Training'
import { actions, actionName } from './rules/training'
import { speechService } from './lib/speechService'
import { Viewfinder } from './components/Viewfinder'
import { Actions, Settings, MoreSettings, CapturePanel, CaptureQuality } from './components/Controls'
import { Metrics, Trend } from './components/Metrics'
import { Review, SaveVideo } from './components/Review'
import { HistoryList } from './components/History'
import { VideoLab } from './components/VideoLab'
import './tracker.css'
import './training.css'

function Modal({ title, close, children, wide }: { title: string; close: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => { speechService.stop(); el.close() }
  }, [])
  return <dialog className={`st-modal ${wide ? 'st-wide' : ''}`} ref={ref} onCancel={e => { e.preventDefault(); close() }} aria-label={title}>
    <div className="st-row st-modal-top"><h2>{title}</h2><button className="st-icon" aria-label="关闭" onClick={close}><X size={20}/></button></div>
    <div className="st-modal-body">{children}</div>
  </dialog>
}

function Guide() {
  return <div className="st-guide">
    <h3>支撑脚与姿态</h3><p>单人固定机位。正反旋参考个人方向和支撑脚，姿态由肩、髋、膝、踝与手腕估计。单目画面无法确认用刃和真实接触点。</p>
    <h3>转速与完整圈数</h3><p>左右肩连线连续两次沿同一方向转到侧面，算一圈。每圈用时 0.5 秒，即 60 ÷ 0.5 = 120 RPM。只计连续可见的整圈，首尾可能少计。掉帧、反复转身和肩部遮挡会影响结果。</p>
    <h3>躯干晃动</h3><p>一圈内，肩髋中点连线相对画面竖直方向的估计倾角标准差。越小表示倾角变化越小，持续倾斜也可能很稳定。</p>
    <h3>支撑横移</h3><p>单脚采用支撑侧踝点的横向范围，双脚采用双踝中点，按躯干长度归一化。遮挡和低置信度可能导致分组中断。</p>
    <h3>训练复盘</h3><p>平均转速只计有效时间，晃动和横移取逐圈中位数。缺测显示短横线。所有结果均为单目估计，个人提示线与比赛评分无关。</p>
  </div>
}

export default function App() {
  const roster = useRoster()
  const {history,saveSession,change,storageError,current:{prefs,name}} = roster
  const {plan} = prefs
  const [panel, setPanel] = useState<'训练记录' | '测量说明' | '更多设置' | '训练档案' | '训练计划' | '声音与反馈' | null>(null)
  const [saved, setSaved] = useState(false)
  const [discard, setDiscard] = useState(false)
  const [file, setFile] = useState<File>()
  const picker = useRef<HTMLInputElement>(null)
  const w = useWorkout(prefs, saveSession)
  const currentSession = history.find(s=>s.date===w.review?.date) ?? w.review ?? undefined
  const report = currentSession && <Review session={currentSession} audio={prefs.audio} update={currentSession.demo ? undefined : saveSession}/>
  function closeReview() {
    if (w.video && !saved && !discard) { setDiscard(true); return }
    setDiscard(false)
    setSaved(false)
    setPanel(null)
    w.reset()
  }
  const controls = { prefs, change, w }
  return <main className="st-app">
    <header className="st-header">
      <div><a href="/" aria-label="返回平台" title="返回平台"><ArrowLeft size={20}/></a>
        <div className="st-logo" aria-hidden="true"><i/><i/><i/></div>
        <h1>Spin Tracker</h1><span>旋转训练</span>
      </div>
      <div className="st-modes" role="group" aria-label="训练模式">
        <button disabled={w.phase !== 'idle'} aria-pressed={!w.fast} onClick={() => w.selectMode('live')}><Activity/>实时训练</button>
        <button disabled={w.phase !== 'idle'} aria-pressed={w.fast} onClick={() => w.selectMode('fast')}><Video/>高速摄影</button>
        <button disabled={w.phase !== 'idle'} onClick={() => picker.current?.click()}><Film/>导入视频</button>
        <input type="file" hidden ref={picker} accept="video/*,.mov,.mp4,.m4v,.webm" aria-label="选择本地视频" onChange={e => {
          setFile(e.target.files?.[0]); e.target.value = ''
        }}/>
      </div>
      <nav>
        <button className="st-person" title="训练档案" aria-label="训练档案" disabled={w.phase !== 'idle'} onClick={()=>setPanel('训练档案')}>{roster.coach?<Users/>:<UserRound/>}<span>{name}</span></button>
        <button disabled={w.phase !== 'idle'} title="训练记录" onClick={() => setPanel('训练记录')} aria-label="训练记录"><History/><span>训练记录</span></button>
        <button disabled={w.active || w.phase === 'countdown'} onClick={() => setPanel('测量说明')} aria-label="测量说明"><CircleHelp/><span>测量说明</span></button>
      </nav>
    </header>
    <div className={`st-layout ${w.fast ? 'st-fast' : ''}`}>
      <Viewfinder {...controls}/>
      {w.fast ? <CapturePanel {...controls}/> : <section className="st-data">
        <div className="st-row"><h2><ChartNoAxesColumn size={19}/>实时数据</h2><small>{w.phase === 'demo' ? '模拟数据' : w.active ? w.resting ? `休息 ${w.resting}s` : `第 ${w.group.completed+1} 组 · ${w.group.phase}` : '等待训练'}</small></div>
        <button className="st-plan-link" disabled={w.phase!=='idle' && w.phase!=='ready'} onClick={()=>setPanel('训练计划')} title="训练计划" aria-label="训练计划">
          <Target size={17}/><span>{actions[plan.action]} · {plan.goal} 圈</span>
          <small>{w.current ? `估计 ${actionName(w.current,plan.direction)}` : `${plan.direction==='ccw'?'逆':'顺'}时针 · ${plan.rounds ? plan.rounds+' 组':'不限组'}`}</small>
        </button>
        <Metrics count={w.confirmed} data={w.current} estimate={w.visualRpm}/>
      </section>}
      <Settings {...controls} more={() => setPanel('更多设置')} sound={()=>setPanel('声音与反馈')}/>
      <Actions w={w} prefs={prefs}/>
      {w.fast ? <CaptureQuality {...controls}/> : <Trend turns={w.turns} elapsed={w.elapsed}/>}
    </div>
    {panel && !w.review && <Modal title={panel} close={() => setPanel(null)}>
      {panel === '训练档案' ? <People roster={roster} close={()=>setPanel(null)}/> : panel==='训练计划' ? <PlanEditor {...controls}/> : panel==='声音与反馈' ? <SoundEditor {...controls}/> : panel === '测量说明' ? <Guide/> : panel === '更多设置' ? <MoreSettings {...controls}/> : <HistoryList roster={roster}/>}
      {storageError && <small>本机存储不可用，刷新后数据将丢失。</small>}
    </Modal>}
    {file && <Modal title="视频复盘" wide close={() => setFile(undefined)}>
      <VideoLab blob={file} prefs={prefs} save={saveSession}/>
      {storageError && <small>本机存储不可用，记录仅本次有效。</small>}
    </Modal>}
    {w.review && <Modal wide={!!w.video} title={w.review.demo ? '演示复盘' : w.fast ? '录像复盘' : '训练复盘'} close={closeReview}>
      {w.video ? <>
        {w.review.note && <p role="status">{w.review.note}</p>}
        <VideoLab blob={w.video} cameraFps={w.review.capture?.fps} save={saveSession} prefs={prefs} live={w.fast?undefined:currentSession}/>
        <SaveVideo blob={w.video} date={w.review.date} done={() => { setSaved(true); setDiscard(false) }}/>
      </> : w.fast ? <p role="alert">{w.review.note}</p> : report}
      {storageError && <small>本机存储不可用，记录仅本次有效。</small>}
      {roster.coach && !w.review.demo && (!w.video || saved) && <button className="st-secondary" onClick={()=>{closeReview();setPanel('训练档案')}}><Users/>下一位学员</button>}
      {discard ? <div className="st-discard" role="alert"><p>录像尚未导出，离开将丢弃原片。</p><button className="st-secondary" onClick={() => setDiscard(false)}>返回</button><button className="st-delete" onClick={closeReview}>放弃录像</button></div>
        : <button className="st-primary" onClick={closeReview}><RotateCcw/>{w.review.demo ? '返回训练' : '再练一组'}</button>}
    </Modal>}
  </main>
}
