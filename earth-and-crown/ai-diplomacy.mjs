import aiProfiles from './content/v7/ai.json' with {type: 'json'}
import civic from './content/v7/civic.json' with {type: 'json'}
import diplomacyData from './content/v7/diplomacy.json' with {type: 'json'}
import eventsCatalog from './content/v7/events.json' with {type: 'json'}
import production from './content/v7/production.json' with {type: 'json'}
import forces from './content/v7/mobilization.json' with {type: 'json'}
import atlas from './atlas.json' with {type: 'json'}
import {calendarAt, sample} from './turns.ts'
import {cents, foodRequirement} from './vendor/dot/economy.mjs'
import {playPhase, relationKey} from './vendor/dot/government.mjs'
import {windowStatus} from './vendor/dot/event-window.mjs'

const PROFILE_BY_NATION = new Map(aiProfiles.map(p => [p.nation, Object.freeze({
  ...p,
  weights: Object.freeze({...p.weights}),
  technology: Object.freeze([...p.technology])
})]))

const START_BY_MAP_NATION = new Map(civic.starts.map(s => [`${s.map}:${s.id}`, s]))
const START_FALLBACK = new Map(civic.starts.map(s => [s.id, s]))
const DIPLO_DEFS = new Map(diplomacyData.diplomacy.map(d => [d.id, d]))
const RELATIONS_INDEX = new Map(diplomacyData.relations.map(r => [relationKey(r.map, r.parties[0], r.parties[1]), r]))
const GOODS_BY_ID = Object.fromEntries(production.resources.filter(r => r.kind === '仓储').map(r => [r.id, r]))

const COUNTRIES_BY_MAP = new Map()
const NEIGHBORS_BY_MAP_NATION = new Map()
const CITIES_BY_MAP_NATION = new Map()

for (const mapId of [1029, 1096]) {
  const mapCountries = atlas[mapId].countries.map(c => c.id)
  COUNTRIES_BY_MAP.set(mapId, mapCountries)
  const byCityNation = new Map()
  const allByNation = new Map(mapCountries.map(id => [id, []]))
  for (const c of atlas[mapId].cities) {
    if (allByNation.has(c.region)) allByNation.get(c.region).push(c)
    if (!c.isCity) continue
    if (!byCityNation.has(c.region)) byCityNation.set(c.region, [])
    byCityNation.get(c.region).push(c.id)
  }
  CITIES_BY_MAP_NATION.set(mapId, byCityNation)

  const neighbors = new Map(mapCountries.map(id => [id, new Set()]))
  for (let i = 0; i < mapCountries.length; i++) {
    for (let j = i + 1; j < mapCountries.length; j++) {
      const a = mapCountries[i], b = mapCountries[j]
      const listA = allByNation.get(a) ?? []
      const listB = allByNation.get(b) ?? []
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

const EVENTS_BY_MAP_NATION = new Map()
for (const e of eventsCatalog.rows) {
  const k = `${e.map}:${e.nation}`
  if (!EVENTS_BY_MAP_NATION.has(k)) EVENTS_BY_MAP_NATION.set(k, [])
  EVENTS_BY_MAP_NATION.get(k).push(e)
}

const MILITARY_POLITICAL_IDS = new Set(['PACT', 'ALLY', 'GUAR', 'WAR', 'TRUCE', 'PEACE'])
const PEACE_ONLY_IDS = new Set(['REL', 'PACT', 'ALLY', 'TRADE', 'PASS', 'AID', 'GUAR', 'BARGAIN', 'DEMAND'])
const WAR_ONLY_IDS = new Set(['TRUCE', 'PEACE'])
const EMBARGO_BLOCKED_IDS = new Set(['TRADE', 'AID', 'PASS', 'ALLY', 'PACT', 'GUAR'])
const DEMANDS = ['减免边税', '设置公证席', '开放救援通道']

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))

function rejectResult(code, message, candidate = null) {
  return {
    accepted: false,
    code,
    reason: `${message} (${code})`,
    candidate,
    cost: {pp: 0, cash: 0, stock: {}},
    acceptance: null
  }
}

export function createDiplomacyState() {
  return {
    actions: [],
    agreements: [],
    authorizations: [],
    plays: {},
    relations: {},
    cooldowns: {},
    recalculate: []
  }
}

export function createEventState() {
  return {
    decisions: {},
    expired: [],
    flags: {},
    fields: {}
  }
}

function buildFallbackNationState(map, nation) {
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
    receipts: {},
    log: []
  }
}

export function ensureDiplomacyState(st) {
  if (!st.diplomacy) st.diplomacy = createDiplomacyState()
  else {
    st.diplomacy.actions ??= []
    st.diplomacy.agreements ??= []
    st.diplomacy.authorizations ??= []
    st.diplomacy.plays ??= {}
    st.diplomacy.relations ??= {}
    st.diplomacy.cooldowns ??= {}
    st.diplomacy.recalculate ??= []
  }
  if (!st.events) st.events = createEventState()
  else {
    st.events.decisions ??= {}
    st.events.expired ??= []
    st.events.flags ??= {}
    st.events.fields ??= {}
  }
  return st
}

function getNationState(s, nation, createIfMissing = false) {
  const aiState = s.civic?.ai
  if (aiState?.nations?.[nation]) return ensureDiplomacyState(aiState.nations[nation])
  if (!createIfMissing) return null
  if (!s.civic) s.civic = {}
  if (!s.civic.ai) s.civic.ai = {order: [], nations: {}, logs: []}
  const st = buildFallbackNationState(s.map, nation)
  s.civic.ai.nations[nation] = st
  if (!s.civic.ai.order.includes(nation)) s.civic.ai.order.push(nation)
  return st
}

function ensureAIContainer(s) {
  if (!s.civic) s.civic = {}
  if (!s.civic.ai) s.civic.ai = {order: [], nations: {}, logs: []}
  return s.civic.ai
}

// Treaty lifecycle: proposal (negotiating / ready) -> signed -> effective (from <= turn < until) -> expired (turn >= until)
export function treatyLifecycleStatus(treaty, turn) {
  if (!treaty) return 'none'
  if (treaty.breached || treaty.status === 'breached') return 'breached'
  if (treaty.terminated || (treaty.ended != null && turn >= treaty.ended)) return 'terminated'
  if (treaty.status === 'withdrawn' || treaty.status === 'rejected') return treaty.status
  if (treaty.status === 'proposal' || treaty.status === 'negotiating') return 'proposal'
  if (treaty.signedTurn == null && treaty.from == null) return 'proposal'
  if (treaty.from != null && turn < treaty.from) return 'signed'
  if (treaty.until != null && turn >= treaty.until) return 'expired'
  return 'effective'
}

export function isTreatyEffective(treaty, turn) {
  return treatyLifecycleStatus(treaty, turn) === 'effective'
}

export function isAuthorizationValid(auth, turn) {
  if (!auth || auth.used || auth.revoked) return false
  if (auth.from != null && turn < auth.from) return false
  if (auth.until != null && turn >= auth.until) return false
  if (auth.permitUntil != null && turn > auth.permitUntil) return false
  return true
}

// Acceptance formula (04_政治科研与AI.md):
// 0.4*relation + 0.25*goodwill + 0.2*sharedThreat + 0.15*fulfillCapacity - sacrificeCost - 0.3*tension
// >= 20 accept, -10..20 counter, < -10 reject
export function computeAcceptance({
  relation = 0,
  goodwill = 0,
  sharedThreat = 0,
  fulfillCapacity = 0,
  sacrificeCost = 0,
  tension = 0
} = {}) {
  const score = Number((
    0.4 * relation +
    0.25 * goodwill +
    0.2 * sharedThreat +
    0.15 * fulfillCapacity -
    sacrificeCost -
    0.3 * tension
  ).toFixed(4))
  const verdict = score >= 20 ? 'accept' : score >= -10 ? 'counter' : 'reject'
  return {score, verdict}
}

export function breachTreaty(s, nation, treatyKey, turn = s.turn) {
  const st = getNationState(s, nation, true)
  const treaty = st.diplomacy.agreements.find(t =>
    t.key === treatyKey || t.source === treatyKey || t.id === treatyKey
  )
  if (treaty) {
    treaty.breached = true
    treaty.status = 'breached'
    treaty.breachedTurn = turn
    treaty.ended = turn
  }
  const before = st.goodwill ?? 0
  st.goodwill = clamp(before - 8, -100, 100)
  const recalculated = []
  const target = treaty?.to ?? treaty?.parties?.find(p => p !== nation) ?? null
  if (target) {
    st.diplomacy.relations[target] ??= {}
    st.diplomacy.relations[target].relationDelta = clamp((st.diplomacy.relations[target].relationDelta ?? 0) - 10, -100, 100)
    st.diplomacy.relations[target].tension = (st.diplomacy.relations[target].tension ?? 0) + 10
    st.diplomacy.recalculate.push({partner: target, turn, reason: 'BREACH', treatyKey})
    recalculated.push(nation)
    const otherSt = getNationState(s, target, false)
    if (otherSt) {
      otherSt.diplomacy.relations[nation] ??= {}
      otherSt.diplomacy.relations[nation].relationDelta = clamp((otherSt.diplomacy.relations[nation].relationDelta ?? 0) - 10, -100, 100)
      otherSt.diplomacy.relations[nation].tension = (otherSt.diplomacy.relations[nation].tension ?? 0) + 10
      otherSt.diplomacy.recalculate.push({partner: nation, turn, reason: 'PARTNER_BREACH', treatyKey})
      recalculated.push(target)
    }
  } else {
    st.diplomacy.recalculate.push({partner: null, turn, reason: 'BREACH', treatyKey})
    recalculated.push(nation)
  }
  return {
    breached: true,
    treatyKey,
    goodwillBefore: before,
    goodwill: st.goodwill,
    goodwillDelta: st.goodwill - before,
    recalculated
  }
}

