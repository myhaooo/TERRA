import test from 'node:test'
import assert from 'node:assert/strict'
import {fixture} from './story-fixtures.mjs'
import {openCampaign} from './warehouse.mjs'
import {execute} from './vendor/dot/commands.mjs'
import {domainOrder,monthlyDomains} from './domains.mjs'
import {scan,table,events} from './events.mjs'
import {runOperation} from './event-registry.mjs'
import {improve,relation} from './relations.mjs'
import {forecast} from './weather.mjs'
import spec from './content/v7/eventOps.json' with {type:'json'}

// Preserve the original choice and production handler. Cross-card operations are
// exercised separately until every domain for the complete choice is available.
function scenario(choice,city){
  const event=choice.split('.')[0],e=table.get(event),t=e.trigger
  const year=t.years?.[0]??e.map
  const epoch=[year,t.month??(t.months?+t.months[0].slice(-2):1),1]
  let s=openCampaign({actor:e.nation,map:e.map,epoch:[e.map,e.map===1029?8:11,1],seed:1},'event-rules')
  // Controlled dates exercise historical clauses without issuing a new campaign.
  events.open(s)
  s.epoch=epoch
  s.turn=Array.isArray(t.window)?Math.max(1,t.window[0]):1
  s.sky=forecast(s)
  const d=s.civic.events
  if(t.historyOrDecision)d.history.push(t.historyOrDecision)
  for(const q of [...t.all??[],...t.check?[t.check]:[]])d.fields[q.field]=q.value
  // Preserve the per-operation assertions on actual stale reports and two productive mines.
  if(['D08','D10'].includes(event)){
    const scene=fixture(e,null,'before_load')
    s=scene.s
    city??=scene.city
  }
  city??=Object.keys(s.civic.cities).find(k=>!s.blocked.includes(k))
  const req={schema:6,gameId:s.gameId,map:s.map,actor:e.nation,kind:'National',phase:s.phase,
    turn:s.turn,expectedRevision:s.revision,idempotencyKey:choice,body:{city,choice,event,domain:'events',action:'decide'}}
  return {s,e,req}
}
function exercise(key,choice,prepare,verify,city,isolated=false){
  const card='T0'+spec[key].card
  test(card+' '+choice+' '+key+(isolated?' domain':' choice'),()=>{
    const {s,e,req}=scenario(choice,city)
    const id=req.body.city
    const command=e.choices.find(c=>c.id===choice).effects.find(x=>x.key===key)
    prepare?.(s,id)
    scan(s,e.trigger.phase)
    const snapshot=JSON.stringify(s)
    const single=(draft,r,receiptId)=>runOperation(draft,e,{choice,city:id,receiptId},command)
    const handler=isolated?single:domainOrder
    const args=command.args
    try{
      for(const invalid of [[],[...args,1],args.map((a,i)=>i?a:typeof a==='string'?'T99':a+1)]){
        if(JSON.stringify(invalid)===JSON.stringify(args))continue
        command.args=invalid
        const bad=execute(s,req,single)
        assert.equal(bad.accepted,false)
        assert.match(bad.reason,/参数或事件目标/)
      }
    }finally{command.args=args}
    assert.equal(execute(s,{...req,actor:'UNKNOWN'},handler).accepted,false)
    const rollback=execute(s,req,(draft,r,rid)=>{
      handler(draft,r,rid)
      throw Error('后续失败')
    })
    assert.equal(rollback.reason,'后续失败',choice+' '+rollback.reason)
    assert.equal(JSON.stringify(s),snapshot)
    const result=execute(s,req,handler)
    assert.ok(result.accepted,result.reason)
    const next=result.state
    const replay=execute(next,req,handler)
    assert.ok(replay.replayed)
    assert.deepEqual(replay.receipt,result.receipt)
    assert.equal(replay.state.history.length,s.history.length+1)
    assert.equal(JSON.stringify(s),snapshot)
    if(!isolated)assert.equal(next.civic.events.decisions[e.id].choice,choice)
    verify(next,s,id,result.receipt)
  })
}
function advance(s,n){
  for(let i=0;i<n;i++){monthlyDomains(s);s.turn++}
}
function prisoners(s,id){
  s.civic.combat.pool.push(...[s.actors[0],'LAT'].map(actor=>({actor,city:id,unit:actor,captured:2})))
}
exercise('exchangePOW','B22.B',prisoners,s=>{
  assert.equal(s.civic.logistics.resettle[0].count,1)
  assert.ok(s.civic.combat.pool.every(p=>p.captured===1))
})
exercise('jointDefence','C10.A',null,s=>assert.ok(s.civic.gov.localDefence.includes('G1')))
exercise('referendum','C10.B',null,s=>assert.ok(s.civic.gov.referendum.cities.length>=3))
exercise('proposePass','C12.A',s=>improve(s,'VIC',60),(s,b)=>{
  assert.equal(s.civic.treasury,b.civic.treasury-600)
  assert.equal(s.civic.foreign.actions.length,3)
  advance(s,6)
  assert.ok(relation(s,'VIC').militaryTransit)
  assert.ok(!relation(s,'LEI').militaryTransit)
})
exercise('guarantee','C12.B',s=>improve(s,'VIC',60),s=>{
  const a=s.civic.foreign.actions.at(-1)
  advance(s,a.ready-s.turn)
  assert.equal(relation(s,'VIC').active.find(t=>t.id==='GUAR').until,a.ready+72)
  assert.equal(s.civic.gov.grants.tradeLicense,4)
})
exercise('withdraw','B19.A',null,s=>assert.equal(s.civic.forces.groups.filter(g=>g.order?.stance==='retreat').length,2))
test('T057 A42.B needs bed reservation before any exchange',()=>{
  const {s,req}=scenario('A42.B')
  scan(s,'afterOrders')
  const result=execute(s,req,domainOrder)
  assert.ok(!result.accepted)
  assert.equal(s.civic.events.decisions.A42,undefined)
})

