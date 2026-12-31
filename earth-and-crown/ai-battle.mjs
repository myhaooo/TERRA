import aiProfiles from './content/v7/ai.json' with {type: 'json'}
import civic from './content/v7/civic.json' with {type: 'json'}
import diplomacyData from './content/v7/diplomacy.json' with {type: 'json'}
import production from './content/v7/production.json' with {type: 'json'}
import mobilizationData from './content/v7/mobilization.json' with {type: 'json'}
import atlas from './atlas.json' with {type: 'json'}
import {sample} from './turns.ts'
import {cents} from './vendor/dot/economy.mjs'
import {relationKey} from './vendor/dot/government.mjs'
import {Heap, hexDistance} from './vendor/dot/map.mjs'
import {groupsAtStart, types} from './forces.mjs'
import {visionRadius} from './maneuver.mjs'
import {world} from './freight.mjs'
import {networkFor} from './roads.mjs'
import {currentLeg, traffic} from './traffic.mjs'
import {permits, relation} from './relations.mjs'
import {createDiplomacyState, createEventState, isTreatyEffective} from './ai-diplomacy.mjs'

const PROFILE_BY_NATION = new Map(aiProfiles.map(p => [p.nation, Object.freeze({
  ...p,
  weights: Object.freeze({...p.weights}),
  technology: Object.freeze([...p.technology])
})]))

const START_BY_MAP_NATION = new Map(civic.starts.map(s => [`${s.map}:${s.id}`, s]))
const START_FALLBACK = new Map(civic.starts.map(s => [s.id, s]))
const RELATIONS_INDEX = new Map(diplomacyData.relations.map(r => [relationKey(r.map, r.parties[0], r.parties[1]), r]))
const GOODS_BY_ID = Object.fromEntries(production.resources.filter(r => r.kind === '仓储').map(r => [r.id, r]))

const COUNTRIES_BY_MAP = new Map()
const COUNTRIES_SET_BY_MAP = new Map()
const CITIES_BY_MAP_NATION = new Map()
const SITES_BY_MAP = new Map()
const SITE_BY_COORD_MAP = new Map()
const TOWERS_BY_MAP_NATION = new Map()
const PAIR_KEY_BY_MAP = new Map()

for (const mapId of [1029, 1096]) {
  const mapCountries = atlas[mapId].countries.map(c => c.id)
  COUNTRIES_BY_MAP.set(mapId, mapCountries)
  COUNTRIES_SET_BY_MAP.set(mapId, new Set(mapCountries))
  const byCityNation = new Map(mapCountries.map(id => [id, []]))
  const bySite = new Map()
  const byCoord = new Map()
  const byTowerNation = new Map(mapCountries.map(id => [id, []]))
  for (const c of atlas[mapId].cities) {
    bySite.set(c.id, c)
    byCoord.set(`${c.col},${c.row}`, c.id)
    if (c.isCity && byCityNation.has(c.region)) byCityNation.get(c.region).push(c.id)
    if (c.type === '法术塔' && byTowerNation.has(c.region)) byTowerNation.get(c.region).push(c.id)
  }
  for (const list of byCityNation.values()) list.sort()
  CITIES_BY_MAP_NATION.set(mapId, byCityNation)
  SITES_BY_MAP.set(mapId, bySite)
  SITE_BY_COORD_MAP.set(mapId, byCoord)
  TOWERS_BY_MAP_NATION.set(mapId, byTowerNation)

  const pairMap = new Map()
  for (let i = 0; i < mapCountries.length; i++) {
    for (let j = i + 1; j < mapCountries.length; j++) {
      const a = mapCountries[i], b = mapCountries[j]
      const k = relationKey(mapId, a, b)
      pairMap.set(`${a}:${b}`, k)
      pairMap.set(`${b}:${a}`, k)
    }
  }
  PAIR_KEY_BY_MAP.set(mapId, pairMap)
}

const DEFAULT_SUPPLY_RADIUS = 6
const MAX_CANDIDATES = 12
const STALE_CONTACT_TURNS = 3

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const samePos = (a, b) => Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1]
const isLiveGroup = g => Array.isArray(g?.units) && g.units.some(u => u.hp > 0)
const hasKeys = obj => {
  if (!obj) return false
  for (const _ in obj) return true
  return false
}

function rejectBattle(code, reason, candidate = null) {
  return {
    accepted: false,
    code,
    reason: `${reason} (${code})`,
    candidate,
    cost: {pp: 0, cash: 0, stock: {}}
  }
}

function getCtx(s, sharedCtx) {
  if (sharedCtx && (sharedCtx._s === s || (sharedCtx.traffic && sharedCtx.net && sharedCtx.world))) {
    sharedCtx.routeCache ??= new Map()
    sharedCtx.ownedCache ??= new Map()
    sharedCtx.permitCache ??= new Map()
    sharedCtx.relCache ??= new Map()
    return sharedCtx
  }
  return {
    _s: s,
    _traffic: sharedCtx?.traffic ?? null,
    _net: sharedCtx?.net ?? null,
    _world: sharedCtx?.world ?? null,
    routeCache: new Map(),
    ownedCache: new Map(),
    permitCache: new Map(),
    relCache: new Map(),
    get traffic() { return this._traffic ??= traffic(this._s.map, this._s.turn, this._s.sky, this._s.civic?.network) },
    get net() { return this._net ??= networkFor(this._s) },
    get world() { return this._world ??= world(this._s.map, this._s.civic?.network) }
  }
}

