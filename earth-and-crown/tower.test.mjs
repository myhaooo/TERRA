import test from 'node:test'
import assert from 'node:assert/strict'
import {createOrders,openCampaign} from './warehouse.mjs'
import {domainOrder} from './domains.mjs'
import {execute} from './vendor/dot/commands.mjs'
import {scan,table} from './events.mjs'
import {settle} from './decisions.mjs'
import {point,observe,opponents} from './maneuver.mjs'
import {post} from './production.mjs'
import {damageTower,occupyTower,changeOwner,networkParts} from './tower-grid.mjs'
import {types} from './forces.mjs'
import {travel,operate} from './freight.mjs'
import {forecast} from './weather.mjs'

const start = actor => ({actor,map:1029,epoch:[1029,8,1],seed:1})
function prepare(actor,turn) {
  const s = openCampaign(start(actor),'v7')
  s.turn = turn
  s.sky = forecast(s)
  return s
}
function approach(s,id) {
  const g = opponents(s).find(g=>g.actor==='GAU')
  g.position = point(s,id)
  g.at = id
  return g
}
function request(s,choice,city) {
  const event=choice.split('.')[0]
  scan(s,table.get(event).trigger.phase)
  assert.ok(s.civic.events.queue.includes(event),choice)
  return {schema:6,gameId:s.gameId,map:s.map,actor:s.actors[0],kind:'National',phase:s.phase,turn:s.turn,
    expectedRevision:s.revision,idempotencyKey:choice,body:{domain:'events',action:'decide',city,event,choice}}
}

