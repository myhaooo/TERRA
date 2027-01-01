// Public order tests, plus explicitly marked controlled failure and interruption tests.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {createOrders,openCampaign,ordersFrom} from '../../earth-and-crown/warehouse.mjs'
import origins from '../../earth-and-crown/content/v7/civic.json' with {type:'json'}
import {focus} from '../../earth-and-crown/focus.mjs'
const base={map:1029,actor:'GAU',seed:17,epoch:[1029,8,1],name:'四国战争'}
const id=stage=>'V10_GAU_GOVERNANCE_'+stage
const launch=(w,key,city='G1',action='start')=>w.operation('National',{domain:'focus',action,id:key,city})
const v=(w,city='G1')=>w.economy(city,'focus',{catalog:'v10'})
const next=w=>w.advance(w.view().turn+1)
function play(){return createOrders(base,'gaul-review')}
function submit(w,r){
  const a=w.submit(r)
  assert.ok(a.accepted&&!a.replayed,a.reason)
  const before=w.checkpoint()
  const b=w.submit(r)
  assert.ok(b.accepted&&b.replayed)
  assert.deepEqual(a.receipt,b.receipt)
  assert.equal(w.checkpoint(),before)
  return a.receipt
}
function reject(w,r,reason){
  const before=w.checkpoint(),a=w.submit(r)
  assert.equal(a.accepted,false,JSON.stringify(r))
  if(reason)assert.match(a.reason,reason)
  assert.equal(w.checkpoint(),before)
  return a.reason
}
function restore(w){
  const j=JSON.parse(w.checkpoint()),copy=createOrders(j.scenario,j.gameId,j)
  assert.deepEqual(v(copy),v(w));assert.deepEqual(copy.accounts(),w.accounts())
  assert.deepEqual(JSON.parse(copy.checkpoint()),j)
  return copy
}
function finish(w,key){
  for(let i=0;i<30&&v(w).current;i++)next(w)
  assert.equal(v(w).current,null)
  assert.equal(v(w).reports.at(-1).id,key)
}
test('100 个真实启动请求与 22 种国别时代的运行时清单',()=>{
  const w=play(),rows=v(w).rows, profile=[],checks=[]
  assert.equal(rows.length,100)
  assert.equal(w.economy('G1','focus').rows.length,6)
  for(const {actor,map} of origins.starts.map(t=>({actor:t.id,map:t.map}))){
    const opening=createOrders({...base,map,actor,epoch:[map,map===1029?8:11,1]},'audit-'+actor+map)
    const all=v(opening,opening.view().account).rows
    assert.equal(all.length,actor==='GAU'&&map===1029?100:6)
    assert.ok(all.every(t=>t.nation===actor))
    if(actor!=='GAU')reject(opening,launch(opening,id('R'),opening.view().account),/非本国/)
    profile.push({actor,map,legacy:all.filter(t=>!t.binding).length,design:actor==='GAU'?94:80,
      integrated:all.filter(t=>t.binding==='BOUND').length,visible:all.length,launchable:all.filter(t=>!t.reason).length})
  }
  assert.equal(profile.length,22)
  for(const r of rows){
    const q=launch(w,r.id)
    let denial=null
    if(r.reason)denial=reject(w,q)
    else submit(play(),q)
    checks.push({id:r.id,name:r.name,binding:r.binding??'V7',reason:r.reason,accepted:denial===null,denial})
  }
  assert.deepEqual(checks.filter(x=>x.accepted).map(x=>x.id),['GAU_F1',id('R')])
  writeFileSync(new URL('./launch.json',import.meta.url),JSON.stringify({seed:17,profile,checks},null,1))
})
for(const path of ['A','B'])test(path+' 线同起点，预算、真实劳动、互斥、历史回执、读档不重记',()=>{
  let w=play()
  submit(w,w.operation('Reassign',{city:'G1',from:'free',to:'farm',count:1,emergency:true}))
  assert.equal(w.accounts().rows.G1.unrest,2)
  const steps=[]
  for(const stage of ['R',path+'1',path+'2',path+'3',path+'4','Z']){
    const key=id(stage),r=v(w).rows.find(x=>x.id===key)
    assert.equal(r.reason,'')
    const start=w.view().turn,cash=w.accounts().treasury,pp=v(w).pp
    const receipt=submit(w,launch(w,key))
    assert.equal(cash-w.accounts().treasury,r.budget.cash*100)
    assert.equal(pp-v(w).pp,r.pp)
    assert.equal(v(w).current.workers,r.workers)
    reject(w,launch(w,'GAU_F1'),/占用/)
    next(w)
    if(stage===path+'2')w=restore(w)
    finish(w,key)
    reject(w,launch(w,key),/已完成/)
    if(stage==='R')reject(w,launch(w,id(path+'1'),'G2'),/听证城市/)
    else reject(w,launch(w,id((path==='A'?'B':'A')+'1')),/互斥/)
    const report=v(w).reports.at(-1)
    assert.equal(report.workerTurns,r.workers*r.turns)
    assert.ok(report.turn-start>=r.turns)
    steps.push({start,receipt,report})
  }
  const h=v(w).charter
  assert.equal(h.history.path,path);assert.equal(v(w).reports.length,6)
  assert.ok(h.coordination.streak>=2)
  assert.equal(h.fulfilled,2)
  assert.equal(w.accounts().rows.G1.unrest,path==='A'?0:2)
  assert.equal(w.accounts().rows.G1.trust,path==='B'?52:50)
  assert.equal(h.retained>0,path==='B')
  assert.equal(h.spending,path==='A'?1800:1500)
  const journal=JSON.parse(w.checkpoint())
  const resumed=restore(w)
  const stop=w.view().turn
  assert.throws(()=>w.advance(stop))
  for(let n=0;n<12;n++){next(w);next(resumed)}
  assert.deepEqual(w.accounts(),resumed.accounts());assert.deepEqual(v(w),v(resumed))
  assert.deepEqual(v(w).charter.history,h.history)
  assert.equal(v(w).charter.fulfilled,4)
  writeFileSync(new URL('./route-'+path+'.json',import.meta.url),JSON.stringify({steps,h,journal},null,1))
})
test('撤回只退未使用的预算与半数剩余政治点，重复撤回无效',()=>{
 const w=play(),initial=w.accounts().treasury
 submit(w,launch(w,id('R')))
 next(w)
 const money=w.accounts().treasury
 submit(w,launch(w,id('R'),'G1','cancel'))
 assert.equal(w.accounts().treasury-money,66);assert.equal(initial-w.accounts().treasury,34)
 assert.equal(v(w).pp,48);assert.equal(v(w).reports.length,0)
 assert.equal(v(w).charter,null)
 reject(w,launch(w,id('R'),'G1','cancel'))
 submit(restore(w),launch(w,id('R')))
})
test('伪造阵营、无管辖权、跳级、回合锁后下令全部拒绝',()=>{
 const w=play()
 reject(w,{...launch(w,id('R')),actor:'URS'},/NO_RIGHT/)
 reject(w,launch(w,id('R'),'L1'),/NO_RIGHT/)
 reject(w,launch(w,id('A2')),/需完成/)
 submit(w,w.request('Reserve',1));submit(w,w.request('Lock'))
 reject(w,launch(w,id('R')),/LOCKED/)
})
for(const [name,edit,pattern] of [
 ['资金不足',s=>s.civic.treasury=99,/国库/],
 ['人力已被其他项目占用',s=>{const c=s.civic.cities.G1;c.lockedLabor=c.workforce.free-c.fromFree-9},/待命/],
 ['失去实控',s=>s.civic.foreign.control.G1={occupier:'URS'},/实控/],
 ['支持不足',s=>s.civic.gov.support=[1,2,3],/支持/]
])test('受控反例 · '+name,()=>{
 const create=ordersFrom((...args)=>{const s=openCampaign(...args);edit(s);return s})
 const w=create(base,'controlled')
 assert.match(v(w).rows.find(t=>t.id===id('R')).reason,pattern)
 reject(w,launch(w,id('R')),pattern)
})
test('受控灾损 · 暂停期间保留原岗位，恢复后释放，不重复入账',()=>{
 const s=openCampaign(base,'interrupt'),c=s.civic.cities.G1
 focus.order(s,{action:'start',city:'G1',id:id('R')})
 s.weather.damage.G1={facilities:30,hull:100}
 for(let i=0;i<3;i++){focus.after(s);s.turn++}
 assert.equal(s.civic.gov.focus.progress,0)
 assert.match(s.civic.gov.focus.reason,/灾害/)
 assert.equal(c.lockedLabor,10)
 delete s.weather.damage.G1
 for(let i=0;i<3;i++){focus.after(s);focus.after(s);s.turn++}
 assert.equal(c.lockedLabor,0)
 assert.equal(s.civic.gov.reports.length,1)
 assert.equal(s.civic.finance.entries.length,1)
})
