import type {Scenario} from './scenario'

const starts = [1, 6, 11, 16, 21, 26] as const
const phases = Object.freeze([
  'opening', 'orders', 'movement', 'combatAndDelivery', 'development', 'reports'
] as const)

export function calendarAt(epoch: readonly number[], turn: number) {
  if (!Number.isSafeInteger(turn) || turn < 1) throw RangeError('回合从 1 起算')
  const offset = epoch[1] - 1 + Math.floor((turn - 1) / starts.length)
  const year = epoch[0] + Math.floor(offset / 12)
  const month = offset % 12 + 1
  const segment = (turn - 1) % starts.length
  const day = starts[segment]
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const last = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
  const days = (starts[segment + 1] ?? last + 1) - day
  return Object.freeze({turn, date:Object.freeze([year, month, day]), days})
}

// One deterministic sample per address. No global cursor or wall clock.
export function sample(seed:number, turn:number, subsystem:string, entity:string, index:number) {
  if (![seed,turn,index].every(Number.isSafeInteger) || seed < 0 || turn < 1 || index < 0 || !subsystem || !entity) {
    throw RangeError('无效的随机抽取参数')
  }
  const key = JSON.stringify([seed,turn,subsystem,entity,index])
  let x = 0x811c9dc5
  for (let i=0;i<key.length;i++) x = Math.imul(x ^ key.charCodeAt(i), 0x01000193)
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b)
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35)
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}

function clockAt(scenario:Scenario, turn:number) {
  return Object.freeze({scenario, ...calendarAt(scenario.epoch, turn)})
}
export type Clock = ReturnType<typeof clockAt>
export const startClock = (scenario:Scenario, turn=1) => clockAt(scenario, turn)

type Phase = typeof phases[number]
type Step = Readonly<{phase:Phase, settleMonth:boolean, reviewSeason:boolean}>

// Boundary flags belong to the outgoing turn's development phase.
export function resolveTurn(clock:Clock, visit?:(step:Step)=>void):Clock {
  for (const phase of phases) {
    const development = phase === 'development'
    visit?.(Object.freeze({
      phase,
      settleMonth: development && clock.turn % starts.length === 0,
      reviewSeason: development && clock.turn % 18 === 0
    }))
  }
  return clockAt(clock.scenario, clock.turn + 1)
}
export const resolveEmptyTurn = resolveTurn
