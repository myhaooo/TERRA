import test from 'node:test'
import assert from 'node:assert/strict'
import {openCampaign, ordersFrom} from './warehouse.mjs'
import eventsCatalog from './content/v7/events.json' with {type: 'json'}
import {
  ai,
  breachTreaty,
  computeAcceptance,
  evaluateDiplomacy,
  evaluateEvents,
  isAuthorizationValid,
  isTreatyEffective,
  observeDiplomacy,
  quoteDiplomacy,
  quoteEventChoice,
  scoreEventChoice,
  submitDiplomacy,
  treatyLifecycleStatus
} from './ai.mjs'

const scenario = (actor = 'GAU', map = 1029, seed = 42) => ({
  map,
  actor,
  seed,
  epoch: [map, map === 1029 ? 8 : 11, 1]
})

function assertNoOverdraft(st) {
  assert.ok(Number.isSafeInteger(st.pp) && st.pp >= 0 && st.pp <= 200, `${st.nation} pp out of bounds: ${st.pp}`)
  assert.ok(Number.isSafeInteger(st.treasury) && st.treasury >= 0, `${st.nation} treasury overdraft: ${st.treasury}`)
  for (const [k, v] of Object.entries(st.stock)) {
    assert.ok(Number.isSafeInteger(v) && v >= 0, `${st.nation} stock ${k} overdraft: ${v}`)
  }
}

test('T120 same-seed replay determinism, save/reload parity, and < 2ms per-turn budget', () => {
  const create = ordersFrom(openCampaign, true)
  const w1 = create(scenario('URS', 1096, 777), 't120-det')
  const w2 = create(scenario('URS', 1096, 777), 't120-det')

  for (let t = 2; t <= 25; t++) {
    w1.advance(t)
    w2.advance(t)
  }

  // Measure ai.turn(s) directly over 36 turns (1096: all 17 AI nations)
  const perfState = openCampaign(scenario('URS', 1096, 777), 't120-perf')
  const t0 = performance.now()
  for (let t = 1; t <= 36; t++) {
    perfState.turn = t
    ai.turn(perfState)
  }
  const aiAvgMs = (performance.now() - t0) / 36
  assert.ok(aiAvgMs < 2, `ai.turn(s) exceeded 2ms budget: ${aiAvgMs.toFixed(3)}ms`)

  const snap1 = w1.snapshot()
  const snap2 = w2.snapshot()
  assert.deepEqual(snap1.civic.ai, snap2.civic.ai, 'same seed must yield identical s.civic.ai diplomacy & event state/logs')

  const diploLogs = snap1.civic.ai.logs.filter(l => l.phase === 'diplomacy')
  assert.ok(diploLogs.length > 0, 'expected quarterly diplomacy logs across 25 turns')
  for (const log of diploLogs) {
    assert.equal(log.seed, 777)
    assert.ok(Array.isArray(log.candidates))
    assert.ok(Array.isArray(log.rejected))
  }
  for (const nation of snap1.civic.ai.order) {
    assertNoOverdraft(snap1.civic.ai.nations[nation])
  }

  // Save checkpoint & reload via ordersFrom(openCampaign, true) -> identical s.civic.ai & isolated player accounts
  const journal = JSON.parse(w1.checkpoint())
  const reloaded = create(journal.scenario, journal.gameId, journal)
  const snapReloaded = reloaded.snapshot()
  assert.deepEqual(snapReloaded.civic.ai, snap1.civic.ai, 'save/reload must reproduce identical s.civic.ai')
  assert.deepEqual(reloaded.accounts(), w1.accounts(), 'player accounts must remain isolated')
})

