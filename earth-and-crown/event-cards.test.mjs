import test from 'node:test'
import assert from 'node:assert/strict'
import {start,fixture} from './story-fixtures.mjs'
import {table,events,scan,eligible} from './events.mjs'
import {domainOrder} from './domains.mjs'
import {execute} from './vendor/dot/commands.mjs'
import {traffic} from './traffic.mjs'
import {world,travel,operate} from './freight.mjs'
import {moveTurn} from './relocation.mjs'
import {supplyCheck,campaign} from './war-stories.mjs'
import {forecast} from './weather.mjs'
import {openCampaign,createOrders} from './warehouse.mjs'

function prepare(choice,customize){
  const event=choice.slice(0,3),e=table.get(event),c=e.choices.find(x=>x.id===choice)
  const {s,city}=fixture(e,c)
  customize?.(s,city)
  scan(s,e.trigger.phase)
  const request={schema:6,gameId:s.gameId,map:s.map,actor:s.actors[0],kind:'National',turn:s.turn,phase:s.phase,
    expectedRevision:s.revision,idempotencyKey:choice,body:{domain:'events',action:'decide',city,event,choice}}
  return {s,request,e,c,city}
}
function choose(choice,fn){
  const {s,request}=prepare(choice,fn)
  const r=execute(s,request,domainOrder)
  assert.ok(r.accepted,choice+' '+r.reason)
  return r.state
}
function at(s,t){
  s.turn=t;s.sky=forecast(s)
  scan(s,'beforeOrders')
}
function suite(card,series,first){
  for(let i=first;i<first+6;i++){
    const id=series+String(i).padStart(2,'0')
    for(const side of ['A','B'])test(card+' '+id+'.'+side+' eligibility, rights, exact rollback, choice, retry and observers',()=>{
      const {s,request:r,e,c,city}=prepare(id+'.'+side)
      assert.ok(campaign(e))
      assert.ok(eligible(s,e,e.trigger.phase),id+' '+e.trigger.rule)
      const before=structuredClone(s)
      const q=events.view(s,city).rows.find(row=>row.id===id)
      assert.ok(q?.actor&&q.date&&q.places.length===e.places.length)
      const option=q.choices.find(x=>x.id===c.id)
      assert.ok(option.preview,option.reason)
      assert.deepEqual(s,before)
      const failure=execute(s,r,(draft,req,key)=>{domainOrder(draft,req,key);throw Error('injected failure')})
      assert.equal(failure.reason,'injected failure')
      assert.ok(!execute(s,{...r,actor:'other'},domainOrder).accepted)
      assert.deepEqual(s,before)
      const result=execute(s,r,domainOrder)
      assert.ok(result.accepted,result.reason)
      const after=result.state,d=after.civic.events
      assert.equal(d.decisions[id].choice,c.id)
      assert.equal(d.decisions[id].flag,side)
      const copy=structuredClone(after)
      assert.ok(execute(after,r,domainOrder).replayed)
      assert.deepEqual(copy,after)
      for(const next of c.followUps??[]){
        assert.ok(d.watch.includes(next)||d.expired.includes(next)||d.decisions[next])
        assert.deepEqual(d.decisions[next],s.civic.events.decisions[next])
      }
      assert.ok(!eligible(after,e,e.trigger.phase))
      const past=structuredClone(s),t=e.trigger
      if(Array.isArray(t.window)&&t.window[1]!=null)past.turn=t.window[1]+1
      else if(t.years?.[1]){past.epoch=[t.years[1]+1,1,1];past.turn=1}
      else return
      scan(past,t.phase)
      assert.ok(!eligible(past,e,t.phase))
      assert.ok(!past.civic.events.decisions[id])
    })
  }
}
suite('T088','A',31)
suite('T089','A',37)
suite('T090','A',43)
test('T088 A31 half of unused work refunded once on loss. Two real wagons conserve stock.',()=>{
  const s=choose('A31.A')
  s.civic.foreign.control.B7={occupier:'GAU'}
  at(s,83);at(s,87)
  assert.equal(s.civic.gov.industryCredit,1e6)
  assert.equal(s.civic.events.delayed[0].cancelled,83)
  assert.ok(!s.civic.network.gateRules?.some(x=>x.choice==='A31.A'))
  const b=choose('A31.B')
  assert.equal(b.freight.shipments.length,2)
  assert.equal(b.freight.shipments.reduce((n,m)=>n+m.quantity,0),b.ledger.balances['@cargo'].supply)
  assert.deepEqual(b.freight.shipments.map(t=>t.via),['B6','B7'])
  for(let t=0;t<100&&b.freight.shipments.some(m=>m.status==='moving');t++){travel(b);b.turn++}
  const stock=b.ledger.balances.V5.supply
  for(const m of b.freight.shipments)operate(b,{kind:'Receive',body:{shipmentId:m.shipmentId}},m.shipmentId)
  assert.equal(b.ledger.balances.V5.supply,stock+2)
  assert.equal(b.ledger.balances['@cargo'].supply,0)
})
test('T088 A32 position, old site and moving population, pause / speed and normal docking',()=>{
  for(const side of ['A','B']){
    const s=choose('A32.'+side)
    const people=s.civic.cities.G4.population
    const move=()=>s.freight.moves.G4
    for(let i=0;i<4;i++){moveTurn(s,world(s.map));at(s,s.turn+1)}
    assert.equal(move().pathIndex,side==='A'?0:4)
    if(side==='A')assert.equal(s.weather.damage.G4.hull,100)
    for(let i=0;i<80&&move().phase!=='docked';i++){moveTurn(s,world(s.map));at(s,s.turn+1)}
    assert.equal(move().phase,'docked')
    assert.ok(move().link)
    assert.equal(move().manifest.population+move().old.population,people)
  }
})
test('T088 A33–35 material consequences and failed shift contract',()=>{
  const a=choose('A33.A')
  assert.equal(a.civic.cities.L4.storyBeds,2)
  assert.equal(a.civic.cities.L4.factoryUntil,a.turn+4)
  const b=choose('A33.B')
  assert.equal(b.weather.damage.L4.facilities,100)
  assert.equal(b.civic.migrations[0].count,100)
  const u=choose('A34.B')
  assert.equal(u.freight.moves.U8.pauseUntil,u.turn+4)
  const v=choose('A35.A')
  at(v,v.turn+6)
  assert.equal(v.civic.events.delayed[0].cancelled,v.turn)
  assert.equal(v.civic.cities.V18.factoryUntil,v.turn+3)
  assert.equal(v.civic.gov.goodwill,-1)
})
test('T088 A36 and A08 share one observation per depot per turn',()=>{
  const s=fixture(table.get('A36'),table.get('A36').choices[0]).s
  s.sky.roads=[...traffic(s.map,s.turn,s.sky,s.civic.network).roads.values()].filter(r=>r.ends.includes('G1')).map(r=>r.id)
  for(const t of [97,98]){
    s.turn=t
    for(let i=0;i<2;i++)supplyCheck(s,table.get('A08'),table.get('A36'))
    assert.equal(s.civic.events.fields.cutTurns.G1,t-96)
  }
})


