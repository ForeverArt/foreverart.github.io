import { useState } from 'react'
import { Activity, Gauge, MoveHorizontal, RotateCw, Axis3D } from 'lucide-react'
import type { Turn } from '@spin/features/turns'

export function clock(ms: number) {
  const seconds = Math.floor(ms / 1000)
  return [Math.floor(seconds / 60), seconds % 60].map(n => String(n).padStart(2, '0')).join(':')
}

export function Metrics({ count, data, summary = false, estimate }: {
  count: number
  data: { rpm: number | null; wobble: number | null; drift: number | null } | null
  summary?: boolean
  estimate?: number | null
}) {
  const rows = [
    { name: summary ? '平均转速' : estimate ? '画面估速' : '实时转速', icon: Gauge, value: data?.rpm?.toFixed() ?? estimate?.toFixed(), unit: 'RPM', color: 'var(--mint)' },
    { name: '确认圈数', icon: RotateCw, value: count, unit: '圈', color: '#83baff' },
    { name: '躯干晃动', icon: Axis3D, value: data?.wobble?.toFixed(1), unit: '°', color: '#c1a2ff' },
    { name: '支撑横移', icon: MoveHorizontal, value: data?.drift == null ? null : (data.drift * 100).toFixed(1), unit: '%', color: '#ffbd78' },
  ]
  return <dl className="st-metrics">
    {rows.map(({ name, icon: Icon, value, color, unit }) => <div key={name}>
      <dt><Icon color={color} size={18} />{name}</dt>
      <dd><strong>{value ?? '–'}</strong><span>{unit}</span></dd>
    </div>)}
  </dl>
}

export function Trend({ turns, elapsed, review = false }: { turns: Turn[]; elapsed: number; review?: boolean }) {
  const [cursor, setCursor] = useState<number | null>(null)
  const seconds = Math.max(review ? 1 : 10, Math.ceil(elapsed / 1000))
  const range = review ? seconds : 10
  const start = seconds - range
  const recent = turns.filter(t => t.end >= start * 1000)
  const max = Math.max(180, ...recent.map(t => Math.ceil(t.rpm / 60) * 60))
  const x = (t: number) => 1000 * (t / 1000 - start) / range
  const y = (rpm: number) => 100 - 100 * rpm / max
  const selected = cursor === null ? undefined : recent.find(t => x(t.start) <= cursor && x(t.end) >= cursor)
  const segments: Turn[][] = []
  for (const [i, t] of recent.entries()) {
    if (recent[i - 1]?.end !== t.start) segments.push([])
    segments[segments.length - 1].push(t)
  }
  return <section className="st-trend">
    <div className="st-row"><h2><Activity size={19}/>转速曲线 <small>RPM</small></h2>
      <small>{selected ? `第 ${turns.indexOf(selected) + 1} 圈 · ${selected.rpm.toFixed()} RPM` : review ? '全程' : '最近 10 秒'}</small>
    </div>
    <div className="st-plot" onPointerLeave={() => setCursor(null)} onPointerMove={e => {
      const box = e.currentTarget.getBoundingClientRect()
      setCursor((e.clientX - box.left) * 1000 / box.width)
    }}>
      {[0, 1, 2, 3].map(i => <div className="st-y" key={i} style={{ bottom: `${100*i/3}%` }}><span>{max*i/3}</span></div>)}
      {[0, 1, 2, 3, 4, 5].map(i => <span key={i} className="st-x" style={{ left: `${20*i}%` }}>{+(start + range*i/5).toFixed(1)}s</span>)}
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-label="每圈转速随时间的变化">
        {segments.map(segment => {
          const first = segment[0], last = segment[segment.length - 1]
          const path = `M ${x(first.start)},${y(first.rpm)} ` + segment.map(t => `L ${x((t.start+t.end)/2)},${y(t.rpm)}`).join(' ') + ` H ${x(last.end)}`
          return <g key={first.start}>
            <path d={`${path} V100 H${x(first.start)} Z`} fill="var(--mint)" opacity="0.09"/>
            <path d={path} stroke="var(--mint)" strokeWidth="2" vectorEffect="non-scaling-stroke" fill="none"/>
          </g>
        })}
        {selected && <rect x={x(selected.start)} width={x(selected.end)-x(selected.start)} height="100" fill="var(--mint)" opacity=".18"/>}
      </svg>
    </div>
  </section>
}
