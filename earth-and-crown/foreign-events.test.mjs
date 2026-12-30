import test from 'node:test'
import assert from 'node:assert/strict'
import {createOrders,openCampaign} from './warehouse.mjs'
import {domainOrder,monthlyDomains} from './domains.mjs'
import {execute} from './vendor/dot/commands.mjs'
import {scan,table,events} from './events.mjs'
import {relation,update,improve} from './relations.mjs'
import {world} from './freight.mjs'
import {post} from './production.mjs'
import {migration,transitPeople} from './people.mjs'
import {hostile} from './war.mjs'
import {readFileSync} from 'node:fs'

function setup(choice) {
  const event=choice.split('.')[0]
  const [actor,city,turn]=({A10:['GAU','G1',162],A07:['URS','U1',32],
    A42:['VIC','V1',110],A18:['VIC','V5',20]})[event]??['VIC','V5',32]
  const s=openCampaign({actor,map:1029,epoch:[1029,8,1],seed:1},'v7')
  s.turn=turn
  if(choice==='A06.A')improve(s,'LEI',8)
  scan(s,'afterOrders')
  const r={schema:6,gameId:s.gameId,map:s.map,actor,kind:'National',phase:s.phase,turn,
    expectedRevision:s.revision,idempotencyKey:choice,body:{domain:'events',action:'decide',city,event,choice}}
  return {s,r}
}
function step(s,to){
  while(s.turn<to){monthlyDomains(s);s.turn++}
}
function route(s,actor,purpose,src,dest) {
  return world(s.map).net.plan(src,dest,{},{actor,turn:s.turn,purpose,permits:s.civic.network.permits}).ok
}