exercise('arbitration','B22.A',null,s=>assert.equal(s.civic.foreign.arbitration.judge,'LAT'),undefined,true)
exercise('defencePact','B21.A',null,s=>assert.ok(s.civic.gov.localDefence.includes('MIN01')))
exercise('recognise','B21.B',null,s=>{
  assert.equal(s.civic.gov.recognition.country,'MIN')
  assert.equal(s.civic.forces.groups.filter(g=>g.order?.stance==='retreat').length,2)
})
exercise('proposeAid','B06.B',s=>improve(s,'VIC',100),(s,b)=>{
  assert.equal(s.civic.gov.pp,b.civic.gov.pp-6)
  assert.equal(s.civic.foreign.actions.at(-1).id,'GUAR')
})
exercise('rename','B07.A',null,s=>assert.equal(s.civic.gov.names.LEI01.name,'崔林特尔梅'))
exercise('deferRename','B07.B',null,s=>assert.equal(s.civic.gov.names.LEI01.old,'维杜尼亚'))

exercise('stopCore','B09.A',(s,id)=>{s.civic.cities[id].factory={civil:8e6}},(s,b,id)=>{
  assert.equal(s.civic.events.fields.powered,0)
  assert.equal(s.civic.cities[id].factory.civil,0)
})
exercise('supervisedTrade','B10.A',null,s=>assert.ok(s.civic.network.permits.some(p=>p.purpose==='trade')))
exercise('trialPass','B10.B',null,s=>assert.ok(s.civic.network.permits.some(p=>p.purpose==='trade'&&p.permitUntil===s.turn+17)))
exercise('vote','B10.B',s=>{s.civic.gov.support=[20,20,80]},s=>{
  assert.equal(s.civic.gov.clanVote.yes,1)
  assert.ok(!s.civic.network.permits.some(p=>p.purpose==='trade'))
})
exercise('summitDelay','B11.A',null,s=>{
  advance(s,5);assert.ok(!s.civic.foreign.summit.closed)
  advance(s,1);assert.equal(s.civic.foreign.summit.closed,s.turn)
})
exercise('medTreaty','B11.B',s=>{s.civic.events.fields.delegates=['SIR']},s=>{
  assert.ok(relation(s,'SIR').active.some(t=>t.id==='MED'))
  assert.ok(!relation(s,'VIC').active.some(t=>t.id==='MED'))
})

exercise('removeTax','B14.A',s=>{s.civic.events.fields.taxClaims=3},(s,b)=>{
  assert.equal(s.civic.finance.clearing.claims,1)
  assert.equal(b.civic.treasury-s.civic.treasury,600)
})
exercise('hearingDelay','B15.B',null,s=>{
  advance(s,6)
  assert.equal(s.civic.foreign.hearing.ruling,'审结')
  assert.equal(s.civic.events.fields.summons,0)
})
exercise('tunnelContact','B18.A',null,s=>assert.ok(s.civic.network.tunnel.routes.every(r=>r.length)),undefined,true)

import {createOrders} from './warehouse.mjs'
import {operate,travel,quoteTrip} from './freight.mjs'
import {settle} from './decisions.mjs'
import {update} from './relations.mjs'
import {transitPeople} from './people.mjs'
import {traffic} from './traffic.mjs'
const issue=(w,kind,body)=>w.submit(w.operation(kind,body))
exercise('dispatch','A01.A',null,(s,b)=>{
  assert.equal(s.ledger.balances.G4.supply,9)
  assert.equal(b.ledger.balances.G4.supply,21)
  travel(s)
  assert.equal(s.ledger.balances['@cargo'].supply,12)
  assert.equal(Object.keys(s.ledger.reservations).length,0)
},'G4')
const snow=s=>{s.turn=25;s.sky.winter=true}
exercise('cargo','A17.A',s=>{s.sky.winter=true},(s,b,id)=>{
  const amount=b.ledger.balances[id].supply
  assert.equal(s.ledger.balances[id].supply,amount-4)
  assert.equal(s.civic.stability,b.civic.stability)
  for(let i=0;i<80&&s.freight.shipments.some(m=>m.status!=='arrived');i++){travel(s);s.turn++}
  for(const m of s.freight.shipments)operate(s,{kind:'Receive',body:{shipmentId:m.shipmentId}},m.shipmentId)
  settle(s,table)
  assert.equal(s.civic.stability,Math.min(100,b.civic.stability+8))
  assert.equal(s.ledger.balances[id].supply,amount-4)
},'U3')
exercise('supplyFirst','A16.B',s=>{s.ledger.balances.G5.food=0;s.civic.forces.groups[0].units[0].supply=8},
  s=>assert.equal(s.civic.forces.groups[0].units[0].supply,9))