import {update} from './relations.mjs'
test('T089 A38 unpaid wages settled once, any remainder is a donation. No reset on peace.',()=>{
  const s=choose('A38.A',s=>s.civic.finance.arrears=250)
  assert.equal(s.civic.finance.arrears,0)
  assert.equal(s.civic.finance.entries.at(-1).amount,-400)
  assert.match(s.civic.events.decisions.A38.evidence[0].text,/自愿募捐 1.5/)
  const b=choose('A38.B')
  const initial=b.ledger.balances.U5.supply
  at(b,107);assert.equal(b.ledger.balances.U5.supply,initial)
  at(b,108);assert.equal(b.ledger.balances.U5.supply,initial-3)
  at(b,114);at(b,115);assert.equal(b.ledger.balances.U5.supply,initial-6)
})
test('T089 A39 ownership cancels real reservations, A40 returns workers and never double-counts evacuees',()=>{
  const s=choose('A39.A')
  const minus=s.ledger.balances.V10.supply
  s.civic.foreign.control.P9={occupier:'GAU'}
  travel(s)
  assert.equal(s.ledger.balances.V10.supply,minus+2)
  assert.equal(s.freight.shipments[0].status,'cancelled')
  const a=choose('A40.A'),c=a.civic.cities.G5,n=c.population
  for(const to of ['VIC','URS','LEI'])update(a,to,{war:false})
  at(a,116);at(a,117)
  assert.equal(c.lockedLabor,0);assert.equal(c.population,n)
  const b=choose('A40.B'),before=b.civic.cities.G5.population
  at(b,121);at(b,122)
  assert.equal(b.civic.migrations.length,2)
  assert.equal(b.civic.cities.G5.population+200,before)
})
test('T089 A41 unlicensed manuscript custody prevents movement, recovery preserves the original wagons',()=>{
  const s=choose('A41.A'),m=s.freight.shipments[0]
  const first=traffic(s.map,s.turn,s.sky,s.civic.network).roads.get(m.segments[0].roadId)
  const site=first.ends[0]
  s.civic.foreign.control[site]={occupier:'GAU'}
  travel(s)
  assert.equal(m.custody.site,site);assert.equal(m.pathIndex,0)
  assert.throws(()=>operate(s,{kind:'Reroute',body:{shipmentId:m.shipmentId}},'redirect'),/扣留中/)
  delete s.civic.foreign.control[site]
  s.turn++;travel(s)
  assert.ok(m.pathIndex>0)
  assert.ok(!m.custody)
  assert.equal(s.freight.exhibits['A41.A'].count,3)
  const b=choose('A41.B')
  assert.equal(new Set(b.civic.towers.copies).size,2)
})

