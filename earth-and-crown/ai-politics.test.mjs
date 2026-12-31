import test from 'node:test'
import assert from 'node:assert/strict'
import aiProfiles from './content/v7/ai.json' with {type:'json'}
import {openCampaign, ordersFrom} from './warehouse.mjs'
import {ai, candidates, evaluatePolitics, observe, quote, score, submit} from './ai.mjs'

const scenario = (actor='URS', map=1096, seed=42) => ({map, actor, seed, epoch:[map, map===1029?8:11, 1]})

function assertNoOverdraft(st) {
  assert.ok(Number.isSafeInteger(st.pp) && st.pp >= 0 && st.pp <= 200, `${st.nation} pp out of bounds: ${st.pp}`)
  assert.ok(Number.isSafeInteger(st.treasury) && st.treasury >= 0, `${st.nation} treasury overdraft: ${st.treasury}`)
  for (const [k, v] of Object.entries(st.stock)) {
    assert.ok(Number.isSafeInteger(v) && v >= 0, `${st.nation} stock ${k} overdraft: ${v}`)
  }
}

test('T119 all 19 nation profiles produce structured decision logs, never overdraft, and idempotent retry charges once', () => {
  assert.equal(aiProfiles.length, 19)

  // Verify openCampaign initializes compact AI state for all non-player nations on both 1029 and 1096
  const s1029 = openCampaign(scenario('GAU', 1029, 7), 't119-1029')
  assert.deepEqual(s1029.civic.ai.order, ['LEI', 'URS', 'VIC'])
  assert.equal(Object.hasOwn(s1029.civic.ai.nations, 'GAU'), false)

  const s1096 = openCampaign(scenario('URS', 1096, 7), 't119-1096')
  assert.equal(s1096.civic.ai.order.length, 17)
  assert.equal(Object.hasOwn(s1096.civic.ai.nations, 'URS'), false)

  const requiredKeys = [
    'nation', 'treasury', 'pp', 'stability', 'goodwill', 'seats', 'support',
    'focus', 'completed', 'flags', 'policies', 'research', 'stock', 'cities',
    'debt', 'deficitMonths', 'receipts', 'log'
  ]
  for (const nation of s1096.civic.ai.order) {
    const st = s1096.civic.ai.nations[nation]
    for (const key of requiredKeys) {
      assert.ok(Object.hasOwn(st, key), `${nation} missing key ${key}`)
    }
    assert.ok(Array.isArray(st.cities) && st.cities.length > 0)
    assert.equal(typeof st.cities[0], 'string', 'cities should remain compact IDs, not cloned city objects')
  }

  // Evaluate all 19 nation profiles and verify log structure, no overdraft, and idempotent replay
  for (const profile of aiProfiles) {
    const map = profile.nation === 'GAU' ? 1029 : 1096
    const otherActor = map === 1029 ? 'LEI' : (profile.nation === 'URS' ? 'KAZ' : 'URS')
    const s = openCampaign(scenario(otherActor, map, 100), 't119-' + profile.nation)

    const res = evaluatePolitics(s, profile.nation)
    assert.equal(res.nation, profile.nation)
    assert.equal(res.seed, 100)
    assert.deepEqual(res.weights, profile.weights)
    assert.ok(Array.isArray(res.candidates) && res.candidates.length > 0 && res.candidates.length <= 12)
    assert.ok(Array.isArray(res.rejected))
    assert.ok(res.selected && res.selected.kind && res.selected.target)
    assert.ok(res.receipt && res.receipt.id && res.receipt.status === 'committed')

    const st = s.civic.ai.nations[profile.nation]
    assertNoOverdraft(st)
    assert.equal(st.log.length, 1)

    // Idempotent retry with the same key charges zero additional PP/cash/stock
    const snapBefore = structuredClone(st)
    const replay = submit(s, profile.nation, res.selected, res.receipt.id)
    assert.equal(replay.accepted, true)
    assert.equal(replay.replayed, true)
    assert.deepEqual(replay.receipt, res.receipt)
    assert.deepEqual(replay.cost, {pp: 0, cash: 0, stock: {}})
    assert.equal(st.pp, snapBefore.pp)
    assert.equal(st.treasury, snapBefore.treasury)
    assert.deepEqual(st.stock, snapBefore.stock)
  }
})