function buildFallbackNationState(map, nation, s = null) {
  const start = START_BY_MAP_NATION.get(`${map}:${nation}`) ?? START_FALLBACK.get(nation)
  if (!start) throw Error(`未知 AI 国家 ${map}:${nation}`)
  const actualMap = start.map
  const ready = production.ready[`${actualMap}/${nation}`] ?? []
  const cityIds = [...(CITIES_BY_MAP_NATION.get(actualMap)?.get(nation) ?? [])]
  const activeForces = mobilizationData[actualMap]?.[nation]?.active ?? 0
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

function ensureAIContainer(s) {
  if (!s.civic) s.civic = {}
  if (!s.civic.ai) s.civic.ai = {order: [], nations: {}, logs: []}
  return s.civic.ai
}

function ensureBattleFields(st, map, nation, s = null) {
  if (!st.battle) {
    st.battle = createBattleState(map ?? st.map ?? s?.map ?? 1029, nation ?? st.nation, s)
    return st.battle
  }
  st.battle.lastSeen ??= {}
  st.battle.orders ??= []
  st.battle.supplyOrders ??= []
  st.battle.log ??= []
  if (s?.civic?.maneuver?.armies && Object.hasOwn(s.civic.maneuver.armies, nation)) {
    st.battle.groups = s.civic.maneuver.armies[nation]
  } else {
    st.battle.groups ??= []
  }
  return st.battle
}

function getNationState(s, nation, createIfMissing = false) {
  const aiState = s.civic?.ai
  if (aiState?.nations?.[nation]) {
    const st = aiState.nations[nation]
    ensureBattleFields(st, st.map ?? s.map, nation, s)
    return st
  }
  if (!createIfMissing) return null
  const container = ensureAIContainer(s)
  const st = buildFallbackNationState(s.map, nation, s)
  container.nations[nation] = st
  if (!container.order.includes(nation)) container.order.push(nation)
  return st
}

// Create per-nation battle state; respects explicit s.civic.maneuver.armies[nation] overrides (including []).
export function createBattleState(map, nation, s = null) {
  const actualMap = START_BY_MAP_NATION.has(`${map}:${nation}`) ? map : (START_FALLBACK.get(nation)?.map ?? map)
  const hasOverride = Boolean(s?.civic?.maneuver?.armies && Object.hasOwn(s.civic.maneuver.armies, nation))
  let groups
  if (hasOverride) {
    groups = s.civic.maneuver.armies[nation]
  } else {
    try {
      groups = groupsAtStart({map: actualMap, civic: s?.civic}, nation).map(g => ({
        ...g,
        status: g.status ?? '原地待命',
        order: g.order ?? null
      }))
    } catch {
      groups = []
    }
    if (s?.civic?.maneuver?.armies && !Object.hasOwn(s.civic.maneuver.armies, nation)) {
      s.civic.maneuver.armies[nation] = groups
    }
  }
  return {
    groups,
    lastSeen: {},
    orders: [],
    supplyOrders: [],
    log: []
  }
}

function resolveOwnGroups(s, st, nation) {
  ensureBattleFields(st, s.map, nation, s)
  if (s?.civic?.maneuver?.armies && Object.hasOwn(s.civic.maneuver.armies, nation)) {
    st.battle.groups = s.civic.maneuver.armies[nation]
    return st.battle.groups
  }
  return st.battle.groups
}

function siteCoord(s, siteId, ctx) {
  const moved = s.freight?.moves?.[siteId]?.position
  if (moved) return [moved[0], moved[1]]
  const staticSite = SITES_BY_MAP.get(s.map)?.get(siteId)
  if (staticSite) return [staticSite.col, staticSite.row]
  const town = s.civic?.towns?.find(t => t.id === siteId)
  if (town) return [town.col, town.row]
  const site = ctx?.net?.sites?.get(siteId) ?? ctx?.world?.sites?.get(siteId)
  return site ? [site.col, site.row] : null
}

function isAtWarFast(s, st, nation, other) {
  const localFrom = st?.diplomacy?.relations?.[other]
  if (localFrom && localFrom.war !== undefined) return Boolean(localFrom.war)
  const localTo = s.civic?.ai?.nations?.[other]?.diplomacy?.relations?.[nation]
  if (localTo && localTo.war !== undefined) return Boolean(localTo.war)
  const key = PAIR_KEY_BY_MAP.get(s.map)?.get(`${nation}:${other}`)
  if (!key) return false
  const fWar = s.civic?.foreign?.changes?.[key]?.war
  if (fWar !== undefined) return Boolean(fWar)
  return Boolean(RELATIONS_INDEX.get(key)?.war)
}

function relationFor(s, fromNation, toNation, turn = s.turn, ctx = null) {
  if (fromNation === toNation) return {war: false, embargo: false, nonattack: true, militaryTransit: true, active: []}
  const cacheKey = `${fromNation}|${toNation}`
  if (ctx?.relCache?.has(cacheKey)) return ctx.relCache.get(cacheKey)
  const key = PAIR_KEY_BY_MAP.get(s.map)?.get(`${fromNation}:${toNation}`)
  if (!key) return {war: false, embargo: false, nonattack: false, militaryTransit: false, active: []}
  const base = RELATIONS_INDEX.get(key)
  let r
  if (s.civic?.foreign) {
    try {
      r = relation(s, toNation, fromNation, turn)
    } catch {
      r = {...(base ?? {war: false, embargo: false, relation: 0, militaryTransit: false}), key, active: []}
    }
  } else {
    r = {...(base ?? {war: false, embargo: false, relation: 0, militaryTransit: false}), key, active: []}
  }
  const stFrom = s.civic?.ai?.nations?.[fromNation]
  const stTo = s.civic?.ai?.nations?.[toNation]
  const localFrom = stFrom?.diplomacy?.relations?.[toNation]
  const localTo = stTo?.diplomacy?.relations?.[fromNation]
  const war = localFrom?.war ?? localTo?.war ?? r.war ?? false
  const aiAgreements = [
    ...(stFrom?.diplomacy?.agreements ?? []),
    ...(stTo?.diplomacy?.agreements ?? [])
  ].filter(t =>
    (t.to === toNation || t.to === fromNation || (Array.isArray(t.parties) && t.parties.includes(fromNation) && t.parties.includes(toNation))) &&
    isTreatyEffective(t, turn)
  )
  const active = [...(r.active ?? []), ...aiAgreements]
  const has = id => active.some(t => t.id === id)
  const out = {
    ...r,
    war,
    active,
    embargo: Boolean(r.embargo || localFrom?.embargo || localTo?.embargo || has('BAN')),
    nonattack: Boolean(r.nonattack || has('PACT') || has('PEACE') || has('ALLY')),
    militaryTransit: !war && Boolean(r.militaryTransit || active.some(t => t.id === 'PASS' && !t.cells))
  }
  ctx?.relCache?.set(cacheKey, out)
  return out
}

export function permitsFor(s, nation, sharedCtx = null) {
  if (nation === s.actors?.[0] && s.civic?.foreign) {
    return permits(s)
  }
  const ctx = getCtx(s, sharedCtx)
  if (ctx.permitCache?.has(nation)) return ctx.permitCache.get(nation)
  const turn = s.turn ?? 1
  const map = s.map
  const purposes = {PASS: ['military', 'civil'], MED: ['medical'], TRADE: ['trade'], CIVIL: ['civil']}
  const out = []
  const seen = new Set()
  const collectAgreement = t => {
    if (!t || !['PASS', 'MED', 'TRADE', 'CIVIL'].includes(t.id)) return
    if (!isTreatyEffective(t, turn)) return
    const grantor = t.grantor ?? (Array.isArray(t.parties) ? t.parties.find(p => p !== nation) : t.to)
    if (!grantor || grantor === nation) return
    const beneficiary = t.beneficiary ?? (Array.isArray(t.parties) ? (t.parties.includes(nation) ? nation : null) : nation)
    if (beneficiary !== nation) return
    for (const purpose of purposes[t.id]) {
      const sig = `${purpose}:${grantor}:${t.from ?? 1}:${t.until ?? turn + 1}`
      if (seen.has(sig)) continue
      seen.add(sig)
      out.push({
        purpose,
        grantor,
        map,
        actor: nation,
        permitUntil: (t.until ?? turn + 1) - 1,
        validFrom: t.from ?? 1,
        ...(t.cells ? {cells: t.cells} : {})
      })
    }
  }
  const st = s.civic?.ai?.nations?.[nation]
  for (const t of st?.diplomacy?.agreements ?? []) collectAgreement(t)
  for (const other of COUNTRIES_BY_MAP.get(map) ?? []) {
    if (other === nation) continue
    const peerSt = s.civic?.ai?.nations?.[other]
    for (const t of peerSt?.diplomacy?.agreements ?? []) {
      if (Array.isArray(t.parties) && t.parties.includes(nation)) collectAgreement(t)
    }
  }
  for (const t of s.civic?.foreign?.agreements ?? []) {
    if (t.beneficiary === nation || (Array.isArray(t.parties) && t.parties.includes(nation))) collectAgreement(t)
  }
  for (const p of ctx.traffic.permits ?? []) {
    if (p.actor === nation && p.map === map) out.push(p)
  }
  ctx.permitCache?.set(nation, out)
  return out
}

export function hostileFor(s, nation, to, cell, ctx = null) {
  const r = relationFor(s, nation, to, s.turn, ctx)
  if (!r.war) return false
  return !r.active.some(t => t.id === 'TRUCE' && t.center && hexDistance(t.center, cell) <= (t.radius ?? 3))
}

export function legalFor(s, g, end, stance = 'normal', sharedCtx = null) {
  const ctx = getCtx(s, sharedCtx)
  const {policy, grid} = ctx.world
  const actor = g.actor
  const withdraw = stance === 'retreat'
  const originCell = grid.get(...g.position)
  const destCell = grid.get(...end)
  if (!originCell?.passable || !destCell?.passable) return () => false
  let auth = null
  const getAuth = () => {
    if (!auth) {
      const permitList = permitsFor(s, actor, ctx)
      auth = policy(
        {actor, turn: s.turn, purpose: 'military', permits: permitList, withdrawing: withdraw},
        originCell,
        destCell
      )
    }
    return auth
  }
  const countries = COUNTRIES_SET_BY_MAP.get(s.map) ?? new Set()
  const startRegion = originCell.region
  const rights = new Map()
  const regionAllowCache = new Map()
  const coordMap = SITE_BY_COORD_MAP.get(s.map)
  return (c, prev) => {
    if (!c?.passable) return false
    const p = [c.col, c.row]
    if (!prev && samePos(g.position, p)) return true
    const to = c.region
    if (!to || to === actor) {
      if (!coordMap?.has(`${c.col},${c.row}`)) return true
      return getAuth().allow(c, prev)
    }
    if (!countries.has(to)) return false
    if (!rights.has(to)) rights.set(to, relationFor(s, actor, to, s.turn, ctx))
    const r = rights.get(to)
    if (withdraw && to === startRegion && (!prev || prev.region === startRegion)) return true
    if (r.war) return stance === 'attack' && hostileFor(s, actor, to, p, ctx)
    const siteKey = `${c.col},${c.row}`
    if (!coordMap?.has(siteKey)) {
      const ck = `${to}|${prev?.region ?? ''}`
      if (regionAllowCache.has(ck)) return regionAllowCache.get(ck)
      const ok = getAuth().allow(c, prev)
      regionAllowCache.set(ck, ok)
      return ok
    }
    return getAuth().allow(c, prev)
  }
}

function ownedSitesAndCities(s, st, nation, ctx) {
  if (ctx.ownedCache?.has(nation)) return ctx.ownedCache.get(nation)
  const control = s.civic?.foreign?.control ?? {}
  const controlledCities = []
  const cityPositions = {}
  const hasControl = hasKeys(control)
  const hasBlocked = (s.blocked?.length ?? 0) > 0
  const hasMoves = hasKeys(s.freight?.moves)
  const staticMap = SITES_BY_MAP.get(s.map)
  for (const cid of st.cities ?? []) {
    if (hasBlocked && s.blocked.includes(cid)) continue
    if (hasControl) {
      const ctrl = control[cid]
      if (ctrl?.occupier && ctrl.occupier !== nation) continue
    }
    let pos
    if (hasMoves && s.freight.moves[cid]?.position) {
      const p = s.freight.moves[cid].position
      pos = [p[0], p[1]]
    } else {
      const sc = staticMap?.get(cid)
      pos = sc ? [sc.col, sc.row] : siteCoord(s, cid, ctx)
    }
    if (!pos) continue
    controlledCities.push(cid)
    cityPositions[cid] = pos
  }
  controlledCities.sort()

  // Skip watchtower vision scan if nation is not at war and has no active contacts
  const towerNodes = s.civic?.towers?.nodes
  const turn = s.turn ?? 1
  const watchPosts = []
  if (COUNTRIES_BY_MAP.get(s.map)?.some(other => other !== nation && isAtWarFast(s, st, nation, other)) || hasKeys(st.battle?.lastSeen)) {
    for (const tid of TOWERS_BY_MAP_NATION.get(s.map)?.get(nation) ?? []) {
      const tNode = towerNodes?.[tid]
      if (tNode) {
        if (tNode.owner !== nation || tNode.broken) continue
        if (tNode.power === false) continue
        if ((tNode.jammedUntil ?? 0) > turn || (tNode.offUntil ?? 0) > turn) continue
      }
      if (hasControl) {
        const ctrl = control[tid]
        if (ctrl?.occupier && ctrl.occupier !== nation) continue
      }
      const sc = staticMap?.get(tid)
      const pos = sc ? [sc.col, sc.row] : siteCoord(s, tid, ctx)
      if (pos) watchPosts.push({id: tid, pos})
    }
  }
  const out = {controlledCities, citySet: new Set(controlledCities), cityPositions, watchPosts}
  ctx.ownedCache?.set(nation, out)
  return out
}

function enemyGroupsFor(s, nation, other) {
  if (other === s.actors?.[0]) return s.civic?.forces?.groups ?? []
  if (s.civic?.maneuver?.armies && Object.hasOwn(s.civic.maneuver.armies, other)) {
    return s.civic.maneuver.armies[other] ?? []
  }
  return s.civic?.ai?.nations?.[other]?.battle?.groups ?? []
}

function groupMetrics(g) {
  const liveUnits = (g.units ?? []).filter(u => u.hp > 0)
  let supplyMin = Infinity
  let supplyNeed = 0
  let moraleMin = Infinity
  let hpTotal = 0
  let maxHpTotal = 0
  let hungryMax = 0
  for (const u of liveUnits) {
    const sup = u.supply ?? 12
    const mor = u.morale ?? 70
    const hun = u.hungry ?? 0
    if (sup < supplyMin) supplyMin = sup
    if (mor < moraleMin) moraleMin = mor
    if (hun > hungryMax) hungryMax = hun
    supplyNeed += Math.max(0, 12 - sup)
    hpTotal += u.hp
    maxHpTotal += types.get(u.type)?.hp ?? u.hp
  }
  if (!liveUnits.length) {
    supplyMin = 0
    moraleMin = 0
  }
  return {supplyMin, supplyNeed, moraleMin, hpTotal, maxHpTotal, hungryMax, unitCount: liveUnits.length}
}

function isRouteOpen(route, ctx) {
  if (!route?.ok) return false
  for (const seg of route.segments ?? []) {
    if (ctx.traffic.capacity(seg, 'road') <= 0) return false
  }
  return true
}

function planRoadWithClosures(s, nation, fromCity, toCity, ctx, withdrawing = false, extraClosedRoadId = null) {
  if (!fromCity || !toCity) return {ok: false, reason: 'UNKNOWN_PLACE', blocked: []}
  if (fromCity === toCity) return {ok: true, distance: 0, path: [siteCoord(s, fromCity, ctx)], segments: []}
  const cacheKey = `${nation}|${fromCity}|${toCity}|${withdrawing ? 1 : 0}|${extraClosedRoadId ?? ''}`
  if (ctx.routeCache?.has(cacheKey)) return ctx.routeCache.get(cacheKey)
  const req = {
    actor: nation,
    turn: s.turn,
    purpose: 'military',
    permits: permitsFor(s, nation, ctx),
    withdrawing
  }
  let closures = ctx.traffic.closures
  if (extraClosedRoadId) {
    try {
      closures = ctx.net.net.setClosure(closures, {kind: 'road', id: extraClosedRoadId, closed: true})
    } catch {
      const res = {ok: false, reason: 'ROAD_CLOSED', blocked: [`road:${extraClosedRoadId}`]}
      ctx.routeCache?.set(cacheKey, res)
      return res
    }
  }
  let route = ctx.net.net.plan(fromCity, toCity, closures, req)
  if (!route.ok) {
    ctx.routeCache?.set(cacheKey, route)
    return route
  }
  // Check capacity === 0 segments (e.g., gateRules limit:0 or zero capacity) and reroute around them
  const zeroSegs = (route.segments ?? []).filter(seg => ctx.traffic.capacity(seg, 'road') <= 0)
  if (zeroSegs.length > 0) {
    let customClosures = closures
    for (const seg of zeroSegs) {
      try {
        customClosures = ctx.net.net.setClosure(customClosures, {kind: 'road', id: seg.roadId, closed: true})
      } catch {
        const res = {ok: false, reason: 'ROAD_CLOSED', blocked: [`road:${seg.roadId}`]}
        ctx.routeCache?.set(cacheKey, res)
        return res
      }
    }
    route = ctx.net.net.plan(fromCity, toCity, customClosures, req)
    if (!route.ok) {
      const res = {...route, reason: 'ROAD_CLOSED'}
      ctx.routeCache?.set(cacheKey, res)
      return res
    }
    for (const seg of route.segments ?? []) {
      if (ctx.traffic.capacity(seg, 'road') <= 0) {
        const res = {ok: false, reason: 'ROAD_CLOSED', blocked: [`road:${seg.roadId}`]}
        ctx.routeCache?.set(cacheKey, res)
        return res
      }
    }
    const res = {...route, rerouted: true}
    ctx.routeCache?.set(cacheKey, res)
    return res
  }
  const hasClosures = (closures.closedRoads?.length ?? 0) > 0 || (closures.closedGates?.length ?? 0) > 0
  const res = {...route, rerouted: hasClosures}
  ctx.routeCache?.set(cacheKey, res)
  return res
}

function classifyPlanFailure(route) {
  const blocked = route?.blocked ?? []
  if (blocked.some(b => b.startsWith('road:') || b.startsWith('gate:'))) return 'ROAD_CLOSED'
  if (route?.reason === 'ROAD_CLOSED') return 'ROAD_CLOSED'
  if (route?.reason === 'NO_RIGHT') return 'NO_RIGHT'
  return 'NO_PATH'
}

// 1. OBSERVE: Strict S02 bounded observation — updates st.battle.lastSeen ONLY within visionRadius.
export function observeBattle(s, nation, sharedCtx = null) {
  const profile = PROFILE_BY_NATION.get(nation)
  if (!profile) throw Error(`未知 AI 配置 ${nation}`)
  const st = getNationState(s, nation, false) ?? buildFallbackNationState(s.map, nation, s)
  const ctx = getCtx(s, sharedCtx)
  const turn = s.turn ?? 1

  const ownGroups = resolveOwnGroups(s, st, nation).filter(isLiveGroup)
  const {controlledCities, citySet, cityPositions, watchPosts} = ownedSitesAndCities(s, st, nation, ctx)

  const baseVis = s.civic?.maneuver ? visionRadius(s, 2, nation) : 2
  const ownObservers = []
  for (const g of ownGroups) {
    const r = g.scouted === turn ? Math.max(baseVis, 5) : baseVis
    ownObservers.push({pos: g.position, radius: r})
  }
  for (const cid of controlledCities) {
    ownObservers.push({pos: cityPositions[cid], radius: baseVis})
  }
  for (const wp of watchPosts) {
    ownObservers.push({pos: wp.pos, radius: baseVis})
  }

  // Prune stale contacts (>= 3 turns old)
  const lastSeen = st.battle.lastSeen
  for (const [eid, contact] of Object.entries(lastSeen)) {
    if (!contact || turn - contact.turn >= STALE_CONTACT_TURNS) {
      delete lastSeen[eid]
    }
  }

  const mapCountries = COUNTRIES_BY_MAP.get(s.map) ?? []
  const wars = []
  if (!ctx.warNations || ctx.warNations.has(nation)) {
    for (const other of mapCountries) {
      if (other === nation) continue
      if (isAtWarFast(s, st, nation, other)) wars.push(other)
    }
    if (wars.length > 1) wars.sort()
  }

  // Scan ONLY enemy groups within own vision radius; unobserved enemies never leave this loop
  for (const other of wars) {
    const enemies = enemyGroupsFor(s, nation, other)
    for (const eg of enemies) {
      if (!isLiveGroup(eg) || !Array.isArray(eg.position)) continue
      let visible = false
      for (const obsPt of ownObservers) {
        if (hexDistance(obsPt.pos, eg.position) <= obsPt.radius) {
          visible = true
          break
        }
      }
      if (!visible) continue
      let strengthEst = 0
      for (const u of eg.units) {
        if (u.hp > 0) strengthEst += u.hp
      }
      lastSeen[eg.id] = {
        id: eg.id,
        actor: eg.actor ?? other,
        position: [eg.position[0], eg.position[1]],
        turn,
        strengthEst
      }
    }
  }

  const observedEnemies = Object.values(lastSeen)
    .filter(c => turn - c.turn < STALE_CONTACT_TURNS)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map(c => ({
      id: c.id,
      actor: c.actor,
      position: [c.position[0], c.position[1]],
      turn: c.turn,
      age: turn - c.turn,
      strengthEst: c.strengthEst
    }))

  const groupSummaries = ownGroups
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id))
    .map(g => {
      const m = groupMetrics(g)
      return {
        id: g.id,
        actor: g.actor,
        at: g.at ?? null,
        home: g.home ?? null,
        position: [g.position[0], g.position[1]],
        fatigue: g.fatigue ?? 0,
        status: g.status ?? '原地待命',
        scouted: g.scouted ?? 0,
        order: g.order ? {...g.order} : null,
        ...m
      }
    })

  const supplyStock = st.stock?.supply ?? 0
  const hasActiveThreat = observedEnemies.length > 0 || Boolean(st.battle.warTarget)

  // Compute frontline supply, reinforcement, and retreat needs strictly from observed state
  const restockGroups = []
  const convoyNeeds = []
  const reinforceNeeds = []
  const retreatNeeds = []
  const activeConvoys = (st.battle.supplyOrders ?? []).filter(o => o.status === 'moving')

  for (const g of groupSummaries) {
    const nearestEnemy = observedEnemies.length > 0
      ? observedEnemies.slice().sort((a, b) => hexDistance(g.position, a.position) - hexDistance(g.position, b.position))[0]
      : null
    const enemyDist = nearestEnemy ? hexDistance(g.position, nearestEnemy.position) : Infinity
    const nearFront = enemyDist <= DEFAULT_SUPPLY_RADIUS

    // 1a. Direct restock at friendly city
    const atFriendlyCity = Boolean(g.at && citySet.has(g.at))
    if (atFriendlyCity && g.supplyNeed > 0 && (g.supplyMin <= 4 || g.hungryMax >= 1 || (hasActiveThreat && g.supplyMin < 12))) {
      restockGroups.push({
        groupId: g.id,
        city: g.at,
        supplyMin: g.supplyMin,
        supplyNeed: g.supplyNeed,
        hungryMax: g.hungryMax,
        urgent: g.supplyMin <= 4 || g.hungryMax >= 1
      })
    }

    // 1b. Supply convoy for frontline / low-supply groups not currently able to restock directly at a city
    const needsConvoy = (g.supplyMin <= 6 || g.hungryMax >= 1) && (!atFriendlyCity || (nearFront && g.supplyMin <= 4))
    if (needsConvoy && controlledCities.length > 0 && !activeConvoys.some(o => o.group === g.id)) {
      const nearCities = controlledCities
        .map(cid => ({cid, dist: hexDistance(g.position, cityPositions[cid])}))
        .filter(x => x.dist <= DEFAULT_SUPPLY_RADIUS)
        .sort((a, b) => a.dist - b.dist || a.cid.localeCompare(b.cid))
      const toCity = (atFriendlyCity ? g.at : nearCities[0]?.cid) ?? null
      if (toCity) {
        // Pick closest distinct reserve city with a road connection
        const fromCandidates = controlledCities
          .filter(cid => cid !== toCity)
          .map(cid => ({cid, dist: hexDistance(cityPositions[cid], cityPositions[toCity])}))
          .sort((a, b) => a.dist - b.dist || a.cid.localeCompare(b.cid))
        const fromCity = fromCandidates[0]?.cid ?? toCity
        const route = planRoadWithClosures(s, nation, fromCity, toCity, ctx, false)
        const qty = clamp(g.supplyNeed, 1, Math.max(1, Math.min(12, supplyStock || 4)))
        convoyNeeds.push({
          groupId: g.id,
          from: fromCity,
          to: toCity,
          quantity: qty,
          distance: route.ok ? route.distance : null,
          routeOk: route.ok,
          rerouted: Boolean(route.rerouted),
          reason: route.ok ? '' : classifyPlanFailure(route)
        })
      }
    }

    // 2. Retreat check: morale < 30, OR supply exhausted (<= 1 and no restock/convoy), OR risk > riskCeiling with no reinforcement
    const hasSupplyRelief = (atFriendlyCity && supplyStock > 0) || activeConvoys.some(o => o.group === g.id)
    const supplyCritical = g.supplyMin <= 1 && !hasSupplyRelief
    const enemyRisk = (nearestEnemy && enemyDist <= 4)
      ? Number((nearestEnemy.strengthEst / Math.max(1, g.hpTotal + nearestEnemy.strengthEst)).toFixed(4))
      : 0
    const highRisk = enemyRisk > profile.riskCeiling && (!atFriendlyCity || g.hpTotal < g.maxHpTotal * 0.5 || g.supplyMin <= 2)
    if (g.moraleMin < 30 || supplyCritical || highRisk) {
      // Find nearest safe friendly city (preferring one not occupied by observedEnemies)
      const enemyTileSet = new Set(observedEnemies.map(e => `${e.position[0]},${e.position[1]}`))
      const safeCities = controlledCities
        .filter(cid => !samePos(cityPositions[cid], g.position) && !enemyTileSet.has(`${cityPositions[cid][0]},${cityPositions[cid][1]}`))
        .sort((a, b) => hexDistance(g.position, cityPositions[a]) - hexDistance(g.position, cityPositions[b]) || a.localeCompare(b))
      const targetCity = safeCities[0] ?? null
      if (targetCity) {
        retreatNeeds.push({
          groupId: g.id,
          reason: g.moraleMin < 30 ? 'LOW_MORALE' : supplyCritical ? 'NO_SUPPLY' : 'HIGH_RISK',
          risk: enemyRisk,
          targetCity,
          targetPos: cityPositions[targetCity]
        })
      }
    }
  }

  // 1c. Reinforce threatened frontline group/city using a healthy rear group (evaluate strongest & aggregate nearby enemies)
  if (observedEnemies.length > 0 && groupSummaries.length > 1) {
    const threatened = groupSummaries.filter(g => {
      const nearEnemies = observedEnemies.filter(e => hexDistance(g.position, e.position) <= DEFAULT_SUPPLY_RADIUS)
      if (nearEnemies.length === 0) return false
      let strongest = 0
      let totalStrength = 0
      for (const e of nearEnemies) {
        if (e.strengthEst > strongest) strongest = e.strengthEst
        totalStrength += e.strengthEst
      }
      return g.hpTotal < g.maxHpTotal * 0.7 || g.hpTotal < strongest || g.hpTotal < totalStrength
    })
    for (const front of threatened) {
      const rear = groupSummaries
        .filter(g => g.id !== front.id && !g.order && g.supplyMin > 4 && g.moraleMin >= 40 &&
          !observedEnemies.some(e => hexDistance(g.position, e.position) <= 3))
        .sort((a, b) => hexDistance(a.position, front.position) - hexDistance(b.position, front.position) || a.id.localeCompare(b.id))[0]
      if (rear) {
        reinforceNeeds.push({
          frontGroupId: front.id,
          rearGroupId: rear.id,
          targetCity: front.at ?? null,
          targetPos: front.position,
          distance: hexDistance(rear.position, front.position)
        })
      }
    }
  }

  const needTrafficClosures = convoyNeeds.length > 0 || activeConvoys.length > 0 ||
    (s.sky?.roads?.length ?? 0) > 0 || (s.civic?.network?.gateRules?.length ?? 0) > 0 || hasKeys(s.civic?.network?.edges)
  const closures = needTrafficClosures
    ? {
      closedRoads: [...(ctx.traffic.closures.closedRoads ?? [])],
      closedGates: [...(ctx.traffic.closures.closedGates ?? [])]
    }
    : {closedRoads: [], closedGates: []}

  return Object.freeze({
    turn,
    map: s.map,
    nation,
    seed: s.seed ?? 1,
    stock: {...st.stock},
    supplyStock,
    foodStock: st.stock?.food ?? 0,
    supplyReserve: profile.supplyReserve,
    riskCeiling: profile.riskCeiling,
    supplyRadius: DEFAULT_SUPPLY_RADIUS,
    cities: controlledCities,
    cityPositions,
    groups: groupSummaries,
    observedEnemies,
    wars,
    closures,
    supplyOrders: (st.battle.supplyOrders ?? []).map(o => ({...o})),
    hasActiveThreat,
    frontlineNeeds: {
      restockGroups,
      convoyNeeds,
      reinforceNeeds,
      retreatNeeds
    }
  })
}

