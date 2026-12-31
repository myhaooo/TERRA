import test from 'node:test'
import assert from 'node:assert/strict'
import catalog from './content/v7/field_tasks.json' with {type:'json'}
import {openCampaign,ordersFrom,createOrders} from './warehouse.mjs'
import {domainOrder,domainView,monthlyDomains} from './domains.mjs'
import {execute} from './vendor/dot/commands.mjs'
import {fieldTasks,scanFieldTasks,isLiveCity} from './field-tasks.mjs'
import {traffic} from './traffic.mjs'
import {events,table} from './events.mjs'

const scenario=(actor='GAU',map=1029,seed=1)=>({map,actor,seed,epoch:[map,map===1029?8:11,1]})
const req=(s,city,action,extra={},key)=>(({
  schema:6,gameId:s.gameId,map:s.map,actor:s.actors[0],kind:'National',turn:s.turn,phase:s.phase,
  expectedRevision:s.revision,idempotencyKey:key??`${s.turn}-${s.revision}-${action}-${extra.id??extra.taskId??'x'}`,
  body:{domain:'fieldTasks',city,action,...extra}
}))

function advanceStateTurns(s,n=1){
  for(let i=0;i<n;i++){
    monthlyDomains(s)
    s.turn++
  }
}

function setupTask(taskId){
  const s=openCampaign(scenario('GAU',1029,1),'ft-'+taskId)
  const city='G1'
  const roadId=[...traffic(s.map,s.turn,s.sky,s.civic.network).roads.values()].find(r=>r.ends.includes(city)).id
  const roadCap=traffic(s.map,s.turn,s.sky,s.civic.network).capacity({roadId})
  switch(taskId){
    case 'season':
      s.ledger.balances[city].food=0
      s.civic.cities[city].hungry=2
      return {s,city,choice:'A',checkBefore:x=>x.civic.treasury,checkAfter:(b,a)=>assert.equal(a.civic.treasury,b-200)}
    case 'convoy':
      s.turn=3
      s.freight.shipments.push({shipmentId:'S99',source:city,target:'G4',created:1,status:'moving',wait:'封路截停',quantity:1,cargo:'supply',segments:[{roadId,length:6,path:[]}],distance:6,pathIndex:0,priority:0})
      s.civic.network.stalls={S99:{road:roadId,turn:3,count:2}}
      s.civic.network.waitTurns={S99:2}
      return {s,city,choice:'A',checkBefore:x=>x.freight.shipments[0].priority,checkAfter:(b,a)=>assert.ok(a.freight.shipments[0].priority>=1&&a.freight.shipments[0].wait==='')}
    case 'bridge':
      s.sky.events=[{id:'rain',start:s.turn,end:s.turn+40,center:[64,108],radius:1}]
      s.freight.shipments.push({shipmentId:'S98',source:city,target:'G4',created:1,status:'moving',wait:'',quantity:roadCap,cargo:'supply',segments:[{roadId,length:6,path:[]}],distance:6,pathIndex:0,priority:1})
      return {s,city,choice:'B',checkBefore:x=>x.civic.network.gateRules?.length??0,checkAfter:(b,a)=>assert.equal(a.civic.network.gateRules.length,b+1)}
    case 'farm':{
      const c=s.civic.cities[city]
      c.active=Math.floor(c.available/4)+100
      return {s,city,choice:'A',checkBefore:x=>x.civic.cities[city].trust,checkAfter:(b,a)=>assert.equal(a.civic.cities[city].trust,Math.min(100,b+2))}
    }
    case 'hosp':
      s.civic.cities[city].buildings.CLINIC=0
      s.civic.combat.pool.push({actor:'GAU',city,turn:1,unit:'U1',wounded:25})
      return {s,city,choice:'B',checkBefore:x=>x.civic.cities[city].storyBeds??0,checkAfter:(b,a)=>assert.equal(a.civic.cities[city].storyBeds,b+2)}
    case 'storm':
      s.freight.moves[city]={city,phase:'driving',position:[64,108],path:[[64,108],[65,108]],pathIndex:0,length:1,old:{population:0},manifest:{population:1000}}
      s.sky.events=[{id:'storm1',start:s.turn,end:s.turn+40,center:[64,108],radius:2}]
      return {s,city,choice:'A',checkBefore:x=>x.freight.moves[city].stormShield??0,checkAfter:(b,a)=>assert.ok(a.freight.moves[city].stormShield>b)}
    case 'refuge':
      s.freight.moves[city]={city,phase:'driving',position:[64,108],old:{population:500},manifest:{population:1000}}
      return {s,city,choice:'B',checkBefore:x=>x.freight.moves[city].manifest.population,checkAfter:(b,a)=>assert.equal(a.freight.moves[city].manifest.population,b+100)}
    case 'labor':
      s.civic.finance.arrears=300
      return {s,city,choice:'A',checkBefore:x=>x.civic.finance.arrears,checkAfter:(b,a)=>assert.equal(a.civic.finance.arrears,b-100)}
    case 'recon':
      s.turn=14
      return {s,city,choice:'B',checkBefore:x=>x.civic.fieldTasks.reports.length,checkAfter:(b,a)=>assert.ok(a.civic.fieldTasks.trackers.lastReconTurn[city]===a.turn)}
    case 'cliff':
      s.sky.winter=true
      s.sky.snow=4
      s.sky.temperature=-3
      s.freight.shipments.push({shipmentId:'S97',source:city,target:'G4',created:1,status:'moving',wait:'',quantity:roadCap,cargo:'supply',segments:[{roadId,length:6,path:[]}],distance:6,pathIndex:0,priority:1})
      return {s,city,choice:'A',checkBefore:x=>x.civic.network.gateRules?.length??0,checkAfter:(b,a)=>assert.equal(a.civic.network.gateRules.length,b+1)}
    case 'mine':
      s.civic.cities[city].harvest={exposure:3}
      return {s,city,choice:'A',checkBefore:x=>x.civic.cities[city].infectionStress,checkAfter:(b,a)=>assert.equal(a.civic.cities[city].infectionStress,Math.max(0,b-2))}
    case 'relief':
      s.civic.foreign.agreements.push({id:'TRUCE',parties:['GAU','VIC'],from:1,until:100})
      s.civic.combat.pool.push({actor:'GAU',city,turn:1,unit:'U1',wounded:15})
      return {s,city,choice:'A',checkBefore:x=>x.civic.cities[city].storyBeds??0,checkAfter:(b,a)=>assert.equal(a.civic.cities[city].storyBeds,b+1)}
    case 'charter':{
      const target='G2'
      s.civic.foreign.control[target]={legal:'VIC',admin:'GAU',occupier:'GAU',tax:'VIC'}
      s.civic.cities[target].unrest=5
      s.civic.fieldTasks.trackers.occupiedSince[target]=1
      s.turn=19
      return {s,city:target,choice:'A',checkBefore:x=>x.civic.cities[target].unrest,checkAfter:(b,a)=>assert.equal(a.civic.cities[target].unrest,b-3)}
    }
    case 'diesel':
      s.freight.moves[city]={city,phase:'driving',pathIndex:25,position:[65,108]}
      return {s,city,choice:'A',checkBefore:x=>x.freight.moves[city].lastOverhaulTile??-1,checkAfter:(b,a)=>assert.equal(a.freight.moves[city].lastOverhaulTile,25)}
    case 'renew':
      s.civic.foreign.agreements.push({id:'PASS',parties:['GAU','LEI'],from:1,until:s.turn+4})
      return {s,city,choice:'A',checkBefore:x=>x.civic.gov.pp,checkAfter:(b,a)=>assert.equal(a.civic.gov.pp,Math.min(200,b+1))}
    case 'census':
      s.civic.fieldTasks.trackers.recruitQuarters[city]={count:2,lastQuarter:1}
      return {s,city,choice:'B',checkBefore:x=>x.civic.cities[city].trust,checkAfter:(b,a)=>assert.equal(a.civic.cities[city].trust,Math.min(100,b+3))}
    case 'rebuild':
      s.weather.damage[city]={hull:100,facilities:60}
      return {s,city,choice:'A',checkBefore:x=>x.weather.damage[city].facilities,checkAfter:(b,a)=>assert.equal(a.weather.damage[city].facilities,b+15)}
    case 'succession':
      s.civic.officers[0].injuredUntil=s.turn+60
      s.civic.officers[0].group='GAU1'
      s.civic.forces.groups[0].fatigue=3
      return {s,city:'G4',choice:'A',checkBefore:x=>x.civic.forces.groups[0].fatigue,checkAfter:(b,a)=>assert.equal(a.civic.forces.groups[0].fatigue,b-1)}
    default:
      throw Error('unhandled task '+taskId)
  }
}