import {accrue,closeFinance} from './finance.mjs'
import {transitPeople} from './people.mjs'
test('T090 A43 local custody reduces actual tax, never grants control of Amiens',()=>{
  const a=choose('A43.A')
  assert.equal(a.civic.logistics.northernOffice.occupied,false)
  assert.ok(!a.civic.foreign.control.G3?.occupier)
  assert.equal(a.civic.gov.grants.guardNeed,4)
  for(let t=127;t<=132;t++){at(a,t);accrue(a)}
  const base=structuredClone(a)
  delete base.civic.logistics.northernOffice
  closeFinance(base)
  closeFinance(a)
  assert.equal(base.civic.finance.months.at(-1).revenue-a.civic.finance.months.at(-1).revenue,200)
  assert.ok(a.civic.finance.months.at(-1).entries.some(r=>r.reason.includes('地方保管')&&r.amount===-200))
})
test('T090 A44 technical transfer requires signed arrival, lost machine names actual recipient',()=>{
  const a=choose('A44.A'),m=a.freight.shipments[0]
  const road=traffic(a.map,a.turn,a.sky,a.civic.network).roads.get(m.segments[0].roadId)
  a.civic.foreign.control[road.ends[0]]={occupier:'LEI'}
  travel(a)
  assert.equal(m.status,'captured')
  assert.equal(a.freight.exhibits['A44.A'].received,0)
  assert.equal(m.captured.actor,'LEI')
  assert.throws(()=>operate(a,{kind:'Receive',body:{shipmentId:m.shipmentId}},'sign'))
})
test('T090 A45 partial repair gives no second resonance. A46 exact two-part return with jobs and research.',()=>{
  const a=choose('A45.A')
  at(a,a.turn+6)
  assert.ok(a.civic.towers.nodes.T4.warningOnly)
  assert.ok(!a.civic.towers.nodes.T4.tuned)
  const b=choose('A46.B',s=>Object.assign(s.civic.migrations[0],{research:11,technicians:23}))
  assert.equal(b.civic.migrations.length,2)
  for(const [key,total] of Object.entries({count:101,research:11,technicians:23})){
    assert.equal(b.civic.migrations.reduce((v,x)=>v+x[key],0),total)
  }
})
test('T090 A48 a blocked convoy cannot clear its next-station audit before arrival',()=>{
  const s=choose('A48.B'),m=s.civic.migrations[0]
  s.sky.roads=[m.roads[0]]
  transitPeople(s)
  assert.ok(!m.audit.done)
  for(let j=0;j<40&&m.left;j++){
    at(s,s.turn+1);transitPeople(s)
    if(m.left)assert.ok(!m.audit.done)
  }
  assert.equal(m.audit.done,s.turn)
  assert.equal(m.left,0)
})

import {damageTower} from './tower-grid.mjs'
import {propose,offer} from './foreign.mjs'
import {migration} from './people.mjs'
import {build} from './construction.mjs'
suite('T091','C',1)
test('T091 C01 exact pause and next-turn resume, no credit from an empty order book',()=>{
  const s=choose('C01.B')
  const p=s.civic.projects[0],req={kind:'ResumeBuild',body:{id:p.id}}
  assert.throws(()=>build(s,req))
  at(s,s.turn+1);build(s,req)
  assert.equal(p.status,'施工')
  const {s:b,request}=prepare('C01.B',a=>{a.civic.projects=[]})
  assert.equal(execute(b,request,domainOrder).accepted,false)
  assert.equal(b.civic.gov.industryCredit??0,0)
})
test('T091 A41 signed copies change C02 actual debit only while recoverable',()=>{
  const s=choose('A41.B')
  at(s,165);damageTower(s,'T2')
  s.civic.cities.L1.factory={civil:2e6,lines:[],turn:s.turn}
  scan(s,'afterOrders')
  const {request}=prepare('C02.A')
  Object.assign(request,{turn:s.turn,gameId:s.gameId,expectedRevision:s.revision})
  const lost=structuredClone(s)
  for(const id of lost.civic.towers.copies)lost.civic.foreign.control[id]={occupier:'GAU'}
  assert.match(execute(lost,request,domainOrder).reason,/工时不足/)
  const r=execute(s,request,domainOrder)
  assert.ok(r.accepted,r.reason)
  assert.equal(r.state.civic.cities.L1.factory.civil,0)
  assert.ok(r.state.civic.events.decisions.C02.evidence.some(x=>x.text.includes('工业额度 -2')))
})
test('T091 C03 conversion moves existing fitters, local work changes jobs only',()=>{
  const s=choose('C03.A')
  assert.equal(s.civic.migrations[0].technicians,100)
  assert.equal(s.civic.forces.groups.flatMap(g=>g.units).filter(u=>u.conversion).length,2)
  const basic=prepare('C03.B').s.civic.cities.V1,local=choose('C03.B').civic.cities.V1
  assert.equal(local.workforce.factory,basic.workforce.factory+100)
  assert.equal(local.population,basic.population)
})
test('T091 C04 settlement at the border waits for space, credits once',()=>{
  const s=choose('C04.A'),t=s.turn
  const initial=s.ledger.balances.U5.food
  s.ledger.balances.U5.food=300
  at(s,t+12)
  assert.match(s.civic.events.delayed[0].wait,/仓容/)
  s.ledger.balances.U5.food=initial
  at(s,t+13);at(s,t+14)
  assert.equal(s.ledger.balances.U5.food,initial+2)
})
test('T091 C05 signed machine waives one fee only on a legal proposal',()=>{
  const s=choose('C05.A')
  assert.equal(s.freight.exhibits['A44.A'].registered,s.turn)
  assert.throws(()=>propose(s,{id:'TRADE',to:'LEI',city:'G2'}))
  assert.equal(s.civic.gov.grants.tradeLicense,6)
  update(s,'LEI',{war:false,relation:40})
  const cash=s.civic.treasury
  const r=propose(s,{id:'TRADE',to:'LEI',city:'G2'})
  assert.equal(r.license,'C05.A')
  assert.equal(s.civic.treasury,cash-200)
  assert.equal(offer(s,'URS','TRADE').cash,3)
  assert.equal(s.civic.gov.grants.tradeLicense,5)
  const {s:b,request}=prepare('C05.A',a=>{delete a.freight.exhibits})
  assert.ok(!execute(b,request,domainOrder).accepted)
})
test('T091 C06 designated old district returns must match one real A20 household',()=>{
  const s=choose('A20.A')
  for(let i=0;i<70&&!s.civic.migrations[0].receipt;i++){transitPeople(s);at(s,s.turn+1)}
  assert.ok(s.civic.migrations[0].receipt)
  at(s,193)
  migration(s,{kind:'Migrate',body:{city:'G1',target:'G14',count:100}})
  assert.ok(s.civic.migrations[1].rights.fair)
  const e=table.get('C06')
  assert.ok(!eligible(s,e,e.trigger.phase))
  migration(s,{kind:'Migrate',body:{city:'G1',target:'G14',count:100}})
  assert.ok(eligible(s,e,e.trigger.phase))
  assert.ok(!s.civic.migrations[2].rights)
})