// 2. CANDIDATES (<= 12): Strict priority: (1) frontline restock/supply_convoy/reinforce -> (2) retreat -> (3) frontline target/route (or hold).
export function battleCandidates(obs, profile) {
  if (!obs || !obs.groups || obs.groups.length === 0) return []
  const list = []
  const seen = new Set()
  const add = cand => {
    const id = cand.id ?? `${cand.kind}:${cand.group ?? ''}:${cand.target ?? ''}`
    if (seen.has(id)) return
    seen.add(id)
    list.push({...cand, id})
  }

  const retreatSet = new Set(obs.frontlineNeeds.retreatNeeds.map(r => r.groupId))

  // Priority 1: Reinforce / resupply frontline first
  for (const r of obs.frontlineNeeds.restockGroups) {
    add({
      kind: 'restock',
      group: r.groupId,
      city: r.city,
      target: r.groupId,
      urgent: r.urgent,
      label: `前线补给 ${r.groupId} (${r.city})`
    })
  }
  for (const c of obs.frontlineNeeds.convoyNeeds) {
    add({
      kind: 'supply_convoy',
      group: c.groupId,
      from: c.from,
      to: c.to,
      target: c.to,
      quantity: c.quantity,
      label: `军需输送 ${c.from}→${c.to}`
    })
  }
  for (const rf of obs.frontlineNeeds.reinforceNeeds) {
    add({
      kind: 'reinforce',
      group: rf.rearGroupId,
      frontGroup: rf.frontGroupId,
      target: rf.targetCity ?? rf.frontGroupId,
      position: rf.targetPos,
      stance: 'normal',
      label: `增援前线 ${rf.rearGroupId}→${rf.frontGroupId}`
    })
  }

  // Priority 2: Retreat point selection when morale/supply critical or risk > riskCeiling
  for (const rt of obs.frontlineNeeds.retreatNeeds) {
    add({
      kind: 'retreat',
      group: rt.groupId,
      target: rt.targetCity,
      position: rt.targetPos,
      stance: 'retreat',
      reason: rt.reason,
      label: `战术撤退 ${rt.groupId}→${rt.targetCity}`
    })
  }

  // Priority 3: Frontline target & route selection ONLY when observedEnemies exist (otherwise hold garrison!)
  if (obs.observedEnemies.length > 0) {
    const reinforceRearSet = new Set(obs.frontlineNeeds.reinforceNeeds.map(r => r.rearGroupId))
    const hasAgingIntel = obs.observedEnemies.some(e => e.age >= 1)
    for (const g of obs.groups) {
      if (retreatSet.has(g.id) || reinforceRearSet.has(g.id) || g.order) continue
      const nearest = obs.observedEnemies
        .slice()
        .sort((a, b) => hexDistance(g.position, a.position) - hexDistance(g.position, b.position) || a.id.localeCompare(b.id))[0]
      if (!nearest) continue
      const dist = hexDistance(g.position, nearest.position)
      const risk = Number((nearest.strengthEst / Math.max(1, g.hpTotal + nearest.strengthEst)).toFixed(4))
      if (dist <= 12 && g.supplyMin > 2 && g.moraleMin >= 30 && risk <= (profile?.riskCeiling ?? obs.riskCeiling)) {
        add({
          kind: 'attack',
          group: g.id,
          target: nearest.id,
          position: [...nearest.position],
          stance: 'attack',
          risk,
          label: `接敌进攻 ${g.id}→${nearest.id}`
        })
      }
      if (g.scouted !== obs.turn && (hasAgingIntel || dist <= 5)) {
        add({
          kind: 'scout',
          group: g.id,
          target: g.id,
          label: `前线侦察 ${g.id}`
        })
      }
    }
  }

  // Default garrison hold when idle / no enemies observed
  if (obs.observedEnemies.length === 0 || list.length === 0) {
    add({
      kind: 'hold',
      target: 'GARRISON',
      label: '固守待命'
    })
  }

  return list.slice(0, MAX_CANDIDATES)
}

