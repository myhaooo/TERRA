import test from 'node:test'
import assert from 'node:assert/strict'
import {openCampaign,createOrders} from './warehouse.mjs'
import {execute} from './vendor/dot/commands.mjs'
import {domainOrder} from './domains.mjs'
import {scan,eligible,table,events} from './events.mjs'
import {improve,relation,update} from './relations.mjs'
import {forecast} from './weather.mjs'
import {point,opponents} from './maneuver.mjs'
import {occupyTower} from './tower-grid.mjs'
import {supplyCheck,roadInterruptions} from './war-stories.mjs'
import {operate,world,travel} from './freight.mjs'
import {moveTurn} from './relocation.mjs'
import {finishWeather} from './weather.mjs'
import {traffic} from './traffic.mjs'
import atlas from './atlas.json' with {type:'json'}
const start=actor=>({map:1029,actor,seed:1,epoch:[1029,8,1],name:'四国战争'})
const approach=(s,id)=>{
  const g=opponents(s).find(x=>x.actor==='GAU')
  g.position=point(s,id);g.at=id
}
function cut(s,e){
  const roads=traffic(s.map,s.turn,s.sky,s.civic.network)
  s.sky.roads=[...roads.roads.values()].filter(r=>r.ends.includes(e.places[0])).map(r=>r.id)
  s.turn--
  supplyCheck(s,e);supplyCheck(s,e)
  assert.equal(eligible(s,e,e.trigger.phase),e.id==='A08')
  s.turn++
  supplyCheck(s,e)
}
import {fixture as laterFixture} from './story-fixtures.mjs'
function fixture(e,c){
  if(e.id>='A19')return laterFixture(e,c)
  const s=openCampaign(start(e.nation),'cases')
  const [lo,hi]=e.trigger.window
  s.turn=lo+Math.floor((hi-lo)/2)
  let city={A01:'G4',A02:'L2',A03:'G4',A04:'L1',A05:'L1',A06:'V5',A07:'U1',A08:'G1',A09:'G1',A10:'G1',A11:'G4',A12:'L1',A13:'G4',A14:'L2',A15:'L3',A16:'G3',A17:'U3',A18:'V5'}[e.id]??Object.keys(s.civic.cities)[0]
  if(e.id==='A05')s.turn=25
  if(e.id==='A09')s.turn=157
  s.sky=forecast(s)
  switch(e.id){
    case 'A08':update(s,'VIC',{war:true});cut(s,e);break
    case 'A09':s.civic.aviation.damage.G1=4;break
    case 'A11':{
      const g=opponents(s).find(g=>g.actor==='LEI')
      g.position=point(s,'B3');g.at='B3'
      s.civic.cities[city].factory={civil:3e6,turn:s.turn}
      break
    }
    case 'A12':approach(s,'L22');break
    case 'A13':s.civic.network.gateRules=[{gate:'B3',roads:['FR0007'],limit:8,from:1}];break
    case 'A14':
      operate(s,{kind:'Move',body:{city,percent:80}},'caravan')
      for(let i=0;i<2;i++)moveTurn(s,world(s.map))
      break
    case 'A15':approach(s,'B4');break
    case 'A16':s.ledger.balances.G5.food=0;s.civic.forces.groups[0].units[0].supply=8;break
    case 'A02':approach(s,'L2');break
    case 'A03':{
      const g=s.civic.forces.groups[0]
      g.at='T2';g.position=point(s,'T2');g.order={stance:'attack'}
      occupyTower(s,g)
      break
    }
    case 'A04':cut(s,e);break
    case 'A05':s.civic.migrations.push({id:'M1',left:3,roads:[],delayUntil:s.turn+3});break
    case 'A06':if(c.id==='A06.A')improve(s,'LEI',8);break
  }
  return {s,city}
}
function suite(card,first){
  for(let i=first;i<first+6;i++){
    const event='A'+String(i).padStart(2,'0'),e=table.get(event)
    for(const c of e.choices)test(card+' '+c.id+' windows, actor, choice, atomicity, repeat and follow-ups',()=>{
      const {s,city}=fixture(e,c)
      const {window:[lo,hi],phase}=e.trigger
      const turn=s.turn,choice=c.id
      const req={schema:6,gameId:s.gameId,map:1029,actor:e.nation,kind:'National',phase:s.phase,turn,
        expectedRevision:s.revision,idempotencyKey:choice,body:{domain:'events',action:'decide',event,city,choice}}
      if(lo>1)assert.equal(eligible({...s,turn:lo-1},e,phase),false)
      const skipped=structuredClone(s)
      skipped.turn=hi+1
      scan(skipped,phase)
      assert.equal(eligible(skipped,e,phase),false)
      assert.ok(skipped.civic.events.expired.includes(event))
      assert.ok(!skipped.civic.events.decisions[event])
      scan(s,phase)
      assert.ok(eligible(s,e,phase),'trigger '+e.trigger.rule)
      const row=events.view(s,city).rows.find(t=>t.id===event)
      assert.equal(row.actor,event==='A10'?'高卢':e.actor)
      assert.ok(row.places.every(p=>atlas[1029].cities.some(x=>x.id===p.id)))
      const q=row.choices.find(x=>x.id===choice)
      assert.ok(q.preview,q.reason)
      const before=JSON.stringify(s)
      assert.equal(execute(s,{...req,actor:'unknown'},domainOrder).accepted,false)
      const failed=execute(s,req,(d,r,key)=>{domainOrder(d,r,key);throw Error('late failure')})
      assert.equal(failed.reason,'late failure')
      assert.equal(JSON.stringify(s),before)
      const result=execute(s,req,domainOrder)
      assert.ok(result.accepted,result.reason)
      const after=result.state,d=after.civic.events
      assert.ok(execute(after,req,domainOrder).replayed)
      const other=e.choices.find(t=>t.id!==choice).id
      assert.equal(execute(after,{...req,expectedRevision:after.revision,idempotencyKey:other,body:{...req.body,choice:other}},domainOrder).accepted,false)
      assert.equal(d.decisions[event].choice,choice)
      assert.ok(d.decisions[event].evidence.length||d.delayed.some(t=>t.meta.choice===choice))
      for(const id of c.followUps??[]){
        assert.ok(d.watch.includes(id)||d.expired.includes(id))
        assert.ok(!d.decisions[id])
      }
      if(choice==='A13.A'||choice==='A15.A'){
        const lane=after.civic.network.gateRules.find(r=>r.choice===choice)
        after.turn+=2
        after.sky={...after.sky,snow:1,roads:lane.roads}
        const paid=after.civic.treasury
        roadInterruptions(after);roadInterruptions(after)
        assert.equal(lane.until,after.turn)
        assert.equal(after.civic.treasury,paid+(choice==='A13.A'?133:0))
      }
      if(choice==='A03.A'){
        assert.equal(after.civic.gov.industryCredit,2e6)
        assert.equal(after.civic.gov.grants.study,3)
      }
      if(choice==='A08.A'){
        const opening=s.civic.treasury
        for(const offset of [0,5,6,7,11,12,13,17,18,19]){
          after.turn=turn+offset
          scan(after,'beforeOrders');scan(after,'beforeOrders')
          assert.equal(after.civic.treasury,opening+600-200*Math.floor(offset/6))
          assert.equal(after.civic.finance.debt.length,0)
        }
      }
      if(choice==='A04.B'){
        const a=after.civic.cities[city].active
        for(const offset of [5,6,7]){
          after.turn=turn+offset
          scan(after,'beforeOrders')
          assert.equal(after.civic.cities[city].active,a+(offset>=6?100:0))
        }
      }
    })
  }
}
suite('T083',1)
suite('T084',7)
suite('T085',13)
suite('T086',19)
suite('T087',25)
function restore(w){
  const j=JSON.parse(w.checkpoint())
  const copy=createOrders(j.scenario,j.gameId,j)
  assert.equal(copy.checkpoint(),w.checkpoint())
  return copy
}
test('T083 A01 actual opening to reload and receipt',()=>{
  const w=createOrders(start('GAU'),'opening')
  const req=w.operation('National',{domain:'events',event:'A01',choice:'A01.A',action:'decide',city:'G4'})
  assert.ok(w.submit(req).accepted)
  const v=restore(w)
  v.advance(2)
  assert.equal(v.freight().inTransit,12)
  assert.equal(v.economy('G4','events').decisions[0].choice,'A01.A')
  restore(v)
})
test('T083 real winter fallback has zero cost and a non-captured tower cannot grant study',()=>{
  const w=createOrders(start('LEI'),'snow')
  for(let t=2;t<=25;t++)w.advance(t)
  const req=w.operation('National',{domain:'events',event:'A05',choice:'A05.A',action:'decide',city:'L1'})
  const energy=w.accounts().stocks.energy
  assert.ok(w.submit(req).accepted)
  const v=restore(w)
  assert.equal(v.accounts().stocks.energy,energy)
  const entry=v.economy('L1','events').decisions.find(t=>t.choice==='A05.A')
  assert.ok(entry.evidence.some(x=>x.text.includes('能源消耗 0')))
  const old=openCampaign(start('GAU'),'notaken')
  assert.ok(!eligible(old,table.get('A03'),'afterOrders'))
})
test('T084 A07 neutral, mobilize and save across declaration, northern reserve affects review',()=>{
  let old=createOrders(start('URS'),'north')
  for(let t=2;t<=31;t++)old.advance(t)
  for(const side of ['A','B']){
    let w=restore(old)
    const body={domain:'events',action:'decide',event:'A07',choice:'A07.'+side,city:'U1'}
    const req=w.operation('National',body)
    assert.ok(w.submit(req).accepted)
    w=restore(w)
    w.advance(32)
    w=restore(w)
    assert.ok(w.submit(req).replayed)
    assert.equal(w.economy('U1','review').report.metrics.reserve,side==='A'?3:7)
    assert.equal(w.economy('U1','events').actions.length,side==='A'?1:0)
  }
  const s=openCampaign(start('URS'),'war')
  s.turn=31
  update(s,'GAU',{war:true})
  assert.equal(eligible(s,table.get('A07'),'afterOrders'),false)
})
test('T085 A13 gateDown requires real restriction, maintenance release keeps A11 limit; both branches survive reload',()=>{
  let w=createOrders(start('GAU'),'bridge')
  const lane=()=>w.economy('G4','events')
  const act=(kind,body)=>{
    const r=w.submit(w.operation(kind,body))
    assert.ok(r.accepted,r.reason)
  }
  for(let t=2;t<=6;t++)w.advance(t)
  assert.ok(!lane().rows.some(e=>e.id==='A13'))
  const body={city:'G4',edge:'gate/B3',closed:true}
  const other=createOrders(start('LEI'),'other')
  assert.equal(other.submit(other.operation('RoadControl',{...body,city:'L1'})).accepted,false)
  act('RoadControl',body)
  assert.equal(lane().lane.capacity,0)
  const choose=choice=>act('National',{domain:'events',event:choice.split('.')[0],choice,action:'decide',city:'G4'})
  choose('A11.B')
  act('RoadControl',{...body,closed:false})
  assert.equal(lane().lane.capacity,8)
  assert.ok(lane().rows.some(e=>e.id==='A13'))
  w=restore(w)
  const limited=w
  for(const side of ['A','B']){
    w=restore(limited)
    const before=w.accounts().treasury
    choose('A13.'+side)
    assert.equal(w.accounts().treasury,before-(side==='A'?200:0))
    w=restore(w)
    w.advance(7)
    assert.equal(lane().lane.capacity,8)
    assert.ok(!lane().rows.some(e=>e.id==='A13'))
    restore(w)
  }
})
test('T085 A14 paused Linz rescue conserves total population, jobs and save replay',()=>{
  let w=createOrders(start('LEI'),'linz')
  assert.ok(w.submit(w.operation('Move',{city:'L2',percent:80})).accepted)
  for(let t=2;t<=9;t++)w.advance(t)
  const row=()=>w.accounts().rows.L2
  const before=row(),m=JSON.parse(w.checkpoint()).freight.moves.L2
  const result=w.submit(w.operation('National',{domain:'events',event:'A14',choice:'A14.A',action:'decide',city:'L2'}))
  assert.ok(result.accepted,result.reason)
  w.advance(10)
  w=restore(w)
  assert.equal(row().workforce.build,before.workforce.build)
  w.advance(11)
  w=restore(w)
  const after=JSON.parse(w.checkpoint()).freight.moves.L2
  assert.equal(after.old.population,m.old.population-100)
  assert.equal(after.manifest.population,m.manifest.population+100)
  assert.equal(row().workforce.build,before.workforce.build+100)
  assert.equal(row().population,before.population)
  w.advance(12)
  assert.equal(row().workforce.build,before.workforce.build+100)
})
test('T085 A17.B cold protection waits for a genuine receipt and saves one fuel in one winter month',()=>{
  const e=table.get('A17'),{s,city}=fixture(e,e.choices[1])
  const req={schema:6,gameId:s.gameId,map:s.map,actor:e.nation,kind:'National',phase:s.phase,turn:s.turn,
    expectedRevision:s.revision,idempotencyKey:'winter',body:{domain:'events',action:'decide',city,event:'A17',choice:'A17.B'}}
  scan(s,'afterOrders')
  const delivered=execute(s,req,domainOrder)
  assert.ok(delivered.accepted,delivered.reason)
  const v=delivered.state
  for(let i=0;i<80&&v.freight.shipments.some(m=>m.status!=='arrived');i++){travel(v);v.turn++}
  scan(v,'beforeOrders')
  assert.ok(!v.civic.logistics.insulation?.U30)
  for(const m of v.freight.shipments)operate(v,{kind:'Receive',body:{shipmentId:m.shipmentId}},m.shipmentId)
  scan(v,'beforeOrders');scan(v,'beforeOrders')
  assert.equal(v.civic.logistics.insulation?.U30,1)
  v.turn+=6-v.turn%6
  v.sky={...forecast(v),winter:true}
  finishWeather(v)
  assert.equal(Object.values(v.weather.heating).filter(h=>h.protection).length,1)
  assert.equal(v.civic.logistics.insulation?.U30,0)
  v.turn+=6
  finishWeather(v)
  assert.ok(!Object.values(v.weather.heating).some(h=>h.protection))
})
