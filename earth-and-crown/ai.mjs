import aiProfiles from './content/v7/ai.json' with {type:'json'}
import civic from './content/v7/civic.json' with {type:'json'}
import fields from './content/v7/fields.json' with {type:'json'}
import focusNodes from './content/v7/focus.json' with {type:'json'}
import policies from './content/v7/policies.json' with {type:'json'}
import researchCatalog from './content/v7/research.json' with {type:'json'}
import supplies from './content/v7/supplies.json' with {type:'json'}
import production from './content/v7/production.json' with {type:'json'}
import forces from './content/v7/mobilization.json' with {type:'json'}
import diplomacyData from './content/v7/diplomacy.json' with {type:'json'}
import atlas from './atlas.json' with {type:'json'}
import {calendarAt, sample} from './turns.ts'
import {cents, foodRequirement, fiscalStatic} from './vendor/dot/economy.mjs'
import {activeRates, focusEligibility, monthlyPP, relationKey, vote} from './vendor/dot/government.mjs'
import {world} from './freight.mjs'
import {networkFor} from './roads.mjs'
import {traffic} from './traffic.mjs'
import {
  advanceDiplomacyTurn,
  breachTreaty,
  computeAcceptance,
  createDiplomacyState,
  createEventState,
  diplomacyCandidates,
  evaluateDiplomacy,
  evaluateEvents,
  hasEligibleEventWindow,
  isAuthorizationValid,
  isTreatyEffective,
  observeDiplomacy,
  quoteDiplomacy,
  quoteEventChoice,
  scoreDiplomacy,
  scoreEventChoice,
  submitDiplomacy,
  submitEventChoice,
  treatyLifecycleStatus
} from './ai-diplomacy.mjs'
import {
  advanceBattleTurn,
  battleCandidates,
  createBattleState,
  evaluateBattle,
  hasBattleActionNeeded,
  hostileFor,
  legalFor,
  observeBattle,
  permitsFor,
  quoteBattle,
  scoreBattle,
  submitBattle
} from './ai-battle.mjs'

export {
  advanceBattleTurn,
  battleCandidates,
  breachTreaty,
  computeAcceptance,
  createBattleState,
  diplomacyCandidates,
  evaluateBattle,
  evaluateDiplomacy,
  evaluateEvents,
  hostileFor,
  isAuthorizationValid,
  isTreatyEffective,
  legalFor,
  observeBattle,
  observeDiplomacy,
  permitsFor,
  quoteBattle,
  quoteDiplomacy,
  quoteEventChoice,
  scoreBattle,
  scoreDiplomacy,
  scoreEventChoice,
  submitBattle,
  submitDiplomacy,
  submitEventChoice,
  treatyLifecycleStatus
}

const PROFILE_BY_NATION = new Map(aiProfiles.map(p => [p.nation, Object.freeze({
  ...p,
  weights: Object.freeze({...p.weights}),
  technology: Object.freeze([...p.technology])
})]))

const START_BY_MAP_NATION = new Map(civic.starts.map(s => [`${s.map}:${s.id}`, s]))
const START_FALLBACK = new Map(civic.starts.map(s => [s.id, s]))

const FOCUS_BY_ID = new Map(focusNodes.map(f => [f.id, f]))
const FOCUS_BY_NATION = new Map()
for (const f of focusNodes) {
  if (!FOCUS_BY_NATION.has(f.nation)) FOCUS_BY_NATION.set(f.nation, [])
  FOCUS_BY_NATION.get(f.nation).push(f)
}

const POLICY_BY_ID = new Map(policies.map(p => [p.id, p]))
const POLICY_GROUPS = {P05:[[2],[0]], P06:[[0],[2]], P09:[[1],[0]], P10:[[0],[1]]}

const ALL_TOPICS = [...researchCatalog.topics, ...supplies.topics]
const TOPIC_BY_ID = new Map(ALL_TOPICS.map(t => [t.id, t]))
const GENERAL_TOPICS = researchCatalog.topics
const NATIONAL_TOPICS = new Map()
for (const t of supplies.topics) {
  if (!NATIONAL_TOPICS.has(t.nation)) NATIONAL_TOPICS.set(t.nation, [])
  NATIONAL_TOPICS.get(t.nation).push(t)
}

const BUILDING_BY_ID = Object.fromEntries(production.buildings.map(b => [b.id, b]))
const GOODS_BY_ID = Object.fromEntries(production.resources.filter(r => r.kind === '仓储').map(r => [r.id, r]))
const RECIPE_BY_ID = Object.fromEntries(production.recipes.map(r => [r.id, r]))
const RECIPE_SEQUENCE = ['REC04', 'REC03', 'REC01', 'REC02', 'REC05', 'REC06', 'REC07', 'REC08', 'REC09']

const CITIES_BY_MAP_NATION = new Map()
for (const mapId of [1029, 1096]) {
  const byNation = new Map()
  for (const c of atlas[mapId].cities) {
    if (!c.isCity) continue
    if (!byNation.has(c.region)) byNation.set(c.region, [])
    byNation.get(c.region).push(c.id)
  }
  CITIES_BY_MAP_NATION.set(mapId, byNation)
}

const RELATIONS_INDEX = new Map()
const BASE_WARS_BY_MAP = new Map([[1029, new Set()], [1096, new Set()]])
const PAIR_KEY_BY_MAP = new Map([[1029, new Map()], [1096, new Map()]])
const COUNTRIES_BY_MAP = new Map()
for (const r of diplomacyData.relations) {
  RELATIONS_INDEX.set(relationKey(r.map, r.parties[0], r.parties[1]), r)
  if (r.war) {
    BASE_WARS_BY_MAP.get(r.map)?.add(r.parties[0])
    BASE_WARS_BY_MAP.get(r.map)?.add(r.parties[1])
  }
}
for (const mapId of [1029, 1096]) {
  const ids = atlas[mapId].countries.map(c => c.id)
  COUNTRIES_BY_MAP.set(mapId, ids)
  const pk = PAIR_KEY_BY_MAP.get(mapId)
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const k = relationKey(mapId, ids[i], ids[j])
      pk.set(`${ids[i]}:${ids[j]}`, k)
      pk.set(`${ids[j]}:${ids[i]}`, k)
    }
  }
}

const NEIGHBORS_BY_MAP_NATION = new Map()
for (const mapId of [1029, 1096]) {
  const mapCountries = atlas[mapId].countries.map(c => c.id)
  const neighbors = new Map(mapCountries.map(id => [id, new Set()]))
  const byCountry = new Map(mapCountries.map(id => [id, atlas[mapId].cities.filter(c => c.region === id)]))
  for (let i = 0; i < mapCountries.length; i++) {
    for (let j = i + 1; j < mapCountries.length; j++) {
      const a = mapCountries[i], b = mapCountries[j]
      const listA = byCountry.get(a), listB = byCountry.get(b)
      let close = false
      for (const ca of listA) {
        for (const cb of listB) {
          if (Math.abs(ca.col - cb.col) + Math.abs(ca.row - cb.row) <= 10) {
            close = true
            break
          }
        }
        if (close) break
      }
      if (close) {
        neighbors.get(a).add(b)
        neighbors.get(b).add(a)
      }
    }
  }
  NEIGHBORS_BY_MAP_NATION.set(mapId, neighbors)
}