function findGroup(s, st, nation, groupId) {
  const groups = resolveOwnGroups(s, st, nation)
  return groups.find(g => g.id === groupId && isLiveGroup(g)) ?? null
}

// Bounded local A* pathfinding avoiding observed enemy tiles (no 864x560 array allocation).
function localAStar(grid, start, goal, allow, maxVisited = 350) {
  const origin = grid.get(...start)
  const dest = grid.get(...goal)
  if (!origin?.passable || !dest?.passable || !allow(origin) || !allow(dest)) {
    return {ok: false, reason: 'IMPASSABLE'}
  }
  if (samePos(start, goal)) {
    return {ok: true, path: [[start[0], start[1]]], distance: 0, cost: 0, steps: []}
  }
  const dDirect = hexDistance(start, goal)
  if (dDirect > 24) return {ok: false, reason: 'NO_PATH'}
  const maxDist = dDirect + 10
  const width = grid.width
  const key = (x, y) => y * width + x
  const coord = id => [id % width, Math.floor(id / width)]
  const first = key(start[0], start[1])
  const last = key(goal[0], goal[1])
  const cost = new Map([[first, 0]])
  const previous = new Map()
  const heap = new Heap()
  heap.push({id: first, d: 0, spent: 0})
  let visited = 0
  while (heap.size > 0 && visited < maxVisited) {
    const {id, spent} = heap.pop()
    if (spent !== cost.get(id)) continue
    if (id === last) {
      const path = [[goal[0], goal[1]]]
      for (let i = last; i !== first; i = previous.get(i)) {
        const p = previous.get(i)
        if (p !== first) path.push(coord(p))
      }
      path.push([start[0], start[1]])
      path.reverse()
      const steps = path.slice(1).map(pt => grid.get(...pt))
      return {ok: true, path, distance: steps.length, cost: spent, steps}
    }
    visited++
    const cur = coord(id)
    const prevCell = grid.get(...cur)
    for (const pt of grid.neighbors(...cur)) {
      if (hexDistance(start, pt) > maxDist && hexDistance(pt, goal) > dDirect) continue
      const next = key(pt[0], pt[1])
      const prevCost = cost.get(next)
      if (prevCost !== undefined && prevCost <= spent + 2) continue
      const cell = grid.get(...pt)
      if (!cell?.passable) continue
      const newCost = spent + cell.cost
      if (prevCost !== undefined && newCost >= prevCost) continue
      if (!allow(cell, prevCell)) continue
      cost.set(next, newCost)
      previous.set(next, id)
      heap.push({id: next, spent: newCost, d: newCost + 2 * hexDistance(pt, goal)})
    }
  }
  return {ok: false, reason: 'NO_PATH'}
}

function findTacticalPath(s, g, targetPos, stance, ctx, avoidPositions = []) {
  const {grid} = ctx.world
  const cacheKey = `${g.actor}|${g.position[0]},${g.position[1]}|${targetPos[0]},${targetPos[1]}|${stance}|${avoidPositions.length}`
  if (ctx.routeCache?.has(cacheKey)) return ctx.routeCache.get(cacheKey)
  if (hexDistance(g.position, targetPos) === 1 && avoidPositions.length === 0) {
    const origin = grid.get(...g.position)
    const dest = grid.get(...targetPos)
    if (origin?.passable && dest?.passable && dest.region && dest.region !== g.actor) {
      const r = relationFor(s, g.actor, dest.region, s.turn, ctx)
      if (r.war) {
        const ok = stance === 'attack' && hostileFor(s, g.actor, dest.region, targetPos, ctx)
        const res = ok
          ? {ok: true, path: [[g.position[0], g.position[1]], [targetPos[0], targetPos[1]]], distance: 1, cost: dest.cost, steps: [dest]}
          : {ok: false, reason: 'NO_PATH'}
        ctx.routeCache?.set(cacheKey, res)
        return res
      }
    }
  }
  const baseAllow = legalFor(s, g, targetPos, stance, ctx)
  const avoidSet = avoidPositions.length ? new Set(avoidPositions.map(p => `${p[0]},${p[1]}`)) : null
  const allow = !avoidSet ? baseAllow : (c, prev) => {
    if (!baseAllow(c, prev)) return false
    if (avoidSet.has(`${c.col},${c.row}`)) return false
    return true
  }
  let res
  if (hexDistance(g.position, targetPos) === 1) {
    const origin = grid.get(...g.position)
    const dest = grid.get(...targetPos)
    if (origin?.passable && dest?.passable && allow(origin) && allow(dest, origin)) {
      res = {ok: true, path: [[g.position[0], g.position[1]], [targetPos[0], targetPos[1]]], distance: 1, cost: dest.cost, steps: [dest]}
    } else {
      res = {ok: false, reason: 'NO_PATH'}
    }
  } else {
    res = localAStar(grid, g.position, targetPos, allow)
  }
  ctx.routeCache?.set(cacheKey, res)
  return res
}

