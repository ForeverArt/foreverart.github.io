import type { Turn } from '@spin/features/turns'
import type { SpinThresholds } from './thresholds'

export function cue(turn: Pick<Turn, 'wobble' | 'drift' | 'rpm'>, limits: SpinThresholds) {
  if (turn.wobble !== null && turn.wobble > limits.maxWobbleDeg) return 'axis_wobble'
  if (turn.drift !== null && turn.drift > limits.maxDrift) return 'drift_detected'
  if (turn.rpm < limits.minRPM) return 'speed_drop'
  return null
}

export const cueText = {
  axis_wobble: '躯干晃动超过提示线',
  drift_detected: '双踝横移超过提示线',
  speed_drop: '转速低于目标',
}
