import test from 'node:test'
import assert from 'node:assert/strict'
import atlas from './atlas.json' with {type: 'json'}
import {openCampaign} from './warehouse.mjs'
import {hexDistance} from './vendor/dot/map.mjs'
import {newUnit} from './forces.mjs'
import {damageTower} from './tower-grid.mjs'
import {
  advanceBattleTurn,
  ai,
  evaluateBattle,
  observeBattle,
  quoteBattle,
  submitBattle
} from './ai.mjs'

const scenario = (actor = 'GAU', map = 1029, seed = 42) => ({
  map,
  actor,
  seed,
  epoch: [map, map === 1029 ? 8 : 11, 1]
})

test('T121 Challenger S02 multi-seed (1029, 1038, 1096) multi-turn counterfactual invariance on both maps', () => {
  for (const [map, actor] of [[1029, 'GAU'], [1096, 'URS']]) {
    for (const seed of [1029, 1038, 1096]) {
      const stA = openCampaign(scenario(actor, map, seed), `ch-s02-A-${map}-${seed}`)
      const stB = openCampaign(scenario(actor, map, seed), `ch-s02-B-${map}-${seed}`)

      const targetAI = map === 1029 ? 'LEI' : 'KAZ'
      const otherWarNation = map === 1029 ? 'VIC' : stA.civic.ai.order.find(n => n !== targetAI)
      if (map === 1096) {
        for (const st of [stA, stB]) st.civic.ai.nations[targetAI].diplomacy.relations[actor] = {war: true}
      }
      for (const st of [stA, stB]) {
        st.civic.ai.nations[targetAI].diplomacy.relations[otherWarNation] = {war: true}
        st.civic.ai.nations[otherWarNation].diplomacy.relations[targetAI] = {war: true}
      }

      const targetObsPts = []
      const obs = observeBattle(structuredClone(stA), targetAI)
      for (const g of obs.groups) targetObsPts.push(g.position)
      for (const p of Object.values(obs.cityPositions)) targetObsPts.push(p)

      for (const g of stB.civic.forces.groups) {
        const minD = Math.min(...targetObsPts.map(p => hexDistance(p, g.position)))
        if (minD > 20) {
          for (const u of g.units) {
            u.hp += 500
            u.morale = 100
          }
          g.units.push(newUnit('SHIP', `extra-${g.id}`))
        }
      }
      const farCoord = map === 1029 ? [45, 108] : [20, 20]
      stB.civic.forces.groups.push({
        id: 'HIDDEN_WAR_ARMY',
        actor,
        at: null,
        home: null,
        position: farCoord,
        fatigue: 0,
        units: [newUnit('SHIP', 'hw1'), newUnit('SIEGE', 'hw2')]
      })
      stB.civic.ai.nations[otherWarNation].battle.groups.push({
        id: `${otherWarNation}_HIDDEN`,
        actor: otherWarNation,
        at: null,
        home: null,
        position: farCoord,
        fatigue: 0,
        units: [newUnit('INF', 'h_inf')]
      })

      for (let t = 1; t <= 12; t++) {
        stA.turn = t
        stB.turn = t
        ai.turn(stA)
        ai.turn(stB)
      }

      assert.deepEqual(stB.civic.ai.nations[targetAI].battle, stA.civic.ai.nations[targetAI].battle)
      assert.deepEqual(
        stB.civic.ai.logs.filter(l => l.nation === targetAI),
        stA.civic.ai.logs.filter(l => l.nation === targetAI)
      )
    }
  }
})