for(const [key,choice] of Object.entries({war:'A06.A',requestPass:'A06.A',aid:'A06.B',
  openCorridor:'A10.B',civilPass:'A18.A',proposeCease:'A42.A'})){
  test('T056 '+key+' validates target, arguments, authority, rollback and replay',()=>{
    const {s,r}=setup(choice),{event,city}=r.body
    const snapshot=JSON.stringify(s)
    const effect=table.get(event).choices.find(c=>c.id===choice).effects.find(x=>x.key===key)
    const args=effect.args
    try{
      for(const invalid of [[],[typeof args[0]==='string'?'URS':args[0]+1],[null],[...args,1]]){
        effect.args=invalid
        const res=execute(s,r,domainOrder)
        assert.equal(res.accepted,false)
        assert.match(res.reason,/参数或事件目标/)
      }
    }finally{effect.args=args}
    assert.equal(execute(s,{...r,actor:'LEI'},domainOrder).accepted,false)
    assert.equal(execute(s,{...r,body:{...r.body,to:'LEI'}},domainOrder).accepted,false)
    const aborted=execute(s,r,(draft,req,id)=>{
      domainOrder(draft,req,id)
      post(draft,draft.civic.cities[city],'energy',-99999,'超出库存')
    })
    assert.equal(aborted.accepted,false)
    assert.match(aborted.reason,/库存/)
    const res=execute(s,r,domainOrder)
    assert.ok(res.accepted,res.reason)
    assert.ok(res.state.civic.events.decisions[event].evidence.some(x=>x.key===key))
    const repeat=execute(res.state,r,domainOrder)
    assert.ok(repeat.replayed)
    assert.deepEqual(repeat.receipt,res.receipt)
    assert.equal(repeat.state.history.length,1)
    assert.equal(execute(res.state,{...r,expectedRevision:res.state.revision,idempotencyKey:'new'},domainOrder).accepted,false)
    assert.equal(JSON.stringify(s),snapshot)
  })
}
test('T056 A06.A no unilateral passage, parliamentary review and scoped road access',()=>{
  const {s,r}=setup('A06.A')
  improve(s,'LEI',-8)
  assert.match(execute(s,r,domainOrder).reason,/改善/)
  assert.equal(s.civic.foreign.actions.length,0)
  improve(s,'LEI',8)
  const accepted=execute(s,r,domainOrder).state
  assert.equal(accepted.civic.treasury,s.civic.treasury-1100)
  assert.equal(relation(accepted,'GAU').war,false)
  const denied=structuredClone(accepted)
  denied.civic.gov.support=[0,0,0]
  step(denied,38)
  assert.deepEqual(denied.civic.foreign.actions.map(a=>a.status),['授权失效','拒绝'])
  assert.equal(relation(denied,'GAU').war,false)
  step(accepted,33)
  assert.equal(relation(accepted,'GAU').war,true)
  assert.equal(route(accepted,'VIC','military','B6','L31'),false)
  step(accepted,38)
  assert.equal(route(accepted,'VIC','military','B6','L31'),true)
  assert.equal(route(accepted,'VIC','military','B6','L1'),false)
  assert.equal(relation(accepted,'LEI').militaryTransit,false)
  accepted.turn=74
  assert.equal(route(accepted,'VIC','military','B6','L31'),false)
})
test('T056 A18.A civilian traffic only on the two designated legs until declaration',()=>{
  const {s,r}=setup('A18.A')
  const next=execute(s,r,domainOrder).state
  assert.equal(next.civic.gov.goodwill,s.civic.gov.goodwill+2)
  for(const actor of ['GAU','LEI']){
    assert.equal(route(next,actor,'civil','V2','V27'),true)
    assert.equal(route(next,actor,'civil','V27','P7'),true)
    assert.equal(route(next,actor,'military','V2','V27'),false)
    assert.equal(route(next,actor,'civil','V2','V1'),false)
  }
  next.turn=32
  improve(next,'LEI',8)
  scan(next,'afterOrders')
  domainOrder(next,setup('A06.A').r,'declare')
  step(next,33)
  assert.equal(route(next,'LEI','civil','V2','V27'),false)
})
test('T056 A10.B both routes carry population and unspent research exactly once',()=>{
  const {s,r}=setup('A10.B')
  const before=s.civic.cities.G1
  before.researchWork=1e6
  before.researchSpent=10000
  const next=execute(s,r,domainOrder).state
  const {relief}=next.civic.network
  assert.deepEqual(relief.map(a=>a.via),['G22','G21'])
  const sum=key=>Object.values(next.civic.cities).reduce((n,c)=>n+(c[key]??0),0)
  const people=sum('population'),research=sum('researchWork')
  for(const {via} of relief){
    domainOrder(next,{body:{domain:'events',city:'G1',action:'evacuate',via,count:100}},via)
    const m=next.civic.migrations.at(-1)
    assert.ok(m.research>0)
    assert.equal(sum('population')+100,people)
    assert.equal(sum('researchWork')+m.research,research)
    const req={kind:'Settle',body:{batch:m.id}}
    assert.throws(()=>migration(next,req))
    for(let i=m.left;i>0;i--)transitPeople(next)
    migration(next,req)
    assert.throws(()=>migration(next,req))
    assert.equal(sum('population'),people)
    assert.equal(sum('researchWork'),research)
  }
})
test('T056 A42.A rechecks the parties and enforces local truce for six turns',()=>{
  const {s,r}=setup('A42.A')
  update(s,'GAU',{war:true})
  const next=execute(s,r,domainOrder).state,order=next.civic.foreign.actions.at(-1)
  assert.ok(hostile(next,'GAU',order.center))
  const changed=structuredClone(next)
  update(changed,'LEI',{war:false},'GAU')
  step(changed,order.ready)
  assert.equal(relation(changed,'LEI','GAU').active.some(a=>a.id==='TRUCE'),false)
  step(next,order.ready)
  assert.equal(order.status,'签署')
  assert.ok(relation(next,'LEI','GAU').active.some(a=>a.id==='TRUCE'))
  assert.equal(hostile(next,'GAU',order.center),false)
  assert.equal(hostile(next,'GAU',[0,0]),true)
  next.turn+=5
  assert.equal(hostile(next,'GAU',order.center),false)
  next.turn++
  assert.equal(hostile(next,'GAU',order.center),true)
})
test('T056 A07 joint mobilization cannot partially declare war',()=>{
  const {s,r}=setup('A07.A')
  s.civic.forces.groups=[]
  const failed=execute(s,r,domainOrder)
  assert.equal(failed.accepted,false)
  assert.match(failed.reason,/预备队不足/)
  assert.equal(s.civic.foreign.actions.length,0)
  const next=execute(s,setup('A07.B').r,domainOrder).state
  assert.equal(next.civic.gov.grants.reserve,7)
})