const BASE_FRONTLINE_BY_MAP_NATION = new Map()
for (const mapId of [1029, 1096]) {
  const mapCountries = COUNTRIES_BY_MAP.get(mapId)
  const pk = PAIR_KEY_BY_MAP.get(mapId)
  const nbrs = NEIGHBORS_BY_MAP_NATION.get(mapId)
  const mapResult = new Map()
  for (const nation of mapCountries) {
    let warCount = 0, hostileCount = 0
    const myNbrs = nbrs.get(nation)
    for (const other of mapCountries) {
      if (other === nation) continue
      const base = RELATIONS_INDEX.get(pk.get(`${nation}:${other}`))
      if (base?.war) warCount++
      else if ((base?.relation ?? 0) < 0 && myNbrs.has(other)) hostileCount++
    }
    mapResult.set(nation, Object.freeze({warCount, hostileCount, pressure: Math.min(1, warCount * 0.5 + hostileCount * 0.15)}))
  }
  BASE_FRONTLINE_BY_MAP_NATION.set(mapId, mapResult)
}

const PREFERRED_FOCUS_CACHE = new Map()
for (const p of aiProfiles) {
  const nodes = FOCUS_BY_NATION.get(p.nation) ?? []
  const branchNum = p.preferredBranch.endsWith('_F2') ? 2 : 3
  const followId = `${p.nation}_F${branchNum + 2}`
  const altId = `${p.nation}_F${5 - branchNum}`
  const raw = [`${p.nation}_F1`, p.preferredBranch, followId, `${p.nation}_F6`, altId, ...nodes.map(n => n.id)]
  PREFERRED_FOCUS_CACHE.set(`${p.nation}:${p.preferredBranch}`, Object.freeze([...new Set(raw)]))
}

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const yearCache = new Map()
const yearAt = (epoch, turn) => {
  const k = `${epoch?.[0]}:${epoch?.[1]}:${turn}`
  let y = yearCache.get(k)
  if (y === undefined) {
    y = calendarAt(epoch, turn).date[0]
    if (yearCache.size >= 16) yearCache.delete(yearCache.keys().next().value)
    yearCache.set(k, y)
  }
  return y
}
const stockWeight = stock => {
  let n = 0
  for (const k in stock) {
    const v = stock[k]
    if (v) n += v * (GOODS_BY_ID[k]?.weight ?? 1)
  }
  return n
}
const totalStorageCap = st => st.cityCount * 100 + (st.buildings.DEPOT ?? 0) * 80
const roomTotal = st => Math.max(0, totalStorageCap(st) - stockWeight(st.stock))
const monthOf = turn => Math.floor((turn - 1) / 6)

function estimateBuilding(type, avgLevel) {
  const b = BUILDING_BY_ID[type]
  const cost = {}
  for (const [k, raw] of Object.entries(b.cost)) {
    const base = raw * (k === 'cash' ? 100 : 1)
    cost[k] = k === 'labor' ? base : Math.ceil(base * (100 + 45 * avgLevel) / 100)
  }
  return {
    cost,
    turns: Math.ceil(b.turns * (100 + 25 * avgLevel) / 100)
  }
}

function buildNationState(map, nation, s = null) {
  const start = START_BY_MAP_NATION.get(`${map}:${nation}`) ?? START_FALLBACK.get(nation)
  if (!start) throw Error(`未知 AI 国家 ${map}:${nation}`)
  const actualMap = start.map
  const ready = production.ready[`${actualMap}/${nation}`] ?? []
  const cityIds = [...(CITIES_BY_MAP_NATION.get(actualMap)?.get(nation) ?? [])]
  const activeForces = forces[actualMap]?.[nation]?.active ?? 0
  return {
    nation,
    map: actualMap,
    seat: start.seat,
    treasury: cents(start.treasury),
    pp: start.pp,
    stability: start.stability,
    goodwill: 0,
    defaults: 0,
    seats: [40, 35, 25],
    support: [50, 50, 50],
    focus: null,
    completed: [],
    flags: [],
    permanent: {},
    modifiers: {},
    policies: {active: {}, pending: {}},
    research: {
      slots: Array(start.researchSlots).fill(null),
      completed: [...ready],
      progress: {},
      effects: {},
      special: {},
      switches: []
    },
    stock: {...start.stocks},
    cities: cityIds,
    cityCount: start.cityCount,
    population: start.population,
    workers: start.workers,
    activeForces,
    buildings: {...start.buildings},
    taxBaseCents: cents(start.taxBase),
    maxCivilIP: start.maxCivilIP,
    maxMilitaryIP: start.maxMilitaryIP,
    productionPlan: ['REC04', 'REC03', 'REC01', 'REC02', 'REC05'],
    projects: [],
    debt: [],
    credit: 100,
    arrears: 0,
    deficitMonths: 0,
    months: [],
    austerityUntil: 0,
    diplomacy: createDiplomacyState(),
    events: createEventState(),
    battle: createBattleState(actualMap, nation, s),
    receipts: {},
    log: []
  }
}

function ensureAI(s) {
  if (!s.civic.ai) s.civic.ai = {order: [], nations: {}, logs: []}
  return s.civic.ai
}

function getNationState(s, nation, createIfMissing = false) {
  const aiState = s.civic?.ai
  if (aiState?.nations?.[nation]) return aiState.nations[nation]
  if (!createIfMissing) return null
  const container = ensureAI(s)
  const st = buildNationState(s.map, nation, s)
  container.nations[nation] = st
  if (!container.order.includes(nation)) container.order.push(nation)
  return st
}

function govProxy(st) {
  return {
    nation: st.nation,
    pp: st.pp,
    seats: st.seats,
    support: st.support,
    completed: st.completed,
    flags: st.flags,
    permanent: st.permanent,
    activePolicies: st.policies.active,
    pendingPolicies: st.policies.pending,
    focus: st.focus
  }
}

function debtCeiling(st) {
  if (st.defaults >= 2 || st.months.length < 6 || st.months.slice(-6).some(m => m.net >= 0)) return 0
  const recentRev = st.months.slice(-3).reduce((n, m) => n + m.revenue, 0)
  const owed = st.debt.reduce((n, d) => n + d.principal, 0)
  return Math.max(0, recentRev - owed)
}

const EST_CACHE = new WeakMap()

function monthlyEstimate(st, map) {
  let maint = 0
  for (const k in st.buildings) {
    const n = st.buildings[k]
    if (n) maint += (BUILDING_BY_ID[k]?.upkeep100 ?? 0) * n
  }
  const taxBP = st.modifiers.taxBP ?? 0
  const cash = Math.max(0, st.treasury)
  const key = `${map}|${st.stability}|${st.taxBaseCents}|${st.workers}|${st.activeForces}|${maint}|${cash}|${taxBP}`
  const cached = EST_CACHE.get(st)
  if (cached && cached.key === key) return cached.est
  const est = fiscalStatic({
    map,
    stability: st.stability,
    taxBaseCents: st.taxBaseCents,
    workers: st.workers,
    active: st.activeForces,
    maintenanceCents: maint,
    treasuryCents: cash,
    taxFactorBP: 10000 + taxBP
  })
  EST_CACHE.set(st, {key, est})
  return est
}

function frontlinePressureFor(s, nation) {
  const fChanges = s.civic?.foreign?.changes
  let hasChanges = false
  if (fChanges) {
    for (const _ in fChanges) { hasChanges = true; break }
  }
  if (!hasChanges) {
    return BASE_FRONTLINE_BY_MAP_NATION.get(s.map)?.get(nation) ?? {warCount: 0, hostileCount: 0, pressure: 0}
  }
  const mapCountries = COUNTRIES_BY_MAP.get(s.map)
  if (!mapCountries || !mapCountries.includes(nation)) return {warCount: 0, hostileCount: 0, pressure: 0}
  const neighbors = NEIGHBORS_BY_MAP_NATION.get(s.map)?.get(nation) ?? new Set()
  const pk = PAIR_KEY_BY_MAP.get(s.map)
  let warCount = 0, hostileCount = 0
  for (const other of mapCountries) {
    if (other === nation) continue
    const k = pk.get(`${nation}:${other}`)
    const base = RELATIONS_INDEX.get(k)
    const delta = fChanges[k]
    const war = delta?.war ?? base?.war ?? false
    const rel = delta?.relation ?? base?.relation ?? 0
    if (war) warCount++
    else if (rel < 0 && neighbors.has(other)) hostileCount++
  }
  const pressure = Math.min(1, warCount * 0.5 + hostileCount * 0.15)
  return {warCount, hostileCount, pressure}
}

