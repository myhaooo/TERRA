import test from 'node:test'
import assert from 'node:assert/strict'
import {createOrders} from './warehouse.mjs'
import {execute} from './vendor/dot/commands.mjs'
import {domainOrder} from './domains.mjs'
import {table,scan,eligible} from './events.mjs'
import {start,fixture} from './story-fixtures.mjs'
import {queueLoad,travel,operate} from './freight.mjs'
import {worksTurn} from './works-events.mjs'
import {ballot,castBallot} from './council.mjs'
import {traffic} from './traffic.mjs'
import {types} from './forces.mjs'
import {migration,transitPeople} from './people.mjs'
const reload=w=>{
  const before=w.checkpoint(),j=JSON.parse(before)
  const after=createOrders(j.scenario,j.gameId,j)
  assert.deepEqual(JSON.parse(after.checkpoint()),j)
  return after
}
function run(choice,prepare){
  const event=choice.slice(0,3),e=table.get(event)
  const {s,city}=fixture(e,e.choices.find(c=>c.id===choice))
  prepare?.(s,city)
  scan(s,e.trigger.phase)
  const r={schema:6,gameId:s.gameId,map:s.map,actor:e.nation,kind:'National',phase:s.phase,turn:s.turn,
    expectedRevision:s.revision,idempotencyKey:choice,body:{domain:'events',action:'decide',city,event,choice}}
  const result=execute(s,r,domainOrder)
  assert.ok(result.accepted,choice+' '+result.reason)
  return result.state
}
test('T086 A19 power disruption, recovery and no access to a foreign relay',()=>{
  let w=createOrders(start('LEI'),'relay')
  const view=()=>w.economy('L1','events').rows.some(x=>x.id==='A19')
  const power=(id,on)=>w.submit(w.operation('National',{domain:'towers',action:'power',city:'L1',id,power:on}))
  for(let t=2;t<=20;t++)w.advance(t)
  assert.ok(!view())
  assert.ok(power('T7',false).accepted)
  w=reload(w)
  assert.ok(view())
  assert.ok(power('T7',true).accepted)
  assert.ok(!view())
  const before=w.checkpoint()
  assert.ok(!power('bad',false).accepted)
  assert.equal(w.checkpoint(),before)
  const other=createOrders(start('GAU'),'other')
  assert.ok(!other.submit(other.operation('National',{domain:'towers',city:'G1',action:'power',id:'T7',power:false})).accepted)
})
test('T086 A20 district settles exactly two real arrivals, never in flight or twice',()=>{
  let w=createOrders(start('GAU'),'families')
  for(let i=2;i<=26;i++)w.advance(i)
  const move=()=>w.submit(w.operation('Migrate',{city:'G14',target:'G1',count:60}))
  assert.ok(move().accepted)
  assert.ok(move().accepted)
  assert.ok(move().accepted)
  const res=w.submit(w.operation('National',{domain:'events',city:'G14',action:'decide',event:'A20',choice:'A20.A'}))
  assert.ok(res.accepted,res.reason)
  for(let turn=27;turn<=31;turn++)w.advance(turn)
  assert.ok(!w.economy('G14','events').district)
  w=reload(w)
  for(let turn=32;turn<=54;turn++)w.advance(turn)
  const d=w.economy('G14','events').district
  assert.equal(d.slots,0)
  assert.deepEqual(d.families.map(f=>f.people),[60,60])
  assert.ok(d.families.every(f=>f.turn>=32))
  const rows=w.accounts().migrations
  assert.equal(rows.filter(m=>m.receipt).length,2)
  assert.equal(rows[2].receipt,null)
  w=reload(w)
  assert.ok(!w.submit(w.operation('Settle',{batch:rows[0].id})).accepted)
  assert.equal(w.economy('G14','events').district.families.length,2)
})
test('T086 A20 trucks stop without food, drive on actual open routes',()=>{
  const s=run('A20.B'),m=s.civic.migrations[0],left=m.left
  s.ledger.balances.G14.food=0
  transitPeople(s)
  assert.equal(m.left,left)
  assert.match(m.wait,/缺粮/)
  s.ledger.balances.G14.food=2
  transitPeople(s)
  assert.equal(m.left,Math.max(0,left-3))
})
test('T086 A21 a non-medical requisition affects exactly the next ballot, not a preview',()=>{
  const s=run('A21.B'),g=s.civic.gov
  const score=ballot(g).support
  queueLoad(s,{city:s.civic.cities.V1,choice:'requisition',receiptId:'required'},'V5','supply',1)
  assert.equal(ballot(g).support,score)
  travel(s)
  assert.ok(s.civic.network.medOnly.breach)
  assert.equal(ballot(g).support,score-4)
  assert.equal(castBallot(g).support,score-4)
  travel(s)
  assert.equal(ballot(g).support,score)
})
test('T086 A22 snow removal affects the chosen pass only and refunds unused credit once',()=>{
  const s=run('A22.A'),limits=()=>traffic(s.map,s.turn,s.sky,s.civic.network)
  const available=id=>limits().capacity({roadId:id})
  const before=['FR0011','FR0014'].map(available)
  assert.deepEqual(before,[0,0])
  s.turn+=4
  scan(s,'beforeOrders')
  assert.equal(['FR0011','FR0014'].filter(r=>available(r)>0).length,1)
  const t=run('A22.A')
  t.sky.snow=0;t.sky.roads=[]
  t.turn+=4
  scan(t,'beforeOrders');scan(t,'beforeOrders')
  assert.equal(t.civic.gov.industryCredit,2e6)
})
test('T086 A23 occupation freezes work and loss of the repair target converts one tow',()=>{
  const s=run('A23.A')
  const hull=()=>s.civic.forces.groups.flatMap(g=>g.units).find(u=>u.type==='SHIP')
  const max=types.get('SHIP').hp
  s.civic.foreign.control.V21={occupier:'GAU'}
  for(let i=0;i<3;i++){worksTurn(s);worksTurn(s);s.turn++}
  delete s.civic.foreign.control.V21
  assert.equal(s.civic.events.delayed[0].at,65)
  s.turn=62;scan(s,'beforeOrders')
  assert.equal(hull().hp,max-1)
  s.turn=65;scan(s,'beforeOrders')
  assert.equal(hull().hp,max)
  const t=run('A23.A',s=>{s.civic.forces.groups.flatMap(g=>g.units).find(u=>u.type==='SHIP').hp=max})
  t.turn+=12
  scan(t,'beforeOrders')
  assert.equal(t.civic.logistics.tractor.n,2)
  operate(t,{kind:'Send',body:{source:'V1',target:'V3',quantity:2}},'stalled')
  t.freight.shipments[0].wait='排队'
  const use=()=>domainOrder(t,{body:{domain:'events',action:'useTow',city:'V1'}},'tow')
  assert.ok(use().status.includes('牵引'))
  assert.throws(use,/无可用牵引车/)
})