function rawPairRelation(s, st, nation, other) {
  if (nation === other) return null
  let key
  try {
    key = relationKey(s.map, nation, other)
  } catch {
    return null
  }
  const base = RELATIONS_INDEX.get(key)
  if (!base) return null
  const foreignDelta = s.civic?.foreign?.changes?.[key]
  const localDelta = st.diplomacy.relations[other]
  const relation = clamp(
    (foreignDelta?.relation ?? base.relation ?? 0) + (localDelta?.relationDelta ?? 0),
    -100,
    100
  )
  const war = localDelta?.war ?? foreignDelta?.war ?? base.war ?? false
  const embargoBase = localDelta?.embargo ?? foreignDelta?.embargo ?? base.embargo ?? false
  return {key, base, relation, war, embargoBase, issue: base.issue, tension: localDelta?.tension ?? 0}
}

export function observeDiplomacy(s, nation) {
  const profile = PROFILE_BY_NATION.get(nation)
  if (!profile) throw Error(`未知 AI 配置 ${nation}`)
  const st = getNationState(s, nation, false) ?? buildFallbackNationState(s.map, nation)
  const turn = s.turn
  const mapCountries = COUNTRIES_BY_MAP.get(s.map) ?? []
  const neighbors = NEIGHBORS_BY_MAP_NATION.get(s.map)?.get(nation) ?? new Set()
  const foodNeed = foodRequirement(st.population)
  const food = st.stock.food ?? 0
  const supply = st.stock.supply ?? 0
  const famine = food < foodNeed || supply < profile.supplyReserve
  const deficit = st.deficitMonths >= 2 || st.treasury < 1500

  const activeAgreements = st.diplomacy.agreements.filter(t => isTreatyEffective(t, turn))
  const peerAgreements = []
  for (const other of mapCountries) {
    if (other === nation) continue
    const peerSt = getNationState(s, other, false)
    if (peerSt?.diplomacy?.agreements?.length) {
      for (const t of peerSt.diplomacy.agreements) {
        if (Array.isArray(t.parties) && t.parties.includes(nation) && isTreatyEffective(t, turn)) {
          peerAgreements.push(t)
        }
      }
    }
  }
  const foreignAgreements = (s.civic?.foreign?.agreements ?? []).filter(t =>
    Array.isArray(t.parties) && t.parties.includes(nation) && isTreatyEffective(t, turn)
  )
  const allEffective = [...activeAgreements, ...peerAgreements, ...foreignAgreements]

  const hostileSet = new Set()
  const relations = {}
  for (const other of mapCountries) {
    if (other === nation) continue
    const raw = rawPairRelation(s, st, nation, other)
    if (!raw) continue
    const pairEffective = allEffective.filter(t =>
      t.to === other || (Array.isArray(t.parties) && t.parties.includes(other) && t.parties.includes(nation))
    )
    const has = id => pairEffective.some(t => t.id === id)
    const embargo = raw.embargoBase || has('BAN')
    const nonattack = has('PACT') || has('PEACE') || has('ALLY') || has('SETTLEMENT')
    const play = st.diplomacy.plays[other] ?? null
    const pendingActions = st.diplomacy.actions.filter(a =>
      a.to === other && (a.status === 'proposal' || a.status === 'negotiating')
    )
    const validAuths = st.diplomacy.authorizations.filter(a => a.to === other && isAuthorizationValid(a, turn))
    const foreignAuths = (s.civic?.foreign?.authorizations ?? []).filter(a => a.to === other && isAuthorizationValid(a, turn))
    const allAuths = [...validAuths, ...foreignAuths]
    if (raw.war || raw.relation <= -25) hostileSet.add(other)
    relations[other] = {
      to: other,
      key: raw.key,
      relation: raw.relation,
      war: raw.war,
      embargo,
      nonattack,
      issue: raw.issue,
      neighbor: neighbors.has(other),
      effective: pairEffective,
      pendingActions,
      play,
      authorizations: allAuths,
      tension: (play?.status === 'open' ? play.tension : 0) + raw.tension
    }
  }

  for (const [other, info] of Object.entries(relations)) {
    let sharedThreat = 0
    for (const enemy of hostileSet) {
      if (enemy === other) continue
      const er = rawPairRelation(s, st, enemy, other)
      if (er && (er.war || er.relation <= -20)) sharedThreat += 25
    }
    info.sharedThreat = Math.min(100, sharedThreat)
  }

  const fulfillCapacity = clamp(
    Math.round(Math.min(40, st.treasury / 100) + Math.min(30, st.pp) + Math.min(30, (st.stock.supply ?? 0) * 3)),
    0,
    100
  )

  return Object.freeze({
    turn,
    map: s.map,
    nation,
    pp: st.pp,
    treasury: st.treasury,
    stock: {...st.stock},
    goodwill: st.goodwill ?? 0,
    stability: st.stability,
    hasClinic: (st.buildings.CLINIC ?? 0) > 0,
    famine,
    deficit,
    fulfillCapacity,
    relations,
    actions: st.diplomacy.actions.map(a => ({...a})),
    agreements: st.diplomacy.agreements.map(t => ({...t, lifecycle: treatyLifecycleStatus(t, turn)})),
    authorizations: st.diplomacy.authorizations.map(a => ({...a, valid: isAuthorizationValid(a, turn)})),
    recalculate: [...st.diplomacy.recalculate]
  })
}

function normalizeDiplomacyCandidate(cand) {
  if (!cand || typeof cand !== 'object') return null
  const action = cand.action ?? 'propose'
  const actionToId = {
    guarantee: 'GUAR',
    truce: 'TRUCE',
    peace: 'PEACE',
    war: 'WAR'
  }
  const id = cand.id ?? actionToId[action] ?? null
  return {...cand, action, id}
}

function hasClaimAgainst(relInfo) {
  if (!relInfo || relInfo.war) return false
  if (relInfo.relation < 0 || /争议|边境|旧约|矿权/.test(relInfo.issue ?? '')) return true
  if (relInfo.embargo) return true
  return false
}