// 3. QUOTE: Read-only validation of legality, supply stock, road closures, borderChecks, and S02 fog isolation.
export function quoteBattle(s, nation, candidate, sharedCtx = null) {
  if (!candidate || typeof candidate.kind !== 'string') {
    return rejectBattle('INVALID_CANDIDATE', '无效战场决策候选', candidate)
  }
  const st = getNationState(s, nation, false) ?? buildFallbackNationState(s.map, nation, s)
  const ctx = getCtx(s, sharedCtx)
  const ownGroups = resolveOwnGroups(s, st, nation).filter(isLiveGroup)
  if (candidate.kind === 'hold') {
    return {
      accepted: true,
      code: 'OK',
      reason: '',
      candidate,
      cost: {pp: 0, cash: 0, stock: {}}
    }
  }
  const {controlledCities, citySet, cityPositions} = ownedSitesAndCities(s, st, nation, ctx)
  const supplyStock = st.stock?.supply ?? 0

  switch (candidate.kind) {

    case 'restock': {
      const g = findGroup(s, st, nation, candidate.group ?? candidate.target)
      if (!g) return rejectBattle('NO_UNITS', '编组不存在或已覆灭', candidate)
      const city = candidate.city ?? g.at
      if (!city || !citySet.has(city) || g.at !== city) {
        return rejectBattle('NO_CITY_DEPOT', '须在本国控制城市驻扎补给', candidate)
      }
      const {supplyNeed} = groupMetrics(g)
      if (supplyNeed <= 0) return rejectBattle('ALREADY_RESTOCKED', '编组军需已满', candidate)
      if (supplyStock <= 0) return rejectBattle('INSUFFICIENT_STOCK', '军需库存不足', candidate)
      const qty = Math.min(supplyNeed, supplyStock)
      return {
        accepted: true,
        code: 'OK',
        reason: '',
        candidate: {...candidate, group: g.id, city},
        quantity: qty,
        cost: {pp: 0, cash: 0, stock: {supply: qty}}
      }
    }

    case 'supply_convoy': {
      const targetGroup = candidate.group ? findGroup(s, st, nation, candidate.group) : null
      if (candidate.group && !targetGroup) return rejectBattle('NO_UNITS', '受援编组不存在或已覆灭', candidate)
      let to = candidate.to ?? candidate.target
      if (!to && targetGroup) {
        to = controlledCities
          .filter(cid => hexDistance(targetGroup.position, cityPositions[cid]) <= DEFAULT_SUPPLY_RADIUS)
          .sort((a, b) => hexDistance(targetGroup.position, cityPositions[a]) - hexDistance(targetGroup.position, cityPositions[b]) || a.localeCompare(b))[0]
      }
      if (!to || !citySet.has(to)) return rejectBattle('NO_CITY_DEPOT', '终点非本国控制城站', candidate)
      let from = candidate.from
      if (!from) {
        from = controlledCities
          .filter(cid => cid !== to)
          .sort((a, b) => hexDistance(cityPositions[a], cityPositions[to]) - hexDistance(cityPositions[b], cityPositions[to]) || a.localeCompare(b))[0] ?? to
      }
      if (!citySet.has(from)) return rejectBattle('NO_CITY_DEPOT', '起点非本国控制城站', candidate)
      const qty = candidate.quantity ?? (targetGroup ? Math.max(1, Math.min(12, groupMetrics(targetGroup).supplyNeed)) : 2)
      if (!Number.isSafeInteger(qty) || qty <= 0) return rejectBattle('INVALID_CANDIDATE', '补给数量无效', candidate)
      if (supplyStock < qty) return rejectBattle('INSUFFICIENT_STOCK', '军需库存不足', candidate)
      const route = planRoadWithClosures(s, nation, from, to, ctx, false)
      if (!route.ok) {
        const code = classifyPlanFailure(route)
        return rejectBattle(code, code === 'ROAD_CLOSED' ? '道路封闭，无法派遣补给车队' : '无合法补给路径', candidate)
      }
      return {
        accepted: true,
        code: 'OK',
        reason: '',
        candidate: {...candidate, from, to, quantity: qty},
        route,
        rerouted: Boolean(route.rerouted),
        cost: {pp: 0, cash: 0, stock: {supply: qty}}
      }
    }

    case 'reinforce':
    case 'move': {
      const g = findGroup(s, st, nation, candidate.group)
      if (!g) return rejectBattle('NO_UNITS', '编组不存在或已覆灭', candidate)
      const targetPos = candidate.position ?? (candidate.target && cityPositions[candidate.target]) ?? siteCoord(s, candidate.target, ctx)
      if (!targetPos) return rejectBattle('INVALID_CANDIDATE', '目标位置无效', candidate)
      if (samePos(g.position, targetPos)) return rejectBattle('ALREADY_AT_TARGET', '编组已在目标位置', candidate)

      const targetSite = candidate.target && (SITES_BY_MAP.get(s.map)?.get(candidate.target) ?? ctx.net.sites.get(candidate.target))
      const fromSite = g.at && (SITES_BY_MAP.get(s.map)?.get(g.at) ?? ctx.net.sites.get(g.at))
      if (fromSite && targetSite) {
        const route = planRoadWithClosures(s, nation, fromSite.id, targetSite.id, ctx, false)
        if (!route.ok) {
          const code = classifyPlanFailure(route)
          return rejectBattle(code, code === 'ROAD_CLOSED' ? '道路封闭，调动受阻' : '通行权或路径受限', candidate)
        }
        return {
          accepted: true,
          code: 'OK',
          reason: '',
          candidate: {...candidate, position: targetPos},
          path: route.path,
          segments: route.segments,
          rerouted: Boolean(route.rerouted),
          cost: {pp: 0, cash: 0, stock: {}}
        }
      }

      // If starting from a controlled site to a field position near another friendly site (e.g. reinforce field group),
      // use fast road-graph net.plan to nearest friendly city + short localAStar hop.
      if (fromSite && !targetSite && hexDistance(g.position, targetPos) > 16) {
        const nearCity = controlledCities
          .filter(cid => cid !== fromSite.id && hexDistance(cityPositions[cid], targetPos) <= 12)
          .sort((a, b) => hexDistance(cityPositions[a], targetPos) - hexDistance(cityPositions[b], targetPos) || a.localeCompare(b))[0]
        if (nearCity) {
          const roadLeg = planRoadWithClosures(s, nation, fromSite.id, nearCity, ctx, false)
          if (roadLeg.ok) {
            const hop = findTacticalPath(s, {...g, position: cityPositions[nearCity], at: nearCity}, targetPos, candidate.stance ?? 'normal', ctx)
            if (hop.ok) {
              return {
                accepted: true,
                code: 'OK',
                reason: '',
                candidate: {...candidate, position: targetPos},
                path: [...roadLeg.path, ...hop.path.slice(1)],
                segments: roadLeg.segments,
                rerouted: Boolean(roadLeg.rerouted),
                cost: {pp: 0, cash: 0, stock: {}}
              }
            }
          }
        }
      }

      const leg = findTacticalPath(s, g, targetPos, candidate.stance ?? 'normal', ctx)
      if (!leg.ok) {
        return rejectBattle(leg.reason === 'IMPASSABLE' ? 'NO_RIGHT' : 'NO_PATH', '地形或军事通行受限', candidate)
      }
      return {
        accepted: true,
        code: 'OK',
        reason: '',
        candidate: {...candidate, position: targetPos},
        path: leg.path,
        cost: {pp: 0, cash: 0, stock: {}}
      }
    }

    case 'retreat': {
      const g = findGroup(s, st, nation, candidate.group)
      if (!g) return rejectBattle('NO_UNITS', '编组不存在或已覆灭', candidate)
      const turn = s.turn ?? 1
      const observedEnemies = Object.values(st.battle.lastSeen ?? {}).filter(c => turn - c.turn < STALE_CONTACT_TURNS)
      const avoidPositions = observedEnemies.map(e => e.position)
      const enemyTileSet = new Set(avoidPositions.map(p => `${p[0]},${p[1]}`))
      const candidatesCities = candidate.target && citySet.has(candidate.target)
        ? [candidate.target]
        : controlledCities
          .filter(cid => !samePos(cityPositions[cid], g.position) && !enemyTileSet.has(`${cityPositions[cid][0]},${cityPositions[cid][1]}`))
          .sort((a, b) => hexDistance(g.position, cityPositions[a]) - hexDistance(g.position, cityPositions[b]) || a.localeCompare(b))
      for (const cid of candidatesCities) {
        const dest = cityPositions[cid]
        if (!dest || samePos(g.position, dest)) continue
        if (g.at && (SITES_BY_MAP.get(s.map)?.get(g.at) ?? ctx.net.sites.get(g.at)) && (SITES_BY_MAP.get(s.map)?.get(cid) ?? ctx.net.sites.get(cid))) {
          const route = planRoadWithClosures(s, nation, g.at, cid, ctx, true)
          if (route.ok && !route.path.slice(1).some(p => enemyTileSet.has(`${p[0]},${p[1]}`))) {
            return {
              accepted: true,
              code: 'OK',
              reason: '',
              candidate: {...candidate, target: cid, position: dest, stance: 'retreat'},
              path: route.path,
              segments: route.segments,
              rerouted: Boolean(route.rerouted),
              cost: {pp: 0, cash: 0, stock: {}}
            }
          }
        }
        const leg = findTacticalPath(s, g, dest, 'retreat', ctx, avoidPositions)
        if (leg.ok) {
          return {
            accepted: true,
            code: 'OK',
            reason: '',
            candidate: {...candidate, target: cid, position: dest, stance: 'retreat'},
            path: leg.path,
            cost: {pp: 0, cash: 0, stock: {}}
          }
        }
      }
      return rejectBattle('NO_PATH', '无合法安全撤退路线', candidate)
    }

    case 'attack': {
      const g = findGroup(s, st, nation, candidate.group)
      if (!g) return rejectBattle('NO_UNITS', '编组不存在或已覆灭', candidate)
      const turn = s.turn ?? 1
      const contact = st.battle.lastSeen?.[candidate.target]
      if (!contact || turn - contact.turn >= STALE_CONTACT_TURNS) {
        return rejectBattle('UNOBSERVED_TARGET', '目标不在已知情报范围内', candidate)
      }
      const targetPos = candidate.position ?? contact.position
      if (!samePos(targetPos, contact.position)) {
        return rejectBattle('UNOBSERVED_TARGET', '目标坐标与侦察记录不符', candidate)
      }
      const leg = findTacticalPath(s, g, targetPos, 'attack', ctx)
      if (!leg.ok) {
        return rejectBattle('NO_PATH', '无法接敌或缺少宣战敌对状态', candidate)
      }
      return {
        accepted: true,
        code: 'OK',
        reason: '',
        candidate: {...candidate, position: [...targetPos], stance: 'attack'},
        path: leg.path,
        cost: {pp: 0, cash: 0, stock: {}}
      }
    }

    case 'scout': {
      const g = findGroup(s, st, nation, candidate.group ?? candidate.target)
      if (!g) return rejectBattle('NO_UNITS', '编组不存在或已覆灭', candidate)
      if (g.scouted === s.turn) return rejectBattle('ALREADY_SCOUTED', '本回合已侦察', candidate)
      return {
        accepted: true,
        code: 'OK',
        reason: '',
        candidate: {...candidate, group: g.id, target: g.id},
        cost: {pp: 0, cash: 0, stock: {}}
      }
    }

    default:
      return rejectBattle('INVALID_CANDIDATE', '不支持的战场指令', candidate)
  }
}