import {update} from './relations.mjs'
import {point,opponents,visionRadius} from './maneuver.mjs'
import {forecast} from './weather.mjs'
import {gather,harvest} from './production.mjs'
import {logistics} from './logistics.mjs'
import {supplyCheck} from './war-stories.mjs'
import {quoteTrip} from './freight.mjs'
import {hexDistance} from './vendor/dot/map.mjs'
import {events} from './events.mjs'
const duty=(s,t)=>{s.turn=t;s.sky=forecast(s);scan(s,'beforeOrders')}
const stateFor=(i,side=0,probe)=>{
  const e=table.get('A'+i)
  return fixture(e,e.choices[side],probe).s
}
const decision=(s,n)=>s.civic.events.decisions['A'+n]
const applyChoice=(w,city,choice)=>w.submit(w.operation('National',{domain:'events',action:'decide',event:choice.slice(0,3),city,choice}))

test('T087 A25 playable declaration, neutral skip, save, reload and one spring loss',()=>{
  let w=createOrders(start('URS'),'horse')
  for(let t=2;t<=31;t++)w.advance(t)
  let neutral=reload(w)
  assert.ok(applyChoice(neutral,'U1','A07.B').accepted)
  assert.ok(applyChoice(w,'U1','A07.A').accepted)
  for(let t=32;t<=40;t++){w.advance(t);neutral.advance(t)}
  assert.ok(!neutral.economy('U1','events').rows.some(x=>x.id==='A25'))
  assert.ok(!applyChoice(neutral,'U1','A25.A').accepted)
  assert.ok(applyChoice(w,'U1','A25.A').accepted)
  w=reload(w)
  for(let t=41;t<=49;t++)w.advance(t)
  const view=reload(w).economy('U1','events')
  const horse=view.decisions.find(x=>x.event==='A25')
  assert.match(horse.date,/^1030-2-/)
  assert.equal(horse.spring,43)
  assert.equal(horse.harvest,48)
  assert.equal(horse.evidence.filter(x=>x.text.includes('减收 2')).length,1)
  assert.match(horse.front,/结束/)
})
test('T087 A25 seasonal cost consumes output once, expires and leaves transport option unaffected',()=>{
  const s=run('A25.A'),c=s.civic.cities.U19
  assert.equal(visionRadius(s,4),6)
  duty(s,43)
  const base=harvest(c,100).food
  duty(s,48);gather(s,c)
  assert.equal(visionRadius(s,4),4)
  assert.equal(c.harvest.out.food,base-2)
  duty(s,54);gather(s,c)
  assert.equal(c.harvest.out.food,base)
  const b=run('A25.B')
  const lane=b.civic.network.gateRules.find(r=>r.choice==='A25.B')
  const cap=t=>traffic(1029,t,b.sky,b.civic.network).capacity({roadId:lane.roads[0]})
  assert.equal(cap(51)-cap(52),3)
  duty(b,43)
  assert.ok(!decision(b,25).spring)
  const end=run('A25.A')
  update(end,'GAU',{war:false})
  duty(end,43)
  assert.ok(!decision(end,25).spring)
})
test('T087 A26 real housing receipt, farm yield, cavalry feed from stock, insufficient industry',()=>{
  const s=run('A26.A'),c=s.civic.cities.L6,m=s.civic.migrations[0]
  assert.equal(s.civic.cities.L1.factory.civil,0)
  const people=s.civic.cities.L1.population,food=harvest(c,100).food
  duty(s,63);duty(s,64)
  assert.equal(s.civic.cities.L1.population,people+m.count)
  assert.equal(m.receipt,63)
  assert.equal(s.civic.logistics.district.slots,0)
  duty(s,66);gather(s,c)
  assert.equal(c.harvest.out.food,food)
  assert.equal(c.forage,3)
  const g=s.civic.forces.groups.find(g=>g.units.some(u=>u.type==='CAV'))
  g.at=c.id;g.position=point(s,c.id)
  const cav=g.units.find(u=>u.type==='CAV')
  cav.supply=6
  const stock=s.ledger.balances.L6
  stock.supply=0
  const before=stock.food
  const take=()=>logistics.order(s,{city:c.id,group:g.id,action:'restock'})
  assert.match(take(),/补饲 3/)
  assert.equal(stock.food,before-3)
  assert.equal(cav.supply,9)
  assert.throws(take,/无需或无可用军需/)
  const poor=stateFor(26)
  poor.civic.cities.L1.factory.civil=1e6
  const quote=events.view(poor,'L1').rows.find(x=>x.id==='A26').choices[0]
  assert.match(quote.reason,/工时不足/)
  assert.ok(!poor.civic.logistics.district)
  assert.equal(poor.civic.cities.L1.factory.civil,1e6)
})
test('T087 A26 redirects only local families and retries once on restored control',()=>{
  const s=run('A26.B',s=>s.civic.migrations.unshift({id:'other',city:'L3',target:'L5',left:0,count:50}))
  assert.equal(s.civic.migrations[0].target,'L5')
  assert.equal(s.civic.migrations[1].target,'L6')
  assert.equal(s.civic.migrations[1].redirectFrom,'L1')
  const town=()=>s.civic.cities.L6
  assert.equal(town().buildings.FARM,undefined)
  duty(s,79)
  s.civic.foreign.control.L6={occupier:'GAU'}
  duty(s,80)
  assert.match(s.civic.events.delayed[0].wait,/控制/)
  assert.equal(town().buildings.FARM,undefined)
  delete s.civic.foreign.control.L6
  duty(s,81);duty(s,82)
  assert.equal(town().buildings.FARM,1)
  assert.equal(s.civic.events.delayed[0].done,81)
})