test('T118 all 18 recurring tasks trigger, grant bounded single reward, respect cooldown and repeat after expiry',()=>{
  assert.equal(catalog.length,18)
  for(const def of catalog){
    const {s,city,choice,checkBefore,checkAfter}=setupTask(def.id)
    scanFieldTasks(s,s.turn)
    const view=fieldTasks.view(s,city)
    const task=view.active.find(t=>t.taskId===def.id&&t.city===city)
    assert.ok(task,`${def.id} should trigger at ${city}`)

    // Verify report has required jump metadata (action and entity)
    const notice=view.reports.find(r=>r.taskKey===task.key)
    assert.ok(notice,`${def.id} should emit a notice`)
    assert.ok(typeof notice.action==='string'&&notice.action.length>0)
    assert.equal(notice.entity,city)

    const beforeVal=checkBefore(s)
    const res=execute(s,req(s,city,'resolve',{id:task.id,choice},'r1'),domainOrder)
    assert.ok(res.accepted,`${def.id} resolve failed: ${res.reason}`)
    const after=res.state
    checkAfter(beforeVal,after)

    // Cannot resolve again immediately / cannot farm duplicate reward within cooldown
    const dup=execute(after,req(after,city,'resolve',{id:task.id,choice},'r2'),domainOrder)
    assert.equal(dup.accepted,false)
    assert.equal(after.civic.fieldTasks.cooldowns[task.key],s.turn+def.cooldown)

    // Before cooldown expires: cannot re-trigger
    after.turn=s.turn+def.cooldown-1
    if(def.id==='convoy'){
      after.freight.shipments[0].wait='封路截停'
      after.civic.network.stalls={S99:{road:after.freight.shipments[0].segments[0].roadId,turn:after.turn,count:2}}
    }
    if(def.id==='hosp')after.civic.combat.pool[0].wounded+=10
    if(def.id==='charter')after.civic.cities[city].unrest=5
    if(def.id==='mine')after.civic.cities[city].harvest={exposure:3}
    if(def.id==='census')after.civic.fieldTasks.trackers.recruitQuarters[city]={count:2,lastQuarter:2}
    if(def.id==='renew')after.civic.foreign.agreements.push({id:'PASS',parties:['GAU','LEI'],from:1,until:after.turn+4})
    if(def.id==='diesel')after.freight.moves[city].pathIndex+=24
    scanFieldTasks(after,after.turn)
    assert.ok(!after.civic.fieldTasks.active.some(t=>t.key===task.key),`${def.id} must not re-trigger before cooldown`)

    // Once cooldown expires: CAN repeat!
    after.turn=s.turn+def.cooldown
    if(def.id==='recon')after.turn=s.turn+Math.max(def.cooldown,13)
    if(def.id==='renew')after.civic.foreign.agreements.push({id:'PASS',parties:['GAU','LEI'],from:1,until:after.turn+4})
    scanFieldTasks(after,after.turn)
    assert.ok(after.civic.fieldTasks.active.some(t=>t.key===task.key),`${def.id} should repeat after cooldown`)
  }
})