export function quoteDiplomacy(s, nation, rawCandidate) {
  const candidate = normalizeDiplomacyCandidate(rawCandidate)
  if (!candidate || typeof candidate.action !== 'string') {
    return rejectResult('INVALID_CANDIDATE', '无效外交候选', rawCandidate)
  }
  const st = getNationState(s, nation, false) ?? buildFallbackNationState(s.map, nation)
  const turn = s.turn
  const {action, id, to} = candidate

  if (candidate.map != null && candidate.map !== s.map) {
    return rejectResult('WRONG_MAP', '剧本不匹配', candidate)
  }
  if (candidate.phase != null && candidate.phase !== 'diplomacy') {
    return rejectResult('WRONG_PHASE', '阶段不匹配', candidate)
  }
  if (candidate.permit && !isAuthorizationValid(candidate.permit, turn)) {
    return rejectResult('EXPIRED_AUTHORIZATION', '外交许可已过期或失效', candidate)
  }
  if (candidate.authorization && !isAuthorizationValid(candidate.authorization, turn)) {
    return rejectResult('EXPIRED_AUTHORIZATION', '外交授权已过期或失效', candidate)
  }

  // Handle sign action (proposal -> signed -> effective)
  if (action === 'sign') {
    const prop = st.diplomacy.actions.find(a =>
      (candidate.key ? a.key === candidate.key : (a.to === to && (!id || a.id === id))) &&
      ['proposal', 'negotiating'].includes(a.status)
    )
    if (!prop) {
      const already = st.diplomacy.actions.find(a => candidate.key && a.key === candidate.key)
      if (already) return rejectResult('ALREADY_DECIDED', '该提案已处理', candidate)
      return rejectResult('UNSIGNED_PROPOSAL', '未找到待签署提案', candidate)
    }
    if (prop.authorizationUntil != null && turn >= prop.authorizationUntil) {
      return rejectResult('EXPIRED_AUTHORIZATION', '提案授权已过期', candidate)
    }
    if (turn < prop.ready) {
      return rejectResult('NOT_READY', `尚在谈判中，第 ${prop.ready} 回合可签`, candidate)
    }
    const rel = rawPairRelation(s, st, nation, prop.to)
    if (!rel) return rejectResult('WRONG_MAP', '非本剧本双边关系', candidate)
    const def = DIPLO_DEFS.get(prop.id)
    if (!def) return rejectResult('INVALID_CANDIDATE', '未知协议类型', candidate)
    const effectiveList = [
      ...st.diplomacy.agreements.filter(t => isTreatyEffective(t, turn)),
      ...(s.civic?.foreign?.agreements ?? []).filter(t => Array.isArray(t.parties) && t.parties.includes(nation) && isTreatyEffective(t, turn))
    ].filter(t => t.to === prop.to || (Array.isArray(t.parties) && t.parties.includes(prop.to)))
    const embargo = rel.embargoBase || effectiveList.some(t => t.id === 'BAN')
    if (rel.war && PEACE_ONLY_IDS.has(prop.id)) {
      return rejectResult('WAR_CONFLICT', '交战中不可签署和平类条约', candidate)
    }
    if (!rel.war && WAR_ONLY_IDS.has(prop.id)) {
      return rejectResult('NOT_AT_WAR', '未处于交战状态', candidate)
    }
    if (embargo && EMBARGO_BLOCKED_IDS.has(prop.id)) {
      return rejectResult('EMBARGO_CONFLICT', '制裁或禁运冲突', candidate)
    }
    if (effectiveList.some(t => t.id === prop.id)) {
      return rejectResult('DUPLICATE_TREATY', '同类条约已有效', candidate)
    }
    return {
      accepted: true,
      code: 'OK',
      reason: '',
      candidate: {...candidate, id: prop.id, to: prop.to, key: prop.key},
      cost: {pp: 0, cash: 0, stock: {}},
      acceptance: computeAcceptance({relation: rel.relation, goodwill: st.goodwill ?? 0, sharedThreat: 0, fulfillCapacity: 50, sacrificeCost: 5, tension: rel.tension})
    }
  }

  // Validate target nation for all other actions
  if (!to || to === nation) {
    return rejectResult('WRONG_MAP', '目标国家无效或为本国', candidate)
  }
  const rel = rawPairRelation(s, st, nation, to)
  if (!rel) {
    return rejectResult('WRONG_MAP', '非本剧本双边关系', candidate)
  }

  const peerSt = getNationState(s, to, false)
  const effectivePair = [
    ...st.diplomacy.agreements.filter(t => isTreatyEffective(t, turn)),
    ...(peerSt?.diplomacy?.agreements ?? []).filter(t => Array.isArray(t.parties) && t.parties.includes(nation) && isTreatyEffective(t, turn)),
    ...(s.civic?.foreign?.agreements ?? []).filter(t => Array.isArray(t.parties) && t.parties.includes(nation) && isTreatyEffective(t, turn))
  ].filter(t => t.to === to || (Array.isArray(t.parties) && t.parties.includes(to)))
  const hasEffective = tid => effectivePair.some(t => t.id === tid)
  const embargo = rel.embargoBase || hasEffective('BAN')
  const nonattack = hasEffective('PACT') || hasEffective('PEACE') || hasEffective('ALLY') || hasEffective('SETTLEMENT')
  const openPlay = st.diplomacy.plays[to]?.status === 'open' ? st.diplomacy.plays[to] : null

  if (action === 'withdraw') {
    const pendingProp = st.diplomacy.actions.find(a =>
      (candidate.key ? a.key === candidate.key : a.to === to) && ['proposal', 'negotiating'].includes(a.status)
    )
    if (!openPlay && !pendingProp) {
      return rejectResult('ALREADY_DECIDED', '无可撤回的博弈或提案', candidate)
    }
    return {
      accepted: true,
      code: 'OK',
      reason: '',
      candidate,
      cost: {pp: 0, cash: 0, stock: {}},
      acceptance: null
    }
  }

  if (action === 'escalate') {
    if (!openPlay) return rejectResult('ALREADY_DECIDED', '没有进行中的博弈', candidate)
    const phase = playPhase(openPlay.start, turn)
    const demand = candidate.demand ?? DEMANDS.find(d => !openPlay.extra.includes(d) && d !== openPlay.main)
    if (phase > 3 || openPlay.extra.length >= 2 || openPlay.escalated.includes(phase) ||
        !demand || !DEMANDS.includes(demand) || openPlay.extra.includes(demand) || demand === openPlay.main) {
      return rejectResult('INVALID_ESCALATION', '当前阶段无法继续加码', candidate)
    }
    return {
      accepted: true,
      code: 'OK',
      reason: '',
      candidate: {...candidate, demand},
      cost: {pp: 0, cash: 0, stock: {}},
      acceptance: null
    }
  }

  if (action === 'mediate') {
    if (!openPlay) return rejectResult('ALREADY_DECIDED', '没有进行中的博弈', candidate)
    const phase = playPhase(openPlay.start, turn)
    if (phase < 2 || rel.relation + 10 * openPlay.supporters.length < -40) {
      return rejectResult('MEDIATION_BLOCKED', '调停阶段或关系条件不足', candidate)
    }
    return {
      accepted: true,
      code: 'OK',
      reason: '',
      candidate,
      cost: {pp: 0, cash: 0, stock: {}},
      acceptance: computeAcceptance({
        relation: rel.relation,
        goodwill: st.goodwill ?? 0,
        sharedThreat: 0,
        fulfillCapacity: 50,
        sacrificeCost: 10,
        tension: openPlay.tension
      })
    }
  }

  // Remaining actions map to diplomacy.json definitions
  if (!['propose', 'guarantee', 'truce', 'peace', 'war'].includes(action)) {
    return rejectResult('INVALID_CANDIDATE', '不支持的外交动作', candidate)
  }
  const def = DIPLO_DEFS.get(id)
  if (!def) {
    return rejectResult('INVALID_CANDIDATE', '未知外交条约类型', candidate)
  }

  // Check authorization expiry for WAR or explicit authorizationId
  if (id === 'WAR') {
    if (rel.war) return rejectResult('WAR_CONFLICT', '双方已处于交战状态', candidate)
    if (nonattack || hasEffective('TRUCE')) {
      return rejectResult('MUTUALLY_EXCLUSIVE', '存在有效互不侵犯、同盟、和约或停火协议', candidate)
    }
    const matchingAuths = [
      ...st.diplomacy.authorizations.filter(a => a.to === to),
      ...(s.civic?.foreign?.authorizations ?? []).filter(a => a.to === to)
    ]
    const playFailed = st.diplomacy.plays[to]?.status === 'failed' && st.diplomacy.plays[to]?.warUnlocked && !st.diplomacy.plays[to]?.used
    const validAuth = candidate.authorization
      ? (isAuthorizationValid(candidate.authorization, turn) ? candidate.authorization : null)
      : matchingAuths.find(a =>
          (!candidate.authorizationId || a.id === candidate.authorizationId) && isAuthorizationValid(a, turn)
        )
    if (!validAuth && !playFailed) {
      const hadExpired = matchingAuths.some(a =>
        (!candidate.authorizationId || a.id === candidate.authorizationId) && !a.used && a.until != null && turn >= a.until
      )
      if (hadExpired) {
        return rejectResult('EXPIRED_AUTHORIZATION', '宣战授权已过期', candidate)
      }
      return rejectResult('NO_WAR_PERMISSION', '缺少有效宣战授权', candidate)
    }
  }

  // War / peace / embargo / mutual exclusivity checks
  if (rel.war && PEACE_ONLY_IDS.has(id)) {
    return rejectResult('WAR_CONFLICT', `交战中禁止提议 ${id}`, candidate)
  }
  if (!rel.war && WAR_ONLY_IDS.has(id)) {
    return rejectResult('NOT_AT_WAR', `${id} 仅适用于交战方`, candidate)
  }
  if (embargo && EMBARGO_BLOCKED_IDS.has(id)) {
    return rejectResult('EMBARGO_CONFLICT', `制裁/禁运中禁止 ${id}`, candidate)
  }
  if (id === 'BAN') {
    if (embargo) return rejectResult('DUPLICATE_TREATY', '已存在有效制裁', candidate)
    if (rel.relation > 0) return rejectResult('MUTUALLY_EXCLUSIVE', '仅限关系为负的竞争方', candidate)
    if (hasEffective('TRADE') || hasEffective('ALLY') || hasEffective('PACT') || hasEffective('AID') || hasEffective('GUAR')) {
      return rejectResult('MUTUALLY_EXCLUSIVE', '与现存合作或担保条约互斥', candidate)
    }
  }
  if (hasEffective(id)) {
    return rejectResult('DUPLICATE_TREATY', `条约 ${id} 已处于有效期内`, candidate)
  }
  if (id === 'BARGAIN') {
    if (openPlay || hasEffective('SETTLEMENT')) {
      return rejectResult('MUTUALLY_EXCLUSIVE', '已存在进行中博弈或争端暂缓协议', candidate)
    }
    if (!hasClaimAgainst({relation: rel.relation, war: rel.war, embargo, issue: rel.issue})) {
      return rejectResult('NO_CLAIM', '缺少可核对的争端主张', candidate)
    }
  }
  if (id === 'MED' && (st.buildings.CLINIC ?? 0) <= 0) {
    return rejectResult('NO_CLINIC', '缺少诊所', candidate)
  }

  // Check active negotiating proposals & military-political mutual exclusion
  const pendingSame = st.diplomacy.actions.some(a =>
    a.to === to && a.id === id && ['proposal', 'negotiating'].includes(a.status)
  )
  if (pendingSame) {
    return rejectResult('NEGOTIATING', `${id} 正在谈判中`, candidate)
  }
  if (MILITARY_POLITICAL_IDS.has(id) && st.diplomacy.actions.some(a =>
    a.to === to && MILITARY_POLITICAL_IDS.has(a.id) && ['proposal', 'negotiating'].includes(a.status)
  )) {
    return rejectResult('MUTUALLY_EXCLUSIVE', '已有未决军政谈判', candidate)
  }

  // Collateral / double-pledge check for GUAR
  if (id === 'GUAR' && candidate.collateralId) {
    const alreadyPledged = st.diplomacy.agreements.some(t =>
      t.id === 'GUAR' && t.collateralId === candidate.collateralId && ['proposal', 'signed', 'effective'].includes(treatyLifecycleStatus(t, turn))
    ) || st.diplomacy.actions.some(a =>
      a.id === 'GUAR' && a.collateralId === candidate.collateralId && ['proposal', 'negotiating'].includes(a.status)
    )
    if (alreadyPledged) {
      return rejectResult('COLLATERAL_CONFLICT', '同一担保抵押物不得重复抵押', candidate)
    }
  }

  // Cooldown check
  const cooldownUntil = st.diplomacy.cooldowns[`${to}:${id}`] ?? 0
  if (turn < cooldownUntil) {
    return rejectResult('COOLDOWN', `冷却至第 ${cooldownUntil} 回合`, candidate)
  }

  // Minimum relation check
  if (rel.relation < def.relationMin) {
    return rejectResult('RELATION_TOO_LOW', `关系需至少 ${def.relationMin}`, candidate)
  }

  // Affordability checks (PP, cash, stock) BEFORE scoring
  const ppCost = def.pp
  const extraCash = (id === 'GUAR' ? 500 : 0) + (id === 'PEACE' ? (candidate.amount ?? 0) : 0)
  if (!Number.isSafeInteger(extraCash) || extraCash < 0) {
    return rejectResult('INVALID_CANDIDATE', '资金参数无效', candidate)
  }
  const cashCost = def.cash * 100 + extraCash
  const stockCost = id === 'AID' ? {supply: 1} : {...(candidate.stockCost ?? {})}

  if (st.pp < ppCost) {
    return rejectResult('INSUFFICIENT_PP', '政治点不足', candidate)
  }
  if (st.treasury < cashCost) {
    return rejectResult('INSUFFICIENT_CASH', '经费不足', candidate)
  }
  for (const [k, qty] of Object.entries(stockCost)) {
    if ((st.stock[k] ?? 0) < qty) {
      return rejectResult('INSUFFICIENT_STOCK', `${GOODS_BY_ID[k]?.name ?? k}库存不足`, candidate)
    }
  }

  const sacrificeCost = Math.round(ppCost * 0.4 + cashCost / 200)
  const acceptance = computeAcceptance({
    relation: rel.relation,
    goodwill: st.goodwill ?? 0,
    sharedThreat: 0,
    fulfillCapacity: clamp(Math.round(st.treasury / 100 + st.pp), 0, 100),
    sacrificeCost,
    tension: (openPlay?.tension ?? 0) + rel.tension
  })

  return {
    accepted: true,
    code: 'OK',
    reason: '',
    candidate,
    cost: {pp: ppCost, cash: cashCost, stock: stockCost},
    acceptance
  }
}