exercise('medOnly','A21.B',null,s=>assert.throws(()=>quoteTrip(s,{source:'V1',target:'V5',quantity:1}),/医疗/))
exercise('evacTrucks','A20.B',s=>{s.civic.migrations.push({city:'G14',left:8,roads:[],id:'M1'})},s=>{
  transitPeople(s);assert.equal(s.civic.migrations[0].left,5)
})
exercise('supplyRoad','A28.B',null,s=>assert.ok(s.civic.network.supplyRoads.length),undefined,true)
test('T061 A01 save before and after departure',()=>{
  let w=createOrders({map:1029,epoch:[1029,8,1],seed:1,actor:'GAU'},'dispatch')
  const req=w.operation('National',{domain:'events',event:'A01',choice:'A01.B',action:'decide',city:'G4'})
  assert.ok(w.submit(req).accepted)
  for(const t of [1,2]){
    if(t===2)w.advance(t)
    const save=w.checkpoint()
    w=restoreGame(save)
    assert.ok(w.submit(req).replayed)
    assert.equal(w.checkpoint(),save)
    assert.equal(w.accounts().rows.G4.held.supply,t===1?12:0)
    assert.equal(w.freight().inTransit,t===1?0:12)
  }
})
function restoreGame(save){
  const j=JSON.parse(save)
  return createOrders(j.scenario,j.gameId,j)
}
for(const [choice,id,source] of [['A12.A','L1','L3'],['A16.A','G3','G3'],['A17.A','U3','U3'],['A17.B','U3','U3'],['A39.A','V10','V10']]){
  test('T061 X07 '+choice+' exact, short, surplus, cancellation',()=>{
    const {s,e,req}=scenario(choice,id)
    const cmd=e.choices.find(c=>c.id===choice).effects.find(x=>x.key==='cargo')
    const [key,n]=cmd.args
    const run=(draft,r,receiptId)=>runOperation(draft,e,{choice,city:id,receiptId},cmd)
    for(const amount of [n-1,n,n+2]){
      s.ledger.balances[source][key]=amount
      const res=execute(s,req,run)
      if(amount<n){assert.equal(res.accepted,false);continue}
      assert.ok(res.accepted,res.reason)
      const next=res.state
      assert.equal(next.ledger.balances[source][key],amount-n)
      assert.ok(execute(next,req,run).replayed)
      if(choice==='A12.A')continue
      const target=next.freight.shipments[0].target
      next.civic.foreign.control[target]={occupier:'OTHER'}
      travel(next);travel(next)
      assert.equal(next.ledger.balances[source][key],amount)
      assert.equal(Object.keys(next.ledger.reservations).length,0)
    }
  })
}

function roadCapacity(s){
  const t=traffic(s.map,s.turn,s.sky,s.civic.network)
  return Math.max(...[...t.roads.keys()].map(roadId=>t.capacity({roadId})))
}
exercise('grainDelay','A30.B',s=>{s.civic.events.fields.cutTurns={L7:2}},s=>assert.equal(s.civic.finance.grainReview.due,s.turn+3))
exercise('armsDelay','A34.A',s=>s.civic.forces.jobs.push({city:'U1',ready:s.turn+4}),s=>assert.equal(s.civic.forces.jobs[0].ready,s.turn+10),'U1',true)
function signedExhibit(s,b,id,receipt){
  const item=Object.values(s.freight.exhibits)[0]
  for(let i=0;i<100&&s.freight.shipments.some(m=>m.status==='moving');i++){travel(s);s.turn++}
  for(const shipmentId of item.ids)operate(s,{kind:'Receive',body:{shipmentId}},shipmentId)
  assert.equal(item.count,item.received)
}
exercise('bookCargo','A41.A',null,signedExhibit)
exercise('truckLock','A41.A',null,(s,b)=>assert.equal(roadCapacity(s),roadCapacity(b)-1))
exercise('capacity','A43.B',s=>update(s,'GAU',{war:true}),(s,b)=>{
  assert.equal(roadCapacity(s),roadCapacity(b)+3)
  s.turn+=6;b.turn+=6
  assert.equal(roadCapacity(s),roadCapacity(b))
})
exercise('moveMachine','A44.A',null,signedExhibit,undefined,true)

exercise('moveNow','A48.B',s=>s.civic.migrations.push({city:'G1',left:5,roads:[],id:'M1'}),s=>{
  transitPeople(s);assert.equal(s.civic.migrations[0].left,3)
},undefined,true)
exercise('deliverOre','C08.B',s=>{s.ledger.balances.U3.ore=4;s.civic.events.fields.stockTurns={U21:1}},s=>{
  assert.ok(!s.civic.gov.industryCredit)
  for(let i=0;i<150&&s.freight.shipments.some(m=>m.status!=='arrived');i++){travel(s);s.turn++}
  for(const m of s.freight.shipments)operate(s,{kind:'Receive',body:{shipmentId:m.shipmentId}},m.shipmentId)
  settle(s,table);settle(s,table)
  assert.equal(s.civic.gov.industryCredit,4e6)
},'U3')
exercise('packLock','B13.A',null,(s,b)=>assert.equal(roadCapacity(s),Math.floor(roadCapacity(b)/2)))
function sendTo(target){
  return (s,id)=>operate(s,{kind:'Send',body:{source:id,target,quantity:1}},'caravan')
}
exercise('escort','B15.A',sendTo('SIR02'),s=>assert.equal(s.freight.shipments[0].priority,2),'SIR01')
exercise('reroute','B18.B',sendTo('RIM06'),(s,b)=>assert.notDeepEqual(s.freight.shipments[0].segments,b.freight.shipments[0].segments),'RIM01')
exercise('landConvoy','D01.B',null,s=>assert.equal(s.freight.shipments[0].mode,'road'))