export function getProfile(nation) {
  return PROFILE_BY_NATION.get(nation) ?? null
}

export function listProfiles() {
  return [...PROFILE_BY_NATION.values()]
}

// 1. OBSERVE: read only this nation's own state + public map/relations/clock.
function _observe(s, nation, freeze = true) {
  const profile = getProfile(nation)
  if (!profile) throw Error(`未知 AI 配置 ${nation}`)
  const st = getNationState(s, nation, false) ?? buildNationState(s.map, nation)
  const year = yearAt(s.epoch, s.turn)
  const foodNeed = foodRequirement(st.population)
  const councilVote = vote(st.seats, st.support)
  const frontline = frontlinePressureFor(s, nation)
  const est = monthlyEstimate(st, st.map ?? (START_BY_MAP_NATION.has(`${s.map}:${nation}`) ? s.map : 1029))
  const monthlyUpkeepEst = est.maintenance + est.services + est.payroll
  const food = st.stock.food ?? 0
  const supply = st.stock.supply ?? 0
  const energy = st.stock.energy ?? 0
  const foodDeficit = Math.max(0, foodNeed - food)
  const supplyDeficit = Math.max(0, profile.supplyReserve - supply)
  const energyLow = energy < Math.max(4, Math.ceil((st.buildings.CIV ?? 0) * 0.5))
  const famine = food < foodNeed || supply < profile.supplyReserve
  const deficit = st.deficitMonths >= 2 || (st.deficitMonths >= 1 && st.treasury < monthlyUpkeepEst) || st.treasury < 1500
  let activeProjectsCount = 0
  for (const p of st.projects) {
    if (!p.ended && p.status === '施工') activeProjectsCount++
  }
  let freeSlots = 0
  for (const x of st.research.slots) {
    if (x === null) freeSlots++
  }
  const activePolicies = {}
  for (const k in st.policies.active) {
    const v = st.policies.active[k]
    activePolicies[k] = v ? {...v, rates: v.rates ? {...v.rates} : undefined} : v
  }
  const pendingPolicies = {}
  for (const k in st.policies.pending) {
    const v = st.policies.pending[k]
    pendingPolicies[k] = v ? {...v} : v
  }

  const out = {
    turn: s.turn,
    year,
    map: s.map,
    nation,
    treasury: st.treasury,
    pp: st.pp,
    stability: st.stability,
    goodwill: st.goodwill,
    deficitMonths: st.deficitMonths,
    arrears: st.arrears,
    credit: st.credit,
    debt: st.debt.length ? st.debt.map(d => ({...d})) : [],
    debtCeiling: debtCeiling(st),
    monthlyNetEst: est.net,
    monthlyUpkeepEst,
    austerityActive: (st.austerityUntil ?? 0) > s.turn,
    seats: [...st.seats],
    support: [...st.support],
    vote: councilVote,
    focus: st.focus ? {...st.focus} : null,
    completedFocus: [...st.completed],
    flags: [...st.flags],
    policies: {
      active: activePolicies,
      pending: pendingPolicies
    },
    research: {
      slots: [...st.research.slots],
      completed: [...st.research.completed],
      freeSlots
    },
    stock: {...st.stock},
    room: roomTotal(st),
    cityCount: st.cityCount,
    population: st.population,
    buildings: {...st.buildings},
    productionPlan: [...st.productionPlan],
    activeProjectsCount,
    foodNeed,
    foodDeficit,
    supplyDeficit,
    supplyReserve: profile.supplyReserve,
    energyLow,
    famine,
    deficit,
    frontline
  }
  return freeze ? Object.freeze(out) : out
}

export function observe(s, nation) {
  return _observe(s, nation, true)
}

function preferredFocusPath(nation, preferredBranch) {
  const cached = PREFERRED_FOCUS_CACHE.get(`${nation}:${preferredBranch}`)
  if (cached) return cached
  const nodes = FOCUS_BY_NATION.get(nation) ?? []
  const branchNum = preferredBranch.endsWith('_F2') ? 2 : 3
  const followId = `${nation}_F${branchNum + 2}`
  const altId = `${nation}_F${5 - branchNum}`
  return [
    `${nation}_F1`,
    preferredBranch,
    followId,
    `${nation}_F6`,
    altId,
    ...nodes.map(n => n.id)
  ]
}

// 2. CANDIDATES (<= 12) across budget/produce, build, research, focus, policy.
export function candidates(obs, profile) {
  const list = []
  const seen = new Set()
  const add = cand => {
    const id = `${cand.kind}:${cand.target}`
    if (seen.has(id)) return
    seen.add(id)
    list.push({...cand, id})
  }

  // A. Emergency food / supply / austerity / production
  if (obs.foodDeficit > 0 || obs.stock.food < obs.foodNeed + 4) {
    const qty = clamp(obs.foodDeficit > 0 ? obs.foodDeficit : 4, 1, 10)
    add({kind: 'budget', target: 'EMERGENCY_FOOD', qty, label: `应急购粮 ${qty} 份`})
  }
  if (obs.deficit && (!obs.austerityActive || obs.activeProjectsCount > 0)) {
    add({kind: 'budget', target: 'AUSTERITY', label: '紧缩财政暂缓非急工程'})
  }
  if (obs.deficitMonths >= 3 && obs.debtCeiling > 0) {
    const amount = Math.min(obs.debtCeiling, Math.max(500, obs.monthlyUpkeepEst))
    add({kind: 'budget', target: 'BOND', amount, label: '发行国债周转'})
  }
  if (obs.supplyDeficit > 0 && (obs.stock.food ?? 0) >= Math.max(2, obs.foodNeed + 2)) {
    add({kind: 'produce', target: 'REC05', mode: 'batch', label: '应急封装军需'})
  } else if (!obs.productionPlan.includes('REC05')) {
    add({kind: 'produce', target: 'REC05', mode: 'schedule', label: '排产口粮封装'})
  }
  if (obs.energyLow && (obs.stock.ore ?? 0) >= 2) {
    add({kind: 'produce', target: 'REC04', mode: 'batch', label: '应急精炼能源'})
  }
  if (!obs.productionPlan.includes('REC01')) {
    add({kind: 'produce', target: 'REC01', mode: 'schedule', label: '排产民用加工'})
  }
  if (!obs.productionPlan.includes('REC02') && (obs.buildings.MIL ?? 0) > 0) {
    add({kind: 'produce', target: 'REC02', mode: 'schedule', label: '排产军用加工'})
  }

  // B. Construction / industrial
  const buildOrder = []
  if (obs.famine || obs.foodDeficit > 0) buildOrder.push('FARM', 'DEPOT')
  if (obs.energyLow) buildOrder.push('REFINE')
  if (profile.weights.military >= 38 || obs.frontline.warCount > 0) buildOrder.push('MIL', 'CIV', 'DEPOT')
  else if (profile.weights.economy >= 35) buildOrder.push('CIV', 'FARM', 'LAB', 'DEPOT')
  else buildOrder.push('CIV', 'CLINIC', 'FARM', 'DEPOT')
  let addedBuilds = 0
  for (const type of buildOrder) {
    if (addedBuilds >= 2) break
    const prevLen = list.length
    add({kind: 'build', target: type, label: `建设 ${BUILDING_BY_ID[type]?.name ?? type}`})
    if (list.length > prevLen) addedBuilds++
  }

  // C. Research (prefer national technology + weighted general tech)
  const techPriority = [
    ...profile.technology,
    ...(profile.weights.military >= 38 ? ['T01', 'T03', 'T10', 'T11', 'T19', 'T02', 'T07', 'T08']
      : profile.weights.economy >= 35 ? ['T01', 'T02', 'T05', 'T07', 'T08', 'T09', 'T16', 'T22']
      : ['T01', 'T04', 'T05', 'T12', 'T15', 'T20', 'T21', 'T16'])
  ]
  let addedTech = 0
  for (const tid of techPriority) {
    if (addedTech >= 2) break
    const t = TOPIC_BY_ID.get(tid)
    if (!t) continue
    if (obs.research.completed.includes(tid) || obs.research.slots.includes(tid)) continue
    const prevLen = list.length
    add({kind: 'research', target: tid, label: `立项科研 ${t.name}`})
    if (list.length > prevLen) addedTech++
  }
  if (addedTech === 0) {
    for (const t of [...(NATIONAL_TOPICS.get(obs.nation) ?? []), ...GENERAL_TOPICS]) {
      if (addedTech >= 2) break
      if (obs.research.completed.includes(t.id) || obs.research.slots.includes(t.id)) continue
      const prevLen = list.length
      add({kind: 'research', target: t.id, label: `立项科研 ${t.name}`})
      if (list.length > prevLen) addedTech++
    }
  }

  // D. Focus (prefer profile.preferredBranch line)
  const focusOrder = preferredFocusPath(obs.nation, profile.preferredBranch)
  let addedFocus = 0
  for (const fid of focusOrder) {
    if (addedFocus >= 2) break
    const f = FOCUS_BY_ID.get(fid)
    if (!f || f.nation !== obs.nation || obs.completedFocus.includes(fid)) continue
    const prevLen = list.length
    add({kind: 'focus', target: fid, label: `国策 ${f.name}`})
    if (list.length > prevLen) addedFocus++
  }

  // E. Policies
  const policyOrder = []
  if (obs.famine) policyOrder.push('P11', 'P09')
  if (obs.deficit) policyOrder.push('P06', 'P09')
  if (obs.stability < 50) policyOrder.push('P05', 'P01')
  if (profile.weights.military >= 38 || obs.frontline.warCount > 0) policyOrder.push('P10', 'P02', 'P01')
  else if (profile.weights.economy >= 35) policyOrder.push('P09', 'P12', 'P06', 'P01')
  else policyOrder.push('P07', 'P01', 'P05', 'P03')
  let addedPolicy = 0
  for (const pid of policyOrder) {
    if (addedPolicy >= 2) break
    const p = POLICY_BY_ID.get(pid)
    if (!p) continue
    if (obs.policies.active[p.portfolio]?.id === pid || obs.policies.pending[p.portfolio]) continue
    const prevLen = list.length
    add({kind: 'policy', target: pid, negotiate: obs.vote.status === 'negotiate', label: `施政 ${p.name}`})
    if (list.length > prevLen) addedPolicy++
  }

  return list.slice(0, 12)
}