import {quoteTrip} from './freight.mjs'
suite('T092','C',7)
test('T092 C07 mutual station real freight saves two turns, actual duty split once, no military shortcut',()=>{
  for(const side of ['A','B']){
    const s=choose('C07.'+side),body={source:'V69',target:'V77',via:'P7',quantity:1,cargo:'med'}
    assert.throws(()=>quoteTrip(s,{...body,cargo:'supply'}),/民用/)
    const n=side==='A'?5:7
    assert.equal(quoteTrip(s,body).rounds,n)
    operate(s,{kind:'Send',body},'test')
    const m=s.freight.shipments[0]
    for(let i=0;i<n;i++){
      assert.equal(m.status,'moving')
      travel(s);s.turn++
    }
    assert.equal(m.status,'arrived')
    closeFinance(s)
    const taxes=s.civic.finance.months.at(-1).entries.filter(t=>/P7|守军分成/.test(t.reason))
    assert.deepEqual(taxes.map(t=>t.amount),side==='B'?[200,-100]:[])
    s.turn+=6;closeFinance(s)
    assert.ok(!s.civic.finance.months.at(-1).entries.some(t=>/P7/.test(t.reason)))
  }
})
test('T092 C08 snow inspects only pending workers, names the rescue, never repeats penalty',()=>{
  const s=choose('C08.A'),initial=s.civic.stability
  let t=s.turn+1
  while(t<340){
    s.turn=t
    if(forecast(s).events.some(x=>x.kind==='暴雪'&&x.start===t))break
    t++
  }
  assert.ok(t<340)
  migration(s,{kind:'Migrate',body:{city:'U7',target:'U1',count:50}})
  at(s,t);at(s,t+1)
  assert.equal(s.civic.stability,initial-1)
  assert.deepEqual(s.civic.logistics.search.batches,['M1'])
  for(let i=0;i<100&&s.civic.migrations[0].left;i++){transitPeople(s);at(s,s.turn+1)}
  migration(s,{kind:'Settle',body:{batch:'M1'}})
  at(s,s.turn+1)
  assert.equal(s.civic.logistics.search.done,s.turn)
})
test('T092 C09 without earlier concession reviews actual food queues without charging or veto',()=>{
  const plain=s=>{delete s.civic.events.decisions.A04;delete s.civic.events.flags['choice.A04']}
  const s=choose('C09.B',plain),cash=s.civic.treasury,t=s.turn
  for(let i=1;i<=19;i++)at(s,t+i)
  assert.equal(s.civic.treasury,cash)
  assert.equal(s.civic.logistics.priority.slots,3)
  assert.equal(s.civic.logistics.grainStandards.length,3)
  const a=choose('C09.A',plain)
  assert.ok(!a.civic.finance.vetoes)
  assert.equal(a.civic.logistics.priority.slots,2)
  const b=choose('C09.A')
  b.civic.gov.modifiers.taxBP=500
  for(let i=0;i<6;i++){b.turn++;accrue(b)}
  closeFinance(b)
  assert.equal(b.civic.finance.vetoes.filter(v=>v.used).length,2)
  assert.equal(b.civic.finance.months.at(-1).entries.filter(x=>x.reason.includes('否决')).length,2)
})
test('T092 C10 failed vote does not restore state, C12 cannot bypass missing signatory',()=>{
  const a=choose('C10.B',s=>{s.civic.gov.support=[10,10,10];s.civic.events.fields.exile=1})
  assert.equal(a.civic.gov.referendum.passed,false)
  assert.equal(a.civic.events.fields.exile,1)
  const {s,request}=prepare('C12.A',a=>{a.civic.foreign.control.V1={occupier:'GAU'}})
  const before=structuredClone(s)
  assert.match(execute(s,request,domainOrder).reason,/四方未齐/)
  assert.deepEqual(s,before)
})
test('T092 C11 both directions settle through a restored gate only after travel',()=>{
  const s=choose('C11.A')
  for(const [source,target] of [['G83','G59'],['G59','G83']]){
    operate(s,{kind:'Send',body:{source,target,cargo:'food',quantity:1,via:'B3'}},source)
  }
  assert.ok(!s.civic.finance.gateFreight)
  for(let i=0;i<8;i++){travel(s);s.turn++;accrue(s)}
  assert.deepEqual(s.civic.finance.gateFreight.map(m=>m.source).sort(),['G59','G83'])
  assert.ok(s.civic.finance.gateFreight.every(m=>m.actor==='GAU'))
  closeFinance(s)
  assert.ok(s.civic.finance.gateFreight.every(m=>m.settled&&m.share>0))
})

