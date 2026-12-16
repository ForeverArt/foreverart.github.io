import type { PoseLandmark } from '@/platforms/figure-skating/core'

const bones = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[24,26],[25,27],[26,28]]
const joints = Array.from(new Set(bones.flat()))

export function SkeletonOverlay({ landmarks, aspect }: { landmarks: PoseLandmark[]; aspect: number }) {
  const visible = (id: number) => landmarks[id] && (landmarks[id].visibility ?? 1) >= 0.5
  const x = (id: number) => landmarks[id].x * aspect * 1000
  const y = (id: number) => landmarks[id].y * 1000
  return <svg viewBox={`0 0 ${aspect * 1000} 1000`} preserveAspectRatio="xMidYMid meet" aria-hidden="true">
    {bones.map(([a,b]) => visible(a) && visible(b) && <line key={`${a}-${b}`} x1={x(a)} y1={y(a)} x2={x(b)} y2={y(b)} stroke="#48ffbd" strokeWidth={4}/>)}
    {joints.map(i => visible(i) && <circle key={i} cx={x(i)} cy={y(i)} r={7} fill="#fff" stroke="#148961" strokeWidth={3}/>)}
  </svg>
}