// 3. QUOTE: read-only legality, prerequisite, exclusive, support, affordability checks.
export function quote(s, nation, candidate) {
  const reject = reason => ({
    accepted: false,
    reason,
    candidate,
    cost: {pp: 0, cash: 0, stock: {}},
    negotiate: false
  })
  if (!candidate || typeof candidate.kind !== 'string' || typeof candidate.target !== 'string') {
    return reject('无效候选指令')
  }
  const st = getNationState(s, nation, false) ?? buildNationState(s.map, nation)
  const year = yearAt(s.epoch, s.turn)

  switch (candidate.kind) {
    case 'focus': {
      const node = FOCUS_BY_ID.get(candidate.target)
      if (!node || node.nation !== nation) return reject('非本国国策')
      if (st.focus) return reject('国策槽已占用')
      const elig = focusEligibility(govProxy(st), FOCUS_BY_NATION.get(nation) ?? focusNodes, node.id, year)
      if (!elig.allowed) {
        if (st.completed.includes(node.id)) return reject('已完成')
        if (year < node.minYear) return reject(`限 ${node.minYear} 年起`)
        if (elig.locked.length) return reject(`互斥 ${elig.locked.join('、')}`)
        if (elig.anyMissing) return reject(`任一前置 ${node.anyOf.join(' 或 ')}`)
        return reject(`需完成 ${elig.missing.join('、')}`)
      }
      if (st.pp < node.pp) return reject('政治点不足')
      return {accepted: true, reason: '', candidate, cost: {pp: node.pp, cash: 0, stock: {}}, negotiate: false}
    }

    case 'policy': {
      const p = POLICY_BY_ID.get(candidate.target)
      if (!p) return reject('未知施政')
      const old = st.policies.active[p.portfolio]
      const pending = st.policies.pending[p.portfolio]
      if (pending) return reject('同组推行中')
      if (old?.id === p.id) return reject('施行中')
      if (old && s.turn < old.minUntil) return reject(`任期至第 ${old.minUntil} 回合`)
      const v = vote(st.seats, st.support)
      if (v.status === 'blocked') return reject('支持不足 30')
      const needNegotiate = v.negotiationPP > 0
      if (needNegotiate && candidate.negotiate === false) return reject('需支付 10 点谈判或延期')
      const ppCost = p.pp + v.negotiationPP
      if (st.pp < ppCost) return reject('政治点不足')
      return {accepted: true, reason: '', candidate, cost: {pp: ppCost, cash: 0, stock: {}}, negotiate: needNegotiate}
    }

    case 'research': {
      const topic = TOPIC_BY_ID.get(candidate.target)
      if (!topic || (topic.nation !== '*' && topic.nation !== nation)) return reject('未知或外方课题')
      if (st.research.completed.includes(topic.id)) return reject('已掌握')
      if (st.research.slots.includes(topic.id)) return reject('已占用研究槽')
      const slot = st.research.slots.findIndex(x => x === null)
      if (slot < 0) return reject('研究槽已满')
      if (year < topic.minYear) return reject(`须到 ${topic.minYear} 年`)
      const missing = topic.requires.filter(id => !st.research.completed.includes(id))
      if (missing.length) return reject(`缺少 ${missing.join('、')}`)
      return {accepted: true, reason: '', candidate, slot, cost: {pp: 0, cash: 0, stock: {}}, negotiate: false}
    }

    case 'build': {
      const b = BUILDING_BY_ID[candidate.target]
      if (!b) return reject('工地类型无效')
      const avgLevel = Math.floor((st.buildings[b.id] ?? 0) / Math.max(1, st.cityCount))
      if (avgLevel >= b.maxLevel) return reject('达到等级上限')
      const missing = b.requires.filter(k => !st.research.completed.includes(k) || (production.years[k] ?? 0) > year)
      if (missing.length) return reject(`缺技术 ${missing.join('、')}`)
      if (st.projects.some(p => p.type === b.id && !p.ended)) return reject('同址施工中')
      if (!st.productionPlan.includes('REC01') || (st.buildings.CIV ?? 0) <= 0) return reject('须先排产民用加工')
      const {cost, turns} = estimateBuilding(b.id, avgLevel)
      if (st.treasury < cost.cash) return reject('资金不足')
      if ((st.stock.steel ?? 0) < (cost.steel ?? 0)) return reject('钢铁不足')
      if ((st.stock.timber ?? 0) < (cost.timber ?? 0)) return reject('木材不足')
      return {
        accepted: true,
        reason: '',
        candidate,
        projectCost: cost,
        projectTurns: turns,
        cost: {
          pp: 0,
          cash: cost.cash,
          stock: {
            ...(cost.steel ? {steel: cost.steel} : {}),
            ...(cost.timber ? {timber: cost.timber} : {})
          }
        },
        negotiate: false
      }
    }

    case 'produce': {
      const r = RECIPE_BY_ID[candidate.target]
      if (!r) return reject('排产无效')
      if ((st.buildings[r.facility] ?? 0) <= 0) return reject('缺少设施')
      if (candidate.mode === 'batch') {
        const stockCost = {}
        let cashCost = 0
        for (const [k, n] of Object.entries(r.input)) {
          if (k === 'ip') {
            if ((st.maxCivilIP ?? 0) + (st.maxMilitaryIP ?? 0) < n) return reject('工时不足')
          } else if (k === 'cash') {
            cashCost += n * 100
            if (st.treasury < cashCost) return reject('经费不足')
          } else {
            if ((st.stock[k] ?? 0) < n) return reject(`${GOODS_BY_ID[k]?.name ?? k}不足`)
            stockCost[k] = n
          }
        }
        const netWeightDelta = Object.entries(r.output).reduce((w, [k, n]) => w + (GOODS_BY_ID[k] ? n * GOODS_BY_ID[k].weight : 0), 0)
          - Object.entries(stockCost).reduce((w, [k, n]) => w + (GOODS_BY_ID[k] ? n * GOODS_BY_ID[k].weight : 0), 0)
        if (netWeightDelta > roomTotal(st)) return reject('仓容不足')
        return {accepted: true, reason: '', candidate, cost: {pp: 0, cash: cashCost, stock: stockCost}, negotiate: false}
      }
      if (st.productionPlan.includes(r.id)) return reject('已排产')
      return {accepted: true, reason: '', candidate, cost: {pp: 0, cash: 0, stock: {}}, negotiate: false}
    }

    case 'budget': {
      if (candidate.target === 'EMERGENCY_FOOD') {
        const qty = candidate.qty ?? 4
        if (!Number.isSafeInteger(qty) || qty <= 0) return reject('数量无效')
        const unitPriceCents = (GOODS_BY_ID.food?.price ?? 2) * 100
        const cashCost = qty * unitPriceCents
        if (st.treasury < cashCost) return reject('资金不足')
        if (qty * (GOODS_BY_ID.food?.weight ?? 1) > roomTotal(st)) return reject('仓容不足')
        return {accepted: true, reason: '', candidate, cost: {pp: 0, cash: cashCost, stock: {}}, negotiate: false}
      }
      if (candidate.target === 'AUSTERITY') {
        const hasActiveProject = st.projects.some(p => !p.ended && p.status === '施工')
        if ((st.austerityUntil ?? 0) > s.turn && !hasActiveProject) return reject('已处于紧缩')
        return {accepted: true, reason: '', candidate, cost: {pp: 0, cash: 0, stock: {}}, negotiate: false}
      }
      if (candidate.target === 'BOND') {
        const cap = debtCeiling(st)
        const amount = candidate.amount ?? 0
        if (!Number.isSafeInteger(amount) || amount <= 0 || amount > cap) return reject('超出可抵押额度')
        return {accepted: true, reason: '', candidate, cost: {pp: 0, cash: -amount, stock: {}}, negotiate: false}
      }
      return reject('未知预算操作')
    }

    default:
      return reject('不支持的决策类型')
  }
}

