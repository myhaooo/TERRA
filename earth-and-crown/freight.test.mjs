import test from 'node:test'
import assert from 'node:assert/strict'
import {createOrders} from './warehouse.mjs'
import {world} from './freight.mjs'
const game=(map=1029,actor='GAU',seed=73)=>createOrders({map,actor,seed,epoch:map===1029?[1029,8,1]:[1096,11,1]},'test')
function reload(w){
  const raw=JSON.parse(w.checkpoint())
  return createOrders(raw.scenario,raw.gameId,raw)
}
function act(w,kind,body){
  const r=w.operation(kind,body)
  const result=w.submit(r)
  assert.equal(result.accepted,true,result.reason)
  assert.ok(w.submit(r).replayed)
  return result.receipt
}
const next=w=>w.advance(w.view().turn+1)
const send=(w,source,target,quantity=1,opts={})=>act(w,'Send',{source,target,quantity,...opts})
test('T016 E01 one debit, 3 lines, correct receipts after replay',()=>{
  let w=game()
  assert.ok(w.submit(w.request('Reserve',12)).accepted)
  assert.ok(w.submit(w.request('Lock')).accepted)
  const hold=w.freight().held[0]
  act(w,'Dispatch',hold)
  assert.equal(w.submit(w.operation('Dispatch',hold)).accepted,false)
  assert.deepEqual([w.view().stock,w.view().reserved,w.freight().inTransit],[9,0,12])
  for(let i=0;i<12;i++){
    next(w)
    for(const s of w.freight().shipments.filter(x=>x.status==='arrived')){
      act(w,'Receive',s)
      assert.equal(w.submit(w.operation('Receive',s)).accepted,false)
    }
    const {received,inTransit}=w.freight()
    assert.equal(w.view().stock+received+inTransit,21)
    if(i===4)w=reload(w)
  }
  assert.equal(w.freight().received,12)
})
test('T016 49 tiles, paused, reload at 48, atomic rejection, real city stock',()=>{
  let w=game()
  const start=w.inventory('G18').supply
  const initial=w.checkpoint()
  assert.equal(w.submit(w.operation('Send',{source:'G1',target:'L2',quantity:1})).reason,'NO_RIGHT')
  assert.equal(w.checkpoint(),initial)
  send(w,'G1','G18')
  const key={shipmentId:'S1'}
  act(w,'Pause',key)
  next(w)
  assert.equal(w.freight().shipments[0].pathIndex,0)
  act(w,'Resume',key)
  for(let i=0;i<8;i++)next(w)
  assert.equal(w.freight().shipments[0].pathIndex,48)
  assert.equal(w.submit(w.operation('Receive',key)).accepted,false)
  w=reload(w);next(w)
  act(w,'Receive',key)
  assert.equal(reload(w).inventory('G18').supply,start+1)
  const j=JSON.parse(w.checkpoint())
  j.freight.shipments[0].quantity++
  assert.throws(()=>createOrders(j.scenario,j.gameId,j),/运输记录/)
})

import rules from './content/v7/traffic.json' with {type:'json'}
import {batches,traffic} from './traffic.mjs'
test('T017 shared bottleneck both ways, stable queues, blocked then restored',()=>{
  const r=world(1029).net.plan('B4','L27')
  assert.deepEqual(batches(r,12,traffic(1029,1)),[3,3,3,3])
  rules[1029].changes=[{road:'FR0740',start:1,until:35,capacity:3},{road:'FR0740',closed:true,start:2,until:3}]
  try{
    let w=game()
    send(w,'DGAU01','G13',12,{cargo:'food'})
    send(w,'G13','DGAU01',3)
    next(w)
    assert.deepEqual(w.freight().shipments.map(s=>s.pathIndex),[0,0,0,0,6])
    assert.equal(w.freight().shipments[0].wait,'民用排队')
    next(w);next(w);w=reload(w)
    assert.equal(w.freight().shipments[4].wait,'封路截停')
    for(let i=0;i<31;i++){
      const before=w.freight().shipments
      next(w)
      const moved=w.freight().shipments.filter((s,i)=>s.pathIndex>before[i].pathIndex)
      assert.ok(moved.reduce((n,s)=>n+s.quantity,0)<=3)
    }
    for(const s of w.freight().shipments)act(w,'Receive',{shipmentId:s.shipmentId})
    assert.deepEqual([w.freight().inTransit,w.freight().received],[0,15])
  }finally{rules[1029].changes=[]}
})
test('T017 detour preserves travelled cells, pays for withdrawal and cannot repeat it',()=>{
  const w=game()
  send(w,'G1','G18')
  next(w)
  act(w,'Reroute',{shipmentId:'S1'})
  assert.equal(w.freight().shipments[0].totalTravel,6)
  next(w)
  assert.equal(w.freight().shipments[0].totalTravel,12)
  assert.equal(reload(w).freight().shipments[0].pathIndex,6)
})