test('T087 A27 queue needs two real consecutive local waits, not a repeated scan or remote road',()=>{
  const e=table.get('A27')
  const s=stateFor(27,0,'rule_false')
  const m=s.civic.migrations[0]
  assert.equal(m.stall.count,1)
  s.turn--
  transitPeople(s)
  assert.equal(m.stall.count,1)
  assert.equal(eligible(s,e,'afterOrders'),false)
  s.turn++
  transitPeople(s)
  assert.equal(eligible(s,e,'afterOrders'),true)
  s.sky=forecast(s);transitPeople(s)
  assert.equal(eligible(s,e,'afterOrders'),false)
  const elsewhere=stateFor(27,0,'rule_false')
  elsewhere.civic.migrations=[]
  elsewhere.sky=forecast(elsewhere)
  migration(elsewhere,{kind:'Migrate',body:{city:'V1',target:'V6',count:20}})
  const road=elsewhere.civic.migrations[0].roads[0]
  elsewhere.sky={...elsewhere.sky,roads:[road]}
  transitPeople(elsewhere);elsewhere.turn++;transitPeople(elsewhere)
  assert.equal(elsewhere.civic.migrations[0].stall.count,2)
  assert.equal(eligible(elsewhere,e,'afterOrders'),false)
})
test('T087 A27 actual civilian freight gets capacity first, no priority spent on a closed gate',()=>{
  const s=run('A27.A',s=>{
    s.civic.migrations=[]
    s.sky=forecast(s)
    const send=(cargo,quantity)=>operate(s,{kind:'Send',body:{source:'V5',target:'V3',cargo,quantity}},cargo)
    send('supply',2);send('food',1)
    s.civic.network.gateRules=[{roads:['FR0027'],limit:2,from:s.turn}]
    s.sky={...s.sky,roads:['FR0027']}
    travel(s);s.turn++;travel(s)
  })
  const [army,food]=s.freight.shipments
  const relief=s.civic.logistics.priority
  assert.equal(army.pathIndex,0)
  assert.equal(food.pathIndex,0)
  assert.equal(relief.slots,2)
  duty(s,s.turn+1);travel(s)
  assert.equal(army.pathIndex,0)
  assert.ok(food.pathIndex>0)
  assert.equal(relief.slots,1)
  assert.deepEqual(relief.batches,[food.shipmentId])
  duty(s,s.turn+1);travel(s)
  assert.equal(relief.slots,1)
})
test('T087 A27 relief changes travel only when open, cross-district transfer retains wait and population',()=>{
  const s=run('A27.A'),m=s.civic.migrations[0],remaining=m.left
  assert.ok(s.civic.forces.groups.some(g=>g.lockUntil===s.turn+1))
  transitPeople(s)
  assert.equal(m.left,remaining)
  assert.equal(s.civic.logistics.priority.slots,2)
  duty(s,s.turn+1);transitPeople(s)
  assert.equal(m.left,remaining-2)
  assert.equal(s.civic.logistics.priority.slots,1)
  const b=run('A27.B',s=>{for(const c of Object.values(s.civic.cities))c.housing=c.population})
  const x=b.civic.migrations[0],job=b.civic.logistics.referral
  assert.match(job.wait,/跨区/)
  assert.equal(x.wait,'封路待命')
  assert.equal(x.left,8)
  assert.equal(x.turn,57)
  assert.ok(!job.done)
  b.civic.cities.V1.housing+=100
  duty(b,60)
  assert.equal(job.done,60)
  assert.equal(x.via,'V31')
  assert.ok(x.left>0)
  assert.equal(x.count,100)
  assert.equal(x.turn,57)
  assert.equal(b.civic.migrations.length,1)
})
test('T087 A28 and A30 use working depots, reset after reopening, overlapping A08 measured once',()=>{
  for(const id of [28,30]){
    const s=stateFor(id),e=table.get('A'+id),f=s.civic.events.fields
    assert.ok(eligible(s,e,'afterOrders'))
    const blocked=s.sky
    s.sky=forecast(s)
    const inspect=()=>supplyCheck(s,table.get('A08'),e)
    inspect()
    assert.equal(f.cutTurns[e.places[0]],0)
    assert.equal(eligible(s,e,'afterOrders'),false)
    s.turn++;s.sky=blocked
    inspect();inspect()
    assert.equal(f.cutTurns[e.places[0]],1)
    if(id===28)assert.equal(f.cutChecked.A08,f.cutChecked.A28)
    s.turn++;inspect()
    assert.equal(eligible(s,e,'afterOrders'),true)
  }
})
test('T087 A28 local militia and six-turn food check, exile waits and debits 100 residents only once',()=>{
  const enough=run('A28.A')
  assert.equal(enough.civic.cities.G7.militia,1)
  assert.equal(enough.ledger.balances.G7.supply,18)
  duty(enough,78)
  assert.equal(decision(enough,28).checked,78)
  assert.equal(enough.civic.migrations.length,0)
  const low=run('A28.B')
  assert.ok(low.civic.network.supplyRoads.includes('FR0049'))
  assert.ok(Object.values(low.civic.maneuver.returns).some(x=>x.choice==='A28.B'))
  const initial=low.civic.cities.G7.population
  low.ledger.balances.G7.food=0
  duty(low,77)
  assert.ok(!decision(low,28).inspect)
  low.turn++
  low.sky={...low.sky,roads:[...traffic(low.map,78,low.sky,low.civic.network).roads.values()].filter(r=>r.ends.includes('G7')).map(r=>r.id)}
  scan(low,'beforeOrders')
  assert.ok(decision(low,28).wait)
  assert.equal(low.civic.cities.G7.population,initial)
  duty(low,79);duty(low,80)
  assert.equal(low.civic.cities.G7.population,initial-100)
  assert.equal(low.civic.migrations.length,1)
  assert.equal(low.civic.migrations[0].count,100)
  assert.equal(decision(low,28).checked,79)
})

