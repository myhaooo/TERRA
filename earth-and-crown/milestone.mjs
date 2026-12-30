// T036. Standalone test process, original permits and starts stay on disk.
import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'
import {performance} from 'node:perf_hooks'
import {createOrders} from './warehouse.mjs'
import rules from './content/v7/traffic.json' with {type:'json'}
const folder='golden/T036'
const city='COL59',trade='I1',seed=36
const scenario={map:1096,epoch:[1096,11,1],actor:'COL',seed,name:'泰拉大陆'}
const campaign=()=>createOrders(scenario,'economic-36')
const reload=w=>createOrders(scenario,'economic-36',JSON.parse(w.checkpoint()))
assert.ok(campaign().economy(city,'trade').quotes[0].reason)
const permits=['SIR','LEI','URS','KAZ'].map(grantor=>({grantor,purpose:'trade',actor:'COL',map:1096,permitUntil:120}))
const closure={road:'XR0787',closed:true,start:51,until:54}
rules[1096].permits.push(...permits)
rules[1096].changes.push(closure)
const submit=(w,kind,body)=>{
  const req=w.operation(kind,{city,...body}),out=w.submit(req)
  assert.ok(out.accepted,kind+' '+out.reason)
  assert.deepEqual(w.submit(req).receipt,out.receipt)
}
function execute(w,i,receive){
  if(i===1){
    const q=w.economy(city,'trade').quotes[0]
    assert.equal(q.distance,362)
    submit(w,'Import',{offer:q.offer,amount:q.escrowCents,until:q.until})
    submit(w,'ShipImport',{id:trade})
    submit(w,'Gather',{allocation:[35,65,0],clinic:false})
    submit(w,'Produce',{lines:['REC01','REC03','REC04']})
  }
  if(i===7)submit(w,'Produce',{lines:['REC01','REC04']})
  if(i===55)submit(w,'Build',{type:'CIV'})
  const loads=w.freight().shipments
  if(receive&&loads.every(x=>x.status==='arrived'))submit(w,'ReceiveImport',{id:trade})
  w.advance(i+1)
}
const getrow=w=>w.accounts().rows[city]
function month(w,i){
  const a=w.accounts(),c=a.rows[city],f=w.economy(city,'budget').months.at(-1)
  const project=w.economy(city,'build',{type:'CIV'}).list[0]
  const p=c.factory
  assert.equal(f.opening+f.net,f.closing)
  assert.equal(f.closing,a.treasury)
  assert.equal(f.opening+f.revenue-f.maintenance-f.payroll-f.services+f.entries.reduce((n,r)=>n+r.amount,0),f.closing)
  for(const t of Object.values(a.rows)){
    for(const [k,n] of Object.entries(t.storage))assert.ok(n>=t.held[k]&&t.held[k]>=0)
    if(t.workforce)assert.equal(Object.values(t.workforce).reduce((x,y)=>x+y,0),t.available)
  }
  return {endTurn:i,month:f.monthKey,openingResidents:a.population-Object.values(a.rows).reduce((n,r)=>n+(r.lastGrowth?.delta??0),0),
    population:a.population,migrants:a.migrations.filter(m=>!m.receipt).reduce((n,m)=>n+m.count,0),
    sitePopulation:c.population,growth:c.lastGrowth,stock:c.storage,held:c.held,unloaded:c.queue,flows:c.flows.filter(r=>r.turn>i-6),
    oreTransit:a.inTransit.ore,orePrice:c.prices.ore.priceCents,producedEnergy:p.lines[0].output.energy/1e6||0,
    civilLeft:p.civil/1e6,work:project?.spent/1e6||0,level:c.buildings.CIV,cashCents:f}
}
const w=campaign(),records=[],stops=[],timing=[]
let resumed,control
for(let i=1;i<=90;i++){
  if(i===49){
    control=reload(w)
    if(process.argv.includes('--record')){
      mkdirSync(folder,{recursive:true})
      writeFileSync(folder+'/diagnostic-journal.json',w.checkpoint())
    }
  }
  if(i===60)resumed=reload(w)
  const t=performance.now()
  execute(w,i,true)
  if(i%6===0)timing.push(performance.now()-t)
  if(control)execute(control,i,false)
  if(resumed)execute(resumed,i,true)
  if(i>=51&&i<=54)stops.push(w.freight().shipments.map(x=>[x.pathIndex,x.wait]))
  if(i%6!==0)continue
  const row=month(w,i)
  if(records.length)assert.equal(records.at(-1).population,row.openingResidents)
  records.push(row)
  if(resumed){
    assert.deepEqual(resumed.accounts(),w.accounts())
    assert.equal(resumed.checkpoint(),w.checkpoint())
    assert.deepEqual(resumed.economy(city,'budget'),w.economy(city,'budget'))
    assert.deepEqual(resumed.economy(city,'build',{}),w.economy(city,'build',{}))
    assert.deepEqual(resumed.economy(city,'trade'),w.economy(city,'trade'))
  }
}
assert.ok(stops.some(group=>group.some(([,reason])=>reason.includes('封路'))))
assert.equal(w.freight().received,6)
assert.equal(w.freight().inTransit,0)
const window=records.filter(r=>r.endTurn>48&&r.endTurn<=84)
assert.equal(window.length,6)
assert.equal(window.at(-1).level,3)
assert.equal(window.reduce((sum,m)=>sum+m.producedEnergy,0),18)
const paused=control.economy(city,'build',{type:'CIV'}).list[0]
console.log(window.map(r=>[r.month,r.oreTransit,r.producedEnergy,r.work,r.level,r.cashCents.closing]))
console.log('Without delivery at turn 90',paused.spent/1e6,getrow(control).buildings.CIV)
assert.equal(getrow(control).buildings.CIV,2)
if(process.argv.includes('--record')){
  mkdirSync(folder,{recursive:true})
  writeFileSync(folder+'/TR04.json',JSON.stringify({scenario,city,permits,closure,stops,contract:w.economy(city,'trade').trades[0],records,
    controlAt90:{spent:paused.spent,level:getrow(control).buildings.CIV}},null,2)+'\n')
}
console.log('T036 continuous/reloaded equal. 15 monthly turns ms',timing.map(n=>n.toFixed(2)))
