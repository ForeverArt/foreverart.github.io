import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ChartNoAxesColumn, CircleHelp, History, RotateCcw, X } from 'lucide-react'
import { defaults, useWorkout, type Preferences, type Session } from './hooks/useWorkout'
import { Viewfinder } from './components/Viewfinder'
import { Actions, Settings, MoreSettings } from './components/Controls'
import { Metrics, Trend } from './components/Metrics'
import { Review, HistoryList } from './components/Review'
import './tracker.css'

function load<T,>(key: string, fallback: T): T {
  try {
    const stored = JSON.parse(localStorage.getItem(key) || 'null')
    if (Array.isArray(fallback)) return Array.isArray(stored) ? stored as T : fallback
    return stored?.limits ? stored : fallback
  } catch { return fallback }
}

function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return <dialog className="st-modal" ref={ref} onCancel={e => { e.preventDefault(); close() }} aria-label={title}>
    <div className="st-row st-modal-top"><h2>{title}</h2><button className="st-icon" aria-label="关闭" onClick={close}><X size={20}/></button></div>
    <div className="st-modal-body">{children}</div>
  </dialog>
}

function Guide() {
  return <div className="st-guide">
    <h3>机位与取景</h3><p>单人直立旋转。镜头保持水平，固定在接近腰部的高度，留出手臂和冰鞋的空间。避免跟拍和逆光。</p>
    <h3>转速与完整圈数</h3><p>左右肩连线连续两次沿同一方向转到侧面，算一圈。每圈用时 0.5 秒，即 60 ÷ 0.5 = 120 RPM。只计连续可见的整圈，首尾可能少计。掉帧、反复转身和肩部遮挡会影响结果。</p>
    <h3>躯干晃动</h3><p>一圈内，肩髋中点连线相对画面竖直方向的估计倾角标准差。越小表示倾角变化越小，持续倾斜也可能很稳定。</p>
    <h3>双踝横移</h3><p>一圈内双踝中点的左右移动范围，相对于躯干长度的百分比。自由腿也会影响这个数值，不能直接当作冰刀位移。</p>
    <h3>训练复盘</h3><p>平均转速只计有效时间，晃动和横移取逐圈中位数。缺测显示短横线。所有结果均为单目估计，个人提示线与比赛评分无关。</p>
  </div>
}

export default function App() {
  const [prefs, setPrefs] = useState(() => load('spin-prefs-v1', defaults))
  const [history, setHistory] = useState(() => load<Session[]>('spin-history-v1', []))
  const [storageError, setStorageError] = useState(false)
  const [panel, setPanel] = useState<'训练记录' | '测量说明' | '更多设置' | null>(null)
  const [saved, setSaved] = useState(false)
  const [discard, setDiscard] = useState(false)
  function store(key: string, value: unknown) {
    try { localStorage.setItem(key, JSON.stringify(value)) } catch { setStorageError(true) }
  }
  function updateHistory(value: Session[]) {
    setHistory(value)
    store('spin-history-v1', value)
  }
  function change(p: Partial<Preferences>) {
    const next = { ...prefs, ...p }
    setPrefs(next)
    store('spin-prefs-v1', next)
  }
  const w = useWorkout(prefs, session => updateHistory([session, ...history].slice(0, 20)))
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
        <h1>Spin Tracker</h1><span>直立旋转训练</span>
      </div>
      <nav>
        <button disabled={w.phase !== 'idle'} onClick={() => setPanel('训练记录')} aria-label="训练记录"><History/><span>训练记录</span></button>
        <button disabled={w.active || w.phase === 'countdown'} onClick={() => setPanel('测量说明')} aria-label="测量说明"><CircleHelp/><span>测量说明</span></button>
      </nav>
    </header>
    <div className="st-layout">
      <Viewfinder {...controls}/>
      <section className="st-data">
        <div className="st-row"><h2><ChartNoAxesColumn size={19}/>实时数据</h2><small>{w.phase === 'demo' ? '模拟数据' : w.active ? '逐圈更新' : '等待训练'}</small></div>
        <Metrics count={w.turns.length} data={w.current}/>
      </section>
      <Settings {...controls} more={() => setPanel('更多设置')}/>
      <Actions w={w} prefs={prefs}/>
      <Trend turns={w.turns} elapsed={w.elapsed}/>
    </div>
    {panel && !w.review && <Modal title={panel} close={() => setPanel(null)}>
      {panel === '测量说明' ? <Guide/> : panel === '更多设置' ? <MoreSettings {...controls}/> : <HistoryList history={history} remove={date => updateHistory(history.filter(s => s.date !== date))}/>}
      {storageError && <small>本机存储不可用，刷新后数据将丢失。</small>}
    </Modal>}
    {w.review && <Modal title={w.review.demo ? '演示复盘' : '训练复盘'} close={closeReview}>
      <Review session={w.review} video={w.video} onSave={() => { setSaved(true); setDiscard(false) }}/>
      {storageError && <small>本机存储不可用，记录仅本次有效。</small>}
      {discard ? <div className="st-discard"><p>录像尚未导出，离开将丢弃原片。</p><button className="st-secondary" onClick={() => setDiscard(false)}>返回</button><button className="st-delete" onClick={closeReview}>放弃录像</button></div>
        : <button className="st-primary" onClick={closeReview}><RotateCcw/>{w.review.demo ? '返回训练' : '再练一组'}</button>}
    </Modal>}
  </main>
}