export function diplomacyCandidates(obs, profile) {
  const list = []
  const seen = new Set()
  const add = cand => {
    const norm = normalizeDiplomacyCandidate(cand)
    const cid = norm.key ? `${norm.action}:${norm.key}` : `${norm.action}:${norm.id ?? ''}:${norm.to ?? ''}`
    if (seen.has(cid)) return
    seen.add(cid)
    list.push({...norm, cid})
  }

  // 1. Ready proposals to sign
  for (const a of obs.actions) {
    if (['proposal', 'negotiating'].includes(a.status) && obs.turn >= a.ready) {
      add({action: 'sign', key: a.key, id: a.id, to: a.to, label: `签署 ${a.id} (${a.to})`})
    }
  }

  // 2. Open plays & wars sorted deterministically by nation ID
  const others = Object.keys(obs.relations).sort()
  for (const to of others) {
    const rel = obs.relations[to]
    if (rel.play?.status === 'open') {
      const phase = playPhase(rel.play.start, obs.turn)
      if (phase >= 2 && rel.relation + 10 * rel.play.supporters.length >= -40) {
        add({action: 'mediate', to, label: `调停博弈 (${to})`})
      }
      if (phase <= 3 && rel.play.extra.length < 2 && !rel.play.escalated.includes(phase)) {
        const demand = DEMANDS.find(d => !rel.play.extra.includes(d) && d !== rel.play.main)
        if (demand) add({action: 'escalate', to, demand, label: `加码 ${demand} (${to})`})
      }
      if (obs.famine || profile.riskCeiling < 0.5) {
        add({action: 'withdraw', to, label: `撤回博弈 (${to})`})
      }
    }

    if (rel.war) {
      if (obs.famine || obs.deficit || profile.weights.diplomacy >= 30) {
        add({action: 'peace', id: 'PEACE', to, amount: 0, label: `议和 (${to})`})
      }
      add({action: 'truce', id: 'TRUCE', to, label: `局部停火 (${to})`})
      if (obs.hasClinic) {
        add({action: 'propose', id: 'MED', to, label: `医疗通行 (${to})`})
      }
    } else {
      if (rel.authorizations.length > 0 || (rel.play?.status === 'failed' && rel.play?.warUnlocked && !rel.play?.used)) {
        add({action: 'war', id: 'WAR', to, label: `宣战 (${to})`})
      }
      if (!rel.embargo) {
        if (rel.relation >= 0 && !rel.effective.some(t => t.id === 'TRADE')) {
          add({action: 'propose', id: 'TRADE', to, label: `贸易协定 (${to})`})
        }
        if (rel.relation >= 0 && rel.relation < 30 && !rel.effective.some(t => t.id === 'REL')) {
          add({action: 'propose', id: 'REL', to, label: `改善关系 (${to})`})
        }
        if (rel.relation >= 15 && !rel.effective.some(t => t.id === 'PACT') && (rel.neighbor || profile.weights.diplomacy >= 35)) {
          add({action: 'propose', id: 'PACT', to, label: `互不侵犯 (${to})`})
        }
        if (rel.relation >= 45 && !rel.effective.some(t => t.id === 'ALLY')) {
          add({action: 'propose', id: 'ALLY', to, label: `防御同盟 (${to})`})
        }
        if (rel.relation >= 15 && !rel.effective.some(t => t.id === 'GUAR') && obs.treasury >= 2000) {
          add({action: 'guarantee', id: 'GUAR', to, label: `自行担保 (${to})`})
        }
        if (rel.relation >= 10 && rel.neighbor && !rel.effective.some(t => t.id === 'PASS')) {
          add({action: 'propose', id: 'PASS', to, label: `借道许可 (${to})`})
        }
      }
      if (rel.relation < 0 && hasClaimAgainst(rel) && !rel.play && profile.weights.military >= 35) {
        add({action: 'propose', id: 'BARGAIN', to, label: `发起博弈 (${to})`})
      }
      if (rel.relation <= -20 && !rel.embargo && !rel.effective.some(t => t.id === 'TRADE' || t.id === 'ALLY' || t.id === 'PACT')) {
        add({action: 'propose', id: 'BAN', to, label: `实施制裁 (${to})`})
      }
    }
    if (list.length >= 16) break
  }

  return list.slice(0, 12)
}

