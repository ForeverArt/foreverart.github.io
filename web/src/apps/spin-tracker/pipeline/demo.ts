// Integrated angular velocity: accelerate, settle, then slow down.
export function demoAngle(ms: number) {
  const s = ms / 1000
  return 2 * Math.PI * (1.25 * s + 9 * (1 - Math.cos(Math.PI * s / 10)) / Math.PI)
}

export function demoPose(ms: number) {
  const phase = demoAngle(ms)
  const x = 0.5 + 0.016 * Math.sin(ms / 520)
  const points = Array.from({ length: 33 }, () => ({ x, y: 0.51, z: 0 }))
  const lean = 0.02 + 0.018 * Math.cos(ms / 170)
  for (const side of [-1, 1]) {
    const i = side === 1 ? 11 : 12
    points[i] = {
      x: x + 0.09 * Math.cos(phase) * side + lean * Math.sin(phase), y: 0.27,
      z: 0.09 * Math.sin(phase) * side - lean * Math.cos(phase),
    }
    points[i + 16] = { x: x + 0.01 * Math.cos(phase), y: 0.91, z: 0 }
  }
  return points
}