import {tradeOrder} from './trade.mjs'
import {laborChange} from './labor.mjs'
exercise('tradeStop','D02.A',null,(s,b,id)=>{
  const buy=()=>tradeOrder(s,{kind:'Import',body:{city:id}})
  assert.throws(buy,/停运/)
  s.turn+=2
  assert.throws(buy,/禁运或缺少/)
})
exercise('trainStop','D04.B',null,(s,b,id)=>{
  const recruit=()=>laborChange(s,{kind:'Recruit',body:{city:id,count:1}})
  assert.throws(recruit,/补员暂停/)
  assert.equal(s.civic.network.trainingUntil,s.turn+2)
})

import {opponents,point} from './maneuver.mjs'
import {moveQuote,moveTurn} from './relocation.mjs'
import {world} from './freight.mjs'
function approach(site){
  return s=>{const g=opponents(s)[0];g.position=point(s,site);g.at=site}
}
function moving(s,id){
  operate(s,{kind:'Move',body:{city:id,percent:80}},'caravan')
  for(let i=0;i<2;i++)moveTurn(s,world(s.map))
}
exercise('move','A02.A',approach('L2'),(s,b)=>{
  for(let i=0;i<27;i++){moveTurn(s,world(s.map));s.turn++}
  assert.equal(s.freight.moves.L2.phase,'docked')
  assert.equal(s.freight.moves.L2.spent,12)
  assert.equal(s.ledger.balances.L2.energy,b.ledger.balances.L2.energy-12)
},'L2')
exercise('evacuate','B09.B',null,(s,b,id)=>{
  assert.equal(b.civic.cities[id].population-s.civic.cities[id].population,300)
  assert.equal(s.civic.migrations[0].count,300)
})
exercise('resettleDelay','A10.A',null,s=>assert.equal(s.civic.logistics.settleAfter,s.turn+6))
exercise('evacuateWorkers','A12.B',approach('L22'),s=>assert.equal(s.civic.migrations[0].technicians,6),'L1')
exercise('pauseCity','A14.A',moving,s=>{
  for(let i=0;i<2;i++){moveTurn(s,world(s.map));s.turn++}
  assert.equal(s.freight.moves.L2.pathIndex,0)
  moveTurn(s,world(s.map))
  assert.equal(s.freight.moves.L2.pathIndex,2)
},'L2')
exercise('restartDelay','A14.B',moving,s=>{
  for(let i=0;i<25;i++){moveTurn(s,world(s.map));s.turn++}
  assert.equal(s.civic.cities.L2.factoryUntil,s.turn+4)
},'L2')
for(const [size,rounds,fuel,cooldown] of [['SMALL',18,8,2],['MEDIUM',27,12,3],['LARGE',37,18,4],['MEGA',54,25,5]]){
  test('T065 X23 46 hexes '+size,()=>{
    const {s}=scenario('A02.A','L2')
    s.civic.cities.L2.mobilitySize=size
    s.ledger.balances.L2.energy=30
    const body={city:'L2',percent:80}
    const map=world(1029)
    assert.equal(moveQuote(s,map,body).rounds,rounds)
    operate(s,{kind:'Move',body},size)
    for(let i=0;i<rounds;i++){assert.notEqual(s.freight.moves.L2.phase,'docked');moveTurn(s,map);s.turn++}
    const m=s.freight.moves.L2
    assert.equal(m.phase,'docked')
    assert.equal(m.spent,fuel)
    assert.equal(m.nextMove,s.turn+cooldown)
  })
}

import {types} from './forces.mjs'
const ship=s=>s.civic.forces.groups.flatMap(g=>g.units).find(u=>u.type==='SHIP')
exercise('repairShip','A23.A',s=>{ship(s).hp--},s=>assert.equal(ship(s).hp,types.get('SHIP').hp),undefined,true)
function front(s){update(s,'GAU',{war:true})}
function freightTo(target){
  return (s,id)=>operate(s,{kind:'Send',body:{source:id,target,quantity:2}},'route')
}
exercise('tow','A23.B',(s,id)=>{front(s);freightTo('V3')(s,id);s.freight.shipments[0].wait='排队'},
  s=>assert.equal(s.freight.shipments[0].towed,s.turn),'V1')
function waiting(s,id){
  s.civic.events.fields.queueTurns=2
  s.civic.migrations.push({id:'M1',city:id,target:id,turn:s.turn,count:100,left:1,roads:[]})
}
exercise('relocate','A26.B',waiting,s=>assert.equal(s.civic.migrations[0].target,'L6'),'L1',true)
exercise('moveCivilians','A27.B',waiting,s=>assert.equal(s.civic.migrations[0].via,'V31'),'V5')
exercise('split','D10.B',freightTo('RIM06'),s=>{
  assert.equal(s.freight.shipments.length,2)
  assert.equal(s.freight.shipments.reduce((n,m)=>n+m.quantity,0),s.ledger.balances['@cargo'].supply)
},'RIM01')
function industry(s,id,n){s.civic.cities[id].factory={civil:n*1e6,turn:s.turn}}
exercise('repairCity','A34.A',(s,id)=>{front(s);industry(s,id,3);s.weather.damage.U8={hull:50}},s=>{
  assert.equal(s.weather.damage.U8.hull,100)
  assert.equal(s.civic.cities.U1.armsDue,s.turn+6)
},'U1')
exercise('repairCity','A32.A',(s,id)=>{moving(s,id);industry(s,id,2);s.weather.damage.G4={hull:45}},s=>{
  assert.equal(s.weather.damage.G4.hull,45)
  s.turn+=4;settle(s,table)
  assert.equal(s.weather.damage.G4.hull,100)
},'G4')