import {worksTurn} from './works-events.mjs'
import {fieldTurn} from './field-events.mjs'
suite('T093','B',1)
test('T093 B01 requires two real bidder predicates and checks two-year depot receipts on the due turn',()=>{
  const a=choose('B01.A'),b=choose('B01.B')
  const depot=a.civic.logistics.concession.depot
  assert.ok(a.ledger.balances[depot]&&!a.civic.cities.RIM04)
  assert.equal(a.civic.cities[depot].unrest,b.civic.cities[depot].unrest+4)
  at(a,144)
  assert.ok(!a.civic.logistics.concession.checked)
  at(a,145);at(a,146)
  assert.equal(a.civic.logistics.concession.checked,145)
  assert.ok(!a.civic.logistics.concession.access)
  at(b,145)
  assert.equal(b.civic.logistics.concession.access,true)
  assert.equal(b.civic.logistics.concession.volume,0)
  const {s,e}=prepare('B01.A',s=>s.civic.events.fields.bidders=1)
  assert.ok(!eligible(s,e,e.trigger.phase))
})
test('T093 B02 both responses close the old coast, separate sea rescue from evacuation and charge customs at month end',()=>{
  const a=choose('B02.A'),b=choose('B02.B')
  for(const s of [a,b]){
    assert.equal(s.civic.network.coast.side,'after')
    assert.deepEqual(s.civic.network.coast.enabled,[])
  }
  const baseline=structuredClone(a)
  delete baseline.civic.finance.customsWaiver
  for(const s of [a,baseline]){
    for(let t=1;t<=6;t++){s.turn=t;accrue(s);fieldTurn(s)}
    closeFinance(s)
  }
  assert.equal(baseline.civic.treasury-a.civic.treasury,400)
  assert.equal(a.civic.events.fields.fleetSearch.saved,1)
  assert.equal(b.civic.migrations[0].count,300)
  assert.equal(b.civic.logistics.priority.slots,2)
})
test('T093 B03 defense proposes real bilateral terms with no forced loss, interrupted handover never spends twice',()=>{
  for(const side of ['A','B']){
    const s=choose('B03.'+side,a=>{
      Object.assign(a.civic.events.fields,{defenderWon:1,modulesDue:0})
      update(a,'URS',{war:true,relation:0})
    })
    assert.equal(s.civic.foreign.actions.at(-1).id,side==='A'?'TRUCE':'PEACE')
    assert.ok(!s.civic.foreign.transfers?.length)
    assert.ok(!s.civic.events.fields.lostModules)
  }
  const s=choose('B03.B'),f=s.civic.events.fields,first=s.civic.foreign.transfers[0]
  const id=first.assets[0].city
  s.civic.foreign.control[id]={occupier:'URS'}
  worksTurn(s)
  assert.ok(first.wait)
  assert.equal(f.modulesDue,25)
  delete s.civic.foreign.control[id]
  for(let i=0;i<16;i++){worksTurn(s);s.turn++}
  assert.equal(f.modulesDue,0)
  assert.equal(f.lostModules.length,25)
  assert.equal(new Set(f.lostModules.map(x=>[x.city,x.type,x.level].join('/'))).size,25)
})
test('T093 B04 actual foreign negotiation timing differs, B05 uses fallback, B06 records two outposts',()=>{
  const fast=choose('B04.A'),slow=choose('B04.B')
  assert.equal(offer(slow,'VIC','TRADE').negotiation-offer(fast,'VIC','TRADE').negotiation,2)
  assert.equal(slow.civic.maneuver.posts.length,2)
  const a=choose('B05.A'),b=choose('B05.B')
  assert.equal(a.civic.events.fields.westernAid.fallback,'保护侨民')
  assert.equal(b.civic.maneuver.posts.length,4)
  assert.equal(b.civic.logistics.priority.slots,2)
  const c=choose('B06.A')
  assert.equal(Object.keys(c.civic.maneuver.vacating).length,2)
})