test('T119 three snapshots (famine, deficit, prosperity) make distinct rational choices matching design spec', () => {
  // 1. FAMINE snapshot: food critically below need -> emergency food beats luxury spending;
  //    when food is sufficient but supply < supplyReserve -> REC05 supply conversion beats luxury spending.
  {
    const s = openCampaign(scenario('LEI', 1096, 11), 't119-famine')
    const st = s.civic.ai.nations.URS
    st.stock.food = 0
    st.stock.supply = 0
    st.treasury = 50_000
    const obs = observe(s, 'URS')
    assert.equal(obs.famine, true)

    const res = evaluatePolitics(s, 'URS')
    assert.equal(res.regime, 'famine')
    assert.equal(res.selected.kind, 'budget')
    assert.equal(res.selected.target, 'EMERGENCY_FOOD')
    assert.ok(st.stock.food > 0, 'famine emergency food purchase should replenish food stock')
    assertNoOverdraft(st)

    // Sub-case: ample food, but supply < supplyReserve -> prioritize REC05 supply synthesis
    const s2 = openCampaign(scenario('LEI', 1096, 11), 't119-supply-reserve')
    const st2 = s2.civic.ai.nations.URS
    st2.stock.food = 1000
    st2.stock.supply = 1 // below URS supplyReserve = 8
    const res2 = evaluatePolitics(s2, 'URS')
    assert.equal(res2.regime, 'famine')
    assert.equal(res2.selected.kind, 'produce')
    assert.equal(res2.selected.target, 'REC05')
    assert.equal(st2.stock.supply, 5)
    assert.equal(st2.stock.food, 998)
    assertNoOverdraft(st2)
  }

  // 2. DEFICIT snapshot: deficit streak >= 3 & low treasury -> austerity/taxation/restraint, curtails high-cost build
  {
    const s = openCampaign(scenario('LEI', 1096, 22), 't119-deficit')
    const st = s.civic.ai.nations.VIC
    st.deficitMonths = 3
    st.treasury = 400
    st.projects.push({id:'P1', type:'CIV', cost:{cash:2400, steel:5, timber:6, ip:18}, turns:12, created:1, status:'施工', spent:0, ended:null})
    const obs = observe(s, 'VIC')
    assert.equal(obs.deficit, true)

    const res = evaluatePolitics(s, 'VIC')
    assert.equal(res.regime, 'deficit')
    assert.equal(res.selected.kind, 'budget')
    assert.equal(res.selected.target, 'AUSTERITY')
    assert.equal(st.projects[0].status, '暂停', 'austerity should pause active construction')
    assert.ok(st.treasury === 400, 'deficit austerity should not spend scarce treasury')
    // Expensive cash construction must be rejected or penalized below austerity
    const civBuild = res.candidates.find(c => c.kind === 'build' && c.target === 'CIV')
    if (civBuild) assert.ok(civBuild.gain < res.selected.gain)
    else assert.ok(res.rejected.some(r => r.kind === 'build' && r.target === 'CIV'))
    assertNoOverdraft(st)
  }

  // 3. PROSPERITY snapshot: healthy food, supply, treasury, 0 deficit -> advances preferredBranch focus / technology / industry
  {
    const s = openCampaign(scenario('LEI', 1096, 33), 't119-prosperity')
    const st = s.civic.ai.nations.COL // COL: preferredBranch COL_F3, technology [COL_T1, COL_T2]
    st.stock.food = 5000
    st.stock.supply = 500
    st.treasury = 100_000
    st.deficitMonths = 0

    // Turn 1: advances preferredBranch prerequisite COL_F1
    const r1 = evaluatePolitics(s, 'COL')
    assert.equal(r1.regime, 'prosperity')
    assert.equal(r1.selected.kind, 'focus')
    assert.equal(r1.selected.target, 'COL_F1')
    assert.equal(st.focus.id, 'COL_F1')

    // Turn 2 while focus slot is busy: advances national technology COL_T1
    s.turn = 2
    const r2 = evaluatePolitics(s, 'COL')
    assert.equal(r2.regime, 'prosperity')
    assert.equal(r2.selected.kind, 'research')
    assert.equal(r2.selected.target, 'COL_T1')
    assert.ok(st.research.slots.includes('COL_T1'))

    // After COL_F1 completes, advances preferredBranch COL_F3 (not COL_F2)
    st.completed.push('COL_F1')
    st.flags.push('COL_F1.done')
    st.focus = null
    s.turn = 14
    const r3 = evaluatePolitics(s, 'COL')
    assert.equal(r3.selected.kind, 'focus')
    assert.equal(r3.selected.target, 'COL_F3')
    assertNoOverdraft(st)
  }
})