import {capacity as freeBeds} from './logistics.mjs'
exercise('dock','A34.B',moving,s=>assert.equal(s.freight.moves.U8.pauseUntil,s.turn+4),'U8',true)
exercise('convertTow','C03.A',null,s=>{
  assert.equal(s.civic.network.southBonus,2)
  assert.ok(s.civic.network.southRoads.length)
})
exercise('repatriate','A46.B',s=>{
  s.civic.migrations.push({id:'M1',city:'V5',via:'V31',target:'V1',left:0,count:101})
},s=>{assert.equal(s.civic.migrations.length,2);assert.equal(s.civic.migrations.reduce((n,m)=>n+m.count,0),101)})
exercise('register','C05.A',s=>s.civic.migrations.push({id:'M1',research:42,receipt:166}),s=>assert.equal(s.civic.migrations[0].registered,s.turn))
exercise('demobilize','C04.A',null,(s,b,id)=>assert.equal(s.civic.cities[id].active,b.civic.cities[id].active-1),'U1')
exercise('bedsLock','A42.B',prisoners,(s,b,id)=>{
  assert.equal(freeBeds(s,s.civic.cities[id]),freeBeds(b,b.civic.cities[id])-2)
  assert.equal(s.civic.logistics.resettle.length,1)
  s.turn+=2
  assert.equal(freeBeds(s,s.civic.cities[id]),freeBeds(b,b.civic.cities[id]))
},'V1')

exercise('mobilizeTowns','B20.A',null,(s,b)=>{
  assert.equal(s.civic.gov.localDefence.length,2)
  for(const id of s.civic.gov.localDefence)assert.equal(s.civic.cities[id].active,b.civic.cities[id].active+1)
})

function gateSpace(s,id){
  const t=traffic(s.map,s.turn,s.sky,s.civic.network)
  const edge=[...t.roads.values()].find(r=>r.gates.includes(id))
  return t.capacity({roadId:edge.id})
}
exercise('setGate','A11.A',(s,id)=>{
  approach('B3')(s)
  industry(s,id,3)
  s.civic.network.gateRules=[{gate:'B3',roads:['FR0007'],limit:8,from:1}]
},s=>{
  assert.equal(gateSpace(s,'B3'),8)
  s.turn+=4;settle(s,table);assert.equal(gateSpace(s,'B3'),16)
})
const limited=s=>{s.civic.events.fields.heavyLimit=1}
exercise('gateBoost','A13.A',limited,(s,b)=>{
  assert.equal(gateSpace(s,'B2'),gateSpace(b,'B2')+3)
  s.turn+=6;b.turn+=6
  assert.equal(gateSpace(s,'B2'),gateSpace(b,'B2'))
})
exercise('scoutRoute','A13.B',limited,s=>assert.ok(s.civic.network.surveys.B4.report.length))
exercise('clearPass','A22.B',s=>{s.sky.snow=1;s.sky.roads=['FR0011','FR0014']},s=>{
  assert.ok(gateSpace(s,'P3')>0)
  assert.equal(gateSpace(s,'P2'),0)
})
function threat(s){front(s);approach('B1')(s)}
exercise('closeGate','A29.A',threat,s=>{
  assert.equal(gateSpace(s,'B1'),0)
  s.turn+=4;settle(s,table)
  assert.equal(gateSpace(s,'B1'),10)
})
exercise('lightOnly','A29.B',threat,s=>assert.equal(gateSpace(s,'B1'),2))

import {networkFor} from './roads.mjs'
exercise('speedLimit','A32.B',moving,s=>{
  moveTurn(s,world(1029))
  assert.equal(s.freight.moves.G4.pathIndex,1)
},'G4')
exercise('checkpointOff','C07.A',null,s=>assert.ok(s.civic.network.fastTrade.length))
exercise('gateRaise','C11.B',limited,(s,b)=>{
  for(const id of ['B2','B5'])assert.equal(gateSpace(s,id),gateSpace(b,id)+3)
})
exercise('openCheckpoint','B22.A',null,s=>assert.ok(s.civic.network.permits.some(p=>p.actor==='LAT'&&p.cells.length)))
exercise('sealRoute','B16.A',null,s=>assert.ok(traffic(s.map,s.turn,s.sky,s.civic.network).closures.closedRoads.includes(s.civic.network.gateRules[0].roads[0])))
exercise('openTrail','D06.A',null,s=>{
  const edge=Object.values(s.civic.network.edges)[0]
  const plan=purpose=>networkFor(s).net.plan(...edge.ends,{},{purpose,turn:s.turn,actor:'BOL'})
  assert.ok(plan('civil').ok)
  assert.ok(!plan('military').segments?.some(r=>r.roadId===edge.id))
})