test('T018 G03/G05 rail threshold, shared track, no duplicate travel across reload',()=>{
  assert.equal(world(1029).net.stats().rail,0)
  assert.equal(world(1096).net.stats().rail,177)
  assert.equal(game().preview({mode:'rail',source:'G1',target:'G18',quantity:1}).reason,'NO_RAIL')
  rules[1096].changes=[{road:'XR0273',damage:49,start:1,until:2},{road:'XR0273',damage:50,start:3,until:20}]
  try{
    let w=game(1096,'URS')
    assert.equal(w.submit(w.operation('LayRail',{road:'XR0273'})).accepted,false)
    send(w,'URS02','URS12',7,{mode:'rail'})
    send(w,'URS12','URS02',7,{mode:'rail'})
    next(w)
    assert.deepEqual(w.freight().shipments.map(s=>s.pathIndex),[0,0])
    next(w)
    assert.deepEqual(w.freight().shipments.map(s=>s.pathIndex),[15,0])
    next(w);w=reload(w)
    assert.deepEqual(w.freight().shipments.map(s=>[s.pathIndex,s.wait]),[[15,'停轨换公路'],[0,'停轨换公路']])
    next(w)
    assert.equal(w.freight().shipments[0].totalTravel,16)
    for(let i=0;i<4;i++)next(w)
    assert.deepEqual(w.freight().shipments.map(s=>s.totalTravel),[16,16])
  }finally{rules[1096].changes=[]}
})

import {maritime,sailing} from './sea.mjs'
test('T019 SEA2 reverse, blockade, days across month, permissions and layers',()=>{
  const ruleset=rules[1096]
  const trip={source:'IBR07',target:'IBR02',mode:'sea',quantity:1,cargo:'food'}
  let w=game(1096,'IBR')
  assert.equal(w.preview(trip).reason,'SEA_LOCKED')
  assert.deepEqual(maritime(1096,1,'IBR').layers[1].missing,['地下联络许可'])
  assert.equal(maritime(1029,1,'GAU').routes.length,0)
  ruleset.unlocks=['SEA2','light','treaty','survey','B18'].map(id=>({actor:'IBR',id,start:1,until:21}))
  ruleset.changes=[{port:'IBR02',closed:true,start:7,until:7}]
  try{
    assert.ok(maritime(1096,1,'IBR').layers.every(x=>!x.missing.length))
    assert.ok(maritime(1096,1,'URS').layers.every(x=>x.missing.length))
    const state={map:1096,turn:4,actors:['IBR'],epoch:[1096,11,1]}
    const out=sailing(state,'IBR07','IBR02')
    assert.deepEqual(sailing(state,'IBR02','IBR07').path,out.path.toReversed())
    assert.equal(out.days,9)
    for(let i=0;i<5;i++)next(w)
    act(w,'Send',trip)
    next(w);assert.equal(w.freight().shipments[0].daysLeft,4)
    assert.equal(w.preview(trip).reason,'PORT_CLOSED')
    next(w);w=reload(w)
    assert.equal(w.freight().shipments[0].daysLeft,4)
    next(w)
    const before=w.inventory('IBR02').food
    assert.equal(before,40+3-10)
    act(w,'Receive',{shipmentId:'S1'})
    assert.equal(w.inventory('IBR02').food,before+1)
    assert.equal(w.submit(w.operation('Receive',{shipmentId:'S1'})).accepted,false)
  }finally{ruleset.unlocks=[];ruleset.changes=[]}
})

test('T020 Linz G04, departure cancellation, 46 cells and 12 energy after docking reload',()=>{
  let w=game(1029,'LEI')
  const move={city:'L2',percent:85}
  act(w,'Move',move);next(w);act(w,'CancelMove',move)
  assert.equal(w.inventory('L2').energy,12)
  act(w,'Move',move)
  for(let n=1;n<=27;n++){
    next(w)
    const m=w.motion('L2')
    assert.equal(m.pathIndex,Math.min(46,Math.max(0,(n-2)*2)))
    if(n===26)w=reload(w)
  }
  const m=w.motion('L2')
  assert.deepEqual([m.phase,m.spent,m.energy,m.link],['docked',12,0,'L29'])
  assert.equal(m.manifest.population+m.old.population,83000)
  assert.equal(m.old.produces,false)
  assert.equal(m.manifest.equipment.DEPOT,undefined)
  assert.equal(m.old.buildings.DEPOT,1)
  assert.equal(w.submit(w.operation('Move',move)).accepted,false)
})
test('T020 terrain closure and genuine fuel shortage keep last cell',()=>{
  rules[1029].changes=[{cell:[225,87],closed:true,start:3,until:4}]
  try{
    const w=game(1029,'LEI')
    act(w,'Move',{city:'L2',percent:90})
    send(w,'L2','L3',1,{cargo:'energy'})
    for(let n=1;n<=4;n++)next(w)
    assert.equal(w.motion('L2').pathIndex,1)
    assert.equal(w.motion('L2').wait,'关口封闭')
    for(let n=0;n<28;n++)next(w)
    const m=reload(w).motion('L2')
    assert.deepEqual([m.pathIndex,m.wait,m.energy],[42,'推进能源不足',0])
  }finally{rules[1029].changes=[]}
})

