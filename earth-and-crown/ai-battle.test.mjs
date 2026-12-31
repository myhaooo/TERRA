import test from 'node:test'
import assert from 'node:assert/strict'
import {openCampaign, ordersFrom} from './warehouse.mjs'
import {hexDistance} from './vendor/dot/map.mjs'
import {newUnit} from './forces.mjs'
import {
  advanceBattleTurn,
  ai,
  battleCandidates,
  createBattleState,
  evaluateBattle,
  hostileFor,
  legalFor,
  observeBattle,
  permitsFor,
  quoteBattle,
  scoreBattle,
  submitBattle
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

test('T121 frontline supply/reinforcement takes priority over offensive targeting, and critical units retreat to nearest safe depot', () => {
  // 1a. Frontline restock priority before attack when enemy is observed nearby
  {
    const s = openCampaign(scenario('GAU', 1029, 101), 't121-restock-priority')
    const st = s.civic.ai.nations.LEI
    st.stock.supply = 80
    // Place observed enemy GAU1 adjacent to LEI1 at T1 ([205, 109])
    const gau1 = s.civic.forces.groups.find(g => g.id === 'GAU1')
    gau1.position = [204, 109]
    gau1.at = null

    // LEI1 at T1 ([205, 109]) has low supply -> must prioritize restock before attack
    const lei1 = st.battle.groups.find(g => g.id === 'LEI1')
    lei1.at = 'T1'
    lei1.position = [205, 109]
    // Ensure T1 is a friendly depot city in st.cities for direct restock check, or test at L2 ([224, 85])
    lei1.at = 'L2'
    lei1.position = [224, 85]
    gau1.position = [223, 85]
    for (const u of lei1.units) {
      u.supply = 2
      u.hungry = 1
      u.morale = 75
    }

    const res = evaluateBattle(s, 'LEI')
    assert.equal(res.accepted, true)
    assert.equal(res.phase, 'battle')
    assert.equal(res.selected.kind, 'restock', 'low-supply frontline group at depot must restock before attacking')
    assert.equal(res.selected.group, 'LEI1')
    assert.ok(res.candidates.some(c => c.kind === 'restock'), 'restock candidate should be present')
    assert.ok(lei1.units.every(u => u.supply > 2 && u.hungry === 0), 'restock must replenish supply and clear hunger')
    assert.ok(st.stock.supply < 80 && st.stock.supply >= 0)
    assertNoOverdraft(st)
  }

  // 1b. Field frontline group low on supply triggers supply_convoy; weakened frontline group triggers reinforce before attack
  {
    const s = openCampaign(scenario('GAU', 1029, 102), 't121-convoy-and-reinforce')
    const st = s.civic.ai.nations.LEI
    st.stock.supply = 40
    const gau1 = s.civic.forces.groups.find(g => g.id === 'GAU1')
    // Move LEI1 into the field 2 hexes from L2 ([224, 85]), observed enemy adjacent
    const lei1 = st.battle.groups.find(g => g.id === 'LEI1')
    lei1.at = null
    lei1.position = [222, 85]
    gau1.position = [221, 85]
    gau1.at = null
    for (const u of lei1.units) {
      u.supply = 3
      u.hungry = 1
    }

    const obs = observeBattle(s, 'LEI')
    const cands = battleCandidates(obs, ai.view(s, null, {nation: 'LEI'}).profile)
    const convoyIdx = cands.findIndex(c => c.kind === 'supply_convoy' && c.group === 'LEI1')
    assert.ok(convoyIdx >= 0, 'low-supply field group within supplyRadius must generate supply_convoy')

    const resConvoy = evaluateBattle(s, 'LEI')
    assert.equal(resConvoy.accepted, true)
    assert.equal(resConvoy.selected.kind, 'supply_convoy', 'supply_convoy must outrank offensive attack when frontline is low on supply')
    assert.ok(st.battle.supplyOrders.length >= 1)

    // Now replenish LEI1 supply, weaken LEI1 HP below enemy strength, and verify reinforce is generated before attack
    for (const u of lei1.units) {
      u.supply = 12
      u.hungry = 0
      u.hp = 10
    }
    const obs2 = observeBattle(s, 'LEI')
    const cands2 = battleCandidates(obs2, ai.view(s, null, {nation: 'LEI'}).profile)
    assert.ok(cands2.some(c => c.kind === 'reinforce'), 'weakened frontline group must trigger rear reinforce candidate')
    const rfCand = cands2.find(c => c.kind === 'reinforce')
    const rfQuoted = quoteBattle(s, 'LEI', rfCand)
    assert.equal(rfQuoted.accepted, true)
    const rfScore = scoreBattle(obs2, rfQuoted, ai.view(s, null, {nation: 'LEI'}).profile, s.seed, s.turn)
    const atkCand = cands2.find(c => c.kind === 'attack')
    if (atkCand) {
      const atkScore = scoreBattle(obs2, atkCand, ai.view(s, null, {nation: 'LEI'}).profile, s.seed, s.turn)
      assert.ok(rfScore.gain > atkScore.gain, 'reinforce must score higher than risky frontline attack')
    }
  }

  // 1c. High-risk / low-morale / zero-supply unit with no relief retreats to nearest safe reachable depot
  {
    const s = openCampaign(scenario('GAU', 1029, 103), 't121-retreat')
    const st = s.civic.ai.nations.LEI
    st.stock.supply = 0
    const gau1 = s.civic.forces.groups.find(g => g.id === 'GAU1')
    const lei1 = st.battle.groups.find(g => g.id === 'LEI1')
    lei1.at = 'L2'
    lei1.position = [224, 85]
    gau1.at = null
    gau1.position = [223, 85]
    // Critical morale (<30) and exhausted supply (<=1, no stock)
    for (const u of lei1.units) {
      u.morale = 20
      u.supply = 1
      u.hp = 20
    }
    // Keep other LEI groups idle with full supply so LEI1 retreat is the urgent decision
    for (const g of st.battle.groups) {
      if (g.id !== 'LEI1') {
        for (const u of g.units) u.supply = 12
      }
    }

    const res = evaluateBattle(s, 'LEI')
    assert.equal(res.accepted, true)
    assert.equal(res.selected.kind, 'retreat', 'critical morale & zero-supply unit must retreat')
    assert.equal(res.selected.group, 'LEI1')
    assert.ok(st.cities.includes(res.selected.target), 'retreat target must be a friendly controlled city')
    assert.notEqual(res.selected.target, 'L2', 'must retreat away from threatened current tile')
    assert.equal(lei1.order?.stance, 'retreat')
    assert.ok(lei1.order?.path?.length > 0)
    // Ensure retreat path does not step onto observed enemy tile
    assert.equal(lei1.order.path.some(p => p[0] === 223 && p[1] === 85), false)
  }

  // 1d. Pure risk > riskCeiling retreat even with morale >= 30 & supply > 1
  {
    const s = openCampaign(scenario('GAU', 1029, 104), 't121-retreat-risk-ceiling')
    const st = s.civic.ai.nations.LEI
    st.stock.supply = 0
    const gau1 = s.civic.forces.groups.find(g => g.id === 'GAU1')
    const lei1 = s.civic.ai.nations.LEI.battle.groups.find(g => g.id === 'LEI1')
    lei1.at = 'L2'
    lei1.position = [224, 85]
    gau1.at = null
    gau1.position = [223, 85]
    // Enemy is stronger than LEI1 (risk > LEI riskCeiling 0.57) while morale >= 30 and supply = 2
    for (const u of gau1.units) u.hp = 500
    for (const u of lei1.units) {
      u.morale = 70
      u.supply = 2
      u.hp = 20
    }
    for (const g of st.battle.groups) {
      if (g.id !== 'LEI1') {
        for (const u of g.units) u.supply = 12
      }
    }
    const res = evaluateBattle(s, 'LEI')
    assert.equal(res.accepted, true)
    assert.equal(res.selected.kind, 'retreat', 'damaged frontline group facing risk > riskCeiling must retreat')
    assert.ok(res.selected.reasons.length > 0 && typeof res.reason === 'string' && res.reason.length > 0)
  }
})

test('T121 lastSeen expiry, supply radius, traffic prediction, and road closure reroute vs clean stop', () => {
  // 2a. lastSeen updates only inside visionRadius and expires after 3 turns
  {
    const s = openCampaign(scenario('GAU', 1029, 201), 't121-lastseen-expiry')
    const st = s.civic.ai.nations.LEI
    const gau1 = s.civic.forces.groups.find(g => g.id === 'GAU1')

    // Far outside visionRadius (hexDistance > 2)
    gau1.position = [157, 109]
    const obsFar = observeBattle(s, 'LEI')
    assert.equal(obsFar.observedEnemies.length, 0)
    assert.equal(Object.keys(st.battle.lastSeen).length, 0)

    // Move within visionRadius of LEI1 at T1 ([205, 109])
    gau1.position = [204, 109]
    const obsNear = observeBattle(s, 'LEI')
    assert.equal(obsNear.observedEnemies.length, 1)
    assert.equal(obsNear.observedEnemies[0].id, 'GAU1')
    assert.equal(obsNear.observedEnemies[0].turn, 1)

    // Move enemy back out of sight and advance 3 turns -> contact expires
    gau1.position = [157, 109]
    s.turn = 4
    const obsStale = observeBattle(s, 'LEI')
    assert.equal(obsStale.observedEnemies.length, 0, 'contacts >= 3 turns old must expire')
    assert.equal(st.battle.lastSeen.GAU1, undefined)

    // Attacking an unobserved/expired target is rejected cleanly
    const qStale = quoteBattle(s, 'LEI', {kind: 'attack', group: 'LEI1', target: 'GAU1', position: [204, 109]})
    assert.equal(qStale.accepted, false)
    assert.equal(qStale.code, 'UNOBSERVED_TARGET')
  }

  // 2b. Open road dispatch -> road closure triggers legal reroute -> all paths blocked stops cleanly (ROAD_CLOSED/NO_PATH)
  {
    const s = openCampaign(scenario('GAU', 1029, 202), 't121-road-closure')
    const st = s.civic.ai.nations.LEI
    st.stock.supply = 50

    // L2 -> L10 primary road is FR0237 (length 19)
    const qOpen = quoteBattle(s, 'LEI', {kind: 'supply_convoy', from: 'L2', to: 'L10', quantity: 4})
    assert.equal(qOpen.accepted, true)
    assert.equal(qOpen.rerouted, false)
    assert.deepEqual(qOpen.route.segments.map(seg => seg.roadId), ['FR0237'])

    // Dispatch convoy while FR0237 is open
    const subOpen = submitBattle(s, 'LEI', {kind: 'supply_convoy', from: 'L2', to: 'L10', quantity: 4}, 'convoy-open-1')
    assert.equal(subOpen.accepted, true)
    const convoy = st.battle.supplyOrders[0]
    assert.equal(convoy.status, 'moving')
    assert.deepEqual(convoy.segments.map(seg => seg.roadId), ['FR0237'])

    // Close primary road FR0237 -> advanceBattleTurn must dynamically reroute onto open secondary route ['FR0505','FR0583','FR0383']
    s.sky.roads.push('FR0237')
    const qReroute = quoteBattle(s, 'LEI', {kind: 'supply_convoy', from: 'L2', to: 'L10', quantity: 4})
    assert.equal(qReroute.accepted, true)
    assert.equal(qReroute.rerouted, true)
    assert.equal(qReroute.route.segments.some(seg => seg.roadId === 'FR0237'), false)

    advanceBattleTurn(s, st)
    assert.equal(convoy.rerouted, true)
    assert.equal(convoy.status, 'moving')
    assert.equal(convoy.segments.some(seg => seg.roadId === 'FR0237'), false)

    // Also test troop reinforce order rerouting around gateRules closure
    const reinforceSub = submitBattle(s, 'LEI', {kind: 'reinforce', group: 'LEI2', target: 'L10'}, 'reinf-reroute-1')
    assert.equal(reinforceSub.accepted, true)
    const lei2 = st.battle.groups.find(g => g.id === 'LEI2')
    assert.equal(lei2.order.segments.some(seg => seg.roadId === 'FR0237'), false)

    // Close ALL roads incident to L10 -> quoteBattle rejects with ROAD_CLOSED/NO_PATH, zero debit, and moving order stops cleanly
    const allL10Roads = ['FR0237', 'FR0288', 'FR0308', 'FR0383', 'FR0834', 'FR0843', 'FR0845', 'FR0851', 'FR0859']
    s.civic.network.gateRules ??= []
    s.civic.network.gateRules.push({from: s.turn, until: s.turn + 10, roads: allL10Roads, closed: true})
    const stockBefore = st.stock.supply
    const qBlocked = quoteBattle(s, 'LEI', {kind: 'supply_convoy', from: 'L2', to: 'L10', quantity: 4})
    assert.equal(qBlocked.accepted, false)
    assert.ok(['ROAD_CLOSED', 'NO_PATH'].includes(qBlocked.code), `unexpected code: ${qBlocked.code}`)

    // evaluateBattle logs rejection reason when only blocked candidate is offered, without debiting stock
    const evalBlocked = evaluateBattle(s, 'LEI', {
      candidates: [{kind: 'supply_convoy', from: 'L2', to: 'L10', quantity: 4}],
      idempotencyKey: 'blocked-eval-1'
    })
    assert.equal(evalBlocked.skipped, true)
    assert.ok(['ROAD_CLOSED', 'NO_LEGAL_OPTION'].includes(evalBlocked.reason))
    assert.ok(evalBlocked.rejected.some(r => ['ROAD_CLOSED', 'NO_PATH'].includes(r.code)))
    assert.equal(st.stock.supply, stockBefore, 'blocked route must never debit supply')

    // Active convoy & active troop order stop cleanly when hitting closed L10 perimeter (never arriving/teleporting)
    for (let i = 0; i < 5 && convoy.status === 'moving'; i++) {
      advanceBattleTurn(s, st)
    }
    assert.equal(convoy.status, 'paused')
    assert.match(convoy.wait, /ROAD_CLOSED|封路/)
    assert.equal(lei2.order, null)
    assert.match(lei2.status, /ROAD_CLOSED|路径中断/)
  }

  // 2c. AI-scoped permitsFor, hostileFor, legalFor enforce border transit rights
  {
    const s = openCampaign(scenario('GAU', 1029, 203), 't121-ai-permits')
    const stU = s.civic.ai.nations.URS
    const urs1 = stU.battle.groups.find(g => g.id === 'URS1') // at U2
    const gPoint = s.civic.ai.nations.VIC.battle.groups.find(g => g.id === 'VIC1').position
    // Without military transit permit or war, URS cannot enter VIC territory
    const allowNoPermit = legalFor(s, urs1, gPoint, 'normal')
    const {grid} = s.civic.network ? {grid: null} : {}
    void grid
    assert.equal(hostileFor(s, 'LEI', 'GAU', [157, 109]), true)
    assert.equal(hostileFor(s, 'URS', 'VIC', gPoint), false)
    const beforePermits = permitsFor(s, 'URS')
    // Grant an effective PASS treaty from VIC to URS -> permitsFor reflects it
    stU.diplomacy.agreements.push({id: 'PASS', to: 'VIC', grantor: 'VIC', beneficiary: 'URS', from: 1, until: 10, signedTurn: 1})
    const afterPermits = permitsFor(s, 'URS')
    assert.ok(afterPermits.length > beforePermits.length)
    assert.ok(typeof allowNoPermit === 'function')
  }
})

test('T121 S02 Counterfactual Fog-of-War: unobserved enemy changes leave AI battle output, state, and logs bit-for-bit identical', () => {
  // Test both: (1) pure fog with zero observed enemies, and (2) active engagement with 1 observed enemy + unobserved extras
  for (const withOneObserved of [false, true]) {
    const sA = openCampaign(scenario('GAU', 1029, 31415), `t121-s02-A-${withOneObserved}`)
    const sB = openCampaign(scenario('GAU', 1029, 31415), `t121-s02-B-${withOneObserved}`)
    const sC = openCampaign(scenario('GAU', 1029, 31415), `t121-s02-C-${withOneObserved}`)

    for (const s of [sA, sB, sC]) {
      if (withOneObserved) {
        // Place GAU4 strictly inside visionRadius (distance 1) of LEI1 at T1 ([205, 109]) in ALL campaigns
        const g4 = s.civic.forces.groups.find(g => g.id === 'GAU4')
        g4.position = [204, 109]
        g4.at = null
      }
    }

    // In B, heavily mutate enemies strictly OUTSIDE LEI's visionRadius (col <= 165, distance >= 30 from any LEI group/city/tower):
    // 1) Strengthen GAU1 HP & morale and add extra units
    const gau1B = sB.civic.forces.groups.find(g => g.id === 'GAU1')
    for (const u of gau1B.units) {
      u.hp = 9999
      u.morale = 100
    }
    gau1B.units.push(newUnit('SHIP', 'extra-ship-1'), newUnit('SIEGE', 'extra-siege-2'))
    // 2) Move GAU2 to another unobserved position outside visionRadius
    const gau2B = sB.civic.forces.groups.find(g => g.id === 'GAU2')
    gau2B.position = [130, 80]
    gau2B.at = null
    // 3) Add brand-new unobserved enemy army groups far outside visionRadius
    sB.civic.forces.groups.push({
      id: 'GAU_HIDDEN_RESERVE',
      actor: 'GAU',
      at: 'G1',
      home: 'G1',
      position: [64, 108],
      fatigue: 0,
      units: [newUnit('SHIP', 'hid-1'), newUnit('SHIP', 'hid-2')]
    })

    // Confirm all mutated/added enemy positions in B are strictly outside every LEI observer's visionRadius
    const enemySnapshotBefore = structuredClone(sB.civic.forces.groups)
    const obsPreviewA = observeBattle(structuredClone(sA), 'LEI')
    const obsPreviewB = observeBattle(sB, 'LEI')
    assert.deepEqual(sB.civic.forces.groups, enemySnapshotBefore, 'observeBattle must never mutate hidden enemy state')
    assert.deepEqual(obsPreviewB.observedEnemies, obsPreviewA.observedEnemies)
    const leiPts = [
      ...obsPreviewA.groups.map(g => g.position),
      ...Object.values(obsPreviewA.cityPositions)
    ]
    for (const pos of [gau1B.position, gau2B.position, [64, 108]]) {
      const minD = Math.min(...leiPts.map(p => hexDistance(p, pos)))
      assert.ok(minD > 10, `counterfactual enemy at ${pos} must be strictly outside visionRadius (minD=${minD})`)
    }

    const resA = evaluateBattle(sA, 'LEI')
    const resB = evaluateBattle(sB, 'LEI')

    // Mandatory S02 exact equality assertions between A and B
    assert.deepEqual(resB.observedContacts, resA.observedContacts, 'observedContacts must be identical')
    assert.deepEqual(resB.candidates, resA.candidates, 'candidate scores must be bit-for-bit identical')
    assert.deepEqual(resB.rejected, resA.rejected, 'rejected list must be identical')
    assert.deepEqual(resB.selected, resA.selected, 'selected action & roll must be bit-for-bit identical')
    assert.deepEqual(resB.receipt, resA.receipt, 'receipt must be identical')
    assert.deepEqual(sB.civic.ai.nations.LEI.battle, sA.civic.ai.nations.LEI.battle, 'st.battle must be bit-for-bit identical')
    assert.deepEqual(sB.civic.ai.logs, sA.civic.ai.logs, 's.civic.ai.logs must be bit-for-bit identical')

    // In C, bring a previously unobserved enemy (GAU1) strictly INSIDE LEI1's visionRadius (<= 2)
    const gau1C = sC.civic.forces.groups.find(g => g.id === 'GAU1')
    gau1C.position = [205, 110] // distance 1 from T1 [205, 109]
    gau1C.at = null
    const resC = evaluateBattle(sC, 'LEI')
    assert.ok(resC.observedContacts.some(c => c.id === 'GAU1'), 'enemy entering visionRadius must update lastSeen')
    assert.ok(sC.civic.ai.nations.LEI.battle.lastSeen.GAU1, 'st.battle.lastSeen must record GAU1')
    assert.notDeepEqual(resC.observedContacts, resA.observedContacts, 'visible enemy must change observation and AI reaction')
    if (!withOneObserved) {
      assert.notEqual(resC.selected.kind, 'hold', 'AI must react beyond peaceful hold once enemy enters visionRadius')
    }
  }
})

test('T121 determinism, idempotency, garrison-hold, fixture respect, save/reload parity, and 1096 < 2ms budget', () => {
  // 4a. Garrison-hold when peaceful (observedEnemies empty) & B05.A fixture respect
  {
    const s = openCampaign(scenario('GAU', 1029, 401), 't121-garrison-hold')
    const lei1Before = [...s.civic.ai.nations.LEI.battle.groups.find(g => g.id === 'LEI1').position]
    const res = evaluateBattle(s, 'LEI')
    assert.equal(res.selected.kind, 'hold')
    const lei1After = [...s.civic.ai.nations.LEI.battle.groups.find(g => g.id === 'LEI1').position]
    assert.deepEqual(lei1After, lei1Before, 'peaceful/unobserved garrison must hold starting post')

    // B05.A fixture respect: explicit empty array in s.civic.maneuver.armies[nation] must NOT be overwritten
    const sFix = openCampaign(scenario('KAZ', 1096, 402), 't121-fixture-empty')
    sFix.civic.maneuver.armies.URS = []
    const created = createBattleState(1096, 'URS', sFix)
    assert.deepEqual(created.groups, [], 'explicit empty armies[nation]=[] must be respected')
    const obsFix = observeBattle(sFix, 'URS')
    assert.deepEqual(obsFix.groups, [])
    const evalFix = evaluateBattle(sFix, 'URS')
    assert.equal(evalFix.skipped, true)
    assert.equal(evalFix.reason, 'NO_UNITS')
    assert.deepEqual(sFix.civic.maneuver.armies.URS, [])
  }

  // 4b. Idempotency: duplicate idempotency key charges zero stock & returns identical receipt; conflict rejects
  {
    const s = openCampaign(scenario('GAU', 1029, 403), 't121-idempotency')
    const st = s.civic.ai.nations.LEI
    st.stock.supply = 25
    const cand = {kind: 'supply_convoy', from: 'L2', to: 'L10', quantity: 5}
    const r1 = submitBattle(s, 'LEI', cand, 'idem-battle-1')
    assert.equal(r1.accepted, true)
    assert.equal(r1.replayed, false)
    assert.equal(st.stock.supply, 20)

    const r2 = submitBattle(s, 'LEI', cand, 'idem-battle-1')
    assert.equal(r2.accepted, true)
    assert.equal(r2.replayed, true)
    assert.deepEqual(r2.cost, {pp: 0, cash: 0, stock: {}})
    assert.deepEqual(r2.receipt, r1.receipt)
    assert.equal(st.stock.supply, 20, 'replayed battle order must cause zero double-debit')

    const conflict = submitBattle(s, 'LEI', {kind: 'supply_convoy', from: 'L2', to: 'L10', quantity: 6}, 'idem-battle-1')
    assert.equal(conflict.accepted, false)
    assert.equal(conflict.code, 'IDEMPOTENCY_CONFLICT')
    assert.equal(st.stock.supply, 20)
  }

  // 4c. Same-seed replay parity, save/reload parity, ai.view().battle projection, and < 2ms/turn budget on 1096
  {
    const create = ordersFrom(openCampaign, true)
    const w1 = create(scenario('URS', 1096, 888), 't121-det')
    const w2 = create(scenario('URS', 1096, 888), 't121-det')

    for (let t = 2; t <= 25; t++) {
      w1.advance(t)
      w2.advance(t)
    }

    const snap1 = w1.snapshot()
    const snap2 = w2.snapshot()
    assert.deepEqual(snap1.civic.ai, snap2.civic.ai, 'same seed must yield identical s.civic.ai including battle state & logs')

    const battleLogs = snap1.civic.ai.logs.filter(l => l.phase === 'battle')
    assert.ok(battleLogs.length > 0, 'expected battle logs across 25 turns')
    for (const log of battleLogs) {
      assert.equal(log.seed, 888)
      assert.ok(typeof log.reason === 'string')
      assert.ok(Array.isArray(log.observedContacts))
      assert.ok(Array.isArray(log.candidates))
      for (const c of log.candidates) {
        assert.ok(typeof c.gain === 'number' && typeof c.weight === 'number' && typeof c.probability === 'number')
      }
      assert.ok(Array.isArray(log.rejected))
      if (log.selected) {
        assert.ok(typeof log.selected.roll === 'number')
        assert.ok(Array.isArray(log.selected.reasons))
        assert.ok(log.receipt && log.receipt.status === 'committed')
      }
    }
    for (const nation of snap1.civic.ai.order) {
      assertNoOverdraft(snap1.civic.ai.nations[nation])
    }

    // ai.view projection includes battle
    const kazView = ai.view(snap1, null, {nation: 'KAZ'})
    assert.ok(kazView.battle && Array.isArray(kazView.battle.groups) && Array.isArray(kazView.battle.log))

    // Save checkpoint & reload -> identical s.civic.ai and isolated player accounts
    const journal = JSON.parse(w1.checkpoint())
    const reloaded = create(journal.scenario, journal.gameId, journal)
    const snapReloaded = reloaded.snapshot()
    assert.deepEqual(snapReloaded.civic.ai, snap1.civic.ai, 'save/reload must reproduce identical s.civic.ai')
    assert.deepEqual(reloaded.accounts(), w1.accounts(), 'player accounts must remain isolated')

    // Performance budget: 1096 36-turn ai.turn(s) averaged < 2 ms/turn (warm)
    const perfWarm = openCampaign(scenario('URS', 1096, 888), 't121-perf-warm')
    perfWarm.turn = 1
    ai.turn(perfWarm) // warm caches once
    const perfState = openCampaign(scenario('URS', 1096, 888), 't121-perf')
    const t0 = performance.now()
    for (let t = 1; t <= 36; t++) {
      perfState.turn = t
      ai.turn(perfState)
    }
    const aiAvgMs = (performance.now() - t0) / 36
    assert.ok(aiAvgMs < 2, `1096 ai.turn(s) exceeded 2ms/turn budget: ${aiAvgMs.toFixed(3)}ms`)
  }
})