// 4. SCORE: weights (military/economy/diplomacy), goal/supplyReserve urgency, famine (-40), deficit restraint, exp(clamp(-2,2,gain/40)).
export function score(obs, candidate, profile, seed, turn) {
  let milU = 15
  let ecoU = 15
  let dipU = 15
  let bonus = 0
  const reasons = []

  const prefBranch = profile.preferredBranch
  const prefLine = [
    `${obs.nation}_F1`,
    prefBranch,
    `${obs.nation}_F${prefBranch.endsWith('_F2') ? 4 : 5}`,
    `${obs.nation}_F6`
  ]

  switch (candidate.kind) {
    case 'budget': {
      if (candidate.target === 'EMERGENCY_FOOD') {
        milU = obs.famine ? 70 : 20
        ecoU = obs.foodDeficit > 0 ? 80 : 25
        dipU = obs.foodDeficit > 0 ? 60 : 20
        if (obs.foodDeficit > 0) {
          bonus += 50
          reasons.push('补足口粮缺口')
        } else if (obs.famine) {
          bonus += 25
          reasons.push('粮食安全储备')
        } else {
          bonus -= 20
        }
      } else if (candidate.target === 'AUSTERITY') {
        milU = 10
        ecoU = obs.deficit ? 85 : 5
        dipU = obs.deficit ? 40 : 10
        if (obs.deficit) {
          bonus += 45 + Math.min(20, obs.deficitMonths * 5)
          reasons.push('连续赤字紧缩')
        } else {
          bonus -= 40
        }
      } else if (candidate.target === 'BOND') {
        milU = 15
        ecoU = obs.deficitMonths >= 3 ? 65 : 10
        dipU = 10
        if (obs.deficitMonths >= 3 && obs.treasury < obs.monthlyUpkeepEst) {
          bonus += 35
          reasons.push('赤字周转举债')
        } else {
          bonus -= 25
        }
      }
      break
    }

    case 'produce': {
      if (candidate.target === 'REC05') {
        milU = obs.supplyDeficit > 0 ? 85 : 40
        ecoU = 30
        dipU = 20
        if (obs.supplyDeficit > 0) {
          bonus += obs.foodDeficit > 0 ? -40 : 45
          reasons.push(obs.foodDeficit > 0 ? '缺粮不宜耗粮封装' : '补足安全军需储备')
        }
      } else if (candidate.target === 'REC04') {
        milU = 30
        ecoU = obs.energyLow ? 75 : 35
        dipU = 20
        if (obs.energyLow) {
          bonus += 30
          reasons.push('补足能源储备')
        }
      } else if (candidate.target === 'REC01') {
        milU = 25; ecoU = 60; dipU = 25
      } else if (candidate.target === 'REC02') {
        milU = 65; ecoU = 25; dipU = 15
      }
      break
    }

    case 'build': {
      const t = candidate.target
      if (t === 'FARM') {
        milU = 25; ecoU = obs.foodDeficit > 0 ? 80 : 45; dipU = 35
        if (obs.famine) {bonus += 25; reasons.push('扩建农垦稳粮')}
      } else if (t === 'DEPOT') {
        milU = 40; ecoU = 45; dipU = 25
        if (obs.room < 20) bonus += 20
      } else if (t === 'CIV') {
        milU = 30; ecoU = 70; dipU = 30
        if (!obs.famine && !obs.deficit) bonus += 10
      } else if (t === 'MIL') {
        milU = 75 + Math.round(obs.frontline.pressure * 20); ecoU = 30; dipU = 15
      } else if (t === 'REFINE') {
        milU = 30; ecoU = obs.energyLow ? 70 : 45; dipU = 20
      } else if (t === 'CLINIC') {
        milU = 20; ecoU = 35; dipU = 65
      } else if (t === 'LAB') {
        milU = 25; ecoU = 60; dipU = 45
      }
      if (obs.famine && t !== 'FARM' && t !== 'DEPOT') {
        bonus -= 40
        reasons.push('饥荒抑制非粮建设')
      }
      if (obs.deficit) {
        bonus -= 50
        reasons.push('赤字抑制现金建设')
      }
      break
    }

    case 'research': {
      const topic = TOPIC_BY_ID.get(candidate.target)
      const isNational = profile.technology.includes(candidate.target)
      const branch = topic?.branch ?? ''
      if (isNational) {
        milU = 70; ecoU = 45; dipU = 35
        bonus += 18
        reasons.push('契合本国专研路线')
      } else if (branch === '军事' || branch === '空勤') {
        milU = 70; ecoU = 25; dipU = 20
      } else if (['经济', '工业', '矿业', '基建', '科研'].includes(branch)) {
        milU = 30; ecoU = 70; dipU = 30
      } else {
        milU = 25; ecoU = 45; dipU = 60
      }
      if (obs.famine) {
        bonus -= 15
      }
      break
    }

    case 'focus': {
      const node = FOCUS_BY_ID.get(candidate.target)
      const isPref = prefLine.includes(candidate.target)
      const isMil = Boolean(node?.effects?.milIPBP || node?.effects?.mobilizeBP) || (isPref && prefBranch.endsWith('_F2'))
      const isEco = Boolean(node?.effects?.civilIPBP || node?.effects?.mineBP || node?.effects?.foodYield) || (isPref && prefBranch.endsWith('_F3'))
      milU = isMil ? 70 : 35
      ecoU = isEco ? 65 : 40
      dipU = node?.effects?.goodwill || node?.effects?.stability > 0 ? 60 : 35
      if (isPref) {
        bonus += 20
        reasons.push('推进主动国策分支')
      }
      if (isMil && profile.riskCeiling < 0.5 && obs.stability < 50) {
        bonus -= 18
        reasons.push('风险上限收敛')
      }
      if (obs.famine && !node?.onComplete?.food && !node?.effects?.foodYield) {
        bonus -= 25
      }
      break
    }

    case 'policy': {
      const p = POLICY_BY_ID.get(candidate.target)
      const e = p?.effects ?? {}
      milU = (e.milIPBP ?? 0) > 0 || (e.laborBP ?? 0) > 0 ? 65 : 25
      ecoU = (e.taxBP ?? 0) > 0 || (e.civilIPBP ?? 0) > 0 || (e.mineBP ?? 0) > 0 || (e.foodYield ?? 0) > 0 ? 70 : 30
      dipU = (e.stability ?? 0) > 0 || (e.goodwill ?? 0) > 0 || (e.tariffBP ?? 0) < 0 ? 65 : 25
      if (obs.famine && (e.foodYield ?? 0) > 0) {
        bonus += 25
        reasons.push('饥荒增产口粮')
      }
      if (obs.deficit && (e.taxBP ?? 0) > 0) {
        bonus += 35
        reasons.push('赤字增税增收')
      }
      if (obs.deficit && (e.monthlyCash ?? 0) < 0 && !(obs.famine && (e.foodYield ?? 0) > 0)) {
        bonus -= 45
        reasons.push('赤字抑制持续拨款')
      }
      if ((e.stability ?? 0) < 0 && (obs.stability < 45 || profile.riskCeiling < 0.5)) {
        bonus -= 25
        reasons.push('稳定与风险约束')
      }
      if (obs.famine && !(e.foodYield ?? 0)) {
        bonus -= 20
      }
      break
    }
  }

  const w = profile.weights
  const weighted = (w.military * milU + w.economy * ecoU + w.diplomacy * dipU) / 100
  const gain = Number((weighted + bonus).toFixed(4))
  const weight = Number(Math.exp(clamp(gain / 40, -2, 2)).toFixed(6))
  // Deterministic address verification hook if caller checks sample determinism
  void seed
  void turn
  return {
    ...candidate,
    gain,
    milU,
    ecoU,
    dipU,
    weight,
    reasons
  }
}