import {gridRate,modernSignals} from './continental.mjs'
suite('T094','B',7)
test('T094 B07 September only, cannot rename if control or vote lost, recheck when tower is rebuilt',()=>{
  for(const month of [8,10]){
    const {s,e}=prepare('B07.A',s=>s.epoch=[1077,month,1])
    assert.ok(!eligible(s,e,e.trigger.phase))
  }
  const b=choose('B07.B'),name=b.civic.gov.names.LEI01
  b.civic.projects.push({type:'TOWER',city:'LEI01',id:'P2',status:'已完工',ended:5})
  b.turn=6;b.civic.gov.support=[20,30,40];modernSignals(b)
  assert.ok(name.deferred)
  b.civic.gov.support=[70,70,70];b.civic.foreign.control.LEI01={occupier:'URS'}
  modernSignals(b);assert.ok(name.deferred)
  delete b.civic.foreign.control.LEI01;modernSignals(b)
  assert.equal(name.project,'P2')
  assert.ok(!name.deferred)
  assert.equal(name.old,'维杜尼亚')
  assert.equal(name.name,'崔林特尔梅')
})
test('T094 B08 no prisoner exchange without a pair, occupied capital has no warehouse rights',()=>{
  const {s,request}=prepare('B08.B',s=>s.civic.combat.pool.pop())
  const before=structuredClone(s)
  assert.match(execute(s,request,domainOrder).reason,/双方/)
  assert.deepEqual(s,before)
  const a=choose('B08.B')
  assert.equal(a.civic.logistics.resettle[0].count,1)
  assert.ok(a.blocked.includes('KZD01'))
  assert.equal(a.civic.cities.KZD51.waterRepair.points,3)
})
test('T094 B10 normal winter agenda closes if a trial is rejected, trade never grants garrison rights',()=>{
  const w=createOrders(start('KJE',1096),'KJE-agenda')
  while(w.view().turn<12)w.advance(w.view().turn+1)
  assert.ok(!w.economy('KJE01','events').rows.some(r=>r.id==='B10'))
  w.advance(13)
  assert.ok(w.economy('KJE01','events').rows.some(r=>r.id==='B10'))
  const b=choose('B10.B',s=>s.civic.gov.support=[0,30,70])
  assert.ok(!b.civic.network.permits.some(p=>p.purpose==='trade'))
  const a=choose('B10.A')
  assert.ok(!a.civic.network.permits.some(p=>p.purpose==='military'))
})
test('T094 B11 envoys wait when a treaty expires mid-route, an invitation is no signature',()=>{
  const s=openCampaign(start('LAT',1096),'summit')
  s.turn=70
  const signed={id:'PASS',from:69,until:72,to:'SIR',source:'D1',parties:['LAT','SIR']}
  s.civic.foreign.agreements.push(signed)
  for(let i=70;i<88;i++){s.turn=i;modernSignals(s)}
  const m=s.civic.foreign.messengers[0]
  assert.ok(m.at<m.length&&!m.arrived)
  assert.match(m.wait,/许可/)
  assert.deepEqual(s.civic.events.fields.delegates,[])
  signed.until=120
  for(let i=88;i<104;i++){s.turn=i;modernSignals(s)}
  assert.equal(m.at,66)
  assert.deepEqual(s.civic.events.fields.delegates,['SIR'])
})
test('T094 B12 budget requires a live lab, military production and six energy, modifies hospital and factory load',()=>{
  const a=choose('B12.A'),b=choose('B12.B')
  assert.equal(gridRate(a),1200)
  assert.equal(gridRate(b),-800)
  assert.equal(b.civic.gov.grants.study,6)
  const s=openCampaign(start('COL',1096),'budget')
  s.turn=13;s.civic.cities.COL02.plan=['REC09','REC02']
  const e=table.get('B12')
  modernSignals(s)
  assert.ok(eligible(s,e,'afterOrders'))
  s.ledger.balances.COL02.energy=5
  assert.ok(!eligible(s,e,'afterOrders'))
})

import {officeReady} from './provincial.mjs'
import {point} from './maneuver.mjs'
import {conferenceTurn} from './conference.mjs'
suite('T095','B',13)
test('T095 B13 one caravan is insufficient, shared water grants one rescue slot only after three turns',()=>{
  const e=table.get('B13')
  assert.ok(!eligible(fixture(e,null,'rule_false').s,e,'afterOrders'))
  const s=choose('B13.B'),t=s.turn
  at(s,t+2);assert.ok(!s.civic.logistics.priority)
  at(s,t+3);assert.equal(s.civic.logistics.priority.slots,1)
  s.civic.logistics.priority.slots=0
  at(s,t+4);assert.equal(s.civic.logistics.priority.slots,0)
})
test('T095 B14 two actual district stamps and the previous bill, no direct warehouse access',()=>{
  const s=choose('B14.A')
  assert.deepEqual(s.civic.finance.claims.map(x=>x.actor),['BOL','DOS','UNION'])
  assert.equal(s.civic.finance.clearing.claims,1)
  assert.ok(s.blocked.includes('BOL01')&&s.blocked.includes('BOL02'))
  const b=choose('B14.B')
  closeFinance(b);const t=b.civic.finance.detour.collected
  b.turn+=6;closeFinance(b)
  assert.equal(b.civic.finance.detour.collected,t)
  assert.equal(b.civic.finance.months.flatMap(r=>r.entries).filter(r=>r.reason==='双区税单清缴').length,1)
})
test('T095 B15 notarial detour waits for signature and cannot keep using the implicated road',()=>{
  const b=choose('B15.B'),m=b.freight.shipments[0]
  assert.ok(m.distance>10)
  assert.ok(m.segments.some(x=>x.withdraw))
  at(b,b.turn+6);conferenceTurn(b)
  assert.ok(!b.civic.foreign.hearing.closed)
  assert.equal(b.civic.foreign.hearing.wait,'公证车队未签收')
  const a=choose('B15.A')
  a.civic.foreign.control.SIR02={occupier:'VIC'}
  at(a,a.turn+1)
  assert.equal(a.civic.cities.SIR02.factoryUntil,a.turn+3)
})
test('T095 B16 actual patrol coverage resets missed observations',()=>{
  const {s,e}=prepare('B16.A')
  assert.ok(eligible(s,e,'afterOrders'))
  s.civic.forces.groups[0].position=point(s,'SAM02')
  at(s,s.turn+1)
  assert.equal(s.civic.events.fields.staleTurns,0)
  assert.ok(!eligible(s,e,'afterOrders'))
})
test('T095 B17 requires a real mover, two physical post roads and access, and preserves the old site',()=>{
  const plain=openCampaign(start('YEN',1096),'unmoved'),e=table.get('B17')
  Object.assign(plain.civic.events.fields,{cityMoved:1,oldMailRoutes:2})
  assert.ok(!eligible(plain,e,'afterOrders'))
  const {s}=prepare('B17.A')
  const m=s.freight.moves.YEN03
  assert.equal(s.receipts[m.orderId].receipt.kind,'Move')
  assert.ok(m.phase==='docked'&&m.spent===3&&officeReady(s))
  assert.deepEqual(s.civic.logistics.postOffice.routes.map(r=>r.from),['YEN01','YEN16'])
  s.civic.foreign.control.YEN16={occupier:'URS'}
  assert.ok(!eligible(s,e,'afterOrders'))
  delete s.civic.foreign.control.YEN16
  delete s.receipts[m.orderId]
  assert.ok(!eligible(s,e,'afterOrders'))
  const a=choose('B17.A'),b=choose('B17.B')
  assert.equal(a.ledger.balances.YEN01.food-b.ledger.balances.YEN01.food,2)
  at(a,a.turn+1);at(b,b.turn+1)
  assert.ok(a.civic.logistics.postOffice.routes.every(r=>r.to==='YEN07'&&r.address===m.mobileId))
  assert.ok(b.civic.logistics.postOffice.routes.every(r=>r.to==='YEN03'&&r.address===m.siteId))
  assert.ok(a.ledger.balances[m.siteId]&&b.ledger.balances[m.siteId])
  assert.equal(a.civic.events.fields.oldMailRoutes,0)
  assert.equal(b.civic.events.fields.oldMailRoutes,2)
})
test('T095 B18 no extraction means no echo, contact keeps two routes and stops six turns',()=>{
  const e=table.get('B18')
  assert.ok(!eligible(fixture(e,null,'rule_false').s,e,e.trigger.phase))
  const a=choose('B18.A'),b=choose('B18.B')
  assert.ok(a.civic.logistics.echo.ore>0)
  assert.equal(a.civic.cities.RIM54.mineUntil,a.turn+6)
  assert.equal(a.civic.network.tunnel.routes.length,2)
  assert.ok(a.civic.network.tunnel.routes.every(r=>r.length))
  assert.notDeepEqual(a.freight.shipments[0].segments,b.freight.shipments[0].segments)
})