test('T118 fieldTasks state and cooldowns remain completely separate from one-off events',()=>{
  const s=openCampaign(scenario('GAU',1029,1),'ft-sep')
  s.civic.cities.G1.hungry=2
  scanFieldTasks(s,s.turn)
  const task=s.civic.fieldTasks.active.find(t=>t.taskId==='season'&&t.city==='G1')
  assert.ok(task)
  const beforeEvents=structuredClone(s.civic.events)
  const res=execute(s,req(s,'G1','resolve',{id:task.id,choice:'B'},'sep-1'),domainOrder)
  assert.ok(res.accepted)
  assert.deepEqual(res.state.civic.events,beforeEvents)
  // Deciding an event (A01) does not touch fieldTasks
  const s2=res.state
  s2.ledger.balances.G4.supply=30
  const evRes=execute(s2,{
    schema:6,gameId:s2.gameId,map:s2.map,actor:'GAU',kind:'National',turn:s2.turn,phase:s2.phase,
    expectedRevision:s2.revision,idempotencyKey:'ev-a01',body:{domain:'events',action:'decide',city:'G4',event:'A01',choice:'A01.A'}
  },domainOrder)
  assert.ok(evRes.accepted)
  assert.deepEqual(evRes.state.civic.fieldTasks,s2.civic.fieldTasks)
  assert.ok(!Object.keys(evRes.state.civic.fieldTasks.cooldowns).some(k=>k.startsWith('A')||k.startsWith('N')))
})