// 4. SCORE: Rule priority + utility (defensible traffic + savable supply/pop - expected loss - shortage) & exp(clamp(-2,2,gain/40)).
export function scoreBattle(obs, candidateOrQuoted, profile, seed, turn) {
  const cand = candidateOrQuoted?.candidate ?? candidateOrQuoted
  const p = profile ?? PROFILE_BY_NATION.get(obs.nation)
  const w = p.weights
  let milU = 25
  let ecoU = 25
  let dipU = 25
  let bonus = 0
  const reasons = []

  const grp = cand.group ? obs.groups.find(g => g.id === cand.group) : null

  switch (cand.kind) {
    case 'restock': {
      milU = 95
      ecoU = 60
      dipU = 40
      const urgent = grp && (grp.supplyMin <= 4 || grp.hungryMax >= 1)
      bonus += urgent ? 55 : 25
      reasons.push(urgent ? '前线缺补给优先领用补给' : '就近补充军需')
      break
    }

    case 'supply_convoy': {
      milU = 90
      ecoU = 65
      dipU = 45
      const urgent = grp && (grp.supplyMin <= 4 || grp.hungryMax >= 1)
      bonus += urgent ? 50 : 30
      if (candidateOrQuoted?.rerouted) {
        bonus += 5
        reasons.push('封路改道保障前线补给')
      } else {
        reasons.push('派遣补给车队支援前线')
      }
      break
    }

    case 'reinforce': {
      milU = 85
      ecoU = 45
      dipU = 40
      bonus += 35
      reasons.push('后方编组前出增援')
      break
    }

    case 'retreat': {
      milU = 85
      ecoU = 70
      dipU = 60
      const needRetreat = obs.frontlineNeeds.retreatNeeds.some(r => r.groupId === cand.group)
      if (needRetreat) {
        bonus += 60
        reasons.push('兵力/士气/补给风险超限，择优撤退')
      } else {
        bonus -= 60
        reasons.push('战线尚稳，无需撤退')
      }
      break
    }

    case 'attack': {
      const lowSupply = grp && (grp.supplyMin <= 4 || grp.hungryMax >= 1)
      const risk = cand.risk ?? 0.5
      milU = 75
      ecoU = 25
      dipU = 20
      if (lowSupply) {
        bonus -= 50
        reasons.push('补给不足抑制盲目进攻')
      } else if (risk > p.riskCeiling) {
        bonus -= 40
        reasons.push('风险超过上限')
      } else {
        bonus += 15 + Math.round((1 - risk) * 15)
        reasons.push('接敌进攻已知目标')
      }
      break
    }

    case 'move': {
      milU = 60
      ecoU = 35
      dipU = 25
      if (grp && grp.supplyMin <= 4) bonus -= 35
      reasons.push('前线机动部署')
      break
    }

    case 'scout': {
      milU = 55
      ecoU = 30
      dipU = 40
      const aging = obs.observedEnemies.some(e => e.age >= 1)
      if (aging) {
        bonus += 15
        reasons.push('刷新老化情报')
      }
      break
    }

    case 'hold': {
      milU = 30
      ecoU = 40
      dipU = 40
      if (obs.observedEnemies.length === 0) {
        bonus += 25
        reasons.push('无已知敌情，驻防待命')
      }
      break
    }
  }

  const weighted = (w.military * milU + w.economy * ecoU + w.diplomacy * dipU) / 100
  const gain = Number((weighted + bonus).toFixed(4))
  const weight = Number(Math.exp(clamp(gain / 40, -2, 2)).toFixed(6))
  void seed
  void turn
  return {
    ...cand,
    id: cand.id ?? `${cand.kind}:${cand.group ?? ''}:${cand.target ?? ''}`,
    gain,
    milU,
    ecoU,
    dipU,
    weight,
    reasons
  }
}

// 5. SUBMIT: Strictly idempotent via st.receipts; zero overdraft/double-debit.
export function submitBattle(s, nation, candidateOrQuoted, idempotencyKey, sharedCtx = null) {
  const cand = candidateOrQuoted?.candidate ?? candidateOrQuoted
  const st = getNationState(s, nation, true)
  const key = idempotencyKey ?? `${s.turn}:${nation}:battle:${cand?.kind ?? 'none'}:${cand?.group ?? ''}:${cand?.target ?? 'none'}`
  const posKey = Array.isArray(cand?.position) ? `${cand.position[0]},${cand.position[1]}` : ''
  const fingerprint = `${nation}|${s.turn}|${cand?.kind ?? ''}|${cand?.group ?? ''}|${cand?.target ?? ''}|${cand?.city ?? ''}|${cand?.stance ?? ''}|${cand?.from ?? ''}|${cand?.to ?? ''}|${cand?.quantity ?? ''}|${posKey}`

  if (Object.hasOwn(st.receipts, key)) {
    const existing = st.receipts[key]
    if (existing.fingerprint !== fingerprint) {
      return {accepted: false, replayed: false, code: 'IDEMPOTENCY_CONFLICT', reason: 'IDEMPOTENCY_CONFLICT', cost: {pp: 0, cash: 0, stock: {}}}
    }
    return {
      accepted: true,
      replayed: true,
      receipt: structuredClone(existing.receipt),
      cost: {pp: 0, cash: 0, stock: {}}
    }
  }

  const ctx = getCtx(s, sharedCtx)
  const q = candidateOrQuoted?._quoted ?? quoteBattle(s, nation, cand, ctx)
  if (!q.accepted) {
    return {accepted: false, replayed: false, code: q.code, reason: q.reason, candidate: cand, cost: {pp: 0, cash: 0, stock: {}}}
  }

  const {stock: stockCost} = q.cost
  for (const [k, n] of Object.entries(stockCost)) {
    if ((st.stock[k] ?? 0) - n < 0) {
      return {accepted: false, replayed: false, code: 'INSUFFICIENT_STOCK', reason: `${GOODS_BY_ID[k]?.name ?? k}库存不足`, cost: {pp: 0, cash: 0, stock: {}}}
    }
  }

  for (const [k, n] of Object.entries(stockCost)) {
    st.stock[k] = (st.stock[k] ?? 0) - n
  }

  const resolved = q.candidate
  let detail = ''

  switch (resolved.kind) {
    case 'hold': {
      detail = '驻防待命'
      break
    }

    case 'restock': {
      const g = findGroup(s, st, nation, resolved.group)
      let left = q.quantity
      const liveUnits = g.units.filter(u => u.hp > 0).sort((a, b) => (a.supply ?? 12) - (b.supply ?? 12))
      for (const u of liveUnits) {
        const add = Math.min(12 - (u.supply ?? 12), left)
        u.supply = (u.supply ?? 12) + add
        left -= add
        if (add > 0) {
          u.hungry = 0
          u.morale = Math.max(70, u.morale ?? 70)
        }
      }
      g.status = `已补给 ${q.quantity}`
      detail = `前线补给 ${g.id} +${q.quantity}`
      break
    }

    case 'supply_convoy': {
      const convoyId = `${nation}-SC-${st.battle.supplyOrders.length + 1}`
      const route = q.route
      const convoy = {
        id: convoyId,
        from: resolved.from,
        to: resolved.to,
        group: resolved.group ?? null,
        quantity: resolved.quantity,
        segments: route.segments ?? [],
        distance: route.distance ?? 0,
        pathIndex: 0,
        rerouted: Boolean(q.rerouted),
        status: (route.distance ?? 0) > 0 ? 'moving' : 'arrived',
        wait: '',
        created: s.turn
      }
      if (convoy.status === 'arrived') {
        deliverSupplyConvoy(s, st, nation, convoy)
      }
      st.battle.supplyOrders.push(convoy)
      if (st.battle.supplyOrders.length > 100) st.battle.supplyOrders.splice(0, st.battle.supplyOrders.length - 100)
      detail = `补给车队 ${resolved.from}→${resolved.to} (${resolved.quantity})`
      break
    }

    case 'reinforce':
    case 'move':
    case 'attack':
    case 'retreat': {
      const g = findGroup(s, st, nation, resolved.group)
      const stance = resolved.kind === 'retreat' ? 'retreat' : resolved.kind === 'attack' ? 'attack' : 'normal'
      const path = (q.path ?? []).slice(1)
      if (resolved.kind === 'attack' && resolved.position && hexDistance(g.position, resolved.position) <= 1) {
        g.order = null
        g.status = `交战接敌 · ${resolved.target}`
        detail = `${resolved.kind} ${g.id}→${resolved.target}`
      } else {
        g.order = {
          id: key,
          stance,
          path,
          segments: q.segments ?? null,
          target: resolved.target,
          waypoints: [resolved.position],
          created: s.turn,
          deadline: s.turn + 6,
          minimum: 0
        }
        g.status = resolved.kind === 'retreat' ? '撤退中' : `军令已下达 · ${path.length} 格`
        detail = `${resolved.kind} ${g.id}→${resolved.target}`
      }
      break
    }

    case 'scout': {
      const g = findGroup(s, st, nation, resolved.group)
      g.scouted = s.turn
      observeBattle(s, nation, ctx)
      detail = `侦察 ${g.id}`
      break
    }
  }

  if (resolved.kind !== 'hold') {
    st.battle.orders.push({
      id: key,
      turn: s.turn,
      kind: resolved.kind,
      group: resolved.group ?? null,
      target: resolved.target ?? null,
      rerouted: Boolean(q.rerouted)
    })
    if (st.battle.orders.length > 100) st.battle.orders.splice(0, st.battle.orders.length - 100)
  }

  const receipt = {
    id: key,
    turn: s.turn,
    nation,
    phase: 'battle',
    kind: resolved.kind,
    target: resolved.target ?? null,
    group: resolved.group ?? null,
    cost: q.cost,
    detail,
    status: 'committed'
  }
  st.receipts[key] = {fingerprint, receipt}
  if (s.turn % 32 === 0) {
    const receiptKeys = Object.keys(st.receipts)
    if (receiptKeys.length > 500) {
      for (const oldKey of receiptKeys.slice(0, receiptKeys.length - 500)) delete st.receipts[oldKey]
    }
  }
  return {accepted: true, replayed: false, receipt, cost: q.cost}
}

