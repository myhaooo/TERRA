// Run with Node 24: node --test audit/v10/old-saves.mjs
// Generate journals only through the frozen T122 build. No save or game files are edited.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createOrders as before} from '../../work/v10/base/earth-and-crown/warehouse.mjs'
import {createOrders as current} from '../../earth-and-crown/warehouse.mjs'

const panel = (w, mode) => w.economy(w.view().account, mode)
const focus = w => panel(w, 'focus')
const remaining = w => focus(w).current ? focus(w).current.end - w.view().turn : 0
const start = (w, id) => w.operation('National', {
  domain: 'focus', action: 'start', city: w.view().account, id
})

function original(actor) {
  const war = actor === 'GAU'
  const map = war ? 1029 : 1096
  return before({map, epoch: [map, war ? 8 : 11, 1], actor, seed: 1,
    name: war ? '四国战争' : '泰拉大陆'}, 'old-save-' + actor)
}

function issue(w, command) {
  const result = w.submit(command)
  assert.ok(result.accepted && !result.replayed, result.reason)
}

function advance(w, count) {
  for (let i = 0; i < count; ++i) w.advance(w.view().turn + 1)
}

function compare(old, restored, completed, turnsLeft) {
  assert.deepEqual(JSON.parse(restored.checkpoint()), JSON.parse(old.checkpoint()))
  assert.deepEqual(restored.accounts(), old.accounts()) // treasury, all city stocks, holds and flows
  assert.deepEqual(restored.view(), old.view())
  assert.deepEqual(panel(restored, 'budget'), panel(old, 'budget'))
  const gov = panel(restored, 'council'), prior = panel(old, 'council')
  assert.deepEqual(prior.completed, completed)
  for (const k of ['completed', 'flags', 'pp', 'permanent', 'goodwill', 'focus'])
    assert.deepEqual(gov[k], prior[k], k)
  assert.equal(remaining(old), turnsLeft)
  assert.equal(remaining(restored), turnsLeft)
  const actual = focus(restored), expected = focus(old)
  assert.deepEqual(actual.current, expected.current)
  assert.deepEqual(actual.reports, expected.reports)
  assert.deepEqual(actual.reports.map(r => r.id), completed)
}

function replay(old, completed, turnsLeft) {
  const journal = JSON.parse(old.checkpoint())
  const restored = current(journal.scenario, journal.gameId, journal)
  compare(old, restored, completed, turnsLeft)
  // Re-sending historical commands must return the existing receipts without any new effects.
  for (const [i, command] of journal.requests.entries()) {
    const result = restored.submit(command)
    assert.ok(result.accepted && result.replayed)
    assert.deepEqual(result.receipt, journal.history[i])
  }
  compare(old, restored, completed, turnsLeft)
  return restored
}

function rejected(w, id, reason) {
  const result = w.submit(start(w, id))
  assert.equal(result.accepted, false)
  assert.match(result.reason, reason)
}

for (const actor of ['GAU', 'URS']) {
  test(actor + ' mid-F1 journal resumes once' + (actor === 'URS' ? ' with supply held' : ''), () => {
    const old = original(actor), id = actor + '_F1'
    issue(old, start(old, id))
    advance(old, 6)
    if (actor === 'URS') issue(old, old.request('Reserve', 5))
    const restored = replay(old, [], 6)
    for (const w of [old, restored]) {
      if (actor === 'URS') {
        assert.equal(w.view().pending, 5)
        assert.equal(w.accounts().rows[w.view().account].held.supply, 5)
        issue(w, w.request('Withdraw'))
      }
      advance(w, 6)
      assert.equal(focus(w).reports[0].credited, 8)
      advance(w, 1)
    }
    rejected(restored, id, /已完成/)
    compare(old, restored, [id], 0)
  })
}

for (const branch of [2, 3]) {
  test('GAU F' + branch + ' → F' + (branch + 2) + ' exclusion and single delivery', () => {
    const old = original('GAU'), completed = [], excluded = 'GAU_F' + (5 - branch)
    let restored
    for (const step of [1, branch, branch + 2]) {
      const id = 'GAU_F' + step
      issue(old, start(old, id))
      advance(old, remaining(old))
      completed.push(id)
      if (step === 1) continue
      restored = replay(old, completed, 0)
      rejected(restored, excluded, /互斥/)
      rejected(restored, id, /已完成/)
      compare(old, restored, completed, 0)
    }
    const report = focus(restored).reports.at(-1)
    if (branch === 2) {
      assert.deepEqual(report.deliveries, [{key: 'supply', n: 8, status: '入库 G2'}])
      const grants = restored.trace('G2', 'supply').filter(e => e.type.includes('国策 GAU_F4'))
      assert.deepEqual(grants.map(e => e.quantity), [8])
    } else {
      // V7 starts at the credit cap. Check the single recorded grant and the uncapped goodwill.
      assert.deepEqual(report.deliveries, [{key: 'credit', n: 4, status: '登记'}])
      assert.equal(panel(restored, 'budget').credit, 100)
      assert.equal(report.applied.goodwill, 4)
    }
    advance(old, 1)
    advance(restored, 1)
    compare(old, restored, completed, 0)
    assert.deepEqual(focus(restored).reports.at(-1), report)
    // Both original branches must still lead to F6. Resume its final turn,
    // compare the real delivery and reject another award after a second reload.
    const finalId = 'GAU_F6'
    issue(old, start(old, finalId))
    advance(old, remaining(old) - 1)
    const finalTurn = replay(old, completed, 1)
    advance(old, 1)
    advance(finalTurn, 1)
    completed.push(finalId)
    compare(old, finalTurn, completed, 0)
    const after = replay(old, completed, 0)
    rejected(after, finalId, /已完成/)
    compare(old, after, completed, 0)
  })
}