function restore(journal) {
  return createOrders(journal.scenario,journal.gameId,journal)
}
function play(name){
  return restore(JSON.parse(readFileSync('golden/T056/'+name+'.json','utf8')).journal)
}
function submit(w,body) {
  const result=w.submit(w.operation('National',body))
  assert.ok(result.accepted,result.reason)
}
test('T056 A06.B replay in transit and after receipt, one cost and one shipment',()=>{
  let w=play('VIC-32')
  const before=w.accounts()
  const body={city:'V5',domain:'events',action:'decide',event:'A06',choice:'A06.B'}
  submit(w,body)
  const paid=w.accounts()
  assert.equal(paid.treasury,before.treasury-200)
  assert.equal(paid.rows.V5.held.supply,1)
  assert.equal(paid.rows.V5.storage.supply,before.rows.V5.storage.supply)
  for(let t=33;t<=38;t++)w.advance(t)
  w=restore(JSON.parse(w.checkpoint()))
  const view=()=>w.economy('V5','foreign',{to:'LEI'})
  assert.equal(view().r.active.find(t=>t.id==='AID').until,50)
  assert.equal(w.accounts().rows.V5.held.supply,0)
  assert.equal(w.submit(w.operation('National',body)).accepted,false)
  const receive={domain:'foreign',city:'V5',action:'deliver',key:'D2'}
  assert.equal(w.submit(w.operation('National',receive)).accepted,false)
  for(let t=39;t<=54;t++)w.advance(t)
  assert.ok(!view().r.active.some(t=>t.id==='AID'))
  submit(w,receive)
  const saved=w.checkpoint()
  w=restore(JSON.parse(saved))
  assert.equal(w.submit(w.operation('National',receive)).accepted,false)
  assert.equal(view().history.at(-1).status,'已签收')
  assert.equal(view().r.war,false)
  assert.equal(w.checkpoint(),saved)
})
test('T056 A10 one-turn decision survives a normal save and expires on the following turn',()=>{
  const w=play('GAU-162')
  const body={city:'G1',domain:'events',action:'decide',event:'A10',choice:'A10.B'}
  const hasChoice=()=>w.economy('G1','events').rows.some(e=>e.id==='A10')
  assert.ok(hasChoice())
  const branch=restore(JSON.parse(w.checkpoint()))
  submit(branch,body)
  const count=branch.population()
  submit(branch,{city:'G1',domain:'events',action:'evacuate',via:'G22',count:100})
  const loaded=restore(JSON.parse(branch.checkpoint()))
  assert.equal(loaded.population(),count)
  assert.equal(loaded.accounts().migrations[0].via,'G22')
  w.advance(163)
  assert.ok(!hasChoice())
  assert.equal(w.submit(w.operation('National',body)).accepted,false)
})

test('T056 changed border control or embargo prevents signing and releases reserved aid',()=>{
  const pass=setup('A06.A')
  const changed=execute(pass.s,pass.r,domainOrder).state
  changed.civic.foreign.control.B6={occupier:'GAU'}
  step(changed,38)
  assert.equal(changed.civic.foreign.actions.at(-1).status,'拒绝')
  assert.ok(!relation(changed,'LEI').active.some(a=>a.id==='PASS'))
  for(const reason of ['embargo','control']){
    const {s,r}=setup('A06.B')
    const held=execute(s,r,domainOrder).state
    if(reason==='embargo')update(held,'LEI',{embargo:true})
    else held.civic.foreign.control.L31={occupier:'GAU'}
    step(held,38)
    assert.equal(held.civic.foreign.actions.at(-1).status,'拒绝')
    assert.equal(held.ledger.balances.V5.supply,s.ledger.balances.V5.supply)
    assert.equal(held.freight.shipments.length,s.freight.shipments.length)
  }
})
test('T056 neutral A42 mediator cannot sign for others after losing its station',()=>{
  const {s,r}=setup('A42.A')
  const next=execute(s,r,domainOrder).state,order=next.civic.foreign.actions.at(-1)
  assert.equal(relation(next,'GAU').war,false)
  const lost=structuredClone(next)
  lost.civic.foreign.control[order.station]={occupier:'GAU'}
  step(lost,order.ready)
  assert.equal(lost.civic.foreign.actions.at(-1).status,'通信站失守')
  assert.ok(!relation(lost,'LEI','GAU').active.some(a=>a.id==='TRUCE'))
  step(next,order.ready)
  assert.equal(order.status,'签署')
  assert.ok(relation(next,'LEI','GAU').active.some(a=>a.id==='TRUCE'))
  assert.equal(relation(next,'GAU').war,false)
})

