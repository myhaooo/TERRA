import test from 'node:test'
import assert from 'node:assert/strict'
import {createOrders} from './warehouse.mjs'
import {advanceResearch,openResearch,researchOrder,researchView,validateTechGraph} from './research.mjs'
import catalog from './content/v7/research.json' with {type:'json'}
import inputs from './content/v7/production.json' with {type:'json'}
import census from './content/v7/civic.json' with {type:'json'}

const game=(actor='GAU',map=1029)=>createOrders({actor,map,seed:37,epoch:[map,map===1029?8:11,1]},'study')
const reopen=w=>{
  const j=JSON.parse(w.checkpoint())
  return createOrders(j.scenario,j.gameId,j)
}
const advance=(w,n)=>{for(let i=0;i<n;i++)w.advance(w.view().turn+1)}
const view=w=>w.economy(w.view().account,'research')
const row=(w,id)=>view(w).rows.find(t=>t.id===id)
function issue(w,kind,body) {
  const request=w.operation(kind,body)
  const result=w.submit(request)
  assert.ok(result.accepted,result.reason)
  assert.ok(w.submit(request).replayed)
  return result.receipt
}
const start=(w,slot,id)=>issue(w,'StartResearch',{slot,id})
function reject(w,request,reason) {
  const before=w.checkpoint(), result=w.submit(request)
  assert.equal(result.accepted,false)
  assert.match(result.reason,reason)
  assert.equal(w.checkpoint(),before)
}

// Only the boundary cases override the date or laboratory supply. Production
// openings already know T01, so its full lifecycle uses a process-local copy.
function boundary(points=0) {
  const c={id:'G1',buildings:{LAB:1},researchWork:points*1e6}
  const s={actors:['GAU'],map:1029,epoch:[1029,8,1],turn:1,blocked:[],weather:{damage:{}},
    ledger:{balances:{G1:{energy:2}}},civic:{cities:{G1:c},finance:{months:[]},network:{}}}
  openResearch(s)
  return s
}
const assign=(s,slot,id)=>researchOrder(s,{kind:'StartResearch',body:{slot,id}})

test('T037-01 · common graph, invalid references and all starts',()=>{
  const topics=catalog.topics, sorted=[...validateTechGraph(topics).keys()]
  assert.equal(sorted.length,22)
  for(const t of topics)for(const id of t.requires)assert.ok(sorted.indexOf(id)<sorted.indexOf(t.id))
  assert.throws(()=>validateTechGraph([...topics,topics[0]]),/重复.*T01/)
  assert.throws(()=>validateTechGraph([{...topics[0],requires:['T99']}]),/T01.*T99/)
  assert.throws(()=>validateTechGraph([{...topics[0],requires:['T02']},topics[1]]),/循环.*T01/)
  assert.equal(census.starts.length,22)
  for(const opening of census.starts) {
    const w=game(opening.id,opening.map), r=view(w)
    assert.equal(r.slots.length,opening.researchSlots)
    assert.deepEqual(r.completed,inputs.ready[opening.map+'/'+opening.id])
    assert.equal(r.rows.length,22)
    assert.equal(r.awards.length,0)
  }
})

test('T037-02 · inclusive year and all prerequisites are required together',()=>{
  for(const [id,year] of [['T06',1070],['T13',1090],['T14',1090],['T22',1090]]) {
    const s=boundary(),r=s.civic.research
    r.completed=[...catalog.topics.find(row=>row.id===id).requires]
    s.epoch=[year-1,12,1]
    s.turn=6
    assert.throws(()=>assign(s,0,id),new RegExp(String(year)))
    s.turn++
    const missing=r.completed.pop()
    assert.throws(()=>assign(s,0,id),new RegExp(missing))
    assert.equal(r.slots[0],null)
    r.completed.push(missing)
    assign(s,0,id)
    assert.equal(r.slots[0],id)
  }
  const w=game()
  reject(w,w.operation('StartResearch',{slot:0,id:'T06'}),/1070.*T05.*T07/)
})