suite('T096','B',19)
test('T096 B19 succession and garrison are both required. Guards and withdrawal leave different receipts',()=>{
  for(const key of ['successionVacant','garrisons']){
    const {s,e}=prepare('B19.A',s=>{s.civic.events.fields[key]=0})
    assert.ok(!eligible(s,e,e.trigger.phase))
  }
  const a=choose('B19.A').civic.era.regional.B19,b=choose('B19.B').civic.era.regional.B19
  assert.ok(a.column.some(g=>g.length>0)&&b.guards.length>0)
  assert.equal(choose('B20.A').civic.era.regional.B20.previous,null)
})
test('T096 B23 watch exactly the unexpired local opportunities',()=>{
  const a=choose('B23.A'),b=choose('B23.A',s=>{s.epoch[0]=1049})
  assert.ok(a.civic.events.watch.includes('D05'))
  assert.ok(b.civic.events.expired.includes('D05')&&!b.civic.events.watch.includes('D05'))
  assert.ok(b.civic.events.watch.includes('D06'))
})
test('T096 B23 arms aid is repaid once per month with a hard cap',()=>{
  const a=choose('B23.A')
  assert.equal(a.civic.finance.aidRepayment.remaining,6)
  for(let i=0;i<4;i++){
    for(let t=1+6*i;t<=6+6*i;t++){a.turn=t;accrue(a)}
    closeFinance(a);closeFinance(a)
    assert.equal(a.civic.finance.aidRepayment.remaining,Math.max(0,4-i*2))
  }
  assert.equal(a.civic.finance.months.flatMap(m=>m.entries).filter(r=>r.reason.includes('军械外援')).reduce((x,r)=>x+r.amount,0),-600)
})
test('T096 B24 education takes two years, then increases throughput at stations only',()=>{
  const s=choose('B24.A')
  at(s,144)
  assert.ok(!s.civic.network.academy)
  at(s,145);at(s,146)
  const net=s.civic.network
  assert.deepEqual(net.academy,{turn:145,bonus:8})
  const t=()=>traffic(s.map,s.turn,s.sky,net),base=t()
  const r=[...base.roads.values()].find(r=>r.ends.some(k=>s.civic.cities[k])&&base.capacity({roadId:r.id})>=13)
  assert.ok(r)
  const leg={roadId:r.id},old=base.capacity(leg)
  net.stations={...net.stations,[r.ends.find(k=>s.civic.cities[k])]:{level:1}}
  assert.equal(t().capacity(leg),old+Math.floor(old*0.08))
})

