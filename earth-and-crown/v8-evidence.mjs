// Node only. Exports use actual transitions from the production command and tick handlers.
import {createHash} from 'node:crypto'
import {isDeepStrictEqual as equal} from 'node:util'
import assert from 'node:assert/strict'
import {calendarAt} from './turns.ts'
import {eligible,scan} from './events.mjs'
import {start,fixture} from './story-fixtures.mjs'
import {openCampaign,ordersFrom} from './warehouse.mjs'
import {auditEffects} from './decisions.mjs'
import {forecast} from './weather.mjs'
import {goods} from './production.mjs'
import stats from './content/v7/eventStats.json' with {type:'json'}
import {eventActor} from './foreign-events.mjs'
import {relation,otherCountries} from './relations.mjs'

export const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
function changes(a,b,path='',out=[]){
  if(out.length>=24||equal(a,b))return out
  if(a==null||b==null||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b)){
    out.push({sourcePath:path,before:a??null,after:b??null})
    return out
  }
  for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
    const p=path?path+'.'+k:k
    if(/^(history|receipts|revision|civic\.events\.(decisions|queue|watch|flags|delayed|bound))$/.test(p))continue
    changes(a[k],b[k],p,out)
  }
  return out
}
function measure(s,m,key){
  const c=s.civic,g=c.gov
  if(key==='infectionStress')return ['civic.cities.'+m.city+'.infectionStress',c.cities[m.city].infectionStress]
  if(key==='ip'){
    const h=Object.values(c.cities).reduce((n,x)=>n+(x.factory?.civil??0),g.industryCredit??0)
    return ['civic.gov.industryCredit + sum(civic.cities.*.factory.civil) / 1e6',h/1e6]
  }
  if(key==='shelter'&&m.choice==='A33.A')return ['civic.cities.'+m.city+'.storyBeds',c.cities[m.city].storyBeds??0]
  if(key==='rescue'&&m.choice==='C08.A')return ['civic.logistics.priority.slots',c.logistics.priority?.slots??0]
  if(key==='tax'&&m.choice==='B02.A')return ['-civic.finance.customsWaiver / 100',-(c.finance.customsWaiver??0)/100]
  if(key==='cash')return ['civic.treasury / 100',c.treasury/100]
  if(key==='stability')return ['civic.stability',c.stability]
  if(key==='credit')return ['civic.finance.credit',c.finance.credit]
  if(key==='pp'||key==='goodwill')return ['civic.gov.'+key,g[key]]
  if(key==='mandate')return ['average(civic.gov.support)',g.support.reduce((a,b)=>a+b,0)/g.support.length]
  if(key==='veto')return ['civic.events.values.veto',c.events.values.veto??stats[key].initial]
  if(goods[key])return ['ledger.balances.'+m.city+'.'+key,s.ledger.balances[m.city][key]??0]
  return ['civic.gov.grants.'+key,g.grants?.[key]??c.events.fields[key]??stats[key].initial]
}
function observation(e,c,refs,obs){
  return (m,index,a,b,r)=>{
    if(m.choice!==c.id||m.receiptId==='quote')return
    const x=c.effects[index]
    const row={index,op:x.op,key:x.key,status:'applied',appliedTurn:b.turn,receiptId:m.receiptId,evidenceRefs:refs}
    if(x.op==='command'){
      row.args=x.args
      row.actualStateChanges=changes(a,b)
      row.receipt=r?.evidence
      if(x.key==='cargo'){
        const paired=obs.find(y=>y.paired&&y.key===x.args[0])
        if(paired){
          const [sourcePath,before]=measure(a,m,paired.key),[,after]=measure(b,m,paired.key)
          Object.assign(paired,{sourcePath,before,after,orderIds:r?.shipments})
        }
      }
      assert.ok(row.actualStateChanges.length,c.id+' no physical change '+x.key)
    }else if(x.op==='delta'&&c.effects.some(y=>y.key==='cargo'&&y.args[0]===x.key)){
      // The cargo handler reserves the physical stock once. Observe its transition below.
      row.paired=true
    }else if(x.op==='delta'){
      const [sourcePath,before]=measure(a,m,x.key),[,after]=measure(b,m,x.key)
      Object.assign(row,{sourcePath,before,after,actualStateChanges:changes(a,b)})
      assert.ok(Math.abs(after-before-x.value)<1e-7,c.id+' '+x.key+' '+before+' → '+after+' expected '+x.value)
    }else Object.assign(row,{sourcePath:'civic.events.flags.'+x.key,after:b.civic.events.flags[x.key]})
    if(x.after==='arrival'){
      const job=a.civic.events.delayed.find(t=>t.index===index&&t.meta.choice===m.choice)
      const confirmations=job.shipments.map(k=>a.freight.shipments.find(v=>v.shipmentId===k)?.receipt??a.civic.maneuver.returns?.[k])
      const arrivalTurn=Math.max(...confirmations.map(v=>v.arrived??v.turn))
      Object.assign(row,{confirmations,arrivalTurn,arrivalEvidenceRefs:refs})
    }
    obs.push(row)
  }
}