test('T120 expired diplomatic authorization (until <= turn) is rejected cleanly with zero resource mutation', () => {
  const s = openCampaign(scenario('GAU', 1029, 101), 't120-expired-auth')
  const st = s.civic.ai.nations.VIC
  st.pp = 100
  st.treasury = 10_000
  s.turn = 10

  // Authorization valid at turn 9, expired at turn 10 (until === turn)
  const expiredAuth = {id: 'AUTH-VIC-1', to: 'URS', from: 2, until: 10, used: false}
  st.diplomacy.authorizations.push(expiredAuth)
  assert.equal(isAuthorizationValid(expiredAuth, 9), true)
  assert.equal(isAuthorizationValid(expiredAuth, 10), false)
  assert.equal(isAuthorizationValid(expiredAuth, 11), false)

  const before = structuredClone(st)
  const qWar = quoteDiplomacy(s, 'VIC', {action: 'war', id: 'WAR', to: 'URS'})
  assert.equal(qWar.accepted, false)
  assert.equal(qWar.code, 'EXPIRED_AUTHORIZATION')
  assert.match(qWar.reason, /EXPIRED_AUTHORIZATION|过期/)

  const subWar = submitDiplomacy(s, 'VIC', {action: 'war', id: 'WAR', to: 'URS'}, 'exp-war-1')
  assert.equal(subWar.accepted, false)
  assert.equal(subWar.code, 'EXPIRED_AUTHORIZATION')
  assert.deepEqual(st, before, 'expired authorization must never mutate state or debit resources')

  // Also test expired permit attached directly to a proposal
  const qPermit = quoteDiplomacy(s, 'VIC', {
    action: 'propose',
    id: 'PASS',
    to: 'URS',
    permit: {actor: 'VIC', grantor: 'URS', from: 1, until: 10}
  })
  assert.equal(qPermit.accepted, false)
  assert.equal(qPermit.code, 'EXPIRED_AUTHORIZATION')
  assert.deepEqual(st, before)

  // Also test evaluateDiplomacy rejects expired authorization in rejected log without debiting
  const res = evaluateDiplomacy(s, 'VIC', {
    candidates: [{action: 'war', id: 'WAR', to: 'URS'}],
    idempotencyKey: 'exp-eval-1'
  })
  assert.equal(res.skipped, true)
  assert.equal(res.reason, 'NO_LEGAL_OPTION')
  assert.equal(res.rejected.length, 1)
  assert.equal(res.rejected[0].code, 'EXPIRED_AUTHORIZATION')
  assert.equal(st.pp, 100)
  assert.equal(st.treasury, 10_000)
})