test('T037-03 · same frame, occupied slot, full capacity and permissions',()=>{
  const w=game('KZD',1096)
  const stale=w.operation('StartResearch',{slot:1,id:'T04'})
  start(w,0,'T04')
  assert.equal(w.submit(stale).accepted,false)
  reject(w,w.operation('StartResearch',{slot:1,id:'T04'}),/已占用/)
  reject(w,{...w.operation('StartResearch',{slot:1,id:'T12'}),actor:'URS'},/NO_RIGHT/)
  reject(w,w.operation('StartResearch',{slot:1,id:'URS_T1'}),/未知/)
  start(w,1,'T12')
  reject(w,w.operation('StartResearch',{slot:1,id:'T10'}),/已满/)
  reject(w,w.operation('StartResearch',{slot:2,id:'T10'}),/不存在/)
  assert.deepEqual(view(w).slots,['T04','T12'])
})

test('T037-04 · isolated pre-T01 start, one award, permanent dependency unlock after replay',()=>{
  const ready=inputs.ready['1029/GAU']
  try {
    inputs.ready['1029/GAU']=[]
    const w=game()
    reject(w,w.operation('StartResearch',{slot:0,id:'T02'}),/T01/)
    start(w,0,'T01')
    advance(w,11)
    assert.equal(row(w,'T01').done,false)
    advance(w,1)
    assert.throws(()=>w.advance(13),/回合不符/)
    const saved=reopen(w)
    assert.deepEqual(view(saved),view(w))
    assert.equal(view(saved).awards.length,1)
    assert.equal(view(saved).slots[0],null)
    assert.equal(view(saved).effects.sight,1)
    for(const [i,id] of ['T02','T03','T05'].entries())start(saved,i,id)
    reject(saved,saved.operation('StartResearch',{slot:3,id:'T01'}),/已掌握/)
  } finally {inputs.ready['1029/GAU']=ready}
})

test('T037-05 · point conservation, simultaneous requests, minimum time and monthly limit',()=>{
  for(const n of [5,6,12,18]) {
    const s=boundary(n),r=s.civic.research
    assign(s,0,'T02')
    assign(s,1,'T05')
    advanceResearch(s)
    advanceResearch(s)
    assert.equal(r.progress.T02.units,1+Math.min(2,Math.floor(n/6)))
    assert.equal(r.progress.T05.units,n===18?2:1)
    assert.equal(researchView(s).pool.total,n%6*1e6)
    s.civic.cities.G1.researchWork+=12e6
    s.turn++
    advanceResearch(s)
    assert.equal(r.progress.T02.extraUsed,2)
    assert.equal(r.progress.T02.spent,12)
  }
  const s=boundary(180),r=s.civic.research
  r.completed=[]
  assign(s,0,'T01')
  for(s.turn=1;s.turn<=7;s.turn++)advanceResearch(s)
  assert.equal(r.progress.T01.spent,24)
  assert.equal(r.awards.length,0)
  advanceResearch(s)
  advanceResearch(s)
  assert.equal(r.awards[0].turn,8)
  assert.equal(r.awards.length,1)
})

test('T037-06 · loss of power, laboratory or debt service only suspends acceleration',()=>{
  for(const cause of ['power','lab','debt']){
    const s=boundary(6),c=s.civic.cities.G1, stock=s.ledger.balances.G1
    assign(s,0,'T02')
    advanceResearch(s)
    const p=s.civic.research.progress.T02
    c.researchWork+=18e6
    if(cause==='power')stock.energy=0
    if(cause==='lab')c.buildings.LAB=0
    if(cause==='debt')s.civic.finance.months.push({debt:{due:30,paid:29}})
    for(s.turn=2;s.turn<=6;s.turn++)advanceResearch(s)
    assert.deepEqual([p.units,p.spent],[7,6])
    assert.ok(researchView(s).pool.reason)
    stock.energy=2
    c.buildings.LAB=1
    s.civic.finance.months.push({debt:{due:30,paid:30}})
    advanceResearch(s)
    assert.deepEqual([p.units,p.spent,p.extraUsed],[10,18,2])
    assert.equal(researchView(s).pool.available,6e6)
  }
})