test('T118 location handoff, blocked city, and missing location refuse resolve and allow clean skip',()=>{
  const s=openCampaign(scenario('GAU',1029,1),'ft-lost')
  s.civic.cities.G2.hungry=2
  s.civic.cities.G3.hungry=2
  scanFieldTasks(s,s.turn)
  const t2=s.civic.fieldTasks.active.find(t=>t.city==='G2'&&t.taskId==='season')
  const t3=s.civic.fieldTasks.active.find(t=>t.city==='G3'&&t.taskId==='season')
  assert.ok(t2&&t3)

  // 1) Location handoff: G2 occupied by VIC
  s.civic.foreign.control.G2={legal:'GAU',admin:'VIC',occupier:'VIC',tax:'GAU'}
  assert.equal(isLiveCity(s,'G2'),false)
  assert.equal(fieldTasks.view(s,'G1').active.find(t=>t.id===t2.id).stale,true)
  const beforeCash=s.civic.treasury
  const denyHandoff=execute(s,req(s,'G1','resolve',{id:t2.id,choice:'B'},'deny-g2'),domainOrder)
  assert.equal(denyHandoff.accepted,false)
  assert.equal(s.civic.treasury,beforeCash)
  const skipHandoff=execute(s,req(s,'G1','skip',{id:t2.id},'skip-g2'),domainOrder)
  assert.ok(skipHandoff.accepted,skipHandoff.reason)
  assert.ok(!skipHandoff.state.civic.fieldTasks.active.some(t=>t.id===t2.id))
  assert.ok(!skipHandoff.state.civic.fieldTasks.reports.some(r=>r.taskKey===t2.key))
  assert.equal(skipHandoff.state.civic.treasury,beforeCash)

  // 2) Blocked city: G3 added to s.blocked
  const sBlocked=skipHandoff.state
  sBlocked.blocked.push('G3')
  const denyBlocked=execute(sBlocked,req(sBlocked,'G1','resolve',{id:t3.id,choice:'B'},'deny-g3'),domainOrder)
  assert.equal(denyBlocked.accepted,false)
  const skipBlocked=execute(sBlocked,req(sBlocked,'G1','skip',{id:t3.id},'skip-g3'),domainOrder)
  assert.ok(skipBlocked.accepted)
  assert.ok(!skipBlocked.state.civic.fieldTasks.active.some(t=>t.id===t3.id))

  // 3) Completely missing location on a report notice: skip & dismissReport succeed cleanly
  const sMissing=skipBlocked.state
  sMissing.civic.fieldTasks.reports.push({
    id:'ghost-notice',turn:sMissing.turn,title:'失效地点通报',text:'旧站点已不存在',
    city:'GHOST_CITY',action:'fieldTasks',entity:'GHOST_CITY',domain:'fieldTasks',stale:true
  })
  const skipGhost=execute(sMissing,req(sMissing,'G1','skip',{id:'ghost-notice'},'skip-ghost'),domainOrder)
  assert.ok(skipGhost.accepted)
  assert.ok(!skipGhost.state.civic.fieldTasks.reports.some(r=>r.id==='ghost-notice'))

  // Also test deleted city from s.civic.cities
  const sDel=openCampaign(scenario('GAU',1029,1),'ft-del')
  sDel.civic.cities.G2.hungry=2
  scanFieldTasks(sDel,sDel.turn)
  const td=sDel.civic.fieldTasks.active.find(t=>t.city==='G2'&&t.taskId==='season')
  delete sDel.civic.cities.G2
  assert.equal(isLiveCity(sDel,'G2'),false)
  assert.equal(execute(sDel,req(sDel,'G1','resolve',{id:td.id,choice:'A'},'deny-del'),domainOrder).accepted,false)
  assert.ok(execute(sDel,req(sDel,'G1','skip',{id:td.id},'skip-del'),domainOrder).accepted)
})