test('T120 mutually exclusive commitments and treaties are rejected; only authorized treaties execute', () => {
  const s = openCampaign(scenario('VIC', 1029, 202), 't120-exclusive')
  const st = s.civic.ai.nations.LEI
  st.pp = 150
  st.treasury = 20_000
  st.stock.supply = 10

  // 1. LEI and GAU start at WAR in 1029 -> PASS, TRADE, REL, PACT, ALLY, GUAR must be rejected with WAR_CONFLICT
  for (const [action, id] of [['propose', 'PASS'], ['propose', 'TRADE'], ['propose', 'REL'], ['propose', 'PACT'], ['guarantee', 'GUAR']]) {
    const before = structuredClone(st)
    const q = quoteDiplomacy(s, 'LEI', {action, id, to: 'GAU'})
    assert.equal(q.accepted, false, `${id} while at war must be rejected`)
    assert.equal(q.code, 'WAR_CONFLICT')
    assert.deepEqual(st, before)
  }

  // 2. While at war with GAU, TRUCE and PEACE are legal
  const qTruce = quoteDiplomacy(s, 'LEI', {action: 'truce', id: 'TRUCE', to: 'GAU'})
  assert.equal(qTruce.accepted, true)

  // 3. Propose PACT with URS (peaceful, relation 4 -> need relation >= 15 first)
  const qLowRel = quoteDiplomacy(s, 'LEI', {action: 'propose', id: 'PACT', to: 'URS'})
  assert.equal(qLowRel.accepted, false)
  assert.equal(qLowRel.code, 'RELATION_TOO_LOW')

  // Raise relation to 20 and sign PACT with URS
  st.diplomacy.relations.URS = {relationDelta: 16}
  const propPact = submitDiplomacy(s, 'LEI', {action: 'propose', id: 'PACT', to: 'URS'}, 'pact-urs-1')
  assert.equal(propPact.accepted, true)
  // Duplicate military-political negotiation while PACT is negotiating is rejected
  const qSecondMil = quoteDiplomacy(s, 'LEI', {action: 'guarantee', id: 'GUAR', to: 'URS'})
  assert.equal(qSecondMil.accepted, false)
  assert.equal(qSecondMil.code, 'MUTUALLY_EXCLUSIVE')

  // Unsigned proposal must NOT count as active treaty
  assert.equal(observeDiplomacy(s, 'LEI').relations.URS.nonattack, false)

  // Advance to ready turn (1 + 12 = 13) and sign PACT
  s.turn = 13
  const signPact = submitDiplomacy(s, 'LEI', {action: 'sign', key: propPact.receipt.orderKey}, 'pact-urs-sign')
  assert.equal(signPact.accepted, true)
  assert.equal(observeDiplomacy(s, 'LEI').relations.URS.nonattack, true)

  // Duplicate PACT while effective is rejected
  const qDup = quoteDiplomacy(s, 'LEI', {action: 'propose', id: 'PACT', to: 'URS'})
  assert.equal(qDup.accepted, false)
  assert.equal(qDup.code, 'DUPLICATE_TREATY')

  // WAR against URS is mutually exclusive with active PACT even with valid authorization
  st.diplomacy.authorizations.push({id: 'AUTH-URS-WAR', to: 'URS', from: 1, until: 50, used: false})
  const qWarPact = quoteDiplomacy(s, 'LEI', {action: 'war', id: 'WAR', to: 'URS'})
  assert.equal(qWarPact.accepted, false)
  assert.equal(qWarPact.code, 'MUTUALLY_EXCLUSIVE')

  // Collateral double-pledge on GUAR is rejected (relation >= 15 required)
  st.diplomacy.relations.VIC = {relationDelta: 15}
  const guar1 = submitDiplomacy(s, 'LEI', {action: 'guarantee', id: 'GUAR', to: 'VIC', collateralId: 'DEPOT-A'}, 'guar-vic-1')
  assert.equal(guar1.accepted, true)
  const qGuarDup = quoteDiplomacy(s, 'LEI', {action: 'guarantee', id: 'GUAR', to: 'URS', collateralId: 'DEPOT-A'})
  assert.equal(qGuarDup.accepted, false)
  assert.equal(qGuarDup.code, 'COLLATERAL_CONFLICT')

  // Bargain propose -> escalate -> mediate lifecycle (with claim against VIC)
  st.diplomacy.relations.VIC = {relationDelta: -20}
  const bOpen = submitDiplomacy(s, 'LEI', {action: 'propose', id: 'BARGAIN', to: 'VIC'}, 'bargain-open')
  assert.equal(bOpen.accepted, true)
  const bEsc = submitDiplomacy(s, 'LEI', {action: 'escalate', to: 'VIC', demand: '减免边税'}, 'bargain-esc')
  assert.equal(bEsc.accepted, true)
  assert.equal(st.diplomacy.plays.VIC.tension, 8)
  s.turn = 20 // phase 2
  const bMed = submitDiplomacy(s, 'LEI', {action: 'mediate', to: 'VIC'}, 'bargain-med')
  assert.equal(bMed.accepted, true)
  assert.equal(st.diplomacy.plays.VIC.status, 'mediated')

  // Withdraw open bargain play reduces goodwill by 4 (after cooldown)
  st.diplomacy.actions = st.diplomacy.actions.filter(a => a.to !== 'VIC')
  st.diplomacy.agreements = st.diplomacy.agreements.filter(a => a.to !== 'VIC')
  st.goodwill = 10
  s.turn = 21
  const qCooldown = quoteDiplomacy(s, 'LEI', {action: 'propose', id: 'BARGAIN', to: 'VIC'})
  assert.equal(qCooldown.accepted, false)
  assert.equal(qCooldown.code, 'COOLDOWN')
  s.turn = 38
  const bOpen2 = submitDiplomacy(s, 'LEI', {action: 'propose', id: 'BARGAIN', to: 'VIC'}, 'bargain-open-2')
  assert.equal(bOpen2.accepted, true)
  const bWith = submitDiplomacy(s, 'LEI', {action: 'withdraw', to: 'VIC'}, 'bargain-withdraw-2')
  assert.equal(bWith.accepted, true)
  assert.equal(st.goodwill, 6)

  // Authorized WAR executes cleanly when no PACT/ALLY blocks it
  st.diplomacy.authorizations.push({id: 'AUTH-VIC-WAR', to: 'VIC', from: 1, until: 50, used: false})
  const subWar = submitDiplomacy(s, 'LEI', {action: 'war', id: 'WAR', to: 'VIC', immediate: true}, 'war-vic-exec')
  assert.equal(subWar.accepted, true)
  assert.equal(observeDiplomacy(s, 'LEI').relations.VIC.war, true)
})

