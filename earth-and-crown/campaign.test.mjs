import test from 'node:test'
import assert from 'node:assert/strict'
import {createOrders} from './warehouse.mjs'
import {traffic} from './traffic.mjs'
import {world} from './freight.mjs'
const game=(actor='LEI',map=1029)=>createOrders({map,actor,epoch:[map,map===1029?8:11,1],seed:73},'campaign')
function play(w,n=1){for(let i=0;i<n;i++)w.advance(w.view().turn+1)}
function reload(w){
  const j=JSON.parse(w.checkpoint())
  return createOrders(j.scenario,j.gameId,j)
}
function enact(w,kind,body){
  const cmd=w.operation(kind,body),out=w.submit(cmd)
  assert.ok(out.accepted,out.reason)
  assert.ok(w.submit(cmd).replayed)
  return out.receipt
}
test('T022 warning, overlap, evacuation and repeated load',()=>{
  const w=game(),m=game()
  assert.equal(w.weather().events[0].start,4)
  enact(m,'Move',{city:'L2',percent:100})
  play(w,4);play(m,4)
  const saved=reload(w)
  play(saved,2)
  const impacts=saved.weather().impacts.filter(i=>i.city==='L2')
  assert.equal(impacts.length,1)
  assert.deepEqual([impacts[0].hull,impacts[0].facilities,impacts[0].present],[88,80,83000])
  assert.deepEqual(m.weather().impacts.map(i=>[i.present,i.evacuated]),[[0,83000]])
  assert.deepEqual(reload(saved).weather(),saved.weather())
})
test('T022 calendar, seasonal road closures and heating ledger',()=>{
  const w=game('GAU')
  play(w,24)
  const snow=w.weather()
  assert.equal(snow.season,'冬季')
  assert.ok(snow.snow>0)
  const closed=traffic(1029,25,snow).closures
  assert.equal(world(1029).net.plan('B4','L27',closed).segments.some(s=>s.roadId==='FR0053'),false)
  assert.equal(world(1029).net.plan('G4','T1',closed).distance,49)
  const before=w.inventory('G1')
  play(w,6)
  const jan=w.weather(),heat=jan.heating.G1
  assert.equal(jan.version,snow.version)
  assert.equal(heat.energy+heat.wood/2+heat.missing,heat.demand)
  assert.equal(before.energy-w.inventory('G1').energy,heat.energy)
  const admitted=w.accounts().rows.G1.flows.filter(f=>f.turn===30&&f.key==='timber'&&f.reason==='产出入库').reduce((n,f)=>n+f.n,0)
  assert.equal(before.timber+admitted-w.inventory('G1').timber,heat.wood)
  assert.equal(w.trace('G1','timber').filter(t=>t.type==='消耗').reduce((n,t)=>n+t.quantity,0),heat.wood)
  assert.ok(jan.cold>0&&jan.beds>0)
  assert.deepEqual(reload(w).inventory('G1'),w.inventory('G1'))
  play(w,12)
  assert.equal(w.weather().season,'春季')
  assert.equal(w.weather().version,jan.version+1)
})