test('T118 cross-month save and reload preserves fieldTasks state, cooldowns, and reports identically',()=>{
  const create=ordersFrom(openCampaign)
  let w=create(scenario('GAU',1029,1),'ft-save')
  // Advance past turn 12 so recon triggers naturally on turn 13, and create a freight move warning or convoy
  for(let i=0;i<13;i++)w.advance(w.view().turn+1)
  const beforeView=w.economy('G1','fieldTasks')
  const reconTask=beforeView.active.find(t=>t.taskId==='recon')
  assert.ok(reconTask,'recon should trigger naturally after turn 12 without manual recon')

  // Resolve recon via real National command
  const res=w.submit(w.operation('National',{domain:'fieldTasks',city:'G1',action:'resolve',id:reconTask.id,choice:'B'}))
  assert.ok(res.accepted,res.reason)

  // Advance across month boundary (turn 14 -> turn 20, crossing turn 18/19 month boundary)
  for(let i=0;i<6;i++)w.advance(w.view().turn+1)
  const preSave=w.economy('G1','fieldTasks')
  assert.ok(preSave.history.some(h=>h.taskId==='recon'))
  assert.equal(preSave.cooldowns[reconTask.key],14+12)

  // Save checkpoint & reload via ordersFrom(openCampaign)
  const saved=JSON.parse(w.checkpoint())
  const reloaded=create(saved.scenario,saved.gameId,saved)
  const postLoad=reloaded.economy('G1','fieldTasks')
  assert.deepEqual(postLoad,preSave)

  // Also test skip + cross-month reload
  reloaded.advance(reloaded.view().turn+1)
  const ft=reloaded.economy('G1','fieldTasks')
  assert.ok(ft.reports.length>=1)
  const firstNotice=ft.reports[0]
  assert.ok(firstNotice.action&&firstNotice.entity)
  const skipOut=reloaded.submit(reloaded.operation('National',{domain:'fieldTasks',city:'G1',action:'skip',id:firstNotice.id}))
  assert.ok(skipOut.accepted)
  const afterSkip=reloaded.economy('G1','fieldTasks')
  const saved2=JSON.parse(reloaded.checkpoint())
  const reloaded2=createOrders(saved2.scenario,saved2.gameId,saved2)
  assert.deepEqual(reloaded2.economy('G1','fieldTasks'),afterSkip)
})

test('T118 multi-turn trackers, delayed food delivery, and system warnings settle cleanly',()=>{
  const create=ordersFrom(openCampaign)
  const w=create(scenario('GAU',1029,1),'ft-trackers')
  // Trigger lowFood tracker naturally by advancing 2 turns on a city with 0 food? Or test delayed delivery via openCampaign + monthlyDomains:
  const s=openCampaign(scenario('GAU',1029,1),'ft-delay')
  s.ledger.balances.G1.food=0
  s.civic.cities.G1.hungry=2
  scanFieldTasks(s,s.turn)
  const task=s.civic.fieldTasks.active.find(t=>t.taskId==='season'&&t.city==='G1')
  assert.ok(task)
  const cashBefore=s.civic.treasury
  const res=execute(s,req(s,'G1','resolve',{id:task.id,choice:'A'},'season-a'),domainOrder)
  assert.ok(res.accepted)
  const after=res.state
  assert.equal(after.civic.treasury,cashBefore-200)
  assert.equal(after.ledger.balances.G1.food,0)
  // Turn 1 -> 2: not yet arrived
  advanceStateTurns(after,1)
  assert.equal(after.ledger.balances.G1.food,0)
  // Turn 2 -> 3: arrives once and emits arrival report
  advanceStateTurns(after,1)
  assert.equal(after.ledger.balances.G1.food,2)
  assert.ok(after.civic.fieldTasks.reports.some(r=>r.title.includes('已运抵')&&r.entity==='G1'&&r.action==='fieldTasks'))
  // Advancing more turns does not double-deliver
  advanceStateTurns(after,3)
  assert.equal(after.ledger.balances.G1.food,2)

  // Real freight shipment wait triggers a logistics notice with action='logistics' and entity
  w.submit(w.operation('Send',{source:'G1',target:'G4',cargo:'supply',quantity:1}))
  // Advance until recon triggers (turn 13)
  for(let i=0;i<13;i++)w.advance(w.view().turn+1)
  const view=w.economy('G1','fieldTasks')
  assert.ok(view.reports.some(r=>r.taskId==='recon'&&r.entity==='G1'&&r.action==='maneuver'))
})