import {accrue} from './finance.mjs'
import {manufacture} from './production.mjs'
function coalition(s){update(s,'VIC',{war:true});s.civic.events.fields.cutTurns={G3:2,G1:2}}
exercise('taxLoss','A04.A',null,(s,b,id)=>{
  accrue(s);accrue(b)
  assert.ok(b.civic.cities[id].controlDays>s.civic.cities[id].controlDays)
},'L1',true)
exercise('factoryStop','A08.B',coalition,(s,b,id)=>{
  manufacture(s,s.civic.cities[id])
  assert.equal(s.civic.cities[id].factory.civil,0)
  assert.equal(s.civic.migrations.length,1)
})
exercise('factoryStop','A23.A',s=>{front(s);ship(s).hp--},s=>{
  s.turn+=12;settle(s,table);assert.equal(ship(s).hp,types.get('SHIP').hp)
})
exercise('factoryStop','A44.A',approach('G22'),signedExhibit)
exercise('repairWalls','A09.A',s=>{s.civic.aviation.damage.G1=4},s=>assert.equal(s.civic.aviation.damage.G1,2))
exercise('savePlans','A09.B',null,s=>assert.ok(s.civic.finance.blueprints.buildings.CIV))
exercise('freezeRepair','A09.B',null,s=>assert.equal(s.civic.cities.G1.noRepairUntil,s.turn+9))
exercise('assignEng','A24.A',s=>{s.civic.events.fields.stockTurns={G22:1}},s=>{
  advance(s,6);settle(s,table);assert.equal(s.civic.gov.grants.monthlyIP,4)
})

import {damageTower} from './tower-grid.mjs'
exercise('restoreFarm','A26.B',s=>{
  s.civic.migrations.push({id:'M1',city:'L1',via:'L23',target:'L3',count:40,turn:s.turn,left:2})
},(s,b)=>{
  s.turn+=18;settle(s,table)
  assert.equal(s.civic.migrations[0].target,'L6')
  assert.equal(s.civic.cities.L6.buildings.FARM,(b.civic.cities.L6.buildings.FARM??0)+1)
})
exercise('restoreWorkshop','A33.B',(s,id)=>{
  s.civic.events.fields.stockTurns={L4:1};s.weather.damage[id]={facilities:60}
},(s,b,id)=>{assert.equal(s.weather.damage[id].facilities,100);assert.equal(s.civic.migrations.length,1)})
exercise('savePlates','A36.B',coalition,s=>assert.equal(s.civic.finance.plates.from,'G1'))
exercise('keepDepot','A39.B',(s,id)=>{s.civic.cities[id].buildings.DEPOT=1},(s,b,id)=>assert.ok(s.civic.cities[id].protectedDepot),undefined,true)
exercise('laborLock','A40.A',null,(s,b,id)=>assert.equal(s.civic.cities[id].lockedLabor,300),undefined,true)
exercise('dismantle','A45.B',s=>damageTower(s,'T4'),s=>{
  assert.ok(s.civic.towers.nodes.T4.dismantled)
  assert.equal(s.civic.gov.industryCredit,4e6)
})

exercise('convertBarracks','A46.A',s=>s.civic.migrations.push({via:'V31',city:'V5'}),(s,b,id)=>{
  assert.equal(freeBeds(s,s.civic.cities[id])-freeBeds(b,b.civic.cities[id]),3)
},'V1')
function crisis(s,id){approach('G1')(s);waiting(s,id)}
exercise('audit','A48.A',crisis,s=>{
  transitPeople(s);assert.equal(s.civic.migrations[0].left,1)
  s.turn++;transitPeople(s);assert.ok(s.civic.migrations[0].audit.done)
})
exercise('auditNext','A48.B',crisis,s=>{
  const m=s.civic.migrations[0]
  assert.ok(m.audit.atStation&&m.express);transitPeople(s);assert.ok(m.audit.done)
})
exercise('noNewTax','C01.A',null,s=>assert.equal(s.civic.finance.taxFreeze.until,s.turn+12))
exercise('freezeOrder','C01.B',(s,id)=>s.civic.projects.push({id:'P1',status:'施工',city:id}),s=>assert.equal(s.civic.projects[0].status,'暂停'))
exercise('recoverPlant','C05.B',(s,id)=>{
  s.weather.damage[id]={facilities:55};s.ledger.balances[id].supply=24
},(s,b,id)=>{
  assert.equal(s.ledger.balances[id].supply,0)
  assert.equal(s.weather.damage[id].facilities,100)
})

exercise('restoreRights','C06.A',waiting,s=>assert.equal(s.civic.migrations[0].rights.city,'G1'))
exercise('shareHeat','C06.B',waiting,s=>assert.equal(s.weather.shared.remaining,2))
exercise('modules','B03.A',s=>{s.civic.events.fields.modulesDue=25},s=>{
  advance(s,1)
  assert.equal(s.civic.events.fields.modulesDue,20)
  advance(s,6)
  assert.equal(s.civic.events.fields.lostModules.length,10)
  assert.equal(s.civic.migrations.length,1)
})
exercise('mineStop','B18.A',null,(s,b,id)=>{
  assert.equal(s.civic.cities[id].mineUntil,s.turn+6)
  assert.ok(s.civic.network.tunnel)
})
exercise('mineStop','D10.A',null,(s,b,id)=>{
  assert.equal(s.civic.cities[id].mineUntil,s.turn+8)
  assert.ok(s.civic.projectsCrews[0].crew)
})
exercise('lockFood','B20.B',(s,id)=>{s.ledger.balances[id].food=0},(s,b,id)=>{
  assert.equal(s.ledger.balances[id].food,0)
  advance(s,1);assert.equal(s.ledger.balances[id].food,2)
  advance(s,1);assert.equal(s.ledger.balances[id].food,4)
})