import civic from './content/v7/civic.json' with {type:'json'}
import {openAccounts,accounts} from './civic.mjs'
import {openingStock} from './freight.mjs'
test('T024 22 real orders, 869 accounts, independent V7 opening checks and gated views',()=>{
  let count=0
  for(const start of civic.starts){
    const {id,map}=start
    const w=game(id,map), view=w.accounts()
    assert.deepEqual(view,reload(w).accounts())
    assert.equal(view.treasury,start.treasury*100)
    const s={map,actors:[id],ledger:{balances:openingStock(map,t=>t.legal===id),reservations:{}},blocked:[],weather:{cold:0}}
    const audit=openAccounts(s)
    count+=audit.cityCount
    for(const k of ['population','cityCount','workers','buildings','workforce','stocks'])assert.deepEqual(audit[k],start[k])
    assert.deepEqual(accounts(s).stocks,start.stocks)
    assert.throws(()=>openAccounts(s))
    assert.deepEqual(view.opening,view.stocks)
    if(!view.restricted)assert.equal(view.population,start.population)
    if(id==='VIC'&&map===1096){
      assert.equal(view.rows.VIC01,undefined)
      assert.equal(w.preview({source:'VIC01',target:'VIC02',quantity:1}).reason,'NO_RIGHT')
    }
    s.ledger.balances.empty={}
    assert.ok(Object.values(accounts(s).rows.empty.storage).every(n=>n===0))
  }
  assert.equal(count,869)
})
test('T024 held/free, withdrawal, shipment, immutable archive and trace',()=>{
  const w=game('GAU'), a=w.accounts(),id=w.view().account
  const reserve=()=>assert.ok(w.submit(w.request('Reserve',12)).accepted)
  reserve()
  assert.deepEqual(w.accounts().stocks,a.stocks)
  assert.equal(w.accounts().rows[id].held.supply,12)
  assert.ok(w.submit(w.request('Withdraw')).accepted)
  assert.deepEqual(w.accounts().stocks,a.stocks)
  assert.equal(w.trace(id,'supply').reduce((n,x)=>n+x.quantity,0),24)
  reserve();assert.ok(w.submit(w.request('Lock')).accepted)
  enact(w,'Dispatch',{commandId:w.freight().held[0].commandId})
  const b=reload(w).accounts()
  assert.equal(b.stocks.supply+12,a.stocks.supply)
  assert.equal(b.inTransit.supply,12)
  b.rows[id].storage.supply=9000
  assert.equal(w.inventory(id).supply,9)
})

import forces from './content/v7/mobilization.json' with {type:'json'}
import {trainingSlots,laborChange,validateLabor} from './labor.mjs'
test('T025 opening payroll and workforce of all 869 cities',()=>{
  for(const {map,id} of civic.starts){
    const s={map,actors:[id],ledger:{balances:openingStock(map,t=>t.legal===id)}}
    openAccounts(s)
    const rows=Object.values(s.civic.cities)
    for(const c of rows)validateLabor(c)
    for(const key of ['active','fromMilitary','fromFree'])assert.equal(rows.reduce((a,c)=>a+c[key],0),forces[map][id][key])
  }
  assert.equal(trainingSlots(8000),200)
  assert.equal(trainingSlots(8000,20),170)
  assert.equal(trainingSlots(8000,50,11200),224)
})
test('T025 E03 zero spare labor, protected active, free fallback, demobilization',()=>{
  const city='A',c={id:city,available:100,population:250,active:9,fromMilitary:9,fromFree:0,quota:5,trained:0,used:0,wounded:0,
    workforce:{farm:89,extract:0,factory:0,trade:0,build:0,military:10,free:1}}
  const state={civic:{cities:{A:c}},blocked:[]}
  const act=(kind,count,extra)=>state.civic.cities.A=laborChange(state,{kind,body:{city,count,...extra}}).c
  const registered=act('Recruit',2)
  assert.equal(registered.fromMilitary,10);assert.equal(registered.fromFree,1)
  assert.throws(()=>act('Recruit',1),/NO_LABOR/)
  for(const from of ['free','military'])assert.throws(()=>act('Reassign',1,{from,to:'farm',emergency:false}))
  const after=act('Demobilize',2)
  assert.equal(after.workforce.free,2);assert.equal(after.population,250)
  validateLabor(after)
})
test('T025 ordinary and emergency cumulative ceiling, training cap and replay',()=>{
  let w=game('GAU')
  const city='G4',row=()=>w.accounts().rows[city],before=row()
  const move={city,from:'free',to:'farm',count:Math.floor(before.available*5/100),emergency:false}
  enact(w,'Reassign',move)
  assert.equal(w.submit(w.operation('Reassign',{...move,count:1})).accepted,false)
  const count=Math.floor(before.available*12/100)-move.count
  for(const n of [count-1,1])enact(w,'Reassign',{...move,emergency:true,count:n})
  assert.equal(row().unrest,2)
  assert.equal(w.submit(w.operation('Reassign',{...move,emergency:true,count:1})).accepted,false)
  assert.equal(w.submit(w.operation('Recruit',{city,count:before.quota+1})).accepted,false)
  enact(w,'Recruit',{city,count:1});w=reload(w);play(w)
  assert.equal(row().active,before.active+1);assert.equal(row().used,0)
  enact(w,'Demobilize',{city,count:1})
  assert.equal(row().active,before.active);assert.equal(row().population,before.population)
  play(w,5);assert.equal(row().trained,0)
})