test('T121 Challenger: zero supply/stock, all cities blocked, empty armies[], and broken watchtower never crash or overdraft', () => {
  const s = openCampaign(scenario('GAU', 1029, 604), 'ch-extremes')
  const st = s.civic.ai.nations.LEI
  st.stock = {food: 0, supply: 0, energy: 0, steel: 0, timber: 0}
  st.treasury = 0
  for (const g of st.battle.groups) {
    for (const u of g.units) {
      u.supply = 0
      u.hungry = 3
      u.morale = 10
    }
  }
  for (const [tid, node] of Object.entries(s.civic.towers?.nodes ?? {})) {
    if (node.owner === 'LEI' && !node.broken) damageTower(s, tid)
  }
  s.blocked.push(...st.cities)

  for (let t = 1; t <= 6; t++) {
    s.turn = t
    ai.turn(s)
    assert.ok(st.treasury >= 0)
    for (const v of Object.values(st.stock)) assert.ok(v >= 0)
  }

  const sEmpty = openCampaign(scenario('KAZ', 1096, 605), 'ch-empty-armies')
  sEmpty.civic.maneuver.armies.URS = []
  sEmpty.civic.ai.nations.URS.stock = {food: 0, supply: 0}
  sEmpty.civic.ai.nations.URS.treasury = 0
  for (let t = 1; t <= 6; t++) {
    sEmpty.turn = t
    ai.turn(sEmpty)
    assert.deepEqual(sEmpty.civic.maneuver.armies.URS, [])
    assert.ok(sEmpty.civic.ai.nations.URS.treasury >= 0)
    assert.ok((sEmpty.civic.ai.nations.URS.stock.supply ?? 0) >= 0)
  }
})

test('T121 Challenger BUG-1: 1096 36-turn ai.turn(s) under active wartime conditions must stay < 2 ms/turn', () => {
  const warm = openCampaign(scenario('URS', 1096, 1096), 'ch-perf-warm')
  warm.turn = 1
  ai.turn(warm)

  const s = openCampaign(scenario('URS', 1096, 1096), 'ch-perf-wartime')
  s.civic.ai.nations.KAZ.diplomacy.relations.URS = {war: true}
  const ursG = s.civic.forces.groups[0]
  const kazG = s.civic.ai.nations.KAZ.battle.groups[0]
  if (ursG && kazG) {
    ursG.position = [kazG.position[0] + 1, kazG.position[1]]
    ursG.at = null
  }
  const t0 = performance.now()
  for (let t = 1; t <= 36; t++) {
    s.turn = t
    ai.turn(s)
  }
  const avg1Pair = (performance.now() - t0) / 36
  assert.ok(avg1Pair < 2, `1096 wartime (1 active war pair) avgMs=${avg1Pair.toFixed(3)}ms exceeded 2ms/turn`)
})

test('T121 Challenger BUG-2: lastSeen contact from turn 1 must remain active at turn 3 (turn - contact.turn === 2 < 3) across ai.turn(s)', () => {
  const s = openCampaign(scenario('GAU', 1029, 601), 'ch-lastseen-turn3')
  const st = s.civic.ai.nations.LEI
  const gau1 = s.civic.forces.groups.find(g => g.id === 'GAU1')
  gau1.position = [204, 109]
  gau1.at = null
  s.turn = 1
  ai.turn(s)
  assert.equal(st.battle.lastSeen.GAU1?.turn, 1)

  gau1.position = [157, 109]
  s.turn = 2
  ai.turn(s)
  assert.ok(st.battle.lastSeen.GAU1, 'contact must remain valid at turn 2')

  s.turn = 3
  ai.turn(s)
  const turn3Log = st.battle.log.find(l => l.turn === 3)
  assert.ok(
    turn3Log?.observedContacts?.some(c => c.id === 'GAU1'),
    'contact seen at turn 1 must still be valid at turn 3 (turn - contact.turn = 2 < 3)'
  )

  s.turn = 4
  ai.turn(s)
  assert.equal(st.battle.lastSeen.GAU1, undefined, 'contact must expire at turn 4 (turn - contact.turn = 3)')
})