function deliverSupplyConvoy(s, st, nation, convoy) {
  convoy.status = 'delivered'
  if (convoy.group) {
    const g = findGroup(s, st, nation, convoy.group)
    if (g) {
      let left = convoy.quantity
      for (const u of g.units.filter(x => x.hp > 0).sort((a, b) => (a.supply ?? 12) - (b.supply ?? 12))) {
        const add = Math.min(12 - (u.supply ?? 12), left)
        u.supply = (u.supply ?? 12) + add
        left -= add
        if (add > 0) {
          u.hungry = 0
          u.morale = Math.max(70, u.morale ?? 70)
        }
      }
      if (left > 0) st.stock.supply = (st.stock.supply ?? 0) + left
      return
    }
  }
  st.stock.supply = (st.stock.supply ?? 0) + convoy.quantity
}

// 6. EVALUATE: Full observe -> candidates -> quote -> score -> deterministic sample -> submit pipeline.
export function evaluateBattle(s, nation, optionsOrCtx = {}) {
  const profile = PROFILE_BY_NATION.get(nation)
  if (!profile) throw Error(`未知 AI 配置 ${nation}`)
  const isCtx = optionsOrCtx && (optionsOrCtx._s === s || optionsOrCtx.traffic || optionsOrCtx.net || optionsOrCtx.world) && !optionsOrCtx.sharedCtx && !optionsOrCtx.candidates
  const options = isCtx ? {sharedCtx: optionsOrCtx} : (optionsOrCtx ?? {})
  const ctx = getCtx(s, options.sharedCtx)
  const st = getNationState(s, nation, true)
  const obs = observeBattle(s, nation, ctx)
  const rawCandidates = options.candidates ?? battleCandidates(obs, profile)
  const quoted = []
  const rejected = []

  for (const cand of rawCandidates.slice(0, MAX_CANDIDATES)) {
    const q = quoteBattle(s, nation, cand, ctx)
    if (q.accepted) {
      const scored = scoreBattle(obs, q, profile, s.seed, s.turn)
      scored._quoted = q
      quoted.push(scored)
    } else {
      rejected.push({
        id: cand.id ?? `${cand.kind}:${cand.group ?? ''}:${cand.target ?? ''}`,
        kind: cand.kind,
        target: cand.target ?? null,
        code: q.code,
        reason: q.reason
      })
    }
  }

  quoted.sort((a, b) => b.gain - a.gain || a.id.localeCompare(b.id))
  rejected.sort((a, b) => a.id.localeCompare(b.id) || (a.kind ?? '').localeCompare(b.kind ?? '') || String(a.target ?? '').localeCompare(String(b.target ?? '')))

  if (quoted.length === 0) {
    const reason = rejected.some(r => r.code === 'ROAD_CLOSED') ? 'ROAD_CLOSED'
      : obs.groups.length === 0 ? 'NO_UNITS' : 'NO_LEGAL_OPTION'
    const entry = {
      turn: s.turn,
      nation,
      phase: 'battle',
      seed: s.seed,
      skipped: true,
      reason,
      observedContacts: obs.observedEnemies.map(e => ({id: e.id, position: [...e.position], turn: e.turn})),
      selected: null,
      receipt: null,
      replayed: false,
      candidates: [],
      rejected
    }
    st.battle.log.push(entry)
    if (st.battle.log.length > 30) st.battle.log.splice(0, st.battle.log.length - 30)
    st.log.push(entry)
    if (st.log.length > 30) st.log.splice(0, st.log.length - 30)
    const container = ensureAIContainer(s)
    container.logs.push(entry)
    if (container.logs.length > 200) container.logs.splice(0, container.logs.length - 200)
    return {...entry, accepted: false, obs}
  }

  const topGain = quoted[0].gain
  const shortlist = topGain > 0
    ? quoted.filter(c => c.gain > 0 && c.gain >= topGain - 5)
    : [quoted[0]]
  const totalWeight = shortlist.reduce((sum, c) => sum + c.weight, 0) || 1
  const allWeight = quoted.reduce((sum, c) => sum + c.weight, 0) || 1
  const scoredList = quoted.map(c => ({
    ...c,
    probability: Number((c.weight / allWeight).toFixed(6))
  }))

  const sampleIndex = options.sampleIndex ?? 0
  const roll = sample(s.seed, s.turn, 'ai-battle', nation, sampleIndex)
  let selectedScored = scoredList[0]
  if (shortlist.length > 1) {
    let acc = 0
    for (const item of shortlist) {
      acc += item.weight / totalWeight
      if (roll <= acc) {
        selectedScored = scoredList.find(x => x.id === item.id) ?? scoredList[0]
        break
      }
    }
  }

  let submitResult = null
  if (!options.dryRun) {
    const key = options.idempotencyKey ?? `${s.turn}:${nation}:battle:${selectedScored.kind}:${selectedScored.group ?? ''}:${selectedScored.target ?? ''}`
    submitResult = submitBattle(s, nation, selectedScored, key, ctx)
  }

  const entry = {
    turn: s.turn,
    nation,
    phase: 'battle',
    seed: s.seed,
    skipped: false,
    reason: selectedScored.reasons.join('；') || '战场评分最优',
    observedContacts: obs.observedEnemies.map(e => ({id: e.id, position: [...e.position], turn: e.turn})),
    selected: {
      id: selectedScored.id,
      kind: selectedScored.kind,
      group: selectedScored.group ?? null,
      target: selectedScored.target ?? null,
      gain: selectedScored.gain,
      weight: selectedScored.weight,
      probability: selectedScored.probability,
      reasons: selectedScored.reasons,
      roll
    },
    receipt: submitResult?.receipt ?? null,
    replayed: submitResult?.replayed ?? false,
    candidates: scoredList.map(c => ({
      id: c.id,
      kind: c.kind,
      target: c.target ?? null,
      gain: c.gain,
      weight: c.weight,
      probability: c.probability
    })),
    rejected
  }

  st.battle.log.push(entry)
  if (st.battle.log.length > 30) st.battle.log.splice(0, st.battle.log.length - 30)
  st.log.push(entry)
  if (st.log.length > 30) st.log.splice(0, st.log.length - 30)
  const container = ensureAIContainer(s)
  container.logs.push(entry)
  if (container.logs.length > 200) container.logs.splice(0, container.logs.length - 200)

  return {
    ...entry,
    accepted: submitResult?.accepted ?? false,
    obs
  }
}

function groupAP(g) {
  const live = g.units.filter(u => u.hp > 0)
  if (!live.length) return 1
  return Math.max(1, Math.min(...live.map(u => types.get(u.type)?.ap ?? 4)) - ((g.fatigue ?? 0) >= 2 ? 2 : 0))
}

// Lightweight vision-only update (no world/net/traffic) used by hasBattleActionNeeded on active wartime turns.
function refreshBattleVision(s, st, nation, ctx, warNations = null) {
  const turn = s.turn ?? 1
  const lastSeen = st.battle.lastSeen
  let changed = false
  let hasAgingContact = false

  for (const eid in lastSeen) {
    const c = lastSeen[eid]
    if (!c || turn - c.turn >= STALE_CONTACT_TURNS) {
      delete lastSeen[eid]
      changed = true
    } else if (turn - c.turn >= 1) {
      hasAgingContact = true
    }
  }

  const atWar = warNations ? warNations.has(nation) : COUNTRIES_BY_MAP.get(s.map)?.some(other => other !== nation && isAtWarFast(s, st, nation, other))
  if (!atWar) {
    return {changed, hasAgingContact, wars: []}
  }

  const ownGroups = resolveOwnGroups(s, st, nation).filter(isLiveGroup)
  const {controlledCities, cityPositions, watchPosts} = ownedSitesAndCities(s, st, nation, ctx)
  const baseVis = s.civic?.maneuver ? visionRadius(s, 2, nation) : 2
  const ownObservers = []
  for (const g of ownGroups) {
    ownObservers.push({pos: g.position, radius: g.scouted === turn ? Math.max(baseVis, 5) : baseVis})
  }
  for (const cid of controlledCities) {
    ownObservers.push({pos: cityPositions[cid], radius: baseVis})
  }
  for (const wp of watchPosts) {
    ownObservers.push({pos: wp.pos, radius: baseVis})
  }

  const wars = []
  for (const other of COUNTRIES_BY_MAP.get(s.map) ?? []) {
    if (other !== nation && isAtWarFast(s, st, nation, other)) wars.push(other)
  }

  for (const other of wars) {
    const enemies = enemyGroupsFor(s, nation, other)
    for (const eg of enemies) {
      if (!isLiveGroup(eg) || !Array.isArray(eg.position)) continue
      let visible = false
      for (const obsPt of ownObservers) {
        if (hexDistance(obsPt.pos, eg.position) <= obsPt.radius) {
          visible = true
          break
        }
      }
      if (!visible) continue
      const prev = lastSeen[eg.id]
      if (!prev || prev.position[0] !== eg.position[0] || prev.position[1] !== eg.position[1]) {
        changed = true
      }
      let strengthEst = 0
      for (const u of eg.units) {
        if (u.hp > 0) strengthEst += u.hp
      }
      lastSeen[eg.id] = {
        id: eg.id,
        actor: eg.actor ?? other,
        position: [eg.position[0], eg.position[1]],
        turn,
        strengthEst
      }
    }
  }

  // Recompute aging flag after current-turn refresh (only contacts NOT seen this turn remain aging)
  hasAgingContact = false
  for (const eid in lastSeen) {
    if (turn - lastSeen[eid].turn >= 1) {
      hasAgingContact = true
      break
    }
  }

  return {changed, hasAgingContact, wars}
}