test('T119 illegal, unaffordable, exclusive, and low-support (<30) candidates are rejected with zero state mutation', () => {
  const s = openCampaign(scenario('LEI', 1096, 55), 't119-rejects')
  const st = s.civic.ai.nations.URS

  const checkZeroMutation = (cand, expectedReasonPattern, key) => {
    const before = structuredClone(st)
    const q = quote(s, 'URS', cand)
    assert.equal(q.accepted, false, `expected quote reject for ${JSON.stringify(cand)}`)
    assert.match(q.reason, expectedReasonPattern)
    const sub = submit(s, 'URS', cand, key)
    assert.equal(sub.accepted, false)
    assert.match(sub.reason, expectedReasonPattern)
    assert.deepEqual(st, before, `rejected candidate mutated state: ${JSON.stringify(cand)}`)
  }

  // 1. Illegal prerequisite focus (URS_F4 requires URS_F2)
  checkZeroMutation({kind:'focus', target:'URS_F4'}, /需完成 URS_F2/, 'rej-prereq')

  // 2. Wrong nation focus
  checkZeroMutation({kind:'focus', target:'KAZ_F1'}, /非本国国策/, 'rej-nation')

  // 3. Exclusive focus (URS_F3 when URS_F2 is completed)
  st.completed.push('URS_F1', 'URS_F2')
  checkZeroMutation({kind:'focus', target:'URS_F3'}, /互斥 URS_F2/, 'rej-excl')

  // 4. Unaffordable treasury (build CIV with 0 cash) and unaffordable PP (focus URS_F4 with 0 PP)
  st.treasury = 0
  checkZeroMutation({kind:'build', target:'CIV'}, /资金不足/, 'rej-cash')
  st.pp = 0
  checkZeroMutation({kind:'focus', target:'URS_F4'}, /政治点不足/, 'rej-pp')

  // 5. Low council support (<30) blocks policy; 30..44 requires +10 negotiation PP
  st.pp = 100
  st.support = [20, 20, 20] // weighted support = 20 < 30
  checkZeroMutation({kind:'policy', target:'P01', negotiate:true}, /支持不足 30/, 'rej-support-low')

  st.support = [35, 35, 35] // weighted support = 35 (needs negotiate: true and +10 PP)
  checkZeroMutation({kind:'policy', target:'P01', negotiate:false}, /需支付 10 点谈判/, 'rej-negotiate-flag')
  st.pp = 15 // P01 costs 10 + 10 = 20 > 15
  checkZeroMutation({kind:'policy', target:'P01', negotiate:true}, /政治点不足/, 'rej-negotiate-pp')

  // Verify evaluatePolitics also logs rejected candidates cleanly without mutation
  st.pp = 30
  const custom = [
    {id:'focus:URS_F3', kind:'focus', target:'URS_F3'},
    {id:'policy:P01', kind:'policy', target:'P01', negotiate:false},
    {id:'research:T04', kind:'research', target:'T04'}
  ]
  const res = evaluatePolitics(s, 'URS', {candidates: custom, idempotencyKey:'rej-log'})
  assert.ok(res.rejected.some(r => r.target === 'URS_F3' && /互斥/.test(r.reason)))
  assert.ok(res.rejected.some(r => r.target === 'P01' && /10 点谈判/.test(r.reason)))
  assert.equal(res.selected.target, 'T04')
})

test('T119 same-seed determinism, save/reload parity, player-only apply guard, and accounts isolation', () => {
  const create = ordersFrom(openCampaign, true)
  const scA = scenario('URS', 1096, 12345)
  const scB = scenario('URS', 1096, 12345)

  const w1 = create(scA, 't119-det')
  const w2 = create(scB, 't119-det')

  // Advance 18 turns (3 months) with real engine finishTurn
  for (let t = 2; t <= 19; t++) {
    w1.advance(t)
    w2.advance(t)
  }

  const snap1 = w1.snapshot()
  const snap2 = w2.snapshot()
  assert.deepEqual(snap1.civic.ai, snap2.civic.ai, 'same seed must yield identical s.civic.ai state and logs')
  assert.ok(snap1.civic.ai.logs.length > 0)
  for (const nation of snap1.civic.ai.order) {
    assertNoOverdraft(snap1.civic.ai.nations[nation])
  }

  // Save checkpoint & reload via ordersFrom(openCampaign, true) -> identical s.civic.ai and player accounts
  const journal = JSON.parse(w1.checkpoint())
  const reloaded = create(journal.scenario, journal.gameId, journal)
  const snapReloaded = reloaded.snapshot()
  assert.deepEqual(snapReloaded.civic.ai, snap1.civic.ai, 'checkpoint save/reload must reproduce identical s.civic.ai')
  assert.deepEqual(reloaded.accounts(), w1.accounts(), 'player accounts must remain isolated and unchanged')

  // Player-only apply(r) guard & read-only domainOrder guard
  const nonPlayerReq = {
    schema: 6,
    gameId: journal.gameId,
    map: 1096,
    actor: 'KAZ',
    kind: 'Reserve',
    turn: w1.view().turn,
    phase: 'orders',
    expectedRevision: w1.view().revision,
    idempotencyKey: 'ai-breach-1',
    body: {account: 'KAZ01', quantity: 1}
  }
  const denied = w1.submit(nonPlayerReq)
  assert.equal(denied.accepted, false)
  assert.equal(denied.reason, 'NO_RIGHT')

  const aiOrderAttempt = w1.submit(w1.operation('National', {domain:'ai', city:'URS01', action:'hack'}))
  assert.equal(aiOrderAttempt.accepted, false)
  assert.match(aiOrderAttempt.reason, /只读事务/)

  // Verify observe & score export contract directly
  const obs = observe(snap1, 'KAZ')
  const prof = ai.view(snap1, null, {nation:'KAZ'}).profile
  const cands = candidates(obs, prof)
  assert.ok(cands.length <= 12)
  const scored = score(obs, cands[0], prof, snap1.seed, snap1.turn)
  assert.ok(typeof scored.gain === 'number' && typeof scored.weight === 'number' && scored.weight > 0)
})