test('T037-07 · retained work, monthly fee, retries, pause and fiscal entries after reload',()=>{
  let w=game()
  start(w,0,'T02')
  advance(w,10)
  const initial=w.accounts().treasury
  const swap=(previous,id,fee)=>({slot:0,previous,id,fee})
  const first=issue(w,'SwitchResearch',swap('T02','T05',0))
  assert.equal(first.kept,9)
  assert.equal(w.accounts().treasury,initial)
  w=reopen(w)
  reject(w,w.operation('SwitchResearch',swap('T05','T02',0)),/费用/)
  const second=issue(w,'SwitchResearch',swap('T05','T02',100))
  assert.equal(second.fee,100)
  assert.equal(w.accounts().treasury,initial-100)
  assert.equal(row(w,'T02').units,9)
  issue(w,'PauseResearch',{slot:0,id:'T02'})
  advance(w,2)
  w=reopen(w)
  assert.equal(row(w,'T02').units,9)
  assert.ok(row(w,'T02').paused)
  const paid=w.economy('G1','budget').months.at(-1).entries.filter(e=>e.reason.startsWith('科研换题'))
  assert.deepEqual(paid.map(e=>e.amount),[-100])
  assert.equal(view(w).fee,0)
  issue(w,'ResumeResearch',{slot:0,id:'T02'})
  assert.equal(issue(w,'SwitchResearch',swap('T02','T10',0)).kept,8)
})

test('T037-08 · 1096 URS earns a sixth slot on the actual chain, cap and replay',()=>{
  const w=game('URS',1096)
  start(w,0,'T12')
  start(w,1,'T04')
  advance(w,24)
  start(w,0,'T16')
  advance(w,47)
  assert.equal(view(w).slots.length,5)
  const saved=reopen(w)
  advance(w,1)
  advance(saved,1)
  const r=view(reopen(saved))
  assert.deepEqual(r,view(w))
  assert.equal(r.slots.length,6)
  assert.equal(r.awards.filter(a=>a.id==='T16').length,1)
  reject(w,w.operation('StartResearch',{slot:5,id:'T16'}),/已掌握/)
  start(w,5,'T22')
  const s=boundary()
  s.civic.research.completed.push('T12','T04')
  s.civic.research.slots=Array(6).fill(null)
  assign(s,5,'T16')
  for(s.turn=1;s.turn<=48;s.turn++)advanceResearch(s)
  assert.deepEqual(s.civic.research.slots,Array(6).fill(null))
})

test('T037-09 · T02 unlock, mineral remainder, T07 actual industrial consumption and replay',()=>{
  const w=game(), control=game()
  start(w,0,'T02')
  const missing=()=>w.economy('G1','build',{type:'IRON'}).plan.reasons.includes('缺技术 T02')
  advance(w,17)
  assert.ok(missing())
  advance(w,1)
  assert.ok(!missing())
  assert.equal(view(w).effects.mineBP,1000)
  start(w,0,'T07')
  advance(w,6)
  advance(control,24)
  const output=game=>game.accounts().rows.G7.harvest.out.iron
  assert.equal(output(w),output(control)+1)
  advance(w,17)
  advance(control,17)
  for(const run of [w,control]) {
    for(const city of ['G1','G8'])issue(run,'Produce',{city,lines:['REC01']})
  }
  const previous=w.accounts().rows.G8.storage.energy
  advance(control,1)
  assert.equal(control.accounts().rows.G8.factory.lines[0].input.energy,1000000)
  const saved=reopen(w)
  for(const run of [w,saved]){
    advance(run,1)
    const rows=run.accounts().rows,city=rows.G8
    assert.equal(rows.G1.factory.lines[0].rate,0)
    assert.equal(view(run).effects.energyCostBP,-800)
    assert.equal(city.factory.lines[0].input.energy,920000)
    assert.equal(city.storage.energy,previous-run.weather().heating.G8.energy-1)
    assert.equal(city.productionRemainders.energy,80000)
  }
  assert.deepEqual(saved.accounts(),w.accounts())
  assert.deepEqual(view(reopen(w)),view(w))
})

test('T037-10 · live production, pause and research credit survive a campaign reload',()=>{
  const w=game()
  issue(w,'Produce',{city:'G1',lines:['REC09']})
  start(w,0,'T02')
  start(w,1,'T05')
  advance(w,6)
  assert.equal(view(w).pool.total,6180000)
  const saved=reopen(w)
  advance(saved,1)
  assert.deepEqual([row(saved,'T02').units,row(saved,'T05').units],[8,7])
  assert.equal(view(saved).pool.available,180000)
  issue(saved,'PauseResearch',{slot:0,id:'T02'})
  const back=reopen(saved)
  assert.deepEqual(view(back),view(saved))
  assert.equal(row(back,'T02').extraUsed,1)
  advance(back,1)
  assert.equal(row(back,'T02').units,8)
  assert.equal(row(back,'T05').units,8)
  assert.equal(view(back).pool.available,180000)
})
