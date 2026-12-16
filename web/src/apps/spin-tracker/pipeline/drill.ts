import type { Turn } from '@spin/features/turns'
import { attemptResult, phaseAt, technicalCue, verified, type Plan } from '@spin/rules/training'
import type { SpinThresholds } from '@spin/rules/thresholds'

/** One uninterrupted camera session contains zero or more independently timed attempts. */
export class Drill {
  current: Turn[] = []
  completed = 0
  restUntil = 0
  lastConfirmed = 0
  reached = false
  tip: string | null = null
  phase = '等待起转'

  accept(turn: Turn, now: number, plan: Plan, limits: SpinThresholds) {
    this.current.push(turn)
    this.lastConfirmed = now
    this.phase = phaseAt(this.current,this.current.length-1)
    this.tip = technicalCue(this.current,plan,limits)
    const goal = !this.reached && attemptResult(this.current,plan,limits).reached
    if (goal) this.reached = true
    return goal
  }

  expired(now: number) {
    const last = this.current[this.current.length-1]
    return !!last && now-this.lastConfirmed > Math.max(1300,1.75*(last.end-last.start))
  }

  close(now: number, plan: Plan) {
    const turns = this.current
    if (!turns.length) return null
    this.current = []
    this.tip = null
    this.reached = false
    if (!turns.some(verified)) {
      this.phase = '等待起转'
      return null
    }
    this.completed++
    const done = plan.rounds > 0 && this.completed >= plan.rounds
    this.phase = done ? '计划完成' : '等待起转'
    this.restUntil = !done && plan.rest ? now + plan.rest*1000 : 0
    return {turns,done}
  }
}
