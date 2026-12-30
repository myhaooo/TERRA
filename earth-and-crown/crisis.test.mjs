import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createOrders,openCampaign} from './warehouse.mjs'
import {startAlert} from './crisis.mjs'
import {domainOrder} from './domains.mjs'
import {execute} from './vendor/dot/commands.mjs'

const scenario={actor:'URS',map:1096,name:'泰拉大陆',epoch:[1096,11,1],seed:1}
const city='URS07'
const metrics={coreDetached:1,powered:1,headingToLungmen:1,alertHours:36}
const clockAction=action=>({domain:'crisis',city,action})
const decide=choice=>({domain:'events',city,action:'decide',event:'B09',choice})
function issue(w,body,kind='National'){
  const request=w.operation(kind,body)
  const result=w.submit(request)
  assert.ok(result.accepted,result.reason)
  return {request,receipt:result.receipt}
}
function reload(w){
  const j=JSON.parse(w.checkpoint())
  const restored=createOrders(j.scenario,j.gameId,j)
  assert.deepEqual(restored.timer(),w.timer())
  assert.deepEqual(restored.view(),w.view())
  assert.deepEqual(restored.accounts(),w.accounts())
  return restored
}
function advanceTo(w,turn){
  for(let i=w.view().turn+1;i<=turn;i++)w.advance(i)
}
function launch(start=5){
  const w=createOrders(scenario,'alert-'+start)
  for(const town of ['URS01','URS03','URS05'])issue(w,{city:town,lines:['REC01']},'Produce')
  advanceTo(w,start)
  const quote=w.economy(city,'crisis').depart
  assert.equal(quote.fuel,2)
  const stock=w.inventory(city).energy
  issue(w,clockAction('depart'))
  advanceTo(w,start+quote.approachTurns)
  assert.equal(w.motion(city).spent,2)
  assert.ok(w.inventory(city).energy<=stock)
  assert.equal(w.view().crisis,true)
  return w
}
test('T080 H03 B09 requires every field, the exact warning, date and a single eligible actor',()=>{
  const s=openCampaign(scenario,'checks')
  assert.equal(startAlert(s,metrics,0),false)
  s.turn=12
  for(const field of Object.keys(metrics)){
    const partial={...metrics}
    delete partial[field]
    assert.equal(startAlert(s,partial,0),false)
    assert.equal(startAlert(s,{...metrics,[field]:field==='alertHours'?35:0},0),false)
  }
  assert.equal(startAlert(s,metrics,144),false)
  assert.equal(s.civic.crisis,undefined)
  assert.equal(startAlert(s,metrics,126),true)
  assert.equal(startAlert(s,metrics,126),false)
  assert.ok(s.civic.events.queue.includes('B09'))
  assert.ok(!s.civic.events.queue.includes('D11'))
  const other=openCampaign({...scenario,actor:'IBR'},'outside')
  other.turn=12
  assert.equal(startAlert(other,metrics,126),false)
})
test('T080 H03 one step then stop, use eight IP once, restore 30 hours and settle the month once',()=>{
  let w=launch()
  const industry=()=>Object.values(w.accounts().rows).reduce((v,c)=>v+(c.factory?.civil??0),0)
  const before=industry()
  issue(w,clockAction('step'))
  const {request,receipt}=issue(w,decide('B09.A'))
  assert.equal(w.view().turn,12)
  assert.equal(w.view().crisis,false)
  assert.equal(w.timer().hoursUsed,132)
  assert.equal(w.timer().parent.returnedHours,30)
  assert.equal(w.timer().parent.elapsedHours,6)
  assert.equal(w.economy(city,'crisis').left,12)
  w=reload(w)
  const same=w.submit(request)
  assert.ok(same.replayed)
  assert.deepEqual(same.receipt,receipt)
  assert.equal(before-industry(),8e6)
  assert.ok(!w.submit(w.operation('National',clockAction('step'))).accepted)
  w.advance(13)
  assert.deepEqual(w.timer().parent.settled,[{turn:12,before:126,hours:6,after:12}])
  assert.equal(w.motion(city).halted,'核心停机')
  assert.deepEqual(w.economy(city,'crisis').closedMonths,['1096-11','1096-12'])
  reload(w)
})
test('T080 H03 third-step replay, pause, cross-year restore, one evacuation and six steps',()=>{
  let w=launch()
  const atStart=w.checkpoint()
  assert.throws(()=>w.advance(13),/局部危机/)
  assert.equal(w.submit(w.request('Reserve',1)).reason,'LOCKED')
  for(const body of [{domain:'maneuver',action:'hold',city,group:'URS1'},
    {...clockAction('step'),elapsedHours:36},{...decide('D11.B'),event:'D11'}]){
    assert.ok(!w.submit(w.operation('National',body)).accepted)
  }
  assert.equal(w.checkpoint(),atStart)
  for(let i=0;i<2;i++)issue(w,clockAction('step'))
  const boundary=issue(w,clockAction('step'))
  assert.equal(w.view().turn,13)
  assert.equal(w.timer().parent.elapsedHours,18)
  assert.deepEqual(w.timer().parent.monthBoundaries,['1096-12'])
  const paused=issue(w,clockAction('pause'))
  w=reload(w)
  assert.ok(w.submit(boundary.request).replayed)
  assert.ok(w.submit(paused.request).replayed)
  for(const body of [decide('B09.A'),clockAction('step')])assert.ok(!w.submit(w.operation('National',body)).accepted)
  assert.equal(w.timer().parent.elapsedHours,18)
  issue(w,clockAction('resume'))
  const population=w.population()
  const riders=w.motion(city).manifest.population
  const evacuation=issue(w,decide('B09.B'))
  assert.ok(w.submit(evacuation.request).replayed)
  assert.equal(w.population(),population)
  assert.equal(w.motion(city).manifest.population,riders-300)
  for(let i=0;i<3;i++)issue(w,clockAction('step'))
  assert.equal(w.view().crisis,false)
  assert.equal(w.timer().parent.elapsedHours,36)
  assert.equal(w.timer().hoursUsed,18)
  assert.equal(w.economy(city,'crisis').left,102)
  assert.equal(w.view().turn,13)
  assert.ok(!w.submit(w.operation('National',clockAction('step'))).accepted)
  w.advance(14)
  assert.deepEqual(w.timer().parent.settled,[{turn:12,before:126,hours:18,after:0},{turn:13,before:0,hours:18,after:102}])
  advanceTo(w,19)
  assert.deepEqual(w.economy(city,'crisis').closedMonths,['1096-11','1096-12','1097-01'])
  reload(w)
})
test('T080 alarm in the last January turn may finish in February',()=>{
  const w=launch(11)
  for(let i=0;i<5;i++)issue(w,clockAction('step'))
  assert.equal(w.timer().parent.monthKey,'1097-02')
  assert.equal(w.timer().parent.monthBoundaries[0],'1097-01')
  const last=w.operation('National',clockAction('step'))
  assert.match(w.submit(last).reason,/停机或疏散/)
  assert.equal(w.timer().parent.elapsedHours,30)
  issue(w,decide('B09.B'))
  issue(w,clockAction('step'))
  assert.equal(w.view().turn,19)
  reload(w)
})
test('T080 D11 uses a verified contact warning on the YEN side, with B09 reserved for URS',()=>{
  const s=openCampaign({...scenario,actor:'YEN'},'yen-contact')
  s.turn=12
  assert.ok(startAlert(s,metrics,126))
  assert.ok(s.civic.events.queue.includes('D11'))
  assert.ok(!s.civic.events.queue.includes('B09'))
  const request={schema:6,gameId:s.gameId,map:s.map,actor:'YEN',kind:'National',phase:s.phase,
    turn:s.turn,expectedRevision:s.revision,idempotencyKey:'local',body:{domain:'events',city:'YEN01',action:'decide',event:'D11',choice:'D11.A'}}
  const result=execute(s,request,domainOrder)
  assert.ok(result.accepted,result.reason)
  assert.equal(result.state.civic.events.decisions.D11.choice,'D11.A')
  assert.equal(result.state.civic.events.decisions.B09,undefined)
  assert.ok(execute(result.state,request,domainOrder).replayed)
})
test('T080 X33 alternate old 1029 and 1096 campaigns during a paused alert',()=>{
  const w=launch()
  issue(w,clockAction('step'))
  issue(w,clockAction('pause'))
  const paused=w.checkpoint()
  for(const path of ['T056/VIC-32','T036/1096-YEN','T056/GAU-162']){
    const payload=JSON.parse(readFileSync('golden/'+path+'.json'))
    const j=payload.journal??payload
    const old=createOrders(j.scenario,j.gameId,j)
    assert.equal(old.view().turn,j.turn)
    assert.deepEqual(old.view().history,j.history)
    assert.deepEqual(old.timer(),{hoursUsed:0,parent:null})
    assert.equal(w.checkpoint(),paused)
  }
  reload(w)
})