function reads(s,e,evidenceRefs){
  const rows=[]
  function record(sourcePath,value){rows.push({sourcePath,value:value??null,evidenceRefs})}
  record('actors[0]',s.actors[0])
  if(e.id==='D11')record('civic.crisis.contact',s.civic.crisis?.contact)
  if(e.id==='D07'){
    record('sky.snow',s.sky.snow)
    record('civic.network.gateRules',s.civic.network.gateRules)
    record('ledger.balances.KJE01.med',s.ledger.balances.KJE01?.med)
  }
  if(e.id==='B17'){
    const m=s.freight.moves.YEN03
    record('freight.moves.YEN03',m)
    record('civic.logistics.postOffice',s.civic.logistics.postOffice)
    if(m)record('receipts.'+m.orderId,s.receipts[m.orderId]?.receipt)
  }
  if(e.id==='B14')record('civic.finance.claims',s.civic.finance.claims)
  if(e.id==='B15')record('civic.logistics.witness',s.civic.logistics.witness)
  if(e.id==='B11')record('civic.foreign.messengers',s.civic.foreign.messengers)
  record('civic.events.fields',s.civic.events.fields)
  const rule=e.trigger.rule
  if(['war','coalition','neutral'].includes(rule))
    for(const o of otherCountries(s))record('relations.'+o.id+'.war',relation(s,o.id).war)
  for(const p of e.places){
    record('ledger.balances.'+p,s.ledger.balances[p])
    record('civic.foreign.control.'+p,s.civic.foreign.control[p])
    if(s.freight.moves[p])record('freight.moves.'+p+'.phase',s.freight.moves[p].phase)
    if(s.civic.cities[p])record('civic.cities.'+p+'.shortage',s.civic.cities[p].shortage)
  }
  record('sky',s.sky)
  if(s.civic.migrations.length)record('civic.migrations',s.civic.migrations.map(({id,city,target,left,receipt})=>({id,city,target,left,receipt})))
  return rows
}
function probe(s,e,phase,refs){
  const t=e.trigger,[year,month]=calendarAt(s.epoch,s.turn).date
  const d=s.civic.events,actor=s.actors[0],stateHash=hash(s)
  const engineEligible=eligible(s,e,phase)
  const afterProbeHash=hash(s)
  assert.equal(afterProbeHash,stateHash,e.id+' predicate changed state')
  const prehist={}
  if(t.historyOrDecision){
    const id=t.historyOrDecision,entry=d.decisions[id]
    if(entry||d.history.includes(id))prehist[id]={kind:entry?'verified_prior_receipt':'authorized_independent_baseline',evidenceRefs:refs,receipt:entry?.receiptId}
  }
  const ruleTrue=domainRule(s,e)
  return {scenario:s.map,nation:actor,phase,year,month,turn:s.turn,modernStartTurn:s.turn,
    actorExists:!!s.civic.gov,onceChosen:!!d.decisions[e.id],authorized:s.map===e.map&&eventActor(s,e)===actor&&s.civic.gov.nation===actor,
    ruleTrue,engineEligible,observedFields:d.fields,placeIds:e.places,predicateReads:reads(s,e,refs),prehist,evidenceRefs:refs,
    stateHash,afterProbeHash,noMutationEvidenceRefs:refs}
}
import {domainRule} from './events.mjs'
export function context(e,version,sample){
  const refs=['story-scenes.mjs#'+e.id,'v8-evidence.mjs#context']
  let city
  const scenario=sample?.scenario??start(e.nation,e.map)
  const gameId=sample?.gameId??'fixture-'+e.id
  const seeded=!sample&&/^(B1[3-8]|D0[789]|D10|D12)$/.test(e.id)?fixture(e,e.choices[0],'inside',openCampaign(scenario,gameId)):null
  if(seeded){city=seeded.city;refs[0]='story-routes.mjs#'+e.id}
  const engine=ordersFrom((...args)=>{
    if(sample||seeded)return openCampaign(...args)
    const item=fixture(e,e.choices[0],'inside',openCampaign(...args))
    city=item.city
    scan(item.s,e.trigger.phase)
    return item.s
  },true)
  let w=engine(scenario,gameId,seeded?.journal)
  const steps=[]
  const begin=hash(w.snapshot())
  if(sample){
    refs[0]='samples/'+e.nation+'-'+sample.turn+'.json'
    function step(kind,work){
      const beforeHash=hash(w.snapshot())
      work()
      const s=w.snapshot()
      steps.push({kind,turn:s.turn,beforeHash,afterHash:hash(s),evidenceRefs:refs})
    }
    const advance=t=>{while(w.view().turn<t)step('advance',()=>w.advance(w.view().turn+1))}
    for(const req of sample.requests){
      advance(req.turn)
      step(req.body.action==='decide'?'eventChoice':'legalUICommand',()=>assert.ok(w.submit(req).accepted))
    }
    advance(sample.turn)
    assert.deepEqual(JSON.parse(w.checkpoint()),sample)
    city=fixture(e,e.choices[0]).city
  }
  const s=w.snapshot(),t=e.trigger,phase=t.phase
  const report={eventId:e.id,mode:sample?'normal':'fixture',engineBuild:version,evidenceRefs:refs,singlePlayerFaction:s.actors[0],
    seed:s.seed,checkpoint:probe(s,e,phase,refs),negativeProbes:{},constraintNegatives:{},branches:[]}
  if(sample)Object.assign(report,{start:{kind:'new_game_ui',scenario:s.map,playerFaction:s.actors[0],stateHash:begin,evidenceRefs:refs},steps})
  else Object.assign(report,{fixtureSetupDescription:'Controlled '+e.id+' opening in story-scenes.mjs, then actual engine and replay',fixtureSetupEvidenceRefs:refs})
  assert.ok(report.checkpoint.engineEligible,e.id+' trigger '+t.rule)
  const base=JSON.parse(w.checkpoint())
  const restore=(j=base)=>engine(scenario,gameId,j)
  const fresh=()=>structuredClone(s)
  const negative=(id,q,ph=phase)=>{
    const p=probe(q,e,ph,refs)
    assert.ok(!p.engineEligible,e.id+' incorrectly triggered '+id)
    report.negativeProbes[id]=p
  }
  const wrongMap=openCampaign(s.map===1029?start('VIC',1096):start('VIC'),'other')
  // Hold the tested fields constant while changing the map and owner.
  wrongMap.civic.events.fields=structuredClone(s.civic.events.fields)
  if(t.historyOrDecision){
    const prev=t.historyOrDecision
    const from=s.civic.events,dst=wrongMap.civic.events
    // Preserve the exact prerequisite evidence on this isolated negative probe.
    if(from.history.includes(prev))dst.history.push(prev)
    if(from.decisions[prev])dst.decisions[prev]=structuredClone(from.decisions[prev])
  }
  negative('wrong_map',wrongMap)
  negative('wrong_phase',fresh(),phase==='afterOrders'?'beforeOrders':'afterOrders')
  if(Array.isArray(t.window)){
    const [lo,hi]=t.window
    if(lo>1)negative('before_window',{...fresh(),turn:lo-1})
    if(hi!=null)negative('after_window',{...fresh(),turn:hi+1})
  }
  if(t.years&&!Array.isArray(t.window)){
    const [lo,hi]=t.years
    negative('before_window',{...fresh(),epoch:[lo-1,12,1],turn:1})
    if(hi!=null)negative('after_window',{...fresh(),epoch:[hi+1,1,1],turn:1})
  }
  for(const q of [...t.all??[],...t.check?[t.check]:[]]){
    const v=fresh(),field=q.field
    const actualValue=q.value+(['lte','<='].includes(q.op)?1:-1)
    v.civic.events.fields[field]=actualValue
    const point=probe(v,e,phase,refs)
    assert.equal(point.engineEligible,false,field)
    report.constraintNegatives[field]={actualValue,...point}
    report.negativeProbes.one_constraint_false??=point
  }
  if(t.historyOrDecision){
    const v=fresh(),d=v.civic.events
    v.civic.era.mode='inherited';v.civic.era.background=[]
    d.history=d.history.filter(id=>id!==t.historyOrDecision)
    delete d.decisions[t.historyOrDecision]
    if(e.id==='D11')delete v.civic.crisis
    negative('missing_history',v)
  }
  const neg=fixture(e,e.choices[0],'rule_false').s
  negative('rule_false',neg)
  const view=w.economy(city,'events')
  const row=view.rows.find(x=>x.id===e.id)
  assert.ok(row?.places?.length&&row.actor,e.id+' missing event view')
  for(const x of row.choices)assert.ok(x.preview,x.id+' disabled '+x.reason)
  assert.equal(hash(w.snapshot()),report.checkpoint.stateHash,e.id+' preview mutation')
  return {e,city,refs,restore,report,negative}
}