export function scoreDiplomacy(obs, quoted, profile) {
  const cand = quoted.candidate
  const rel = obs.relations[cand.to] ?? {relation: 0, war: false, embargo: false, neighbor: false, sharedThreat: 0, tension: 0}
  const sacrificeCost = Math.round((quoted.cost.pp * 0.4) + (quoted.cost.cash / 200))
  const acceptance = computeAcceptance({
    relation: rel.relation,
    goodwill: obs.goodwill,
    sharedThreat: rel.sharedThreat ?? 0,
    fulfillCapacity: obs.fulfillCapacity,
    sacrificeCost,
    tension: rel.tension ?? 0
  })

  let milU = 20
  let ecoU = 20
  let dipU = 20
  let bonus = 0
  const reasons = []

  switch (cand.action) {
    case 'sign': {
      dipU = 75
      ecoU = cand.id === 'TRADE' ? 75 : 40
      milU = ['ALLY', 'PASS', 'WAR'].includes(cand.id) ? 70 : 35
      bonus += 25
      reasons.push(`签署已就绪提案 ${cand.id}`)
      break
    }
    case 'peace':
    case 'truce': {
      milU = obs.famine ? 80 : 45
      ecoU = obs.deficit ? 80 : 50
      dipU = 75
      if (obs.famine || obs.deficit) {
        bonus += 20
        reasons.push('补给或财政承压优先止战')
      }
      break
    }
    case 'war': {
      milU = 85
      ecoU = 15
      dipU = 10
      if (obs.famine) bonus -= 40
      if (profile.riskCeiling < 0.5) bonus -= 20
      reasons.push('依据有效授权宣战')
      break
    }
    case 'mediate': {
      milU = 30; ecoU = 45; dipU = 80
      bonus += 15
      reasons.push('推动博弈调停')
      break
    }
    case 'escalate': {
      milU = 65; ecoU = 30; dipU = 25
      if (profile.riskCeiling < 0.5) bonus -= 15
      reasons.push('博弈阶段加码')
      break
    }
    case 'withdraw': {
      milU = 15; ecoU = 40; dipU = 35
      if (obs.famine || obs.deficit) bonus += 15
      else bonus -= 15
      reasons.push('收敛撤回博弈')
      break
    }
    case 'guarantee': {
      milU = 35; ecoU = 35; dipU = 75
      if (acceptance.verdict === 'accept') bonus += 15
      else if (acceptance.verdict === 'reject') bonus -= 25
      reasons.push('提供外交担保')
      break
    }
    default: {
      const id = cand.id
      if (id === 'TRADE') {
        milU = 20; ecoU = 80; dipU = 65
        if (rel.neighbor || obs.deficit) bonus += 15
        reasons.push('降税促贸')
      } else if (id === 'REL') {
        milU = 25; ecoU = 45; dipU = 75
        if (rel.neighbor) bonus += 10
        reasons.push('改善双边关系')
      } else if (id === 'PACT' || id === 'ALLY') {
        milU = 65; ecoU = 35; dipU = 80
        if ((rel.sharedThreat ?? 0) > 0) bonus += 15
        reasons.push('稳定安全承诺')
      } else if (id === 'PASS') {
        milU = 70; ecoU = 45; dipU = 55
        if (rel.neighbor) bonus += 10
        reasons.push('拓展通行许可')
      } else if (id === 'MED') {
        milU = 35; ecoU = 30; dipU = 75
        reasons.push('开通医疗通行')
      } else if (id === 'AID') {
        milU = 45; ecoU = 20; dipU = 75
        if (obs.famine) bonus -= 40
        reasons.push('对友邦提供援助')
      } else if (id === 'BAN') {
        milU = 55; ecoU = 20; dipU = 25
        reasons.push('对敌对竞争方施压')
      } else if (id === 'BARGAIN') {
        milU = 60; ecoU = 35; dipU = 40
        reasons.push('围绕争议发起博弈')
      }
    }
  }

  // Acceptance factor for cooperative / negotiated treaties
  if (!['war', 'withdraw', 'escalate'].includes(cand.action) && cand.id !== 'BAN') {
    if (acceptance.verdict === 'accept') bonus += 12
    else if (acceptance.verdict === 'counter') bonus += 2
    else bonus -= 20
  }

  if (obs.deficit && quoted.cost.cash >= 400) {
    bonus -= 20
    reasons.push('财政偏紧抑制高支出外交')
  }

  const w = profile.weights
  const weighted = (w.military * milU + w.economy * ecoU + w.diplomacy * dipU) / 100
  const gain = Number((weighted + bonus).toFixed(4))
  const weight = Number(Math.exp(clamp(gain / 40, -2, 2)).toFixed(6))

  return {
    ...cand,
    id: cand.cid ?? `${cand.action}:${cand.id ?? ''}:${cand.to ?? ''}`,
    gain,
    milU,
    ecoU,
    dipU,
    acceptance,
    weight,
    reasons
  }
}