// Fast check whether a nation needs evaluateBattle on this turn (active war, contacts, orders, or low supply/morale).
export function hasBattleActionNeeded(s, st, nation, warNations = null, sharedTurnCtx = null) {
  if (s.turn === 1) return true
  const hasContacts = hasKeys(st.battle?.lastSeen)
  let hasMovingConvoy = false
  const supplyOrders = st.battle?.supplyOrders
  if (supplyOrders?.length) {
    for (const o of supplyOrders) {
      if (o.status === 'moving') { hasMovingConvoy = true; break }
    }
  }
  const groups = resolveOwnGroups(s, st, nation)
  let hasMovingOrder = false
  let hasIdleUnengaged = false
  let hasLowSupplyOrMorale = false
  let hasEngagedGroup = false
  for (const g of groups) {
    if (!isLiveGroup(g)) continue
    if (g.order) {
      hasMovingOrder = true
    } else if (g.status?.startsWith('交战接敌')) {
      hasEngagedGroup = true
    } else {
      hasIdleUnengaged = true
    }
    for (const u of g.units) {
      if (u.hp <= 0) continue
      if ((u.supply ?? 12) <= 6 || (u.morale ?? 70) < 30 || (u.hungry ?? 0) >= 1) {
        hasLowSupplyOrMorale = true
        break
      }
    }
  }

  const atWar = Boolean(st.battle?.warTarget) || (warNations ? warNations.has(nation) : (COUNTRIES_BY_MAP.get(s.map)?.some(other => other !== nation && isAtWarFast(s, st, nation, other)) ?? false))
  if (!atWar && !hasContacts && !hasMovingConvoy && !hasMovingOrder && !hasLowSupplyOrMorale) {
    return false
  }

  if (hasLowSupplyOrMorale || hasMovingConvoy || !(st.battle?.log?.length > 0)) {
    return true
  }

  // Refresh S02-bounded vision without heavy world/net/traffic initialization
  const ctx = getCtx(s, sharedTurnCtx)
  const vis = refreshBattleVision(s, st, nation, ctx, warNations)
  if (vis.changed || vis.hasAgingContact) return true
  if (hasIdleUnengaged) return true

  // If engaged groups exist, verify each still has an adjacent observed enemy; otherwise re-evaluate
  if (hasEngagedGroup) {
    const lastSeen = st.battle.lastSeen
    for (const g of groups) {
      if (!isLiveGroup(g) || g.order || !g.status?.startsWith('交战接敌')) continue
      let adjacent = false
      for (const eid in lastSeen) {
        if (hexDistance(g.position, lastSeen[eid].position) <= 1) {
          adjacent = true
          break
        }
      }
      if (!adjacent) return true
    }
  }

  return false
}

// 7. ADVANCE TURN: Resolve active marches, road-closure reroutes/stops, supply convoys, and field supply consumption.
export function advanceBattleTurn(s, st, sharedTurnCtx = null) {
  const nation = st.nation
  const groups = resolveOwnGroups(s, st, nation)

  // Prune contacts that are already >= 3 turns old on current s.turn (so turn-1 stays valid on turns 1, 2, 3 and expires on turn 4)
  const lastSeen = st.battle.lastSeen
  if (hasKeys(lastSeen)) {
    for (const eid in lastSeen) {
      const contact = lastSeen[eid]
      if (!contact || s.turn - contact.turn >= STALE_CONTACT_TURNS) {
        delete lastSeen[eid]
      }
    }
  }

  let hasMovingGroup = false
  for (const g of groups) {
    if (g.order?.path?.length && isLiveGroup(g)) {
      hasMovingGroup = true
      break
    }
  }
  let hasMovingConvoy = false
  const supplyOrders = st.battle.supplyOrders
  if (supplyOrders?.length) {
    for (const o of supplyOrders) {
      if (o.status === 'moving') {
        hasMovingConvoy = true
        break
      }
    }
  }
  const siteMap = SITES_BY_MAP.get(s.map)
  const coordMap = SITE_BY_COORD_MAP.get(s.map)

  if (hasMovingGroup || hasMovingConvoy) {
    const ctx = getCtx(s, sharedTurnCtx)
    const {grid} = ctx.world
    const closedSet = new Set(ctx.traffic.closures.closedRoads ?? [])
    const closedGateSet = new Set(ctx.traffic.closures.closedGates ?? [])

    // Advance supply convoys with road closure check & contiguous withdrawal reroute (never teleport)
    for (const convoy of st.battle.supplyOrders ?? []) {
      if (convoy.status !== 'moving') continue
      let budget = 6
      while (budget > 0 && convoy.pathIndex < convoy.distance) {
        const cur = currentLeg(convoy)
        if (!cur) break
        const {leg, offset} = cur
        const road = ctx.traffic.roads.get(leg.roadId)
        const gateClosed = road?.gates?.some(gt => closedGateSet.has(gt))
        const cap = leg.withdraw ? Math.max(1, ctx.traffic.capacity(leg, 'road')) : ctx.traffic.capacity(leg, 'road')
        if (!leg.withdraw && (closedSet.has(leg.roadId) || gateClosed || cap <= 0)) {
          const alt = planRoadWithClosures(s, nation, leg.from, convoy.to, ctx, false, leg.roadId)
          if (alt.ok && alt.segments?.length) {
            const nextSegs = [...alt.segments]
            let newDist = alt.distance
            if (offset > 0 && Array.isArray(leg.path)) {
              const backPath = leg.path.slice(0, offset + 1).reverse()
              nextSegs.unshift({...leg, withdraw: true, path: backPath, length: offset, to: leg.from})
              newDist += offset
            }
            convoy.segments = nextSegs
            convoy.distance = newDist
            convoy.pathIndex = 0
            convoy.rerouted = true
            convoy.wait = ''
            continue
          }
          convoy.status = 'paused'
          convoy.wait = '封路截停 (ROAD_CLOSED)'
          break
        }
        const step = Math.min(budget, leg.length - offset)
        convoy.pathIndex += step
        budget -= step
      }
      if (convoy.status === 'moving' && convoy.pathIndex >= convoy.distance) {
        deliverSupplyConvoy(s, st, nation, convoy)
      }
    }

    // Advance active marching groups
    const visibleEnemies = Object.values(st.battle.lastSeen ?? {})
    for (const g of groups) {
      if (!isLiveGroup(g) || !g.order) continue
      const o = g.order
      if (!o.started && s.turn > (o.deadline ?? s.turn + 6)) {
        g.order = null
        g.status = '已过最晚出发时间'
        continue
      }
      // Check road-segment closures if order carries road segments
      if (Array.isArray(o.segments) && o.segments.length > 0) {
        const blockedSeg = o.segments.find(seg => {
          const road = ctx.traffic.roads.get(seg.roadId)
          return closedSet.has(seg.roadId) || road?.gates?.some(gt => closedGateSet.has(gt)) || ctx.traffic.capacity(seg, 'road') <= 0
        })
        if (blockedSeg) {
          let rerouted = false
          const targetSite = o.target
          if (g.at && targetSite && (siteMap?.get(g.at) ?? ctx.net.sites.get(g.at)) && (siteMap?.get(targetSite) ?? ctx.net.sites.get(targetSite))) {
            const alt = planRoadWithClosures(s, nation, g.at, targetSite, ctx, o.stance === 'retreat', blockedSeg.roadId)
            if (alt.ok && alt.path?.length > 1) {
              o.path = alt.path.slice(1)
              o.segments = alt.segments
              g.status = '改道行进中'
              rerouted = true
            }
          } else if (targetSite && (siteMap?.get(targetSite) ?? ctx.net.sites.get(targetSite))) {
            // Mid-march (g.at === null): find segment containing g.position and withdraw contiguously to curSeg.from
            const curSeg = o.segments.find(seg => Array.isArray(seg.path) && seg.path.some(pt => samePos(pt, g.position)))
            if (curSeg) {
              const idx = curSeg.path.findIndex(pt => samePos(pt, g.position))
              const alt = planRoadWithClosures(s, nation, curSeg.from, targetSite, ctx, o.stance === 'retreat', blockedSeg.roadId)
              if (alt.ok && alt.path?.length > 1) {
                const backSteps = idx > 0 ? curSeg.path.slice(0, idx).reverse() : []
                o.path = [...backSteps, ...alt.path.slice(1)]
                o.segments = alt.segments
                g.status = '改道行进中'
                rerouted = true
              }
            }
          }
          if (!rerouted) {
            g.order = null
            g.status = '路径中断，待重选 (ROAD_CLOSED)'
            continue
          }
        }
      }

      if (!Array.isArray(o.path) || o.path.length === 0) {
        g.order = null
        g.status = '已抵达集结点'
        continue
      }

      if (o.stance !== 'retreat' && visibleEnemies.length > 0) {
        const firstStep = o.path[0]
        const immediateFoe = visibleEnemies.find(e => samePos(e.position, firstStep))
        if (immediateFoe && hexDistance(g.position, firstStep) === 1) {
          g.order = null
          g.status = `遭遇 ${immediateFoe.id}，停止前进`
          continue
        }
      }

      const allow = legalFor(s, g, o.path.at(-1), o.stance ?? 'normal', ctx)
      const hasMoves = Object.keys(s.freight?.moves ?? {}).length > 0
      let points = groupAP(g)
      while (o.path.length > 0) {
        const p = o.path[0]
        const cell = grid.get(...p)
        if (!cell || hexDistance(g.position, p) !== 1 || !allow(cell, grid.get(...g.position))) {
          g.order = null
          g.status = '路径或通行权中断'
          break
        }
        const foe = visibleEnemies.find(e => samePos(e.position, p))
        if (foe && o.stance !== 'retreat') {
          g.order = null
          g.status = `遭遇 ${foe.id}，停止前进`
          break
        }
        if (points < cell.cost) break
        points -= cell.cost
        g.position = o.path.shift()
        g.moved = s.turn
        o.started = true
        let atCity = coordMap?.get(`${p[0]},${p[1]}`) ?? null
        if (hasMoves) {
          for (const [mid, mv] of Object.entries(s.freight.moves)) {
            if (mv?.position && samePos(mv.position, p)) {
              atCity = mid
              break
            }
          }
        }
        g.at = atCity
        if (o.path.length === 0) {
          g.order = null
          g.status = o.stance === 'retreat' ? '已撤退至安全点' : '已抵达集结点'
          break
        }
        g.status = o.stance === 'retreat' ? '撤退中' : '行进中'
      }
    }
  }

  // Supply consumption only for field/marching groups (g.order != null or outside own controlled post)
  // so idle home/border garrisons (e.g. LEI1 at T1 in T046/T047) maintain garrison readiness.
  if (s.turn % 2 === 0) {
    const hasSupply = (st.stock?.supply ?? 0) > 0
    const control = s.civic?.foreign?.control
    for (const g of groups) {
      if (!g.order && hasSupply && g.at && siteMap?.get(g.at)?.region === nation && !control?.[g.at]?.occupier) continue
      if (!isLiveGroup(g)) continue
      const atOwnSite = Boolean(g.at && siteMap?.get(g.at)?.region === nation && !control?.[g.at]?.occupier)
      const inField = Boolean(g.order) || !atOwnSite
      if (!inField && hasSupply) continue
      for (const u of g.units) {
        if (u.hp <= 0) continue
        const burn = types.get(u.type)?.supply2 ?? 1
        u.supply = Math.max(0, (u.supply ?? 12) - burn)
        u.hungry = u.supply > 0 ? 0 : (u.hungry ?? 0) + 1
        if (u.hungry >= 3) u.morale = Math.max(0, (u.morale ?? 70) - 5)
      }
    }
  }
}
