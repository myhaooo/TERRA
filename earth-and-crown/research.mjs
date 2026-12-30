// V7 T037. Adapted from Dot v3.1 governance. The campaign owns the clock,
// command receipts, production balances, treasury and replay.
import supplies from './content/v7/supplies.json' with {type:'json'}
import {equipped} from './equipment.mjs'
import catalog from './content/v7/research.json' with {type:'json'}
import inputs from './content/v7/production.json' with {type:'json'}
import openings from './content/v7/civic.json' with {type:'json'}
import {calendarAt} from './turns.ts'
import {cash} from './finance.mjs'

const point = 1_000_000
const price = 6 * point
const monthOf = turn => Math.floor((turn - 1) / 6)
const yearOf = s => calendarAt(s.epoch, s.turn).date[0]
const inRange = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max
const minimum = topic => Math.ceil(topic.turns * 3 / 5)

export function validateTechGraph(rows) {
  const index = new Map()
  for (const topic of rows) {
    const {id, nation, turns, minYear, requires, effect} = topic
    const validId = nation === '*' ? /^T[0-9]+$/.test(id) : id.startsWith(nation+'_T') && openings.starts.some(o=>o.id===nation)
    if (!validId || !inRange(turns, 1, 10_000) ||
        !inRange(minYear, 1, 9999) || !Array.isArray(requires) ||
        new Set(requires).size !== requires.length || !effect || !Object.keys(effect).length ||
        Object.entries(effect).some(([key,n]) => !/^[a-z][A-Za-z]*$/.test(key) || !Number.isSafeInteger(n))) {
      throw Error('无效通用课题 '+id)
    }
    if (index.has(id)) throw Error('重复科技 ID '+id)
    index.set(id, topic)
  }
  const visiting = new Set(), sorted = new Map()
  function visit(id, owner) {
    if (sorted.has(id)) return
    if (visiting.has(id)) throw Error('循环前置 '+owner+' → '+id)
    if (!index.has(id)) throw Error('缺失前置 '+owner+' → '+id)
    visiting.add(id)
    const topic = index.get(id)
    for (const dep of topic.requires) {
      const owner = index.get(dep)?.nation
      if (owner && owner!=='*' && owner!==topic.nation) throw Error('跨国前置 '+dep)
      visit(dep, id)
    }
    visiting.delete(id)
    sorted.set(id, topic)
  }
  for (const id of index.keys()) visit(id)
  return sorted
}

if (catalog.version !== 'V7' || !inRange(catalog.repeatSwitchCents,1,1000000)) throw Error('科研配置无效')
const topics = validateTechGraph([...catalog.topics,...supplies.topics])
const suspended = new Set(['sight','coverBP','artsResist','sortieRange','interceptBP',
  'recoveryBP','mobilizeBP','siegeBP','tradeRiskBP','cityEnergyBP'])

export function openResearch(s) {
  const actor = s.actors[0]
  const start = openings.starts.find(row => row.id === actor && row.map === s.map)
  const completed = inputs.ready[s.map+'/'+actor]
  if (!inRange(start?.researchSlots,1,6) || !Array.isArray(completed) ||
      new Set(completed).size !== completed.length) throw Error('科研开局无效 '+actor)
  for (const id of completed) {
    if (!topics.has(id) || topics.get(id).minYear > yearOf(s)) throw Error('开局科技无效 '+id)
  }
  // Opening output, prices and capacity are the V7 scenario baselines.
  // Only newly earned changes are applied on top of them.
  s.civic.research = {
    nation:actor, special:{}, slots:Array(start.researchSlots).fill(null), completed:[...completed],
    progress:{}, effects:{}, awards:[], switches:[], lastTurn:0
  }
}