test('T056 X02 X08 rejected second order does not consume the decision; replay at each approval',()=>{
  const {scenario}=JSON.parse(readFileSync('golden/T056/VIC-32.json')).journal
  let w=createOrders(scenario,'diplomatic-review')
  for(let t=2;t<=32;t++)w.advance(t)
  const view=to=>w.economy('V5','foreign',{to})
  const body={city:'V5',domain:'events',action:'decide',event:'A06',choice:'A06.A'}
  const before=[w.checkpoint(),w.accounts(),view('LEI'),view('GAU'),w.economy('V5','events')]
  assert.equal(view('LEI').r.relation,4)
  assert.match(w.submit(w.operation('National',body)).reason,/10/)
  assert.deepEqual([w.checkpoint(),w.accounts(),view('LEI'),view('GAU'),w.economy('V5','events')],before)
  submit(w,{city:'V5',domain:'foreign',action:'propose',to:'LEI',id:'REL'})
  for(let t=33;t<=view('LEI').history[0].ready;t++)w.advance(t)
  submit(w,body)
  const war=view('GAU').history.at(-1),pass=view('LEI').history.at(-1)
  assert.equal(pass.requiresDeclaration,war.key)
  assert.ok(war.ready<pass.ready)
  for(let t=war.submitted;t<=pass.ready;t++){
    if(t>war.submitted)w.advance(t)
    if([war.submitted,war.ready,pass.ready].includes(t)){
      const key=()=>[view('LEI'),view('GAU'),w.network(),w.accounts()]
      const was=key()
      w=restore(JSON.parse(w.checkpoint()))
      assert.deepEqual(key(),was)
    }
    assert.equal(view('GAU').r.war,t>=war.ready)
    assert.equal(view('LEI').r.active.some(a=>a.source===pass.key),t>=pass.ready)
  }
})
test('T056 X03 matching event and diplomatic aid use a single entry and receipt',()=>{
  for(const domain of ['events','foreign']){
    let w=play('VIC-32')
    const before=w.accounts(),entries=()=>w.economy('V5','budget').entries
    const offset=entries().length
    const body=domain==='events'?{action:'decide',event:'A06',choice:'A06.B'}:
      {action:'propose',to:'LEI',id:'AID'}
    const req=w.operation('National',{city:'V5',domain,...body})
    const initial=w.submit(req)
    assert.ok(initial.accepted,initial.reason)
    const order=w.economy('V5','foreign',{to:'LEI'}).history.at(-1)
    if(domain==='events'){
      const parent=w.economy('V5','events').decisions.at(-1)
      assert.equal(parent.receiptId,initial.receipt.id)
      assert.equal(parent.evidence[0].order,order.key)
    }
    w=restore(JSON.parse(w.checkpoint()))
    assert.ok(w.submit(req).replayed)
    assert.deepEqual(entries().slice(offset).map(e=>e.amount),[-200])
    assert.equal(w.accounts().treasury,before.treasury-200)
    assert.equal(w.accounts().rows.V5.held.supply,1)
    for(let t=33;t<=54;t++)w.advance(t)
    const sign=w.operation('National',{domain:'foreign',city:'V5',action:'deliver',key:order.key})
    const signed=w.submit(sign)
    assert.ok(signed.accepted,signed.reason)
    w=restore(JSON.parse(w.checkpoint()))
    const again=w.submit(sign)
    assert.ok(again.replayed)
    assert.deepEqual(again.receipt,signed.receipt)
    const cargo=JSON.parse(w.checkpoint()).freight.shipments.filter(m=>m.aid==='LEI')
    assert.equal(cargo.length,1)
    assert.equal(cargo[0].receipt.id,order.key)
    assert.equal(cargo[0].receipt.quantity,1)
  }
})
