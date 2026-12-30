import test from 'node:test'
import assert from 'node:assert/strict'
import {openCampaign,createOrders} from './warehouse.mjs'
import {execute} from './vendor/dot/commands.mjs'
import {domainOrder} from './domains.mjs'
import {work} from './construction.mjs'
import {manufacture} from './production.mjs'
import {worksTurn} from './works-events.mjs'
import {scan} from './events.mjs'
import {travel,operate} from './freight.mjs'
import {traffic} from './traffic.mjs'
const opening={map:1029,actor:'GAU',epoch:[1029,8,1],seed:1,name:'四国战争'}
const read=w=>w.economy('G1','events')
const body={domain:'events',city:'G1',action:'decide',choice:'A24.B',event:'A24'}
const request=(w,action)=>w.operation('National',action?{domain:'events',city:'G1',action,order:read(w).haul.order}:body)
function reload(w){
  const raw=w.checkpoint(),j=JSON.parse(raw)
  const restored=createOrders(j.scenario,j.gameId,j)
  assert.equal(restored.checkpoint(),raw)
  assert.deepEqual(read(restored),read(w))
  return restored
}
function commit(w,r){
  const res=w.submit(r)
  assert.ok(res.accepted,res.reason)
  const saved=w.checkpoint(),again=w.submit(r)
  assert.ok(again.replayed)
  assert.deepEqual(again.receipt,res.receipt)
  assert.equal(w.checkpoint(),saved)
  return res.receipt
}
function deny(w,req){
  const raw=w.checkpoint()
  assert.equal(w.submit(req).accepted,false)
  assert.equal(w.checkpoint(),raw)
}
test('T086 A24.B actual opening → cancel unstarted service → extend → rebook → sign → restore',()=>{
  let w=createOrders(opening,'freight-debt')
  for(let i=2;i<=38;i++)w.advance(i)
  const before=w.accounts(),buy=request(w)
  const quote=read(w).rows.find(x=>x.id==='A24').choices[1]
  assert.match(quote.preview,/工业额度 \+6/)
  assert.equal(read(w).industry,0)
  const id=commit(w,buy).id
  assert.equal(w.accounts().treasury,before.treasury-800)
  assert.equal(read(w).industry,6)
  assert.equal(read(w).haul.order,id)
  w=reload(w)
  assert.ok(w.submit(buy).replayed)
  deny(w,{...request(w),body:{...body,choice:'A24.A'}})
  deny(w,{...request(w,'cancelHaul'),body:{...request(w,'cancelHaul').body,order:'other'}})
  commit(w,request(w,'cancelHaul'))
  w.advance(39)
  assert.equal(w.freight().shipments.length,0)
  assert.equal(read(w).haul.balance,1)
  deny(w,request(w,'cancelHaul'))
  commit(w,request(w,'deferHaul'))
  w=reload(w)
  assert.equal(read(w).haul.due,50)
  deny(w,request(w,'deferHaul'))
  commit(w,request(w,'bookHaul'))
  w.advance(40)
  w=reload(w)
  assert.equal(read(w).haul.state,'在途')
  const shipmentId=read(w).haul.shipmentId
  deny(w,w.operation('Receive',{shipmentId}))
  deny(w,request(w,'cancelHaul'))
  deny(w,request(w,'deferHaul'))
  for(let i=41;i<=43;i++)w.advance(i)
  assert.equal(read(w).haul.state,'待签收')
  assert.equal(read(w).haul.balance,1)
  w=reload(w)
  const pre=w.accounts(),r=w.operation('Receive',{shipmentId})
  commit(w,r)
  assert.deepEqual(w.accounts(),pre)
  assert.equal(w.freight().received,0)
  assert.equal(read(w).haul.balance,0)
  assert.equal(read(w).industry,6)
  w=reload(w)
  assert.ok(w.submit(r).replayed&&w.submit(buy).replayed)
  deny(w,w.operation('Receive',{shipmentId}))
  assert.equal(w.freight().shipments.length,1)
  const tamper=JSON.parse(w.checkpoint())
  tamper.freight.haul.due++
  assert.throws(()=>createOrders(opening,tamper.gameId,tamper),/运输记录/)
})
function controlled(side='B'){
  const state=openCampaign(opening,'edge')
  state.turn=38
  state.ledger.balances.G19.food=0
  scan(state,'afterOrders')
  const req={schema:6,gameId:state.gameId,map:1029,actor:'GAU',phase:state.phase,kind:'National',
    expectedRevision:state.revision,turn:38,idempotencyKey:'purchase',body:{...body,choice:'A24.'+side}}
  return {state,req}
}
test('T086 X08 A24.B exact funds, failure after credit, construction spends only the shortfall',()=>{
  const {state:s,req}=controlled()
  s.civic.treasury=799
  assert.equal(execute(s,req,domainOrder).accepted,false)
  s.civic.treasury=800
  s.civic.foreign.control.G22={occupier:'LEI'}
  const before=JSON.stringify(s)
  const fail=execute(s,req,domainOrder)
  assert.match(fail.reason,/失守/)
  assert.equal(JSON.stringify(s),before)
  delete s.civic.foreign.control.G22
  const result=execute(s,req,domainOrder)
  assert.ok(result.accepted,result.reason)
  const t=result.state,a=t.civic,c=a.cities.G1
  assert.equal(a.treasury,0)
  assert.equal(a.gov.industryCredit,6000000)
  assert.ok(!a.gov.grants?.transportDebt)
  t.turn=42
  c.factory={turn:t.turn,civil:1e6}
  const project={city:'G1',status:'施工',days:2,spent:0,cost:{ip:12},turns:6,type:'BLOCK'}
  a.projects.push(project)
  work(t)
  assert.deepEqual([project.spent,c.factory.civil,project.usedCredit,a.gov.industryCredit],[6e6,0,5e6,1e6])
  assert.ok(execute(t,req,domainOrder).replayed)
  assert.equal(t.civic.gov.industryCredit,1e6)
  a.foreign.control.G19={occupier:'LEI'}
  travel(t)
  assert.equal(t.freight.shipments.length,0)
  assert.match(t.freight.haul.wait,/调度/)
  delete a.foreign.control.G19
  travel(t);travel(t);travel(t)
  a.foreign.control.G19={occupier:'LEI'}
  assert.throws(()=>operate(t,{kind:'Receive',body:{shipmentId:t.freight.haul.shipmentId}},'denied'),/权限/)
  assert.ok(!t.freight.shipments[0].receipt)
})
test('T086 A24.A monthly industry suspends when mine roads close and resumes on reopening',()=>{
  const {state,req}=controlled('A'),r=execute(state,req,domainOrder)
  assert.ok(r.accepted,r.reason)
  const s=r.state
  s.turn=43
  worksTurn(s)
  scan(s,'beforeOrders')
  assert.ok(!s.civic.gov.grants?.monthlyIP)
  s.turn=44
  scan(s,'beforeOrders')
  const roads=traffic(1029,s.turn,s.sky,s.civic.network)
  for(const [turn,closed] of [[48,false],[54,true],[60,false]]){
    s.turn=turn
    s.sky.roads=closed?[...roads.roads.values()].filter(r=>r.ends.includes('G23')).map(r=>r.id):[]
    const c=s.civic.cities.G1
    manufacture(s,c)
    assert.equal(c.factory.civil,closed?0:4e6)
    assert.equal(s.civic.projectsCrews[0].frozen,closed)
  }
})