function blockedReason(r, topic, year) {
  if (!topic || (topic.nation!=='*' && topic.nation!==r.nation)) return '未知或外方课题'
  if (r.completed.includes(topic.id)) return '已掌握'
  if (r.slots.includes(topic.id)) return '已占用研究槽'
  const missing = topic.requires.filter(id => !r.completed.includes(id))
  const reasons = []
  if (year < topic.minYear) reasons.push('须到 '+topic.minYear+' 年')
  if (missing.length) reasons.push('缺少 '+missing.join('、'))
  return reasons.join(' · ')
}

function switchFee(s) {
  const last = s.civic.research.switches.at(-1)
  return last && monthOf(last.turn) === monthOf(s.turn) ? catalog.repeatSwitchCents : 0
}

const retained = units => Math.floor(units * 9 / 10)

export function researchOrder(s, {kind,body}) {
  const r = s.civic.research
  const {slot, id} = body
  if (!inRange(slot, 0, r.slots.length-1)) throw Error('研究槽不存在')
  const previous = r.slots[slot]
  if (kind === 'PauseResearch' || kind === 'ResumeResearch') {
    if (!previous || previous !== id) throw Error('课题与槽位不符')
    const pause = kind === 'PauseResearch'
    if (r.progress[id].paused === pause) throw Error('课题状态已变')
    r.progress[id].paused = pause
    return {slot,id,status:(pause?'已暂停 ':'已恢复 ')+topics.get(id).name}
  }
  if (kind === 'StartResearch') {
    if (previous) throw Error('研究槽已满，请使用换题')
  } else if (kind === 'SwitchResearch') {
    if (!previous || body.previous !== previous) throw Error('原课题已变')
  } else throw Error('UNSUPPORTED')

  const topic = topics.get(id)
  const reason = blockedReason(r, topic, yearOf(s))
  if (reason) throw Error(reason)
  let fee = 0, kept = 0
  if (previous) {
    fee = switchFee(s)
    if (body.fee !== fee) throw Error('换题费用已变，请重新核对')
    if (fee) cash(s, -fee, '科研换题 '+previous+' → '+id, s.civic.finance.seat)
    const old = r.progress[previous]
    kept = retained(old.units)
    r.switches.push({turn:s.turn,slot,previous,id,before:old.units,kept,fee})
    old.units = kept
    old.rateCarry = 0
  }
  r.slots[slot] = id
  r.progress[id] ??= {units:0, elapsed:0, month:null, extraUsed:0, rateCarry:0, spent:0}
  r.progress[id].paused = false
  return {slot,id,previous,kept,fee,status:previous
    ? '改研'+topic.name+'，原题保留 '+kept+'，支付 '+(fee/100).toFixed(2)
    : '已立项 · '+topic.name}
}

// Work remains in the producing city's ledger. Only unspent work in a
// powered, controlled laboratory can fund acceleration.
function support(s) {
  const labs = []
  let available = 0, total = 0
  const debt = s.civic.finance.months.at(-1)?.debt
  for (const city of Object.values(s.civic.cities)) {
    if (s.blocked.includes(city.id)) continue
    const free = (city.researchWork ?? 0) - (city.researchSpent ?? 0)
    total += free
    const health = s.weather.damage[city.id]?.facilities ?? 100
    if (!(city.buildings.LAB && health > 0)) continue
    const powered = s.ledger.balances[city.id].energy > 0 || city.productionRemainders?.energy > 0
    labs.push({city:city.id, powered, free, planned:!!city.plan?.includes('REC09')})
    if (powered) available += free
  }
  const reason = debt && debt.paid < debt.due ? '债务违约' :
    !labs.length ? '缺少实验室' : !labs.some(l => l.powered) ? '实验室断电' : ''
  return {labs,total,available:reason ? 0 : available,reason}
}

function spend(s, pool, amount) {
  pool.available -= amount
  for (const lab of pool.labs) {
    if (!lab.powered || !lab.free) continue
    const c = s.civic.cities[lab.city]
    const used = Math.min(amount, lab.free)
    c.researchSpent = (c.researchSpent ?? 0) + used
    lab.free -= used
    amount -= used
    if (!amount) break
  }
  if (amount) throw Error('研究点不足')
}