export function submitDiplomacy(s, nation, rawCandidate, idempotencyKey) {
  const candidate = normalizeDiplomacyCandidate(rawCandidate)
  const st = getNationState(s, nation, true)
  const key = idempotencyKey ?? `${s.turn}:${nation}:diplo:${candidate?.action ?? 'none'}:${candidate?.id ?? ''}:${candidate?.to ?? ''}:${candidate?.key ?? ''}`
  const fingerprint = JSON.stringify({
    nation,
    turn: s.turn,
    action: candidate?.action ?? null,
    id: candidate?.id ?? null,
    to: candidate?.to ?? null,
    key: candidate?.key ?? null,
    demand: candidate?.demand ?? null,
    amount: candidate?.amount ?? 0
  })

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

  const q = quoteDiplomacy(s, nation, candidate)
  if (!q.accepted) {
    return {accepted: false, replayed: false, code: q.code, reason: q.reason, candidate, cost: {pp: 0, cash: 0, stock: {}}}
  }

  const {pp: ppCost, cash: cashCost, stock: stockCost} = q.cost
  if (st.pp - ppCost < 0) return {accepted: false, replayed: false, code: 'INSUFFICIENT_PP', reason: '政治点不足 (INSUFFICIENT_PP)', cost: {pp: 0, cash: 0, stock: {}}}
  if (st.treasury - cashCost < 0) return {accepted: false, replayed: false, code: 'INSUFFICIENT_CASH', reason: '经费不足 (INSUFFICIENT_CASH)', cost: {pp: 0, cash: 0, stock: {}}}
  for (const [k, n] of Object.entries(stockCost)) {
    if ((st.stock[k] ?? 0) - n < 0) return {accepted: false, replayed: false, code: 'INSUFFICIENT_STOCK', reason: `${k}库存不足 (INSUFFICIENT_STOCK)`, cost: {pp: 0, cash: 0, stock: {}}}
  }

  st.pp -= ppCost
  st.treasury -= cashCost
  for (const [k, n] of Object.entries(stockCost)) {
    st.stock[k] = (st.stock[k] ?? 0) - n
  }

  const resolved = q.candidate
  const dState = st.diplomacy
  const turn = s.turn
  let detail = ''
  let lifecycle = 'proposal'
  let orderKey = resolved.key ?? null

  if (resolved.action === 'sign') {
    const prop = dState.actions.find(a => a.key === resolved.key)
    const def = DIPLO_DEFS.get(prop.id)
    const fromTurn = resolved.effectiveFrom ?? turn
    prop.status = fromTurn <= turn ? 'effective' : 'signed'
    prop.signedTurn = turn
    prop.from = fromTurn
    prop.until = fromTurn + (prop.duration ?? def.expires)
    const relKey = relationKey(s.map, nation, prop.to)
    dState.agreements.push({
      id: prop.id,
      key: relKey,
      source: prop.key,
      to: prop.to,
      parties: [nation, prop.to],
      status: prop.status,
      signedTurn: turn,
      from: fromTurn,
      until: prop.until,
      collateralId: prop.collateralId ?? null,
      deposit: prop.deposit ?? 0,
      ended: null,
      breached: false
    })
    dState.relations[prop.to] ??= {}
    dState.relations[prop.to].relationDelta = clamp((dState.relations[prop.to].relationDelta ?? 0) + (def.onAccept?.relation ?? 0), -100, 100)
    if (prop.id === 'PEACE') {
      dState.relations[prop.to].war = false
      if (dState.plays[prop.to]) dState.plays[prop.to].warUnlocked = false
      const peerSt = getNationState(s, prop.to, false)
      if (peerSt) {
        peerSt.diplomacy.relations[nation] ??= {}
        peerSt.diplomacy.relations[nation].war = false
        if (peerSt.diplomacy.plays[nation]) peerSt.diplomacy.plays[nation].warUnlocked = false
      }
    }
    lifecycle = prop.status
    detail = `签署 ${prop.id} (${prop.to}) · ${fromTurn}..${prop.until}`
  } else if (resolved.action === 'withdraw') {
    const openPlay = dState.plays[resolved.to]
    if (openPlay?.status === 'open') {
      openPlay.status = 'withdrawn'
      openPlay.end = turn
      st.goodwill = clamp((st.goodwill ?? 0) - 4, -100, 100)
      const act = dState.actions.find(a => a.key === openPlay.id)
      if (act) act.status = 'withdrawn'
      orderKey = openPlay.id
      lifecycle = 'withdrawn'
      detail = `撤回对 ${resolved.to} 博弈 · 信誉 -4`
    } else {
      const prop = dState.actions.find(a => (resolved.key ? a.key === resolved.key : a.to === resolved.to) && ['proposal', 'negotiating'].includes(a.status))
      prop.status = 'withdrawn'
      orderKey = prop.key
      lifecycle = 'withdrawn'
      detail = `撤回对 ${prop.to} 提案 ${prop.key}`
    }
  } else if (resolved.action === 'escalate') {
    const openPlay = dState.plays[resolved.to]
    const phase = playPhase(openPlay.start, turn)
    openPlay.extra.push(resolved.demand)
    openPlay.escalated.push(phase)
    openPlay.tension += 8
    orderKey = openPlay.id
    lifecycle = 'escalated'
    detail = `对 ${resolved.to} 加码 ${resolved.demand} · 紧张 +8`
  } else if (resolved.action === 'mediate') {
    const openPlay = dState.plays[resolved.to]
    openPlay.status = 'mediated'
    openPlay.end = turn
    const act = dState.actions.find(a => a.key === openPlay.id)
    if (act) act.status = 'mediated'
    dState.relations[resolved.to] ??= {}
    dState.relations[resolved.to].relationDelta = clamp((dState.relations[resolved.to].relationDelta ?? 0) + 4, -100, 100)
    dState.agreements.push({
      id: 'SETTLEMENT',
      key: relationKey(s.map, nation, resolved.to),
      source: openPlay.id,
      to: resolved.to,
      parties: [nation, resolved.to],
      status: 'effective',
      signedTurn: turn,
      from: turn,
      until: turn + 18,
      ended: null,
      breached: false
    })
    orderKey = openPlay.id
    lifecycle = 'effective'
    detail = `调停达成 (${resolved.to})`
  } else {
    const def = DIPLO_DEFS.get(resolved.id)
    orderKey = `${nation}-D${dState.actions.length + 1}`
    const ready = turn + def.negotiation
    dState.cooldowns[`${resolved.to}:${resolved.id}`] = turn + def.cooldown
    const actionRecord = {
      key: orderKey,
      id: resolved.id,
      action: resolved.action,
      to: resolved.to,
      submitted: turn,
      ready,
      cooldown: turn + def.cooldown,
      status: 'proposal',
      duration: resolved.duration ?? def.expires,
      deposit: resolved.id === 'GUAR' ? 500 : 0,
      collateralId: resolved.collateralId ?? null,
      amount: resolved.amount ?? 0
    }
    if (resolved.id === 'WAR') {
      const auth = dState.authorizations.find(a => a.to === resolved.to && isAuthorizationValid(a, turn))
      if (auth) {
        auth.used = turn
        actionRecord.basis = auth.id
        actionRecord.authorizationUntil = auth.until
      } else if (dState.plays[resolved.to]?.warUnlocked) {
        dState.plays[resolved.to].used = turn
        actionRecord.basis = dState.plays[resolved.to].id
      }
      if (resolved.immediate) {
        actionRecord.status = 'effective'
        actionRecord.signedTurn = turn
        dState.relations[resolved.to] ??= {}
        dState.relations[resolved.to].war = true
        dState.relations[resolved.to].relationDelta = clamp((dState.relations[resolved.to].relationDelta ?? 0) - 35, -100, 100)
        for (const t of dState.agreements) {
          if (t.to === resolved.to && isTreatyEffective(t, turn)) t.ended = turn
        }
        const peerSt = getNationState(s, resolved.to, false)
        if (peerSt) {
          peerSt.diplomacy.relations[nation] ??= {}
          peerSt.diplomacy.relations[nation].war = true
          peerSt.diplomacy.relations[nation].relationDelta = clamp((peerSt.diplomacy.relations[nation].relationDelta ?? 0) - 35, -100, 100)
          for (const t of peerSt.diplomacy.agreements) {
            if (t.to === nation && isTreatyEffective(t, turn)) t.ended = turn
          }
        }
        lifecycle = 'effective'
      }
    }
    if (resolved.id === 'BARGAIN') {
      const rel = rawPairRelation(s, st, nation, resolved.to)
      dState.plays[resolved.to] = {
        id: orderKey,
        from: nation,
        to: resolved.to,
        main: rel?.issue ?? '边境争议',
        start: turn,
        tension: 0,
        extra: [],
        escalated: [],
        supporters: [],
        status: 'open',
        warUnlocked: false
      }
      dState.relations[resolved.to] ??= {}
      dState.relations[resolved.to].relationDelta = clamp((dState.relations[resolved.to].relationDelta ?? 0) - 6, -100, 100)
    }
    dState.actions.push(actionRecord)
    if (dState.actions.length > 100) dState.actions.splice(0, dState.actions.length - 100)
    detail = `提交外交 ${resolved.id} (${resolved.to}) · 第 ${ready} 回合答复`
  }

  const receipt = {
    id: key,
    orderKey,
    turn,
    nation,
    phase: 'diplomacy',
    action: resolved.action,
    target: resolved.to,
    treatyId: resolved.id,
    lifecycle,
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

export function evaluateDiplomacy(s, nation, options = {}) {
  const profile = PROFILE_BY_NATION.get(nation)
  if (!profile) throw Error(`未知 AI 配置 ${nation}`)
  const st = getNationState(s, nation, true)
  const obs = observeDiplomacy(s, nation)
  const rawCandidates = options.candidates ?? diplomacyCandidates(obs, profile)
  const quoted = []
  const rejected = []

  for (const cand of rawCandidates.slice(0, 12)) {
    const q = quoteDiplomacy(s, nation, cand)
    if (q.accepted) {
      quoted.push(scoreDiplomacy(obs, q, profile))
    } else {
      rejected.push({
        id: cand.cid ?? cand.id ?? `${cand.action ?? 'propose'}:${cand.to ?? ''}`,
        action: cand.action ?? 'propose',
        treatyId: cand.id ?? null,
        to: cand.to ?? null,
        code: q.code,
        reason: q.reason
      })
    }
  }

  quoted.sort((a, b) => b.gain - a.gain || a.id.localeCompare(b.id))

  if (quoted.length === 0) {
    const entry = {
      turn: s.turn,
      nation,
      phase: 'diplomacy',
      seed: s.seed,
      skipped: true,
      reason: 'NO_LEGAL_OPTION',
      selected: null,
      receipt: null,
      replayed: false,
      candidates: [],
      rejected
    }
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
  const roll = sample(s.seed, s.turn, 'ai-diplomacy', nation, sampleIndex)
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
    const key = options.idempotencyKey ?? `${s.turn}:${nation}:diplo:${selectedScored.action}:${selectedScored.id}`
    submitResult = submitDiplomacy(s, nation, selectedScored, key)
  }

  // Clear processed recalculation flags for this turn
  if (!options.dryRun && st.diplomacy.recalculate.length > 0) {
    st.diplomacy.recalculate = []
  }

  const entry = {
    turn: s.turn,
    nation,
    phase: 'diplomacy',
    seed: s.seed,
    skipped: false,
    reason: selectedScored.reasons.join('；') || '外交评分最优',
    selected: {
      id: selectedScored.id,
      action: selectedScored.action,
      treatyId: selectedScored.id,
      to: selectedScored.to,
      gain: selectedScored.gain,
      weight: selectedScored.weight,
      probability: selectedScored.probability,
      acceptance: selectedScored.acceptance,
      reasons: selectedScored.reasons,
      roll
    },
    receipt: submitResult?.receipt ?? null,
    replayed: submitResult?.replayed ?? false,
    candidates: scoredList.map(c => ({
      id: c.id,
      action: c.action,
      to: c.to,
      gain: c.gain,
      weight: c.weight,
      probability: c.probability,
      acceptance: c.acceptance
    })),
    rejected
  }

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

// --- Event Choice AI ---

function eventContext(s) {
  const [year, month] = calendarAt(s.epoch, s.turn).date
  return {year, month, turn: s.turn, modernTurn: s.map === 1096 ? s.turn : undefined}
}

export function quoteEventChoice(s, nation, event, choice, options = {}) {
  if (!event || !choice) return rejectResult('INVALID_CANDIDATE', '无效事件或选项', choice)
  if (event.map !== s.map) return rejectResult('WRONG_MAP', '事件剧本不符', choice)
  if (event.nation !== nation && event.actor !== nation) {
    return rejectResult('WRONG_NATION', '非本国事件', choice)
  }
  const st = getNationState(s, nation, false) ?? buildFallbackNationState(s.map, nation)
  if (st.events.decisions[event.id] || st.events.expired.includes(event.id)) {
    return rejectResult('ALREADY_DECIDED', '事件已决或已过期', choice)
  }
  if (options.phase && event.trigger?.phase && event.trigger.phase !== options.phase) {
    return rejectResult('WRONG_PHASE', '事件阶段不符', choice)
  }
  if (!options.ignoreWindow && event.trigger) {
    const ws = windowStatus(event.trigger, eventContext(s))
    if (ws !== 'inside') return rejectResult('WRONG_PHASE', '不在事件触发窗口内', choice)
    const prev = event.trigger.historyOrDecision
    if (prev && !st.events.decisions[prev] && !st.events.flags[prev]) {
      return rejectResult('PREREQUISITE_MISSING', `缺少前置事件 ${prev}`, choice)
    }
  }

  let ppCost = 0
  let cashCost = 0
  const stockCost = {}
  const effects = choice.effects ?? []

  for (const x of effects) {
    if (x.after !== 0) continue
    if (x.op === 'delta') {
      if (x.key === 'pp' && x.value < 0) ppCost += -x.value
      else if (x.key === 'cash' && x.value < 0) {
        const pairedAid = effects.some(t => t.op === 'command' && t.key === 'aid')
        if (!pairedAid) cashCost += -x.value * 100
      } else if (GOODS_BY_ID[x.key] && x.value < 0) {
        stockCost[x.key] = (stockCost[x.key] ?? 0) + (-x.value)
      }
    } else if (x.op === 'command') {
      if (x.key === 'war') {
        const to = x.args?.[0]
        const qWar = quoteDiplomacy(s, nation, {
          action: 'war',
          id: 'WAR',
          to,
          authorization: options.warAuthorization
        })
        // Allow event-granted war authorization if event itself grants it, unless war/pact conflict or unaffordable
        if (!qWar.accepted && !['NO_WAR_PERMISSION'].includes(qWar.code)) {
          return rejectResult(qWar.code, qWar.reason.replace(/ \([^)]+\)$/, ''), choice)
        }
        const def = DIPLO_DEFS.get('WAR')
        ppCost += def.pp
        cashCost += def.cash * 100
      } else if (x.key === 'aid') {
        const def = DIPLO_DEFS.get('AID')
        ppCost += def.pp
        cashCost += def.cash * 100
        stockCost.supply = (stockCost.supply ?? 0) + 1
      } else if (x.key === 'requestPass') {
        const def = DIPLO_DEFS.get('PASS')
        ppCost += def.pp
        cashCost += def.cash * 100
      } else if (x.key === 'proposeCease') {
        const def = DIPLO_DEFS.get('TRUCE')
        ppCost += def.pp
        cashCost += def.cash * 100
      } else if (x.key === 'cargo' && Array.isArray(x.args)) {
        const [cargoKey, qty] = x.args
        const hasPairedDelta = effects.some(t => t.op === 'delta' && t.key === cargoKey && t.value === -qty)
        if (!hasPairedDelta && GOODS_BY_ID[cargoKey] && Number.isSafeInteger(qty) && qty > 0) {
          stockCost[cargoKey] = (stockCost[cargoKey] ?? 0) + qty
        }
      }
    }
  }

  if (st.pp < ppCost) return rejectResult('INSUFFICIENT_PP', '政治点不足', choice)
  if (st.treasury < cashCost) return rejectResult('INSUFFICIENT_CASH', '经费不足', choice)
  for (const [k, qty] of Object.entries(stockCost)) {
    if ((st.stock[k] ?? 0) < qty) {
      return rejectResult('INSUFFICIENT_STOCK', `${GOODS_BY_ID[k]?.name ?? k}库存不足`, choice)
    }
  }

  return {
    accepted: true,
    code: 'OK',
    reason: '',
    candidate: choice,
    cost: {pp: ppCost, cash: cashCost, stock: stockCost}
  }
}

export function scoreEventChoice(obs, event, choice, profile) {
  let milU = 25
  let ecoU = 25
  let dipU = 25
  let bonus = 0
  const reasons = []
  let causesFamine = false
  let relievesFamine = false

  for (const x of choice.effects ?? []) {
    if (x.op === 'delta') {
      const v = x.value
      switch (x.key) {
        case 'food':
        case 'supply':
          if (v > 0) {milU += 15; ecoU += 15; relievesFamine = true}
          else if (v < 0) {milU -= 10; causesFamine = true}
          break
        case 'cash':
        case 'ip':
        case 'monthlyIP':
        case 'study':
        case 'energy':
        case 'steel':
        case 'timber':
        case 'civilEfficiency':
          if (v > 0) ecoU += Math.min(35, v * 4)
          else ecoU += Math.max(-25, v * 3)
          break
        case 'goodwill':
        case 'stability':
        case 'credit':
        case 'mandate':
        case 'loyalty':
        case 'shelter':
        case 'rescue':
          if (v > 0) dipU += Math.min(35, v * 5)
          else dipU += Math.max(-25, v * 4)
          break
        case 'gear':
        case 'reserve':
        case 'defence':
          if (v > 0) milU += Math.min(35, v * 6)
          else milU += Math.max(-25, v * 4)
          break
        case 'unrest':
        case 'infectionStress':
        case 'risk':
        case 'tension':
          dipU += v < 0 ? Math.min(25, -v * 4) : Math.max(-25, -v * 3)
          break
      }
    } else if (x.op === 'command') {
      if (['war', 'militia', 'pulse', 'armGuard'].includes(x.key)) milU += 20
      if (['aid', 'openCorridor', 'civilPass', 'proposeCease', 'requestPass'].includes(x.key)) dipU += 20
      if (['restoreFarm', 'gateBoost'].includes(x.key)) ecoU += 15
    }
  }

  if (obs.famine && causesFamine && !relievesFamine) {
    bonus -= 40
    reasons.push('饥荒期扣减粮需惩罚')
  }
  if (obs.famine && relievesFamine) {
    bonus += 20
    reasons.push('饥荒期优先增补粮需')
  }
  if (obs.deficit) {
    const cashDelta = (choice.effects ?? []).filter(x => x.op === 'delta' && x.key === 'cash' && x.after === 0).reduce((s, x) => s + x.value, 0)
    if (cashDelta > 0) {
      bonus += 15
      reasons.push('赤字期增收')
    } else if (cashDelta < 0) {
      bonus -= 20
      reasons.push('赤字期避高额现金支出')
    }
  }

  const w = profile.weights
  const weighted = (w.military * milU + w.economy * ecoU + w.diplomacy * dipU) / 100
  const gain = Number((weighted + bonus).toFixed(4))
  const aiWeight = Math.max(0.01, choice.aiWeight ?? 50)
  const multiplier = Math.exp(clamp(gain / 40, -2, 2))
  const weight = Number((aiWeight * multiplier).toFixed(6))

  return {
    id: choice.id,
    choice,
    aiWeight,
    gain,
    milU,
    ecoU,
    dipU,
    multiplier: Number(multiplier.toFixed(6)),
    weight,
    reasons
  }
}

export function submitEventChoice(s, nation, event, choice, idempotencyKey, options = {}) {
  const st = getNationState(s, nation, true)
  const key = idempotencyKey ?? `${s.turn}:${nation}:event:${event?.id}:${choice?.id}`
  const fingerprint = JSON.stringify({nation, turn: s.turn, event: event?.id ?? null, choice: choice?.id ?? null})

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

  const q = quoteEventChoice(s, nation, event, choice, options)
  if (!q.accepted) {
    return {accepted: false, replayed: false, code: q.code, reason: q.reason, candidate: choice, cost: {pp: 0, cash: 0, stock: {}}}
  }

  const {pp: ppCost, cash: cashCost, stock: stockCost} = q.cost
  if (st.pp - ppCost < 0) return {accepted: false, replayed: false, code: 'INSUFFICIENT_PP', reason: '政治点不足 (INSUFFICIENT_PP)', cost: {pp: 0, cash: 0, stock: {}}}
  if (st.treasury - cashCost < 0) return {accepted: false, replayed: false, code: 'INSUFFICIENT_CASH', reason: '经费不足 (INSUFFICIENT_CASH)', cost: {pp: 0, cash: 0, stock: {}}}
  for (const [k, n] of Object.entries(stockCost)) {
    if ((st.stock[k] ?? 0) - n < 0) return {accepted: false, replayed: false, code: 'INSUFFICIENT_STOCK', reason: `${k}库存不足 (INSUFFICIENT_STOCK)`, cost: {pp: 0, cash: 0, stock: {}}}
  }

  st.pp -= ppCost
  st.treasury -= cashCost
  for (const [k, n] of Object.entries(stockCost)) {
    st.stock[k] = (st.stock[k] ?? 0) - n
  }

  // Apply immediate positive deltas safely
  for (const x of choice.effects ?? []) {
    if (x.after !== 0) continue
    if (x.op === 'delta') {
      if (x.key === 'pp' && x.value > 0) st.pp = Math.min(200, st.pp + x.value)
      else if (x.key === 'cash' && x.value > 0) st.treasury += x.value * 100
      else if (x.key === 'stability') st.stability = clamp(st.stability + x.value, 0, 100)
      else if (x.key === 'goodwill') st.goodwill = clamp((st.goodwill ?? 0) + x.value, -100, 100)
      else if (x.key === 'credit') st.credit = clamp((st.credit ?? 100) + x.value, 0, 100)
      else if (GOODS_BY_ID[x.key] && x.value > 0) st.stock[x.key] = (st.stock[x.key] ?? 0) + x.value
    } else if (x.op === 'flag') {
      st.events.flags[x.key] = x.value
    }
  }

  st.events.decisions[event.id] = {
    event: event.id,
    choice: choice.id,
    turn: s.turn,
    receiptId: key
  }

  const receipt = {
    id: key,
    turn: s.turn,
    nation,
    phase: 'event',
    event: event.id,
    choice: choice.id,
    cost: q.cost,
    detail: `${event.id} 选择 ${choice.id}`,
    status: 'committed'
  }
  st.receipts[key] = {fingerprint, receipt}
  const receiptKeys = Object.keys(st.receipts)
  if (receiptKeys.length > 500) {
    for (const oldKey of receiptKeys.slice(0, receiptKeys.length - 500)) delete st.receipts[oldKey]
  }
  return {accepted: true, replayed: false, receipt, cost: q.cost}
}

export function evaluateEvents(s, nation, options = {}) {
  const profile = PROFILE_BY_NATION.get(nation)
  if (!profile) throw Error(`未知 AI 配置 ${nation}`)
  const st = getNationState(s, nation, true)
  const obs = observeDiplomacy(s, nation)

  let event = options.event ?? null
  if (!event) {
    const pool = EVENTS_BY_MAP_NATION.get(`${s.map}:${nation}`) ?? []
    const ctx = eventContext(s)
    const eligible = []
    for (const e of pool) {
      if (st.events.decisions[e.id] || st.events.expired.includes(e.id)) continue
      const ws = windowStatus(e.trigger, ctx)
      if (ws === 'after') {
        st.events.expired.push(e.id)
        continue
      }
      if (ws !== 'inside') continue
      if (options.phase && e.trigger.phase !== options.phase) continue
      const prev = e.trigger.historyOrDecision
      if (prev && !st.events.decisions[prev] && !st.events.flags[prev]) continue
      eligible.push(e)
    }
    eligible.sort((a, b) => (b.trigger.priority ?? 0) - (a.trigger.priority ?? 0) || a.id.localeCompare(b.id))
    event = eligible[0] ?? null
  }

  if (!event) {
    return {
      turn: s.turn,
      nation,
      phase: 'event',
      seed: s.seed,
      skipped: true,
      reason: 'NO_ELIGIBLE_EVENT',
      selected: null,
      receipt: null,
      candidates: [],
      rejected: []
    }
  }

  const quoted = []
  const rejected = []
  for (const choice of event.choices ?? []) {
    const q = quoteEventChoice(s, nation, event, choice, options)
    if (q.accepted) {
      quoted.push(scoreEventChoice(obs, event, choice, profile))
    } else {
      rejected.push({
        id: choice.id,
        event: event.id,
        choice: choice.id,
        code: q.code,
        reason: q.reason
      })
    }
  }

  quoted.sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id))

  if (quoted.length === 0) {
    const entry = {
      turn: s.turn,
      nation,
      phase: 'event',
      eventId: event.id,
      seed: s.seed,
      skipped: true,
      reason: 'NO_LEGAL_OPTION',
      selected: null,
      receipt: null,
      replayed: false,
      candidates: [],
      rejected
    }
    st.log.push(entry)
    if (st.log.length > 30) st.log.splice(0, st.log.length - 30)
    const container = ensureAIContainer(s)
    container.logs.push(entry)
    if (container.logs.length > 200) container.logs.splice(0, container.logs.length - 200)
    return {...entry, accepted: false, obs}
  }

  const totalWeight = quoted.reduce((sum, c) => sum + c.weight, 0) || 1
  const scoredList = quoted.map(c => ({
    ...c,
    probability: Number((c.weight / totalWeight).toFixed(6))
  }))
  const sampleIndex = options.sampleIndex ?? 100
  const roll = sample(s.seed, s.turn, 'ai-diplomacy', nation, sampleIndex)
  let selectedScored = scoredList[0]
  if (scoredList.length > 1) {
    let acc = 0
    for (const item of scoredList) {
      acc += item.probability
      if (roll <= acc) {
        selectedScored = item
        break
      }
    }
  }

  let submitResult = null
  if (!options.dryRun) {
    const key = options.idempotencyKey ?? `${s.turn}:${nation}:event:${event.id}`
    submitResult = submitEventChoice(s, nation, event, selectedScored.choice, key, options)
  }

  const entry = {
    turn: s.turn,
    nation,
    phase: 'event',
    eventId: event.id,
    seed: s.seed,
    skipped: false,
    reason: selectedScored.reasons.join('；') || '事件加权抽选',
    selected: {
      id: selectedScored.id,
      event: event.id,
      choice: selectedScored.id,
      aiWeight: selectedScored.aiWeight,
      gain: selectedScored.gain,
      multiplier: selectedScored.multiplier,
      weight: selectedScored.weight,
      probability: selectedScored.probability,
      reasons: selectedScored.reasons,
      roll
    },
    receipt: submitResult?.receipt ?? null,
    replayed: submitResult?.replayed ?? false,
    candidates: scoredList.map(c => ({
      id: c.id,
      aiWeight: c.aiWeight,
      gain: c.gain,
      multiplier: c.multiplier,
      weight: c.weight,
      probability: c.probability
    })),
    rejected
  }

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

export function hasEligibleEventWindow(s, st, nation) {
  const pool = EVENTS_BY_MAP_NATION.get(`${s.map}:${nation}`)
  if (!pool || pool.length === 0) return false
  const ctx = eventContext(s)
  for (const e of pool) {
    if (st.events.decisions[e.id] || st.events.expired.includes(e.id)) continue
    const ws = windowStatus(e.trigger, ctx)
    if (ws === 'after') {
      st.events.expired.push(e.id)
      continue
    }
    if (ws === 'inside') {
      const prev = e.trigger.historyOrDecision
      if (!prev || st.events.decisions[prev] || st.events.flags[prev]) return true
    }
  }
  return false
}

// Advance treaty lifecycle (proposal -> signed -> effective -> expired) & bargain plays
export function advanceDiplomacyTurn(s, st) {
  ensureDiplomacyState(st)
  const nextTurn = s.turn + 1
  const d = st.diplomacy

  // Expire authorizations
  for (const auth of d.authorizations) {
    if (!auth.used && auth.until != null && nextTurn >= auth.until) {
      auth.expiredAt = nextTurn
    }
  }

  // Expire active agreements
  for (const t of d.agreements) {
    if (!t.breached && !t.ended && t.until != null && nextTurn >= t.until) {
      t.status = 'expired'
    } else if (t.status === 'signed' && t.from != null && nextTurn >= t.from && (t.until == null || nextTurn < t.until)) {
      t.status = 'effective'
    }
  }

  // Auto-settle ready proposals when nextTurn reaches ready (unless manually signed or rejected by war/embargo)
  for (const a of d.actions) {
    if (!['proposal', 'negotiating'].includes(a.status) || nextTurn < a.ready) continue
    if (a.authorizationUntil != null && nextTurn >= a.authorizationUntil) {
      a.status = 'rejected'
      continue
    }
    const rel = rawPairRelation(s, st, st.nation, a.to)
    if (!rel) {
      a.status = 'rejected'
      continue
    }
    if (a.id === 'WAR') {
      a.status = 'effective'
      a.signedTurn = nextTurn
      d.relations[a.to] ??= {}
      d.relations[a.to].war = true
      d.relations[a.to].relationDelta = clamp((d.relations[a.to].relationDelta ?? 0) - 35, -100, 100)
      for (const t of d.agreements) {
        if (t.to === a.to && isTreatyEffective(t, nextTurn)) t.ended = nextTurn
      }
      const peerSt = getNationState(s, a.to, false)
      if (peerSt) {
        peerSt.diplomacy.relations[st.nation] ??= {}
        peerSt.diplomacy.relations[st.nation].war = true
        peerSt.diplomacy.relations[st.nation].relationDelta = clamp((peerSt.diplomacy.relations[st.nation].relationDelta ?? 0) - 35, -100, 100)
        for (const t of peerSt.diplomacy.agreements) {
          if (t.to === st.nation && isTreatyEffective(t, nextTurn)) t.ended = nextTurn
        }
      }
      continue
    }
    if (rel.war && PEACE_ONLY_IDS.has(a.id)) {
      a.status = 'rejected'
      continue
    }
    const def = DIPLO_DEFS.get(a.id)
    if (!def || rel.relation < def.relationMin) {
      a.status = 'rejected'
      continue
    }
    a.status = 'effective'
    a.signedTurn = nextTurn
    a.from = nextTurn
    a.until = nextTurn + (a.duration ?? def.expires)
    d.agreements.push({
      id: a.id,
      key: relationKey(s.map, st.nation, a.to),
      source: a.key,
      to: a.to,
      parties: [st.nation, a.to],
      status: 'effective',
      signedTurn: nextTurn,
      from: a.from,
      until: a.until,
      collateralId: a.collateralId ?? null,
      deposit: a.deposit ?? 0,
      ended: null,
      breached: false
    })
    d.relations[a.to] ??= {}
    d.relations[a.to].relationDelta = clamp((d.relations[a.to].relationDelta ?? 0) + (def.onAccept?.relation ?? 0), -100, 100)
    if (a.id === 'PEACE') {
      d.relations[a.to].war = false
      if (d.plays[a.to]) d.plays[a.to].warUnlocked = false
      const peerSt = getNationState(s, a.to, false)
      if (peerSt) {
        peerSt.diplomacy.relations[st.nation] ??= {}
        peerSt.diplomacy.relations[st.nation].war = false
        if (peerSt.diplomacy.plays[st.nation]) peerSt.diplomacy.plays[st.nation].warUnlocked = false
      }
    }
  }

  // Resolve 18-turn bargain plays
  for (const p of Object.values(d.plays)) {
    if (p.status !== 'open' || nextTurn < p.start + 18) continue
    const rel = rawPairRelation(s, st, st.nation, p.to)
    const accepted = (rel?.relation ?? 0) + 12 * p.supporters.length - p.tension >= 0
    p.status = accepted ? 'accepted' : 'failed'
    p.end = nextTurn
    p.warUnlocked = p.status === 'failed'
    const act = d.actions.find(a => a.key === p.id)
    if (act) act.status = p.status
    if (accepted) {
      d.relations[p.to] ??= {}
      d.relations[p.to].relationDelta = clamp((d.relations[p.to].relationDelta ?? 0) + 8, -100, 100)
      d.agreements.push({
        id: 'SETTLEMENT',
        key: relationKey(s.map, st.nation, p.to),
        source: p.id,
        to: p.to,
        parties: [st.nation, p.to],
        status: 'effective',
        signedTurn: nextTurn,
        from: nextTurn,
        until: nextTurn + 18,
        ended: null,
        breached: false
      })
    }
  }
}
