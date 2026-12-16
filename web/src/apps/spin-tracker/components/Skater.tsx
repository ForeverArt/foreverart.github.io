import { useEffect, useRef } from 'react'
import { CatmullRomCurve3, Matrix4, Vector3 } from 'three'
import { demoAngle } from '@spin/pipeline/demo'

// The skater is a set of swept elliptic sections in centimetres, projected
// orthographically. A 2D point raster keeps WebGL available to MediaPipe.
type Section = [x: number, height: number, z: number, radius: number, depth?: number]
const tau = Math.PI * 2

function buildModel() {
  const cloud: { p: Vector3; size: number; light: number }[] = []
  let seed = 458
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647
  function sweep(steps: number, sections: Section[], pleats = false) {
    const curve = new CatmullRomCurve3(sections.map(([x,y,z]) => new Vector3(x,y,z)))
    const scale = new CatmullRomCurve3(sections.map(([,,,w,d = w], i) => new Vector3(w,d,i)))
    for (let row = 0; row < steps; row++) {
      const t = row / (steps - 1)
      const center = curve.getPoint(t)
      const { x: width, y: depth } = scale.getPoint(t)
      const tangent = curve.getTangent(t)
      const u = new Vector3(-tangent.y, tangent.x, 0).normalize()
      const v = u.clone().cross(tangent).normalize()
      const count = Math.ceil(4 * Math.max(width, depth)) + 10
      for (let j = 0; j < count; j++) {
        const a = tau * (j + random() * 0.45) / count
        const r = 1 + (pleats ? 0.11 * t * Math.sin(12 * a + t * 3) : 0)
        const p = center.clone().addScaledVector(u, Math.cos(a) * width * r).addScaledVector(v, Math.sin(a) * depth * r)
        if (pleats) p.y += t * (Math.sin(6 * a + t) * 2 + Math.cos(a) * 3)
        cloud.push({ p, light: 0.22 + random() * 0.66, size: 0.18 + random() * 0.49 })
        if (random() > 0.88) {
          const dust = p.clone().multiply(new Vector3(1 + random() * 0.2, 1, 1))
          dust.x -= random() ** 3 * 25
          dust.y += random() * 4 - 2
          cloud.push({ p: dust, light: 0.1 + random() * 0.4, size: random() * 0.5 })
        }
      }
    }
  }
  sweep(84, [[0,146,0,4],[0,142,0,10,6],[0,138,0,17,7],[0,130,0,14,10],[0,116,0,10,7],[0,101,0,14,10],[0,95,0,12,8]])
  sweep(16, [[0,153,0,4],[0,143,0,4.5]])
  sweep(34, [[-1,170,0,1],[-1,167,0,7,7],[-1,160,0,8,8],[-2,154,0,6.5,6],[-4,150,0,3,3]])
  sweep(12, [[-9,161,0,0.6],[-11,158,0,1.5],[-10,157,0,0.8]])
  sweep(19, [[6,174,-3,1],[6,170,-3,5],[6,165,-3,3]])
  sweep(108, [[-13,138,1,4],[-21,136,2,5],[-39,133,6,3.6],[-50,134,9,3.5],[-65,137,10,2],[-71,139,10,2.5,1.6],[-80,141,10,0.3]])
  sweep(110, [[14,138,0,4],[22,140,-2,5],[43,146,-7,3.5],[55,153,-6,3.3],[68,162,-4,2],[74,165,-3,2.6,1.6],[83,168,-2,0.3]])
  sweep(30, [[0,109,0,12,9],[0,103,0,16,12],[0,96,0,23,20],[0,91,0,30,27]], true)
  sweep(121, [[-7,99,1,8],[-5,80,2,7.5],[-2,58,2,4.6],[-2,45,1,5.2],[0,17,0,3]])
  sweep(26, [[0,22,0,4],[0,13,0,5],[-3,9,1,5],[-11,7,2,3.5],[-14,7,2,1]])
  sweep(30, [[6,2,0,0.4],[-11,2,2,0.5],[-15,3,2,0.35]])
  sweep(8, [[0,6,0,1],[0,2,0,1]])
  sweep(8, [[-9,6,2,1],[-9,2,2,1]])
  sweep(113, [[7,99,-2,8],[15,83,-2,7.1],[24,65,-1,4.5],[21,59,-4,4.5],[13,50,-7,5],[3,37,-9,3]])
  sweep(28, [[6,41,-9,4],[1,35,-9,5],[0,30,-9,4.6],[-1,21,-9,1.5]])
  sweep(28, [[10,37,-9,0.5],[6,20,-9,0.6],[5,18,-9,0.4]])
  return cloud
}