function settleBranch(w,e,c,mark){
  const origin=w.view().turn,live=()=>w.snapshot()
  const pending=s=>s.civic.events.delayed.filter(j=>j.meta.choice===c.id&&!j.done&&!j.cancelled)
  const history=[]
  for(let i=0;i<=200;i++){
    const s=live(),jobs=pending(s)
    if(i>0&&(!jobs.length||jobs.some(j=>j.at&&Math.abs(j.at-s.turn)<=1))){
      history.push({turn:s.turn,hash:hash(s),settlements:s.civic.events.delayed.filter(t=>t.meta.choice===c.id).map(t=>({index:t.index,at:t.at,done:t.done,wait:t.wait}))})
    }
    if(!jobs.length){
      if(s.turn>origin&&mark)mark(w)
      return history
    }
    for(const job of jobs)if(job.at===null){
      for(const id of job.shipments){
        const m=s.freight.shipments.find(k=>k.shipmentId===id)
        if(m?.status==='arrived'){
          const res=w.submit(w.operation('Receive',{shipmentId:id}))
          assert.ok(res.accepted,c.id+' shipment '+res.reason)
        }
      }
    }
    if(!pending(live()).length)continue
    if(jobs.some(j=>j.at&&s.turn>j.at))throw Error(c.id+' overdue '+jobs.map(j=>j.wait??'pending'))
    w.advance(w.view().turn+1)
  }
  throw Error(c.id+' unresolved after 200 turns')
}
const summary=(s,e)=>[s.civic.events.decisions[e.id]?.applied.length??0,s.civic.events.delayed.filter(j=>j.meta.event===e.id).length]
function retry(w,e,req){
  const before=w.snapshot(),result=w.submit(req),after=w.snapshot()
  const [x,y]=summary(before,e),[i,j]=summary(after,e)
  assert.equal(hash(before),hash(after),e.id+' idempotence')
  return {accepted:result.accepted,reason:result.reason,before_hash:hash(before),after_hash:hash(after),
    replay_receipt_id:result.receipt?.id,additional_applied:i-x,additional_scheduled:j-y}
}
export function branch(ctx,c){
  const {e,city,refs,restore,report,negative}=ctx
  const w=restore()
  assert.equal(hash(w.snapshot()),report.checkpoint.stateHash,c.id+' precondition changed')
  const body={domain:'events',action:'decide',city,event:e.id,choice:c.id}
  const req=w.operation('National',body)
  const rejected=retry(w,e,{...req,expectedRevision:req.expectedRevision+1})
  assert.equal(rejected.accepted,false)
  assert.equal(retry(w,e,{...req,actor:'unauthorized'}).accepted,false)
  const effects=[]
  const watch=observation(e,c,refs,effects)
  const run=work=>auditEffects(watch,work)
  const result=run(()=>w.submit(req))
  assert.ok(result.accepted,c.id+' '+result.reason)
  const id=result.receipt.id,after=w.snapshot()
  const d=after.civic.events,selection=d.decisions[e.id]
  assert.equal(selection.choice,c.id)
  if(c===e.choices[0])negative('already_chosen',after)
  const again=retry(w,e,req)
  assert.equal(again.replay_receipt_id,id)
  const restored=restore(JSON.parse(w.checkpoint()))
  assert.equal(hash(restored.snapshot()),hash(after),c.id+' reload')
  const replayed=retry(restored,e,req)
  assert.equal(replayed.replay_receipt_id,id)
  const alternative=e.choices.find(x=>x!==c)
  assert.equal(retry(w,e,w.operation('National',{...body,choice:alternative.id})).accepted,false)
  const jobs=d.delayed.filter(j=>j.meta.choice===c.id)
  const describe=index=>({effect_index:index,...c.effects[index]})
  const immediate=selection.applied.map(describe),scheduled=jobs.map(j=>describe(j.index))
  const evidence={choiceId:c.id,samePreStateHash:hash(restore().snapshot()),seed:after.seed,selectionReceipt:id,
    effects,evidenceRefs:refs,retry:{selectionReceipt:again.replay_receipt_id,extraEffects:again.additional_applied,evidenceRefs:refs},
    failureProbe:{rejected:!rejected.accepted,mutationCount:rejected.before_hash===rejected.after_hash?0:1,beforeHash:rejected.before_hash,afterHash:rejected.after_hash,evidenceRefs:refs},
    notice:selection.evidence,watch:d.watch}
  const tick=game=>game.advance(game.view().turn+1)
  if(jobs.length){
    const log=run(()=>settleBranch(w,e,c,tick))
    const log2=settleBranch(restored,e,c,tick)
    assert.deepEqual(log2,log,c.id+' deferred replay diverged')
    assert.equal(hash(w.snapshot()),hash(restored.snapshot()))
    const end=restore(JSON.parse(restored.checkpoint()))
    assert.equal(hash(end.snapshot()),hash(w.snapshot()),c.id+' settlement reload')
    evidence.delayedReplay={evidenceRefs:refs,uninterruptedHash:hash(w.snapshot()),reloadedHash:hash(end.snapshot()),
      duplicateSettlementCount:effects.length-new Set(effects.map(x=>x.index)).size,checkpoints:log}
  }else if(e.id==='B09'&&c.id==='B09.B'){
    const clock=game=>{
      const steps=[]
      for(let i=0;i<6;i++){
        if(i===3){
          const mid=JSON.parse(game.checkpoint())
          const reload=restore(mid)
          assert.deepEqual(reload.timer(),game.timer())
          assert.equal(hash(reload.snapshot()),hash(game.snapshot()))
          if(game===restored)game=reload
        }
        const prior=game.timer().parent
        const cmd=game.operation('National',{domain:'crisis',city,action:'step'})
        assert.ok(game.submit(cmd).accepted)
        const parent=game.timer().parent
        steps.push({step:parent.steps,duration:parent.elapsedHours-prior.elapsedHours,hash:hash(game.snapshot())})
      }
      const end=game.timer().parent
      assert.ok(end.closed&&steps.every(x=>x.duration===6))
      return {steps,end,stateHash:hash(game.snapshot())}
    }
    const path=clock(w)
    assert.deepEqual(clock(restored),path)
    evidence.crisis=path
  }else if(!w.view().crisis){
    tick(w);tick(restored)
    assert.equal(hash(w.snapshot()),hash(restored.snapshot()))
  }
  evidence.actualEndStateHash=hash(w.snapshot())
  assert.equal(effects.length,c.effects.length,c.id+' missing effect')
  report.branches.push(evidence)
  const delayed=effects.filter(x=>c.effects[x.index].after!==0)
  const due=x=>x.arrivalTurn??after.turn+c.effects[x.index].after
  const exact=delayed.filter(x=>x.appliedTurn===due(x)).length
  assert.equal(exact,jobs.length,c.id+' deferred timing')
  const decide={accepted:result.accepted,receipt_id:id,flag:selection.flag,immediate,scheduled,observe:d.watch}
  return {choice:decide,reject:rejected,retry:{receipt_id:id,...again},reload:{receipt_id:id,...replayed},delay:{scheduled,
    applied_before_due:delayed.filter(x=>x.appliedTurn<due(x)).length,applied_on_due:exact,applied_again:delayed.length-exact}}
}
import {priorityProbe} from './country-fixtures.mjs'
export function legacy(ctx,cases,outputs){
  const {report:r}=ctx
  const index={independent_baseline:r.checkpoint,history_missing:r.negativeProbes.missing_history,inside:r.checkpoint,before:r.negativeProbes.before_window,after:r.negativeProbes.after_window,...r.negativeProbes}
  return cases.map(({case_id,kind,setup})=>{
    let obs=kind==='eligibility'?index[setup.probe]:outputs[setup.choice_id]?.[kind]
    if(kind==='priority')obs=priorityProbe(ctx.e,setup.condition_present,hash)
    if(kind==='crisis'){
      const {steps,end}=r.branches.find(b=>b.crisis).crisis
      obs={crisis_hours:end.elapsedHours,ticks:steps.length,tick_hours:steps[0].duration,month_end_count:end.monthBoundaries.length}
    }
    assert.ok(obs,case_id+' missing '+JSON.stringify(setup))
    const seen=kind==='eligibility'?{eligible:obs.engineEligible,before_hash:obs.stateHash,after_hash:obs.afterProbeHash}:obs
    return {case_id,status:'observed',evidence:r.eventId+'.json#'+case_id,...seen}
  })
}