test('T120 unaffordable options filtered out; zero legal options returns NO_LEGAL_OPTION with zero debits', () => {
  const s = openCampaign(scenario('GAU', 1029, 303), 't120-noop')
  const st = s.civic.ai.nations.VIC
  st.pp = 2
  st.treasury = 50
  st.stock.supply = 0
  const beforePP = st.pp
  const beforeCash = st.treasury
  const beforeStock = structuredClone(st.stock)

  const res = evaluateDiplomacy(s, 'VIC', {idempotencyKey: 'noop-diplo'})
  assert.equal(res.skipped, true)
  assert.equal(res.reason, 'NO_LEGAL_OPTION')
  assert.equal(res.selected, null)
  assert.equal(res.receipt, null)
  assert.equal(res.candidates.length, 0)
  assert.ok(res.rejected.length > 0)
  assert.equal(st.pp, beforePP, 'PP must not be debited on NO_LEGAL_OPTION')
  assert.equal(st.treasury, beforeCash, 'treasury must not be debited on NO_LEGAL_OPTION')
  assert.deepEqual(st.stock, beforeStock, 'stock must not be debited on NO_LEGAL_OPTION')

  // Also test event AI when all event choices are unaffordable or illegal
  const evt = structuredClone(eventsCatalog.rows.find(e => e.id === 'NGAU01'))
  // NGAU01.A gives +18 cash, NGAU01.B costs 5 pp; make NGAU01.A cost 500 cash so BOTH choices are unaffordable!
  evt.choices[0].effects = [{after: 0, op: 'delta', key: 'cash', value: -500}]
  const sEvt = openCampaign(scenario('LEI', 1029, 304), 't120-evt-noop')
  sEvt.turn = 12
  const gauSt = sEvt.civic.ai.nations.GAU
  gauSt.pp = 1
  gauSt.treasury = 100
  const beforeGau = {pp: gauSt.pp, treasury: gauSt.treasury, stock: structuredClone(gauSt.stock)}

  const evtRes = evaluateEvents(sEvt, 'GAU', {event: evt, idempotencyKey: 'noop-evt'})
  assert.equal(evtRes.skipped, true)
  assert.equal(evtRes.reason, 'NO_LEGAL_OPTION')
  assert.equal(evtRes.selected, null)
  assert.equal(evtRes.rejected.length, 2)
  assert.equal(gauSt.pp, beforeGau.pp)
  assert.equal(gauSt.treasury, beforeGau.treasury)
  assert.deepEqual(gauSt.stock, beforeGau.stock)
})