// 5. SUBMIT: strictly idempotent by idempotencyKey; zero overdraft, zero double charge.
export function submit(s, nation, candidate, idempotencyKey, preQuoted = null) {
  const st = getNationState(s, nation, true)
  const key = idempotencyKey ?? `${s.turn}:${nation}:${candidate?.kind ?? 'none'}:${candidate?.target ?? 'none'}`
  const fingerprint = `${nation}|${s.turn}|${candidate?.kind ?? ''}|${candidate?.target ?? ''}|${candidate?.mode ?? ''}|${candidate?.qty ?? ''}|${candidate?.amount ?? ''}`

  if (Object.hasOwn(st.receipts, key)) {
    const existing = st.receipts[key]
    if (existing.fingerprint !== fingerprint) {
      return {accepted: false, replayed: false, reason: 'IDEMPOTENCY_CONFLICT', cost: {pp: 0, cash: 0, stock: {}}}
    }
    return {
      accepted: true,
      replayed: true,
      receipt: structuredClone(existing.receipt),
      cost: {pp: 0, cash: 0, stock: {}}
    }
  }

  const q = preQuoted ?? quote(s, nation, candidate)
  if (!q.accepted) {
    return {accepted: false, replayed: false, reason: q.reason, candidate, cost: {pp: 0, cash: 0, stock: {}}}
  }

  const {pp: ppCost, cash: cashCost, stock: stockCost} = q.cost
  if (st.pp - ppCost < 0) return {accepted: false, replayed: false, reason: '政治点不足', cost: {pp: 0, cash: 0, stock: {}}}
  if (st.treasury - cashCost < 0) return {accepted: false, replayed: false, reason: '国库不足', cost: {pp: 0, cash: 0, stock: {}}}
  for (const [k, n] of Object.entries(stockCost)) {
    if ((st.stock[k] ?? 0) - n < 0) return {accepted: false, replayed: false, reason: `${GOODS_BY_ID[k]?.name ?? k}不足`, cost: {pp: 0, cash: 0, stock: {}}}
  }

  // Commit resource debits
  st.pp -= ppCost
  st.treasury -= cashCost
  for (const [k, n] of Object.entries(stockCost)) {
    st.stock[k] = (st.stock[k] ?? 0) - n
  }

  // Apply domain action
  let detail = ''
  switch (candidate.kind) {
    case 'focus': {
      const node = FOCUS_BY_ID.get(candidate.target)
      st.focus = {id: node.id, start: s.turn, end: s.turn + node.turns, cost: node.pp}
      detail = `推行 ${node.name}`
      break
    }
    case 'policy': {
      const p = POLICY_BY_ID.get(candidate.target)
      st.policies.pending[p.portfolio] = {id: p.id, cost: p.pp, extraPP: ppCost - p.pp, start: s.turn, end: s.turn + p.enact}
      detail = `推行施政 ${p.name}`
      break
    }
    case 'research': {
      const topic = TOPIC_BY_ID.get(candidate.target)
      st.research.slots[q.slot] = topic.id
      st.research.progress[topic.id] ??= {units: 0, elapsed: 0, rateCarry: 0, paused: false}
      st.research.progress[topic.id].paused = false
      detail = `立项 ${topic.name}`
      break
    }
    case 'build': {
      const b = BUILDING_BY_ID[candidate.target]
      const id = 'P' + (st.projects.length + 1)
      st.projects.push({
        id,
        type: b.id,
        cost: q.projectCost,
        turns: q.projectTurns,
        created: s.turn,
        status: '施工',
        spent: 0,
        ended: null
      })
      detail = `开工 ${b.name}`
      break
    }
    case 'produce': {
      const r = RECIPE_BY_ID[candidate.target]
      if (candidate.mode === 'batch') {
        for (const [k, n] of Object.entries(r.output)) {
          if (GOODS_BY_ID[k]) st.stock[k] = (st.stock[k] ?? 0) + n
        }
        detail = `应急生产 ${r.name}`
      } else {
        st.productionPlan = RECIPE_SEQUENCE.filter(id => id === r.id || st.productionPlan.includes(id))
        detail = `排产 ${r.name}`
      }
      break
    }
    case 'budget': {
      if (candidate.target === 'EMERGENCY_FOOD') {
        const qty = candidate.qty ?? 4
        st.stock.food = (st.stock.food ?? 0) + qty
        detail = `应急购粮 ${qty} 份`
      } else if (candidate.target === 'AUSTERITY') {
        st.austerityUntil = s.turn + 6
        for (const proj of st.projects) {
          if (!proj.ended && proj.status === '施工') proj.status = '暂停'
        }
        detail = '执行财政紧缩'
      } else if (candidate.target === 'BOND') {
        const amount = candidate.amount
        const id = 'D' + (st.debt.length + 1)
        st.debt.push({id, principal: amount, part: Math.ceil(amount / 6), interest: 0})
        detail = `发行国债 ${id}`
      }
      break
    }
  }

  const receipt = {
    id: key,
    turn: s.turn,
    nation,
    kind: candidate.kind,
    target: candidate.target,
    cost: q.cost,
    detail,
    status: 'committed'
  }
  st.receipts[key] = {fingerprint, receipt}
  const receiptKeys = Object.keys(st.receipts)
  if (receiptKeys.length > 500) {
    for (const oldKey of receiptKeys.slice(0, receiptKeys.length - 500)) delete st.receipts[oldKey]
  }
  return {accepted: true, replayed: false, receipt, cost: q.cost}
}

