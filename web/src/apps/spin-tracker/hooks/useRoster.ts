import { useState } from 'react'
import { defaults, type Preferences, type Session } from './useWorkout'
import type { Action, Plan } from '@spin/rules/training'

type Preset = { plan:Plan; limits:Preferences['limits'] }
interface Skater {
  id:string
  name:string
  prefs:Preferences
  presets:Partial<Record<Action,Preset>>
}
interface Roster { people:Skater[]; active:string; coach:boolean }
const key = 'spin-roster-v2'
const sessionsKey = (id:string) => id === 'self' ? 'spin-history-v1' : `spin-history-${id}`
function load<T>(key:string, fallback:T): T {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback } catch { return fallback }
}
function readHistory(id:string) {
  const rows = load<Session[]>(sessionsKey(id),[])
  return Array.isArray(rows) ? rows.filter(row => row && Array.isArray(row.turns) && row.limits) : []
}
function initial(): Roster {
  const saved = load<Roster | null>(key,null)
  if (saved && Array.isArray(saved.people) && saved.people.some(person => person.id === saved.active)) return saved
  const legacy = load<Partial<Preferences>>('spin-prefs-v1',{})
  return { active:'self', coach:false, people:[{id:'self',name:'我',prefs:{...defaults,...legacy,plan:defaults.plan,audio:defaults.audio},presets:{}}] }
}

export function useRoster() {
  const [roster,setRoster] = useState(initial)
  const [history,setHistory] = useState(() => readHistory(roster.active))
  const [storageError,setError] = useState(false)
  const current = roster.people.find(p=>p.id===roster.active)!
  function store(k:string, value:unknown) {
    try { localStorage.setItem(k,JSON.stringify(value)) } catch { setError(true) }
  }
  function update(next:Partial<Roster>) {
    const value = {...roster,...next}
    if (value.active !== roster.active) setHistory(readHistory(value.active))
    setRoster(value)
    store(key,value)
  }
  function edit(patch:Partial<Skater>) {
    update({people:roster.people.map(p=>p.id === current.id ? {...p,...patch} : p)})
  }
  function change(partial:Partial<Preferences>) {
    const {prefs,presets} = current
    const next = {...prefs,...partial}
    if (partial.plan && partial.plan.action !== prefs.plan.action) {
      const preset = presets[partial.plan.action]
      next.plan = {...(preset?.plan ?? partial.plan),direction:partial.plan.direction}
      next.limits = preset?.limits ?? defaults.limits
    }
    edit({prefs:next, presets:{...presets,[prefs.plan.action]:{plan:prefs.plan,limits:prefs.limits}}})
  }
  function add(name:string) {
    const id = crypto.randomUUID()
    update({people:[...roster.people,{id,name,prefs:defaults,presets:{}}],active:id})
  }
  function remove() {
    if (roster.active === 'self') return
    try { localStorage.removeItem(sessionsKey(roster.active)) } catch { setError(true) }
    update({active:'self',people:roster.people.filter(p=>p.id!==roster.active)})
  }
  function updateHistory(next:Session[]) {
    setHistory(next)
    store(sessionsKey(roster.active),next)
  }
  function saveSession(session:Session) {
    updateHistory([session,...history.filter(row=>row.date!==session.date)].sort((a,b)=>b.date-a.date).slice(0,80))
  }
  return { ...roster,current,history,storageError,change,update,edit,add,remove,saveSession,updateHistory,readHistory }
}

export type RosterState = ReturnType<typeof useRoster>