import {maritime} from './sea.mjs'
import {laborChange} from './labor.mjs'
import {tradeOrder} from './trade.mjs'
import {networkFor} from './roads.mjs'
suite('T097','D',1)
test('T097 D01–06 independent background never forges predecessor choices in inherited play',()=>{
  for(let i=1;i<=6;i++){
    const {s,e}=prepare('D0'+i+'.A')
    const p=e.trigger.historyOrDecision
    assert.ok(s.civic.era.background.includes(p)&&s.civic.events.history.includes(p))
    s.civic.era.mode='inherited';s.civic.era.background=[];s.civic.events.history=[]
    scan(s,e.trigger.phase)
    assert.ok(!eligible(s,e,e.trigger.phase))
    assert.ok(!s.civic.events.decisions[p])
  }
})
test('T097 D01 beacon survey needs treaty, alternative actually loads a land convoy',()=>{
  const a=choose('D01.A'),b=choose('D01.B')
  const missing=s=>maritime(s.map,s.turn,'IBR',s.civic.network).routes.find(r=>r.id==='SEA2').missing
  assert.ok(!missing(a).includes('勘察')&&missing(a).includes('航行协定'))
  assert.ok(missing(b).includes('勘察')&&b.freight.shipments.some(x=>x.mode==='road'))
  assert.equal(b.ledger.balances.IBR02.energy-a.ledger.balances.IBR02.energy,4)
  assert.equal(a.ledger.balances.IBR02.food-b.ledger.balances.IBR02.food,3)
})
test('T097 D02 routes tie up caravans or escort medicine. D04 suspends reinforcement',()=>{
  const a=choose('D02.A'),b=choose('D02.B'),c=choose('D04.B')
  assert.throws(()=>tradeOrder(a,{kind:'Import',body:{city:'IBR02'}}),/停运/)
  assert.equal(b.freight.shipments[0].escort,'D02.B')
  assert.equal(b.civic.gov.grants.water,6)
  assert.throws(()=>laborChange(c,{kind:'Recruit',body:{city:'MIN04',count:1}}),/补员暂停/)
  assert.equal(c.civic.network.trainingUntil,c.turn+2)
})
test('T097 D06 civilian path never grants military access',()=>{
  const s=choose('D06.A')
  const edge=Object.values(s.civic.network.edges)[0]
  const plan=purpose=>networkFor(s).net.plan(...edge.ends,{},{purpose,turn:s.turn,actor:'BOL'})
  assert.ok(plan('civil').ok)
  assert.ok(!plan('military').segments?.some(r=>r.roadId===edge.id))
})

import {districtSignals,passState} from './local-events.mjs'
suite('T098','D',7)
test('T098 D07 requires simultaneous pass closure, local medical shortage and snow, preserves independent blockades',()=>{
  for(const change of [
    s=>{s.sky.snow=0},
    s=>{s.civic.network.gateRules=[]},
    s=>{s.ledger.balances.KJE01.med=6},
    s=>{s.civic.events.fields.snowRisk=0}
  ]){
    const {s,e}=prepare('D07.A',change)
    assert.ok(!eligible(s,e,e.trigger.phase))
  }
  const a=choose('D07.A'),b=choose('D07.B')
  assert.ok(!passState(a).closed&&passState(b).closed)
  assert.equal(passState(b).stock-passState(a).stock,2)
  assert.equal(a.civic.treasury+400,b.civic.treasury)
  at(a,a.turn+72)
  assert.equal(passState(a).relay,2)
  const c=choose('D07.A',s=>s.civic.network.gateRules.push({from:1,until:100,closed:true,roads:['XR0824','XR0850']}))
  assert.ok(passState(c).closed)
})
test('T098 D08 requires two distinct survey roads. A scout review does not lift fog',()=>{
  const {s,e}=prepare('D08.A')
  s.civic.logistics.watchPost.reports.pop()
  assert.ok(!eligible(s,e,e.trigger.phase))
  const b=choose('D08.B')
  assert.ok(b.civic.forces.groups.some(g=>g.lockUntil===b.turn+6))
  assert.equal(b.civic.logistics.watchPost.recheck,b.turn+6)
})
test('T098 D09 repair labor is counted only after confirmed settlement, never on departure',()=>{
  const s=choose('D09.B')
  const c=s.civic.cities.KZD52
  assert.equal(s.civic.gov.grants.labourDebt,0)
  assert.equal(c.repairHands,undefined)
  for(let i=0;i<30&&s.civic.migrations[0].left;i++){s.turn++;transitPeople(s)}
  const m=s.civic.migrations[0]
  districtSignals(s)
  assert.equal(c.repairHands,undefined)
  migration(s,{kind:'Settle',body:{batch:m.id}})
  districtSignals(s);districtSignals(s)
  assert.equal(c.repairHands,m.count)
})
test('T098 D10 two mines share one worn road, alternative keeps quantity on different branches',()=>{
  const a=choose('D10.A'),b=choose('D10.B')
  assert.equal(a.civic.cities.RIM54.mineUntil,a.turn+8)
  at(a,a.turn+6)
  assert.equal(a.civic.logistics.mineRoad.finished,a.turn)
  const m=b.freight.shipments
  assert.equal(m.reduce((x,r)=>x+r.quantity,0),2)
  assert.notDeepEqual(m[0].segments,m[1].segments)
})
test('T098 D11 verifies the foreign warning, rejection without a local permit leaves the clock intact',()=>{
  const {s,request}=prepare('D11.B')
  assert.equal(s.civic.crisis.contact.move.actor,'URS')
  assert.equal(s.civic.events.decisions.B09,undefined)
  s.civic.network.permits=[]
  const before=structuredClone(s)
  assert.match(execute(s,request,domainOrder).reason,/许可/)
  assert.deepEqual(s,before)
  assert.ok(choose('D11.B').civic.network.medical['D11.B'].distance)
})
test('T098 D12 overload requires an actual prior receipt, hospital, research and arms demand',()=>{
  for(const change of [
    s=>{delete s.civic.events.decisions.B12},
    s=>{s.civic.cities.COL03.clinic=false},
    s=>{s.civic.cities.COL02.plan=['REC09']}
  ]){
    const {s,e}=prepare('D12.A',change)
    assert.ok(!eligible(s,e,e.trigger.phase))
  }
  const a=choose('D12.A'),b=choose('D12.B')
  assert.equal(Object.values(a.civic.cities).filter(c=>c.factoryUntil===a.turn+6).length,2)
  assert.ok(a.civic.cities.COL03.clinic)
  assert.equal(b.civic.gov.grants.study,-6)
  assert.equal(gridRate(a),0)
  assert.equal(gridRate(b),600)
})