import {visionRadius,maneuver} from './maneuver.mjs'
exercise('militia','A04.A',s=>{s.civic.events.fields.cutTurns={L3:2}},(s,b,id)=>{
  assert.equal(s.civic.cities[id].active,b.civic.cities[id].active+200)
  assert.equal(s.civic.cities[id].noTaxesUntil,s.turn+12)
})
exercise('militia','A40.A',approach('G5'),(s,b,id)=>assert.equal(s.civic.cities[id].lockedLabor,300))
exercise('protectConvoy','A05.B',s=>{
  s.sky.winter=true
  s.civic.migrations.push({id:'M1',left:3,roads:[],delayUntil:s.turn+3})
},s=>{
  transitPeople(s)
  assert.equal(s.civic.migrations[0].left,2)
  assert.equal(s.civic.migrations[0].protection.charges,0)
})
exercise('orderSouth','A07.A',null,s=>{
  const party=s.civic.forces.groups.filter(g=>g.order?.declaration)
  assert.equal(party.length,2)
  assert.equal(s.civic.gov.grants.reserve,3)
  advance(s,1)
  assert.ok(relation(s,'GAU').war)
  assert.ok(party.every(g=>g.order.waypoints.length))
})
exercise('sightBoth','A15.B',approach('L3'),s=>assert.equal(visionRadius(s,5,'GAU'),3))
exercise('restCav','A16.A',s=>{s.civic.events.fields.stockTurns={G5:2}},(s,b,id)=>{
  assert.ok(s.civic.forces.groups.some(g=>g.lockUntil===s.turn+2))
  travel(s);assert.equal(s.ledger.balances[id].energy,b.ledger.balances[id].energy-3)
},'G3')
exercise('lockGuard','A21.A',null,s=>assert.ok(s.civic.forces.groups.some(g=>g.lockUntil===s.turn+12)))
exercise('vision','A25.A',front,s=>assert.equal(visionRadius(s,4),6))
exercise('boostNorth','A25.B',front,(s,b)=>{
  const rule=s.civic.network.gateRules.at(-1)
  const cap=v=>traffic(v.map,v.turn,v.sky,v.civic.network).capacity({roadId:rule.roads[0]})
  assert.equal(cap(s),cap(b)+3)
  s.turn+=12;b.turn+=12;assert.equal(cap(s),cap(b))
})
exercise('reserveDelay','A27.A',waiting,s=>assert.ok(s.civic.forces.groups.some(g=>g.lockUntil===s.turn+1)))
exercise('recall','A28.B',s=>{s.civic.events.fields.cutTurns={G7:2}},s=>assert.ok(s.civic.network.supplyRoads.length))
for(const [choice,setup,n] of [['A47.A',front,3],['C04.B',null,4]]){
  exercise('recall',choice,setup,s=>{
    const record=Object.values(s.civic.maneuver.returns)[0]
    settle(s,table);assert.ok(!s.civic.gov.grants?.reserve)
    for(let i=0;i<320&&!record.arrived;i++){maneuver.turn(s);s.turn++;settle(s,table)}
    assert.ok(record.arrived,JSON.stringify([record,s.civic.forces.groups.map(({id,at,status,position})=>[id,at,status,position])]))
    settle(s,table);assert.equal(s.civic.gov.grants.reserve,5+n)
  })
}
exercise('armGuard','A34.B',(s,id)=>{front(s);moving(s,id)},(s,b,id)=>{
  assert.equal(s.ledger.balances[id].gear,b.ledger.balances[id].gear-1)
  const guard=v=>v.civic.forces.groups.flatMap(g=>g.units).find(u=>u.type==='GUARD')
  assert.equal(guard(s).kit,guard(b).kit);assert.equal(guard(s).morale,guard(b).morale+5)
  assert.equal(s.freight.moves.U8.pauseUntil,s.turn+4)
},'U8')
exercise('sendMessengers','A36.A',coalition,s=>{
  signedExhibit(s)
  settle(s,table);assert.ok(!s.civic.gov.grants?.intel)
  for(const shipmentId of Object.values(s.freight.exhibits)[1].ids)operate(s,{kind:'Receive',body:{shipmentId}},shipmentId)
  settle(s,table);settle(s,table);assert.equal(s.civic.gov.grants.intel,3)
})
import {towers} from './towers.mjs'
import {closeFinance} from './finance.mjs'
exercise('frostShield','A37.A',(s,id)=>{s.sky.winter=true;industry(s,id,4)},(s,b,id)=>{
  assert.equal(s.civic.cities[id].factory.civil,0)
  const ids=Object.keys(s.civic.towers.nodes).filter(id=>s.civic.towers.nodes[id].frostShield)
  assert.equal(ids.length,2)
  s.sky.temperature=-5
  s.sky.events=[{id:'frost'}]
  for(let i=0;i<2;i++){
    s.weather.hits['frost/'+point(s,ids[0]).join(',')]={turn:++s.turn}
    towers.turn(s)
    assert.equal(!!s.civic.towers.nodes[ids[0]].broken,i===1)
  }
})
exercise('withdrawPhases','A39.B',front,s=>{
  const groups=s.civic.forces.groups.filter(g=>g.order?.withdrawPhase)
  assert.equal(groups.length,2)
  maneuver.turn(s)
  assert.equal(groups[0].moved,s.turn)
  assert.equal(groups[1].order.withdrawPhase,2)
  for(let i=0;i<7&&!groups[1].moved;i++){s.turn++;maneuver.turn(s)}
  assert.equal(groups[1].moved,s.turn)
})
exercise('hireGuard','A47.B',front,(s,b,id)=>{
  assert.equal(s.civic.cities[id].militia,1)
  assert.equal(s.ledger.balances[id].supply,b.ledger.balances[id].supply-5)
})
exercise('guardDepot','B19.B',null,s=>assert.ok(Object.values(s.civic.cities).some(c=>c.guardUntil===s.turn+1)))
exercise('searchFleet','B02.A',null,(s,b)=>{
  for(const v of [s,b]){for(let i=0;i<6;i++)accrue(v);closeFinance(v)}
  assert.equal(b.civic.treasury-s.civic.treasury,400)
  advance(s,1)
  assert.equal(s.civic.events.fields.fleetSearch.saved,1)
  assert.equal(s.civic.events.fields.missingShips,0)
})
exercise('recoverIfLost','B05.A',s=>{
  s.civic.events.fields.lostModules=[{city:'KAZ04',type:'MIL'}]
  s.civic.foreign.control.KAZ04={admin:'KAZ',occupier:'URS'}
  s.civic.maneuver.armies.URS=[]
},s=>{
  assert.equal(s.civic.gov.grants.reserve,4)
  assert.equal(s.civic.foreign.control.KAZ04.occupier,undefined)
  assert.deepEqual(s.civic.events.fields.westernAid.recovered,['KAZ04'])
})
import {maritime} from './sea.mjs'
exercise('clearOutposts','B06.A',null,s=>{
  const m=s.civic.maneuver
  assert.equal(Object.keys(m.vacating).length,2)
  assert.equal(s.civic.forces.groups.filter(g=>g.home===s.civic.finance.seat&&g.order?.returnKey).length,2)
})
for(const choice of ['D01.A','NIBR01.B'])exercise('survey',choice,null,(s,b,id)=>{
  const missing=(v,k)=>maritime(v.map,v.turn,'IBR',v.civic.network).routes.find(r=>r.id===k).missing
  assert.deepEqual(missing(s,'SEA2'),missing(b,'SEA2').filter(r=>r!=='勘察'))
  assert.ok(missing(s,'SEA2').includes('航行协定'))
  assert.ok(missing(s,'SEA1').includes('勘察'))
  assert.equal(s.ledger.balances[id].energy,b.ledger.balances[id].energy-(choice==='D01.A'?4:3))
},'IBR02')
exercise('scoutsLock','D08.B',null,s=>{
  const g=s.civic.forces.groups.find(g=>g.lockUntil===s.turn+6)
  assert.throws(()=>maneuver.order(s,{action:'scout',group:g.id},'x'),/专项/)
  s.turn+=6
  assert.match(maneuver.order(s,{action:'scout',group:g.id},'y'),/侦察/)
})
function medicalPermit(s){
  s.civic.network.permits=[{purpose:'medical',grantor:'LGD',site:'YEN02',map:1096,actor:'YEN',validFrom:s.turn,permitUntil:s.turn}]
}
exercise('requireMedical','D11.B',medicalPermit,s=>{
  assert.ok(s.civic.network.medical['D11.B'].distance>0)
  assert.equal(s.civic.gov.grants.rescue,3)
})
test('T078 D11 rejects wrong, absent and expired local permissions',()=>{
  for(const patch of [null,{purpose:'military'},{actor:'URS'},{permitUntil:0},{site:'YEN15'}]){
    const {s,e,req}=scenario('D11.B')
    if(patch){medicalPermit(s);Object.assign(s.civic.network.permits[0],patch)}
    scan(s,e.trigger.phase)
    const outcome=execute(s,req,domainOrder)
    assert.equal(outcome.accepted,false)
    assert.match(outcome.reason,/医疗/)
    assert.ok(!s.civic.network.medical)
  }
})
import {hasOperation} from './event-registry.mjs'
import {towerHandlers} from './tower-actions.mjs'
import {foreignHandlers} from './foreign-events.mjs'
test('T078 132 unique production handlers match the original command projection',()=>{
  const loaded=new Set([...Object.keys(spec),...Object.keys(towerHandlers),...Object.keys(foreignHandlers)])
  assert.equal(loaded.size,132)
  const referenced=new Set([...table.values()].flatMap(e=>e.choices.flatMap(c=>c.effects.filter(x=>x.op==='command').map(x=>x.key))))
  assert.deepEqual(loaded,referenced)
  for(const key of loaded)assert.equal([hasOperation(key),Object.hasOwn(towerHandlers,key),Object.hasOwn(foreignHandlers,key)].filter(Boolean).length,1,key)
})
exercise('recoverIfLost','B05.A',null,s=>{
  assert.equal(s.civic.events.fields.westernAid.fallback,'保护侨民')
  assert.equal(s.civic.migrations[0].count,100)
  assert.deepEqual(s.civic.foreign.control,{})
})