// Exercise the production command shell against a V7 opening with a controlled front.
function exercise(s,choice,key,city='L1') {
  const r = request(s,choice,city)
  const snapshot = JSON.stringify(s)
  const row = table.get(r.body.event).choices.find(c=>c.id===choice)
  const command = row.effects.find(x=>x.key===key)
  const args = command.args
  try {
    for (const invalid of [[],args.map((a,i)=>i===0 ? (typeof a==='string'?'T99':a+1) : a)]) {
      command.args = invalid
      const rejected = execute(s,r,domainOrder)
      assert.equal(rejected.accepted,false)
      assert.match(rejected.reason,/参数或事件目标/)
    }
  } finally { command.args=args }
  const denied=execute(s,{...r,actor:'VIC'},domainOrder)
  assert.equal(denied.accepted,false)
  const rollback = execute(s,r,(draft,req,id)=>{
    domainOrder(draft,req,id)
    post(draft,draft.civic.cities[city],'energy',-99999,'越界扣减')
  })
  assert.equal(rollback.accepted,false)
  assert.match(rollback.reason,/库存/)
  assert.equal(JSON.stringify(s),snapshot)
  const result = execute(s,r,domainOrder)
  assert.ok(result.accepted,result.reason)
  const repeated = execute(result.state,r,domainOrder)
  assert.ok(repeated.replayed)
  assert.deepEqual(repeated.receipt,result.receipt)
  assert.equal(repeated.state.history.length,1)
  assert.equal(JSON.stringify(s),snapshot)
  return result.state
}
test('T054 A02.B shields exactly one hit under threat',()=>{
  const s=prepare('LEI',4)
  approach(s,'L2')
  const next=exercise(s,'A02.B','shield')
  damageTower(next,'T3')
  assert.ok(!next.civic.towers.nodes.T3.broken)
  damageTower(next,'T3')
  assert.ok(next.civic.towers.nodes.T3.broken)
})
test('T054 A03.B targets the first intact occupied tower and locks repair for 12 turns',()=>{
  const s=prepare('GAU',18)
  const g=s.civic.forces.groups[0]
  g.order={stance:'attack'}
  for (const id of ['T2','T4']) {
    g.at=id
    g.position=point(s,id)
    occupyTower(s,g)
  }
  const next=exercise(s,'A03.B','breakTower','G4')
  assert.equal(next.civic.towers.nodes.T2.repairFrom,30)
  assert.ok(!next.civic.towers.nodes.T4.broken)
})
test('T054 A05.A current sightings, 30% of max and one energy debit',()=>{
  const s=prepare('LEI',25)
  const g=approach(s,'T1')
  observe(s,g.position)
  const before=s.ledger.balances.L1.energy
  const u=g.units[0]
  u.hp-=5
  const next=exercise(s,'A05.A','pulse')
  assert.equal(next.ledger.balances.L1.energy,before-4)
  const after=next.civic.maneuver.armies.GAU[0].units[0]
  assert.equal(u.hp-after.hp,Math.round(types.get(u.type).hp*.3))
  assert.ok(after.people<u.people)
  assert.equal(next.civic.combat.log.length,1)
})
test('T054 A05.A civilian warning, no energy debit and replay',()=>{
  const game=createOrders(start('LEI'),'v7')
  for(let turn=2;turn<=25;turn++)game.advance(turn)
  const stock=game.inventory('L1').energy
  const result=game.submit(game.operation('National',{domain:'events',city:'L1',action:'decide',event:'A05',choice:'A05.A'}))
  assert.ok(result.accepted,result.reason)
  assert.match(result.receipt.evidence[0].text,/民用预警/)
  assert.equal(game.inventory('L1').energy,stock)
  game.advance(26)
  const journal=JSON.parse(game.checkpoint())
  const resumed=createOrders(journal.scenario,journal.gameId,journal)
  assert.deepEqual(resumed.economy('L1','events'),game.economy('L1','events'))
  assert.deepEqual(resumed.weather(),game.weather())
})
test('T054 A12.A ships energy once and restores T1 after three turns',()=>{
  const s=prepare('LEI',3)
  approach(s,'L22')
  const stock=s.ledger.balances.L3.energy
  const destination=s.ledger.balances.L1.energy
  const wrong=execute(s,request(s,'A12.A','L3'),domainOrder)
  assert.equal(wrong.accepted,false)
  assert.match(wrong.reason,/以东/)
  const next=exercise(s,'A12.A','towerOff')
  assert.equal(next.ledger.balances.L3.energy,stock-4)
  assert.equal(next.ledger.balances['@cargo'].energy,4)
  assert.equal(next.freight.shipments.reduce((sum,t)=>sum+t.quantity,0),4)
  for(const turn of [3,4,5,6]){
    next.turn=turn
    assert.equal(networkParts(next).flat().includes('T1'),turn===6)
    travel(next)
  }
  for(let turn=7;turn<=80&&next.freight.shipments.some(t=>t.status==='moving');turn++){
    next.turn=turn
    next.sky=forecast(next)
    travel(next)
  }
  for(const {shipmentId} of next.freight.shipments){
    operate(next,{kind:'Receive',body:{shipmentId}},'sign-'+shipmentId)
  }
  assert.equal(next.ledger.balances.L1.energy,destination+4)
  assert.equal(next.ledger.balances.L3.energy,stock-4)
  assert.equal(next.ledger.balances['@cargo'].energy,0)
})
test('T054 A19.A delayed repair checks control and can retry, A45.A is warning only',()=>{
  const s=prepare('LEI',20)
  damageTower(s,'T2')
  const next=exercise(s,'A19.A','repairTower')
  next.turn=23
  scan(next,'beforeOrders')
  assert.ok(next.civic.towers.nodes.T2.broken)
  changeOwner(next,'T2','GAU')
  next.turn=24
  scan(next,'beforeOrders')
  assert.match(next.civic.events.delayed[0].wait,/无权/)
  changeOwner(next,'T2','LEI')
  next.turn++
  settle(next,table)
  settle(next,table)
  assert.ok(!next.civic.towers.nodes.T2.broken)
  assert.equal(next.civic.towers.log.length,1)
  const late=prepare('LEI',131)
  damageTower(late,'T4')
  late.civic.cities.L1.factory={civil:2_000_000}
  const partial=exercise(late,'A45.A','repairTower')
  assert.equal(partial.civic.cities.L1.factory.civil,0)
  partial.turn+=6
  settle(partial,table)
  assert.ok(partial.civic.towers.nodes.T4.warningOnly)
  assert.ok(!networkParts(partial).flat().includes('T4'))
})
test('T054 A19.B bypass lasts eight turns at most and is lost with either endpoint',()=>{
  const s=prepare('LEI',20)
  damageTower(s,'T7')
  const next=exercise(s,'A19.B','link')
  assert.equal(networkParts(next)[0].length,7)
  next.turn=28
  assert.equal(networkParts(next)[0].length,6)
  next.turn=21
  changeOwner(next,'T8','GAU')
  changeOwner(next,'T8','LEI')
  assert.equal(next.civic.towers.links.length,0)
})
import {manufacture} from './production.mjs'
import {maneuver} from './maneuver.mjs'
import {signalDelay} from './tower-grid.mjs'
import {readFileSync} from 'node:fs'
test('T055 A37.B one southern link, energy credited only once and thaw',()=>{
  const s=prepare('LEI',98)
  const before=s.ledger.balances.L2.energy
  const next=exercise(s,'A37.B','winterLinkLoss','L2')
  assert.equal(next.ledger.balances.L2.energy,before+3)
  assert.deepEqual(networkParts(next).map(p=>p.length),[7,1])
  next.sky.temperature=2
  assert.equal(networkParts(next)[0].length,8)
  next.turn=170
  next.sky=forecast(next)
  assert.equal(networkParts(next)[0].length,8)
  changeOwner(s,'T7','GAU')
  const failure=execute(s,request(s,'A37.B','L2'),domainOrder)
  assert.equal(failure.accepted,false)
  assert.equal(s.ledger.balances.L2.energy,before)
})
test('T055 actual second winter, storage, saved game and restoration',()=>{
  const snapshot=JSON.parse(readFileSync('golden/T055/LEI-98.json','utf8'))
  const w=createOrders(snapshot.journal.scenario,snapshot.campaignId,snapshot.journal)
  const act=city=>w.submit(w.operation('National',{domain:'events',action:'decide',event:'A37',choice:'A37.B',city}))
  assert.match(act('L1').reason,/仓容不足/)
  const before=w.inventory('L2').energy
  assert.ok(act('L2').accepted)
  const journal=JSON.parse(w.checkpoint())
  const replay=createOrders(journal.scenario,journal.gameId,journal)
  assert.equal(replay.inventory('L2').energy,before+3)
  assert.deepEqual(replay.economy('L2','towers').cut,['T5','T7'])
  for(let turn=99;turn<=115;turn++)replay.advance(turn)
  assert.equal(replay.economy('L2','towers').parts[0].length,8)
  assert.equal(replay.economy('L2','towers').cut,null)
})
test('T055 C02.A six industrial units for a six-turn early warning, no second pulse',()=>{
  const s=prepare('LEI',165)
  damageTower(s,'T2')
  const denied=execute(s,request(s,'C02.A','L1'),domainOrder)
  assert.match(denied.reason,/工时不足/)
  for(const id of ['L1','L2']){
    const c=s.civic.cities[id]
    c.plan=['REC01']
    manufacture(s,c)
  }
  const next=exercise(s,'C02.A','civilWarn')
  const cities=next.civic.cities
  assert.equal(cities.L1.factory.civil+cities.L2.factory.civil,2_000_000)
  assert.equal(next.civic.towers.service.station,'T2')
  next.turn=183
  const sky=forecast(next)
  assert.equal(sky.warning,6)
  assert.ok(sky.events.some(e=>e.start-next.turn===6 && e.kind==='春融落石'))
  assert.ok(!networkParts(next).flat().includes('T2'))
  assert.equal(signalDelay(next),1)
  changeOwner(next,'T2','GAU')
  assert.equal(forecast(next).warning,3)
  assert.ok(!forecast(next).events.some(e=>e.kind==='春融落石'))
})
test('T055 C02.B restores dispatch speed at a damaged relay for three energy',()=>{
  const s=prepare('LEI',165)
  damageTower(s,'T4')
  const g=s.civic.forces.groups[1]
  const start=[...g.position]
  const energy=s.ledger.balances.L1.energy
  maneuver.order(s,{action:'move',city:'L1',group:g.id,target:[225,85]},'march')
  assert.equal(signalDelay(s),1)
  const next=exercise(s,'C02.B','militaryLink')
  assert.equal(next.ledger.balances.L1.energy,energy-3)
  assert.equal(signalDelay(next),0)
  assert.equal(forecast(next).warning,3)
  maneuver.turn(s)
  maneuver.turn(next)
  assert.deepEqual(g.position,start)
  assert.deepEqual(next.civic.forces.groups[1].position,[225,85])
  changeOwner(next,'T4','GAU')
  assert.equal(signalDelay(next),1)
})