export function evaluatePolitics(s, nation, options = {}) {
  const profile = getProfile(nation)
  if (!profile) throw Error(`未知 AI 配置 ${nation}`)
  const st = getNationState(s, nation, true)
  const obs = _observe(s, nation, false)
  const rawCandidates = options.candidates ?? candidates(obs, profile)
  const quoted = []
  const rejected = []
  const quoteByCand = new Map()

  for (const cand of rawCandidates.slice(0, 12)) {
    const q = quote(s, nation, cand)
    if (q.accepted) {
      const scored = score(obs, cand, profile, s.seed, s.turn)
      quoteByCand.set(scored.id, q)
      quoted.push(scored)
    } else {
      rejected.push({id: cand.id ?? `${cand.kind}:${cand.target}`, kind: cand.kind, target: cand.target, reason: q.reason})
    }
  }

  quoted.sort((a, b) => b.gain - a.gain || a.id.localeCompare(b.id))

  let selectedScored = null
  let roll = null
  let scoredList = []
  if (quoted.length > 0) {
    const topGain = quoted[0].gain
    // Shortlist only viable positive options within 5 utility points of topGain so urgent regimes stay strict.
    const shortlist = topGain > 0
      ? quoted.filter(c => c.gain > 0 && c.gain >= topGain - 5)
      : [quoted[0]]
    const totalWeight = shortlist.reduce((sum, c) => sum + c.weight, 0)
    const allWeight = quoted.reduce((sum, c) => sum + c.weight, 0) || 1
    scoredList = quoted.map(c => ({
      ...c,
      probability: Number((c.weight / allWeight).toFixed(6))
    }))

    if (shortlist.length === 1) {
      selectedScored = scoredList[0]
      roll = sample(s.seed, s.turn, 'ai-politics', nation, 0)
    } else {
      roll = sample(s.seed, s.turn, 'ai-politics', nation, 0)
      let acc = 0
      for (const item of shortlist) {
        acc += item.weight / totalWeight
        if (roll <= acc) {
          selectedScored = scoredList.find(x => x.id === item.id)
          break
        }
      }
      selectedScored ??= scoredList[0]
    }
  }

  let submitResult = null
  if (selectedScored && !options.dryRun) {
    const key = options.idempotencyKey ?? `${s.turn}:${nation}:${selectedScored.kind}:${selectedScored.target}`
    submitResult = submit(s, nation, selectedScored, key, quoteByCand.get(selectedScored.id) ?? null)
  }

  const entry = {
    turn: s.turn,
    nation,
    seed: s.seed,
    regime: obs.famine ? 'famine' : obs.deficit ? 'deficit' : 'prosperity',
    weights: {...profile.weights},
    selected: selectedScored ? {
      id: selectedScored.id,
      kind: selectedScored.kind,
      target: selectedScored.target,
      gain: selectedScored.gain,
      weight: selectedScored.weight,
      probability: selectedScored.probability,
      reasons: selectedScored.reasons,
      roll
    } : null,
    receipt: submitResult?.receipt ?? null,
    replayed: submitResult?.replayed ?? false,
    candidates: scoredList.map(c => ({
      id: c.id,
      kind: c.kind,
      target: c.target,
      gain: c.gain,
      weight: c.weight,
      probability: c.probability
    })),
    rejected
  }

  st.log.push(entry)
  if (st.log.length > 30) st.log.splice(0, st.log.length - 30)
  const container = ensureAI(s)
  container.logs.push(entry)
  if (container.logs.length > 200) container.logs.splice(0, container.logs.length - 200)

  return {
    ...entry,
    accepted: submitResult?.accepted ?? false,
    obs
  }
}

export const decidePolitics = evaluatePolitics

function applyNationEffects(st, effects) {
  st.stability = clamp(st.stability + (effects.stability ?? 0), 0, 100)
  st.goodwill = clamp(st.goodwill + (effects.goodwill ?? 0), -100, 100)
  st.pp = Math.min(200, st.pp + (effects.pp ?? 0))
  st.modifiers = activeRates(govProxy(st))
}