test('T120 event aiWeight + exp(clamp(-2,2,gain/40)), treaty lifecycle, acceptance thresholds, and breach', () => {
  // 1. Acceptance formula & thresholds: 0.4*rel + 0.25*goodwill + 0.2*threat + 0.15*cap - sacrifice - 0.3*tension
  const acc20 = computeAcceptance({relation: 50, goodwill: 0, sharedThreat: 0, fulfillCapacity: 0, sacrificeCost: 0, tension: 0})
  assert.equal(acc20.score, 20)
  assert.equal(acc20.verdict, 'accept')

  const counterMid = computeAcceptance({relation: 10, goodwill: 0, sharedThreat: 0, fulfillCapacity: 0, sacrificeCost: 0, tension: 0})
  assert.equal(counterMid.score, 4)
  assert.equal(counterMid.verdict, 'counter')

  const counterEdge = computeAcceptance({relation: -25, goodwill: 0, sharedThreat: 0, fulfillCapacity: 0, sacrificeCost: 0, tension: 0})
  assert.equal(counterEdge.score, -10)
  assert.equal(counterEdge.verdict, 'counter')

  const rej = computeAcceptance({relation: -30, goodwill: 0, sharedThreat: 0, fulfillCapacity: 0, sacrificeCost: 0, tension: 10})
  assert.equal(rej.score, -15)
  assert.equal(rej.verdict, 'reject')

  // 2. Treaty lifecycle: proposal -> signed (before from) -> effective (from <= turn < until) -> expired (turn >= until)
  const proposal = {id: 'TRADE', status: 'proposal', ready: 7}
  assert.equal(treatyLifecycleStatus(proposal, 1), 'proposal')
  assert.equal(isTreatyEffective(proposal, 7), false, 'unsigned proposal is never effective even at ready turn')

  const signedNotYetEffective = {id: 'TRADE', status: 'signed', signedTurn: 7, from: 9, until: 20}
  assert.equal(treatyLifecycleStatus(signedNotYetEffective, 8), 'signed')
  assert.equal(isTreatyEffective(signedNotYetEffective, 8), false)
  assert.equal(treatyLifecycleStatus(signedNotYetEffective, 9), 'effective')
  assert.equal(isTreatyEffective(signedNotYetEffective, 9), true)
  assert.equal(treatyLifecycleStatus(signedNotYetEffective, 20), 'expired')
  assert.equal(isTreatyEffective(signedNotYetEffective, 20), false)

  // 3. Breach goodwill -8 and recalculation trigger
  const s = openCampaign(scenario('VIC', 1029, 404), 't120-lifecycle-breach')
  const st = s.civic.ai.nations.LEI
  st.pp = 100
  st.treasury = 10_000
  st.goodwill = 10
  s.turn = 1
  const prop = submitDiplomacy(s, 'LEI', {action: 'propose', id: 'TRADE', to: 'URS'}, 'trade-prop-1')
  assert.equal(prop.accepted, true)
  s.turn = 7
  const signed = submitDiplomacy(s, 'LEI', {action: 'sign', key: prop.receipt.orderKey, effectiveFrom: 8}, 'trade-sign-1')
  assert.equal(signed.accepted, true)
  assert.equal(treatyLifecycleStatus(st.diplomacy.agreements[0], 7), 'signed')
  assert.equal(isTreatyEffective(st.diplomacy.agreements[0], 7), false)
  s.turn = 8
  assert.equal(treatyLifecycleStatus(st.diplomacy.agreements[0], 8), 'effective')
  assert.equal(isTreatyEffective(st.diplomacy.agreements[0], 8), true)

  const breach = breachTreaty(s, 'LEI', prop.receipt.orderKey, 8)
  assert.equal(breach.goodwill, 2)
  assert.equal(breach.goodwillDelta, -8)
  assert.ok(breach.recalculated.includes('LEI'))
  assert.ok(breach.recalculated.includes('URS'))
  assert.equal(treatyLifecycleStatus(st.diplomacy.agreements[0], 8), 'breached')
  assert.ok(s.civic.ai.nations.URS.diplomacy.recalculate.some(r => r.partner === 'LEI' && r.reason === 'PARTNER_BREACH'))

  // 4. Event aiWeight + exp(clamp(-2, 2, gain/40)) weighting & wrong map/phase filtering
  const sEvt = openCampaign(scenario('LEI', 1029, 505), 't120-event-weight')
  sEvt.turn = 12
  const ngau01 = eventsCatalog.rows.find(e => e.id === 'NGAU01')
  const obs = observeDiplomacy(sEvt, 'GAU')
  const profile = {weights: {military: 52, economy: 30, diplomacy: 18}}
  const scoredA = scoreEventChoice(obs, ngau01, ngau01.choices[0], profile)
  const rawMultA = Math.exp(Math.max(-2, Math.min(2, scoredA.gain / 40)))
  assert.equal(scoredA.multiplier, Number(rawMultA.toFixed(6)))
  assert.equal(scoredA.weight, Number((ngau01.choices[0].aiWeight * rawMultA).toFixed(6)))

  // Wrong map / wrong phase rejected before scoring
  const wrongPhase = quoteEventChoice(sEvt, 'GAU', ngau01, ngau01.choices[0], {phase: 'beforeOrders'})
  assert.equal(wrongPhase.accepted, false)
  assert.equal(wrongPhase.code, 'WRONG_PHASE')

  const wrongMapEvent = {...ngau01, map: 1096}
  const wrongMap = quoteEventChoice(sEvt, 'GAU', wrongMapEvent, wrongMapEvent.choices[0])
  assert.equal(wrongMap.accepted, false)
  assert.equal(wrongMap.code, 'WRONG_MAP')

  // Valid event execution logs candidates, rejected, seed, reason, receipt
  const evOut = evaluateEvents(sEvt, 'GAU', {event: ngau01, idempotencyKey: 'ngau01-exec'})
  assert.equal(evOut.accepted, true)
  assert.equal(evOut.phase, 'event')
  assert.equal(evOut.seed, 505)
  assert.ok(evOut.selected && evOut.receipt)
  assert.equal(evOut.candidates.length, 2)
  // Already decided event cannot be decided again
  const dupEvt = quoteEventChoice(sEvt, 'GAU', ngau01, ngau01.choices[0])
  assert.equal(dupEvt.accepted, false)
  assert.equal(dupEvt.code, 'ALREADY_DECIDED')
})