import moves from './content/v7/moves.json' with {type:'json'}
import {candidates} from './relocation.mjs'
test('T021 all 10 original moves retain every step, totals and unique stops',()=>{
  const {sites,grid}=world(1029)
  assert.equal(moves.presets.length,10)
  for(const plan of moves.presets){
    const site=sites.get(plan.id)
    const w=game(1029,site.legal)
    const body={city:site.id,percent:75}
    const q=w.moveQuote(body)
    assert.equal(q.ok,true)
    act(w,'Move',body)
    for(let n=1;n<=q.rounds;n++){
      next(w)
      const m=w.motion(site.id)
      assert.deepEqual(m.position,plan.path[m.pathIndex])
      assert.ok(grid.get(...m.position).passable)
    }
    const m=w.motion(site.id)
    assert.deepEqual([m.position,m.phase,m.link,m.spent],[plan.stop,'docked',plan.via,q.fuel])
    assert.equal(m.manifest.population+m.old.population,site.population)
    const heat=w.weather().heating[site.id]
    assert.equal(m.energy+m.spent+(heat?.energy??0),q.available)
    if(heat)assert.equal(heat.energy+heat.wood/2+heat.missing,heat.demand)
  }
})
test('T021 9 applications, territory, station authorization and blocked hex',()=>{
  const {sites,grid}=world(1096)
  assert.equal(moves.modern.length,9)
  for(const city of moves.modern){
    const w=game(1096,sites.get(city).legal)
    const station=candidates(1096,city)[0]
    const q=w.moveQuote({city,station,percent:75})
    assert.ok(!q.ok&&['NO_RIGHT','候选仓站尚未确认接驳许可','没有合法候选接驳站'].includes(q.reason))
  }
  const w=game(1096,'URS')
  const body={city:'URS01',station:'URS05',percent:70}
  rules[1096].stations=['URS05','VIC02']
  try{
    const q=w.moveQuote(body)
    assert.ok(q.ok)
    assert.equal(w.moveQuote({...body,station:'VIC02'}).ok,false)
    const site=sites.get('URS05')
    rules[1096].changes=grid.neighbors(site.col,site.row).map(cell=>({cell,closed:true,start:1,until:2}))
    assert.equal(w.moveQuote(body).ok,false)
    rules[1096].changes=[]
    act(w,'Move',body)
    for(let i=0;i<q.rounds;i++)next(w)
    const m=reload(w).motion('URS01')
    assert.equal(m.phase,'docked')
    assert.ok(m.path===undefined)
    const path=JSON.parse(w.checkpoint()).freight.moves.URS01.path
    assert.ok(path.every(p=>grid.get(...p).passable&&grid.get(...p).region==='URS'))
  }finally{rules[1096].stations=[];rules[1096].changes=[]}
})
test('T021 cargo already in transit distinguishes fixed station and mobile receiver',()=>{
  let w=game()
  const before=w.inventory('G1').supply
  send(w,'G18','G1',1,{address:'site'})
  send(w,'G18','G1',2,{address:'mobile'})
  next(w)
  act(w,'Move',{city:'G1',percent:90})
  for(let n=0;n<9;n++)next(w)
  assert.deepEqual(w.freight().shipments.map(s=>s.status),['arrived','waiting'])
  act(w,'Receive',{shipmentId:'S1'})
  w=reload(w)
  assert.equal(w.motion('G1').oldStock.supply,1)
  assert.equal(w.inventory('G1').supply,before)
  for(let n=0;n<30;n++)next(w)
  assert.equal(w.freight().shipments[1].station,'G25')
  act(w,'Receive',{shipmentId:'S2'})
  assert.equal(w.inventory('G1').supply,before+2)
  assert.equal(w.motion('G1').oldStock.supply,1)
  assert.equal(w.freight().inTransit,0)
})