function complete(s, slot, topic) {
  const r = s.civic.research
  r.slots[slot] = null
  r.completed.push(topic.id)
  for (const [key,n] of Object.entries(topic.effect)) {
    if (topic.nation!=='*') r.special[key]=n
    else if (key === 'slots') {
      const limit = Math.min(6, r.slots.length + n)
      while (r.slots.length < limit) r.slots.push(null)
    } else {
      r.effects[key] = (r.effects[key] ?? 0) + n
    }
  }
  if (topic.effect.railCapacity) s.civic.network.railBonus = r.effects.railCapacity+(s.civic.gov?.modifiers.railCapacity??0)
  r.awards.push({turn:s.turn, id:topic.id, effect:{...topic.effect}, slots:r.slots.length})
}

export function advanceResearch(s) {
  const r = s.civic.research
  if (r.lastTurn >= s.turn || !r.slots.some(Boolean)) return
  r.lastTurn = s.turn
  const awards=s.civic.gov?.grants
  if(awards?.study<0&&r.slots.some(k=>k&&!r.progress[k].paused)){awards.study++;return}
  const month = monthOf(s.turn)
  const pool = support(s)
  const rate = pool.reason ? 0 : Math.min(6000, (r.effects.researchBP ?? 0)+equipped(s,'researchBP')+(s.civic.gov?.modifiers.researchBP??0))
  // Snapshot all slots before settlement. A new slot or speed bonus starts next turn.
  for (const [slot,id] of r.slots.slice().entries()) {
    if (!id) continue
    const p = r.progress[id]
    if (p.paused) continue
    const topic = topics.get(id)
    if (p.month !== month) {
      p.month = month
      p.extraUsed = 0
    }
    p.elapsed++
    const grants=s.civic.gov?.grants
    if(grants?.study>0){
      const used=Math.min(grants.study,topic.turns-p.units)
      p.units+=used
      grants.study-=used
    }
    p.rateCarry += rate
    p.units = Math.min(topic.turns, p.units + 1 + Math.floor(p.rateCarry / 10000))
    p.rateCarry %= 10000
    const extra = Math.min(2 - p.extraUsed, Math.floor(pool.available / price), topic.turns - p.units)
    if (extra > 0) {
      spend(s, pool, extra * price)
      p.extraUsed += extra
      p.spent += extra * 6
      p.units += extra
    }
    if (p.units === topic.turns && p.elapsed >= minimum(topic)) complete(s, slot, topic)
  }
}

export function researchView(s) {
  const r = s.civic.research, year = yearOf(s), month = monthOf(s.turn)
  const pool = support(s)
  const describe = topic => {
    const p = r.progress[topic.id]
    const units = p?.units ?? 0
    const elapsed = p?.elapsed ?? 0
    const done = r.completed.includes(topic.id)
    const slot = r.slots.indexOf(topic.id)
    const remaining = Math.max(topic.turns - units, minimum(topic) - elapsed)
    return {...topic,units,elapsed,done,slot,remaining:done?0:remaining,kept:retained(units),
      paused:slot >= 0 && p.paused,extraUsed:p?.month===month?p.extraUsed:0,spent:p?.spent??0,
      reason:blockedReason(r, topic, year),pendingEffect:Object.keys(topic.effect).some(k=>suspended.has(k)),
      unlocks:inputs.buildings.filter(b=>b.requires.includes(topic.id)).map(b=>b.name)}
  }
  const rows=catalog.topics.map(describe)
  const national=supplies.topics.filter(t=>t.nation===r.nation).map(describe)
  return {year, slots:r.slots, rows, national, special:r.special, pool, fee:switchFee(s), awards:r.awards, switches:r.switches,
    effects:r.effects, completed:r.completed, repeatFee:catalog.repeatSwitchCents}
}