const model = buildModel()
const project = new Matrix4()
const vector = new Vector3()

function draw(ctx: CanvasRenderingContext2D, angle: number, width: number, height: number, scale: number) {
  ctx.clearRect(0, 0, width, height)
  ctx.save()
  ctx.translate(width / 2, height * 0.5 + 87 * scale)
  ctx.scale(scale, -scale)
  ctx.globalCompositeOperation = 'lighter'
  project.makeRotationY(angle)
  const mint = '#44efbb'
  ctx.strokeStyle = mint
  ctx.setLineDash([1.5,2.2])
  ctx.lineWidth = 0.42
  ctx.globalAlpha = 0.6
  ctx.beginPath()
  ctx.moveTo(0,-15)
  ctx.lineTo(0,191)
  ctx.stroke()
  ctx.setLineDash([])
  function orbit(x: number, y: number, r: number, h: number, tilt: number, start: number, arc: number, strength: number) {
    ctx.save()
    ctx.translate(x,y)
    ctx.rotate(tilt)
    for (let i = 0; i < 70; i++) {
      ctx.globalAlpha = strength * (i / 70) ** 1.8
      ctx.beginPath()
      ctx.ellipse(0,0,r,h,0,start + arc * i / 70,start + arc * (i + 1.1) / 70)
      ctx.stroke()
    }
    ctx.restore()
  }
  ctx.lineWidth = 0.32
  orbit(0,1,65,9,0,0,tau,0.7)
  orbit(0,1,54,7,0,3.4,tau,0.75)
  ctx.lineWidth = 0.9
  orbit(0,1,47,6,0,0.1,5,0.9)
  ctx.fillStyle = mint
  for (let i = 0; i < 144; i++) {
    const a = tau * i / 144
    ctx.globalAlpha = i % 6 ? 0.23 : 0.7
    ctx.fillRect(60 * Math.cos(a), 1 + 8 * Math.sin(a), 0.5, 0.5)
  }
  for (let i = 0; i < 15; i++) {
    ctx.lineWidth = i % 5 ? 0.15 : 0.52
    orbit(-4,95 + i * 0.65,88 - i * 1.4,17 + i * 0.55,0.18,1.1 + i * 0.13,3.7, i % 5 ? 0.33 : 0.94)
  }
  ctx.fillStyle = '#99fbe4'
  for (const { p, light, size } of model) {
    vector.copy(p).applyMatrix4(project)
    ctx.globalAlpha = light * (vector.z < 0 ? 0.52 : 1)
    ctx.fillRect(vector.x, vector.y, size, size)
  }
  ctx.strokeStyle = '#80fede'
  ctx.lineWidth = 0.63
  orbit(0,108,81,20,0.19,3.3,3.2,0.92)
  ctx.lineWidth = 0.25
  orbit(0,108,85,24,0.16,3.1,3.4,0.75)
  ctx.restore()
}

export default function Skater({ time }: { time?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const angle = useRef(-0.25)
  const paint = useRef(() => {})
  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const observer = new ResizeObserver(() => {
      const ratio = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = canvas.clientWidth * ratio
      canvas.height = canvas.clientHeight * ratio
      paint.current = () => draw(ctx, angle.current, canvas.width, canvas.height,
        Math.min(canvas.width / 217, (canvas.height - 92 * ratio) / 187))
      paint.current()
    })
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    angle.current = time === undefined ? -0.25 : demoAngle(time)
    paint.current()
  }, [time])
  return <canvas ref={ref} className="st-skater" aria-label="直立旋转动作示意" />
}