function advanceNationTurn(s, st, sharedTurnCtx = null, nextYear = null) {
  const nextTurn = s.turn + 1
  const year = nextYear ?? yearAt(s.epoch, nextTurn)

  // 1. Focus completion
  if (st.focus && nextTurn >= st.focus.end) {
    const node = FOCUS_BY_ID.get(st.focus.id)
    if (node && focusEligibility(govProxy(st), FOCUS_BY_NATION.get(st.nation) ?? focusNodes, node.id, year).allowed) {
      st.completed.push(node.id)
      if (node.setsFlag) st.flags.push(node.setsFlag)
      for (const [k, n] of Object.entries(node.effects)) {
        if (!['pp', 'stability', 'goodwill'].includes(k)) st.permanent[k] = (st.permanent[k] ?? 0) + n
      }
      applyNationEffects(st, node.effects)
      for (const [k, n] of Object.entries(node.onComplete ?? {})) {
        if (GOODS_BY_ID[k]) {
          const cap = Math.floor(roomTotal(st) / GOODS_BY_ID[k].weight)
          st.stock[k] = (st.stock[k] ?? 0) + Math.min(n, cap)
        } else if (k === 'goodwill') {
          st.goodwill = clamp(st.goodwill + n, -100, 100)
        } else if (k === 'credit') {
          st.credit = Math.min(100, st.credit + n)
        }
      }
      st.focus = null
    }
  }

  // 2. Policy completion
  for (const portfolio in st.policies.pending) {
    const pending = st.policies.pending[portfolio]
    if (nextTurn < pending.end) continue
    const p = POLICY_BY_ID.get(pending.id)
    if (p) {
      const {stability, goodwill, pp, ...rates} = p.effects
      void stability; void goodwill; void pp
      st.policies.active[portfolio] = {id: p.id, from: nextTurn, minUntil: nextTurn + p.minHold, rates}
      delete st.policies.pending[portfolio]
      applyNationEffects(st, p.effects)
      if (POLICY_GROUPS[p.id]) {
        const [benefits, losses] = POLICY_GROUPS[p.id]
        for (const i of benefits) st.support[i] = Math.min(100, st.support[i] + 8)
        for (const i of losses) st.support[i] = Math.max(0, st.support[i] - 6)
      }
    }
  }

  // 3. Research progress
  const rate = Math.min(6000, (st.research.effects.researchBP ?? 0) + (st.modifiers.researchBP ?? 0))
  const slots = st.research.slots
  for (let slot = 0; slot < slots.length; slot++) {
    const id = slots[slot]
    if (!id) continue
    const p = st.research.progress[id]
    if (!p || p.paused) continue
    const topic = TOPIC_BY_ID.get(id)
    if (!topic) continue
    p.elapsed++
    p.rateCarry += rate
    p.units = Math.min(topic.turns, p.units + 1 + Math.floor(p.rateCarry / 10000))
    p.rateCarry %= 10000
    const minElapsed = Math.ceil(topic.turns * 3 / 5)
    if (p.units >= topic.turns && p.elapsed >= minElapsed) {
      st.research.slots[slot] = null
      st.research.completed.push(topic.id)
      for (const [k, n] of Object.entries(topic.effect)) {
        if (topic.nation !== '*') st.research.special[k] = n
        else if (k === 'slots') {
          const limit = Math.min(6, st.research.slots.length + n)
          while (st.research.slots.length < limit) st.research.slots.push(null)
        } else {
          st.research.effects[k] = (st.research.effects[k] ?? 0) + n
        }
      }
    }
  }

  // 4. Month-end fiscal, PP, food & construction progression
  if (s.turn % 6 === 0) {
    const ppInfo = monthlyPP({
      pp: st.pp,
      stability: Math.max(0, st.stability - (s.weather?.cold ?? 0)),
      policyIncrement: st.modifiers.monthlyPP ?? 0,
      defaults: st.defaults
    })
    st.pp = ppInfo.pp

    const est = monthlyEstimate(st, st.map ?? s.map)
    const policyCash = (st.modifiers.monthlyCash ?? 0) * 100
    const owed = est.maintenance + est.services + est.payroll + st.arrears - Math.min(0, policyCash)
    const beforeCash = st.treasury
    st.treasury += Math.max(0, policyCash)
    const settled = Math.min(st.treasury + est.revenue, owed)
    st.arrears = owed - settled
    st.treasury += est.revenue - settled

    // Debt service
    let due = 0, paid = 0
    for (const d of st.debt) {
      if (!d.principal && !d.interest) continue
      d.interest += Math.round(d.principal * Math.max(0, 150 + (st.modifiers.debtRateBP ?? 0)) / 10000)
      const inst = Math.min(d.part, d.principal)
      due += inst + d.interest
      const intPaid = Math.min(st.treasury, d.interest)
      d.interest -= intPaid
      const prinPaid = Math.min(st.treasury - intPaid, inst)
      d.principal -= prinPaid
      st.treasury -= intPaid + prinPaid
      paid += intPaid + prinPaid
    }
    if (paid < due) {
      st.defaults++
      st.credit = Math.max(0, st.credit - 8)
    }

    const net = st.treasury - beforeCash
    st.deficitMonths = net < 0 ? st.deficitMonths + 1 : 0
    st.months.push({turn: s.turn, revenue: est.revenue, net})
    if (st.months.length > 6) st.months.splice(0, st.months.length - 6)

    // Lightweight construction advancement using civil IP
    let civilIP = ((st.buildings.CIV ?? 0) * 4 + (st.modifiers.civilIPBP ? Math.floor((st.buildings.CIV ?? 0) * 4 * st.modifiers.civilIPBP / 10000) : 0)) * 1_000_000
    for (const proj of st.projects) {
      if (proj.ended || proj.status !== '施工' || civilIP <= 0) continue
      const total = proj.cost.ip * 1_000_000
      const step = Math.min(total - proj.spent, Math.ceil(total / Math.max(1, proj.turns)), civilIP)
      proj.spent += step
      civilIP -= step
      if (proj.spent >= total) {
        proj.ended = s.turn
        proj.status = '已完工'
        st.buildings[proj.type] = (st.buildings[proj.type] ?? 0) + 1
      }
    }

    // Lightweight monthly food/supply check (harvest ~ foodNeed + FARM bonus)
    const need = foodRequirement(st.population)
    const harvest = need + Math.floor((st.buildings.FARM ?? 0) * 3 / 4) + (st.modifiers.foodYield ?? 0)
    const capFood = Math.floor(roomTotal(st) / (GOODS_BY_ID.food?.weight ?? 1))
    const foodDelta = harvest - need
    if (foodDelta >= 0) {
      st.stock.food = (st.stock.food ?? 0) + Math.min(foodDelta, capFood)
    } else {
      st.stock.food = Math.max(0, (st.stock.food ?? 0) + foodDelta)
    }
  }

  advanceDiplomacyTurn(s, st)
  advanceBattleTurn(s, st, sharedTurnCtx)
}

export const ai = {
  open(s) {
    const player = s.actors[0]
    const order = atlas[s.map].countries.map(c => c.id).filter(id => id !== player).sort()
    const nations = {}
    for (const nation of order) {
      nations[nation] = buildNationState(s.map, nation, s)
    }
    s.civic.ai = {order, nations, logs: []}
  },

  turn(s) {
    const aiState = s.civic?.ai
    if (!aiState) return
    const runPolitics = s.turn === 1 || s.turn % 6 === 0
    const runDiplomacyQuarterly = s.turn === 1 || s.turn % 18 === 0
    const nextYear = yearAt(s.epoch, s.turn + 1)
    const sharedTurnCtx = {
      _s: s,
      _traffic: null,
      _net: null,
      _world: null,
      routeCache: new Map(),
      ownedCache: new Map(),
      permitCache: new Map(),
      relCache: new Map(),
      get traffic() { return this._traffic ??= traffic(this._s.map, this._s.turn, this._s.sky, this._s.civic?.network) },
      get net() { return this._net ??= networkFor(this._s) },
      get world() { return this._world ??= world(this._s.map, this._s.civic?.network) }
    }
    const warNations = new Set(BASE_WARS_BY_MAP.get(s.map))
    const fChanges = s.civic?.foreign?.changes
    if (fChanges) {
      for (const k in fChanges) {
        if (!fChanges[k]?.war) continue
        const parts = JSON.parse(k)
        warNations.add(parts[1])
        warNations.add(parts[2])
      }
    }
    for (const n of aiState.order) {
      const rels = aiState.nations[n]?.diplomacy?.relations
      if (!rels) continue
      for (const other in rels) {
        if (rels[other]?.war) {
          warNations.add(n)
          warNations.add(other)
        }
      }
    }
    sharedTurnCtx.warNations = warNations
    for (const nation of aiState.order) {
      const st = aiState.nations[nation]
      if (!st) continue
      advanceNationTurn(s, st, sharedTurnCtx, nextYear)
      if (runPolitics) {
        evaluatePolitics(s, nation)
      }
      if (runDiplomacyQuarterly || (st.diplomacy?.recalculate?.length ?? 0) > 0) {
        evaluateDiplomacy(s, nation)
      }
      if (st.events && hasEligibleEventWindow(s, st, nation)) {
        evaluateEvents(s, nation)
      }
      if (hasBattleActionNeeded(s, st, nation, warNations, sharedTurnCtx)) {
        evaluateBattle(s, nation, sharedTurnCtx)
      }
    }
  },

  view(s, _city, query = {}) {
    const aiState = s.civic?.ai
    if (!aiState) return {order: [], nations: {}, logs: []}
    if (query.nation && aiState.nations[query.nation]) {
      const st = aiState.nations[query.nation]
      return {
        nation: st.nation,
        profile: getProfile(st.nation),
        treasury: st.treasury,
        pp: st.pp,
        stability: st.stability,
        goodwill: st.goodwill,
        focus: st.focus,
        completed: [...st.completed],
        research: structuredClone(st.research),
        policies: structuredClone(st.policies),
        diplomacy: structuredClone(st.diplomacy ?? createDiplomacyState()),
        events: structuredClone(st.events ?? createEventState()),
        battle: structuredClone(st.battle ?? createBattleState(st.map ?? s.map, st.nation, s)),
        stock: {...st.stock},
        deficitMonths: st.deficitMonths,
        log: st.log.slice(-10)
      }
    }
    return {
      order: [...aiState.order],
      logs: aiState.logs.slice(-30),
      profiles: aiState.order.map(n => getProfile(n)).filter(Boolean)
    }
  }
}