test('T087 A29 threat is local to Narva at six hexes or a relevant rockfall warning',()=>{
  const s=stateFor(29),gate=point(s,'B1'),e=table.get('A29')
  const seen=()=>eligible(s,e,'afterOrders')
  const hostile=opponents(s)
  for(const g of hostile)g.position=[gate[0]+7,gate[1]]
  assert.equal(hexDistance(gate,hostile[0].position),7)
  assert.equal(seen(),false)
  hostile[0].position[0]--
  assert.equal(seen(),true)
  update(s,'GAU',{war:false})
  assert.equal(seen(),false)
  s.sky={...s.sky,events:[{kind:'春融落石',site:'P8'}],roads:['FR0018']}
  assert.equal(seen(),false)
  s.sky.events.push({kind:'塌方预警',site:'B1'})
  assert.equal(seen(),true)
})
test('T087 A29 four-turn closure holds a real convoy, then restores ten and restarts it',()=>{
  const s=run('A29.A',s=>{
    operate(s,{kind:'Send',body:{source:'U18',target:'U12',quantity:3}},'slope')
    operate(s,{kind:'Send',body:{source:'U12',target:'U18',quantity:3}},'approach')
  })
  const cap=()=>traffic(1029,s.turn,s.sky,s.civic.network).capacity({roadId:'FR0019'})
  for(let t=73;t<77;t++){
    duty(s,t);travel(s)
    assert.equal(cap(),0)
    assert.equal(s.freight.shipments[0].pathIndex,0)
    const approach=s.freight.shipments[1]
    assert.ok(approach.pathIndex>0&&approach.pathIndex<=approach.segments[0].length)
  }
  duty(s,77);travel(s)
  assert.ok(s.freight.shipments[0].pathIndex>0)
  assert.equal(cap(),10)
  duty(s,78)
  assert.equal(s.civic.events.delayed[0].done,77)
  assert.equal(s.civic.network.gateRules.filter(x=>x.limit===10).length,1)
})
test('T087 A29 light limit, partial industry cannot be taken, retry and settle exactly once',()=>{
  const s=run('A29.B',s=>{s.civic.cities.U1.factory.civil=1e6})
  const cap=()=>traffic(1029,s.turn,s.sky,s.civic.network).capacity({roadId:'FR0019'})
  duty(s,76)
  assert.equal(cap(),2)
  duty(s,77)
  assert.match(s.civic.events.delayed[0].wait,/工时不足/)
  assert.equal(s.civic.cities.U1.factory.civil,1e6)
  assert.ok(cap()>2)
  s.civic.gov.industryCredit=1e6
  duty(s,78)
  assert.equal(s.civic.cities.U1.factory.civil,0)
  assert.equal(s.civic.gov.industryCredit,0)
  assert.equal(s.civic.events.delayed[0].done,78)
  s.civic.gov.industryCredit=3e6
  duty(s,79)
  assert.equal(s.civic.gov.industryCredit,3e6)
})
function grain(s,source,target,n,key){
  const body={source,target,quantity:n,cargo:'food'}
  const plan=quoteTrip(s,body)
  const {ids}=operate(s,{kind:'Send',body},key)
  assert.equal(ids.length,1)
  const item=()=>s.freight.shipments.find(m=>m.shipmentId===ids[0])
  for(let step=0;item().status==='moving'&&step<50;step++){travel(s);duty(s,s.turn+1)}
  assert.equal(item().status,'arrived')
  const sign=()=>operate(s,{kind:'Receive',body:{shipmentId:ids[0]}},'sign-'+key)
  sign()
  assert.throws(sign)
  return plan.purpose
}
test('T087 A30 judicial trust, enforced delay, net signed grain only and no other cargo blocked',()=>{
  const s=run('A30.B',s=>update(s,'GAU',{war:true}))
  const quote=(cargo,source='L7')=>quoteTrip(s,{source,target:'L1',quantity:1,cargo})
  s.sky=forecast(s)
  assert.equal(s.civic.gov.grants.justice,2)
  assert.equal(s.civic.cities.L7.trust,50)
  assert.throws(()=>quote('food'),/征粮复核中/)
  assert.ok(quote('supply').rounds)
  assert.ok(quote('food','L3').rounds)
  duty(s,77)
  assert.throws(()=>quote('food'),/征粮复核中/)
  duty(s,78);duty(s,79)
  assert.equal(s.civic.cities.L7.trust,52)
  assert.equal(s.civic.cities.L13.trust,52)
  assert.equal(s.civic.cities.L1.trust,50)
  assert.equal(quote('food').purpose,'征粮')
  assert.equal(grain(s,'L7','L1',1,'claim'),'征粮')
  update(s,'GAU',{war:false});duty(s,s.turn+1)
  assert.match(events.view(s,'L1').decisions.find(x=>x.event==='A30').front,/已核销/)
  assert.equal(quote('food').purpose,undefined)
})
test('T087 A30 local precedent, stability, real return shipments and no duplicate voucher',()=>{
  let stability
  const s=run('A30.A',s=>{update(s,'GAU',{war:true});stability=s.civic.stability})
  s.sky=forecast(s)
  assert.equal(s.civic.gov.grants.autonomy,2)
  assert.equal(s.civic.stability,Math.min(stability+6,100))
  assert.equal(s.civic.cities.L7.trust,52)
  const stocks=()=>s.ledger.balances.L1.food+s.ledger.balances.L7.food
  const opening=stocks()
  assert.equal(grain(s,'L7','L1',2,'take'),'征粮')
  assert.equal(s.civic.finance.court.dues.L7,2)
  update(s,'GAU',{war:false});duty(s,s.turn+1)
  assert.equal(grain(s,'L1','L7',1,'partial'),'偿还征粮券')
  assert.equal(s.civic.finance.court.dues.L7,1)
  assert.equal(grain(s,'L1','L7',1,'finish'),'偿还征粮券')
  assert.equal(s.civic.finance.court.dues.L7,0)
  assert.equal(stocks(),opening)
  assert.equal(decision(s,30).evidence.filter(x=>x.text.includes('停战。')).length,1)
})