test('T121 Challenger BUG-3: closed road mid-march must reroute contiguously or stop cleanly with ROAD_CLOSED without convoy teleport', () => {
  // 3a. Troop group mid-march (g.at === null)
  {
    const s = openCampaign(scenario('GAU', 1029, 602), 'ch-midmarch-troop')
    const st = s.civic.ai.nations.LEI
    const sub = submitBattle(s, 'LEI', {kind: 'reinforce', group: 'LEI2', target: 'L10'}, 'ch-mm-1')
    assert.equal(sub.accepted, true)
    const lei2 = st.battle.groups.find(g => g.id === 'LEI2')
    s.turn = 1
    advanceBattleTurn(s, st)
    assert.ok(lei2.order && lei2.at === null)
    const posBefore = [...lei2.position]

    s.sky.roads.push('FR0237')
    s.turn = 2
    advanceBattleTurn(s, st)
    assert.ok(
      lei2.order !== null || /ROAD_CLOSED|封路/.test(lei2.status),
      `mid-march road closure should either reroute from current position or stop with ROAD_CLOSED, got order=${lei2.order}, status="${lei2.status}", pos=${posBefore}->${lei2.position}`
    )
  }

  // 3b. Supply convoy mid-march (offset > 0) must not teleport back to convoy.from and travel alternate road in the same turn
  {
    const s = openCampaign(scenario('GAU', 1029, 603), 'ch-midmarch-convoy')
    const st = s.civic.ai.nations.LEI
    st.stock.supply = 50
    const sub = submitBattle(s, 'LEI', {kind: 'supply_convoy', from: 'L2', to: 'L10', quantity: 4}, 'ch-convoy-mm')
    assert.equal(sub.accepted, true)
    const convoy = st.battle.supplyOrders[0]
    s.turn = 1
    advanceBattleTurn(s, st)
    assert.equal(convoy.pathIndex, 6)

    s.sky.roads.push('FR0237')
    s.turn = 2
    advanceBattleTurn(s, st)
    const stayedOrWithdrew = convoy.status === 'paused' || Boolean(convoy.segments?.[0]?.withdraw)
    assert.ok(
      stayedOrWithdrew,
      `convoy at offset 6 on closed FR0237 teleported to ${convoy.segments?.[0]?.roadId}:${convoy.segments?.[0]?.from} with pathIndex=${convoy.pathIndex} in 1 turn`
    )
  }
})

test('T121 Challenger BUG-4: submitBattle fingerprint distinguishes position/city/stance for same idempotencyKey', () => {
  const s = openCampaign(scenario('GAU', 1029, 606), 'ch-idem-pos')
  const r1 = submitBattle(s, 'LEI', {kind: 'move', group: 'LEI2', target: 'CUSTOM_PT', position: [215, 86]}, 'k-pos')
  assert.equal(r1.accepted, true)
  const r2 = submitBattle(s, 'LEI', {kind: 'move', group: 'LEI2', target: 'CUSTOM_PT', position: [216, 86]}, 'k-pos')
  assert.equal(r2.accepted, false)
  assert.equal(r2.code, 'IDEMPOTENCY_CONFLICT')
})