export function historyCheck(e,engineBuild){
  const w=ordersFrom(openCampaign,true)(start(e.nation,e.map),'at-1096-'+e.id)
  const s=w.snapshot(),city=s.blocked.includes(s.civic.finance.seat)?Object.keys(s.civic.cities).find(id=>!s.blocked.includes(id)):s.civic.finance.seat
  const row=w.economy(city,'historic').archive.find(item=>item.id===e.id)
  assert.deepEqual(row?.alternatives,e.choices.map(c=>c.text))
  assert.deepEqual(row.places.map(t=>t.id),e.places)
  assert.ok(!w.economy(city,'events').rows.some(t=>t.id===e.id))
  const active=eligible(s,e,e.trigger.phase)
  assert.ok(!active)
  const rejected=e.choices.map(c=>retry(w,e,w.operation('National',{domain:'events',city,action:'decide',event:e.id,choice:c.id})))
  assert.ok(rejected.every(r=>!r.accepted))
  const same=hash(s)===hash(w.snapshot())
  assert.ok(same)
  w.advance(2)
  const journal=JSON.parse(w.checkpoint())
  const loaded=ordersFrom(openCampaign,true)(start(e.nation,e.map),journal.gameId,journal)
  assert.deepEqual(loaded.snapshot(),w.snapshot())
  assert.ok(!loaded.snapshot().civic.events.decisions[e.id])
  return {eventId:e.id,mode:'historical',historyReadOnly:same,engineEligibleAtNormal1096Start:active,
    engineBuild,archive:row,rejected,replayedHash:hash(loaded.snapshot()),evidenceRefs:['v8-evidence.mjs#historyCheck','history.mjs#view']}
}
