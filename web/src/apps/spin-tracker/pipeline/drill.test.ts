import { expect, it } from 'vitest'
import { Drill } from './drill'
import { defaultPlan } from '@spin/rules/training'
import { DEFAULT_THRESHOLDS } from '@spin/rules/thresholds'

it('closes a group only after the last period times out and re-arms the goal after rest', () => {
  const drill = new Drill()
  const plan = {...defaultPlan, action:'auto' as const, rounds:2, goal:2, hold:2, rest:5}
  const advance = (start:number) => drill.accept({start,end:start+1500,rpm:40,drift:null,wobble:null},start+1500,plan,{...DEFAULT_THRESHOLDS,minRPM:30})
  expect(advance(0)).toBe(false)
  expect(advance(1500)).toBe(true)
  expect(advance(3000)).toBe(false)
  expect(drill.expired(6000)).toBe(false)
  expect(drill.expired(7200)).toBe(true)
  expect(drill.close(7200,plan)?.done).toBe(false)
  expect(drill.restUntil).toBe(12200)
  expect(drill.close(8000,plan)).toBeNull()
  expect(advance(12200)).toBe(false)
  expect(advance(13700)).toBe(true)
  expect(drill.close(18000,plan)?.done).toBe(true)
  expect(drill.completed).toBe(2)
})