test('T121 Challenger BUG-5: deterministic tie-breaking under st.cities and rawCandidates permutation', () => {
  // 5a. rejected list order invariant under rawCandidates permutation
  const s1 = openCampaign(scenario('GAU', 1029, 555), 'ch-perm-1')
  const s2 = openCampaign(scenario('GAU', 1029, 555), 'ch-perm-2')
  const customCands = [
    {id: 'bad:1', kind: 'attack', group: 'LEI1', target: 'GAU1', position: [157, 109]},
    {id: 'bad:2', kind: 'restock', group: 'LEI_MISSING', city: 'L2'},
    {id: 'ok:hold', kind: 'hold', target: 'GARRISON'}
  ]
  const r1 = evaluateBattle(s1, 'LEI', {candidates: customCands})
  const r2 = evaluateBattle(s2, 'LEI', {candidates: [...customCands].reverse()})
  assert.deepEqual(r2.rejected, r1.rejected)

  // 5b. quoteBattle supply_convoy breaks equidistant city ties by stable ID, not st.cities array order
  const sc1 = openCampaign(scenario('GAU', 1029, 556), 'ch-perm-city-1')
  const sc2 = openCampaign(scenario('GAU', 1029, 556), 'ch-perm-city-2')
  const st1 = sc1.civic.ai.nations.LEI
  const st2 = sc2.civic.ai.nations.LEI
  st1.stock.supply = 50
  st2.stock.supply = 50
  const obs1 = observeBattle(sc1, 'LEI')
  let eqPos = null
  for (let i = 0; i < st1.cities.length && !eqPos; i++) {
    for (let j = i + 1; j < st1.cities.length && !eqPos; j++) {
      const pA = obs1.cityPositions[st1.cities[i]], pB = obs1.cityPositions[st1.cities[j]]
      if (hexDistance(pA, pB) > 12) continue
      for (let col = Math.min(pA[0], pB[0]) - 4; col <= Math.max(pA[0], pB[0]) + 4 && !eqPos; col++) {
        for (let row = Math.min(pA[1], pB[1]) - 4; row <= Math.max(pA[1], pB[1]) + 4; row++) {
          const d = hexDistance([col, row], pA)
          if (d === hexDistance([col, row], pB) && d <= 6) {
            eqPos = [col, row]
            break
          }
        }
      }
    }
  }
  assert.ok(eqPos)
  for (const sc of [sc1, sc2]) {
    const g = sc.civic.ai.nations.LEI.battle.groups[0]
    g.position = [...eqPos]
    g.at = null
    g.units[0].supply = 2
  }
  st2.cities = [...st2.cities].reverse()
  const q1 = quoteBattle(sc1, 'LEI', {kind: 'supply_convoy', group: st1.battle.groups[0].id, quantity: 2})
  const q2 = quoteBattle(sc2, 'LEI', {kind: 'supply_convoy', group: st2.battle.groups[0].id, quantity: 2})
  assert.deepEqual({from: q2.candidate?.from, to: q2.candidate?.to}, {from: q1.candidate?.from, to: q1.candidate?.to})
})

test('T121 Challenger BUG-6: unpowered watchtower grants no vision, and reinforceNeeds considers strongest nearby enemy', () => {
  // 6a. Unpowered tower
  const s = openCampaign(scenario('GAU', 1029, 608), 'ch-tower-off')
  const st = s.civic.ai.nations.LEI
  const obsBase = observeBattle(structuredClone(s), 'LEI')
  const t4Site = atlas[1029].cities.find(c => c.id === 'T4')
  s.civic.towers.nodes.T4.power = false
  const nearCity = obsBase.cities.some(cid => hexDistance(obsBase.cityPositions[cid], [t4Site.col, t4Site.row]) <= 4)
  if (!nearCity) {
    const gau1 = s.civic.forces.groups.find(g => g.id === 'GAU1')
    gau1.position = [t4Site.col + 1, t4Site.row]
    gau1.at = null
    for (const g of st.battle.groups) {
      g.position = obsBase.cityPositions.L10
      g.at = 'L10'
    }
    const obs = observeBattle(s, 'LEI')
    assert.equal(obs.observedEnemies.length, 0)
  }

  // 6b. Weak GAU1 + strong GAU2 both adjacent -> reinforceNeeds must flag threatened LEI1
  const s2 = openCampaign(scenario('GAU', 1029, 607), 'ch-two-enemies')
  const lei1 = s2.civic.ai.nations.LEI.battle.groups.find(g => g.id === 'LEI1')
  for (const u of lei1.units) u.hp = 100
  const g1 = s2.civic.forces.groups.find(g => g.id === 'GAU1')
  const g2 = s2.civic.forces.groups.find(g => g.id === 'GAU2')
  g1.position = [204, 109]; g1.at = null
  for (const u of g1.units) u.hp = 5
  g2.position = [206, 109]; g2.at = null
  for (const u of g2.units) u.hp = 400
  const obs2 = observeBattle(s2, 'LEI')
  assert.ok(obs2.frontlineNeeds.reinforceNeeds.some(r => r.frontGroupId === 'LEI1'))
})
