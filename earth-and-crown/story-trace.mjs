// Dot V5 event adapter. Only the case IDs, probe labels and manifest fingerprint
// are inputs. Commands, state transitions and receipts come from the running game.
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {openCampaign,ordersFrom} from './warehouse.mjs'
import {table,eligible,scan} from './events.mjs'
import {start,fixture} from './story-fixtures.mjs'
import {execute} from './vendor/dot/commands.mjs'
import {domainOrder} from './domains.mjs'
import {forecast} from './weather.mjs'

const [input,output,version]=process.argv.slice(2)
const {manifest_sha256,cases}=JSON.parse(readFileSync(input,'utf8'))
const normalize=(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v
const hash=v=>createHash('sha256').update(JSON.stringify(v,normalize)).digest('hex')
const runs=new Map(),results=[]
const body=(e,c,city)=>({domain:'events',city,action:'decide',event:e.id,choice:c.id})
function probeRule(e,c,probe){
  let {s,city}=fixture(e,c,probe)
  let phase=e.trigger.phase
  const [lo,hi]=e.trigger.window
  if(probe==='before')s.turn=lo-1
  if(probe==='after')s.turn=hi+1
  if(probe==='wrong_phase')phase=phase==='beforeOrders'?'afterOrders':'beforeOrders'
  if(probe==='wrong_map')s=openCampaign(start(e.nation==='GAU'?'VIC':e.nation,1096),'other')
  if(probe==='wrong_map'||probe==='before'||probe==='after')s.sky=forecast(s)
  if(probe==='already_chosen'){
    scan(s,phase)
    const r={schema:6,gameId:s.gameId,map:s.map,actor:s.actors[0],phase:s.phase,turn:s.turn,expectedRevision:s.revision,
      kind:'National',idempotencyKey:c.id,body:body(e,c,city)}
    const result=execute(s,r,domainOrder)
    if(!result.accepted)throw Error(c.id+' initial choice failed '+result.reason)
    s=result.state
  }
  const before_hash=hash(s)
  const value=eligible(s,e,phase)
  return {eligible:value,before_hash,after_hash:hash(s),turn:s.turn,actor:s.actors[0],phase}
}
function play(e,c,full){
  if(runs.has(c.id))return runs.get(c.id)
  const scenario=start(e.nation)
  const id='V7-case-'+c.id
  let city
  const session=ordersFrom((...a)=>{
    const item=fixture(e,c,'inside',openCampaign(...a))
    city=item.city
    scan(item.s,e.trigger.phase)
    return item.s
  })
  const w=session(scenario,id)
  const view=v=>v.economy(city,'events')
  const restore=v=>session(scenario,id,JSON.parse(v.checkpoint()))
  const snap=v=>{
    const {decisions,pending,watch,expired,values}=view(v)
    const item=decisions.find(t=>t.choice===c.id)
    const jobs=pending.filter(t=>t.meta.choice===c.id)
    const raw=JSON.parse(v.checkpoint())
    return {hash:hash({raw,decisions,pending,watch,expired,values,accounts:v.accounts()}),item,jobs,watch,
      current:raw.turn,applied:(item?.applied.length??0)+jobs.filter(j=>j.done).length}
  }
  const req=w.operation('National',body(e,c,city))
  const verify=(a,b)=>({before_hash:a.hash,after_hash:b.hash,additional_applied:b.applied-a.applied,
    additional_scheduled:b.jobs.length-a.jobs.length})
  const out={}
  if(full){
    const a=snap(w)
    const failed=w.submit({...req,expectedRevision:req.expectedRevision+1})
    out.reject={accepted:failed.accepted,reason:failed.reason,...verify(a,snap(w))}
  }
  const result=w.submit(req)
  if(!result.accepted)throw Error(c.id+' rejected '+result.reason)
  const {id:receipt_id}=result.receipt,after=snap(w)
  const effect=index=>({effect_index:index,...c.effects[index]})
  const scheduled=after.jobs.map(job=>effect(job.index))
  out.choice={accepted:result.accepted,receipt_id,flag:after.item.flag,immediate:after.item.applied.map(effect),
    scheduled,observe:after.watch,observations:after.item.evidence,turn:after.current}
  if(full){
    const again=w.submit(req)
    out.retry={receipt_id,replay_receipt_id:again.receipt?.id,...verify(after,snap(w))}
    const back=restore(w)
    const reused=back.submit(req)
    out.reload={receipt_id,replay_receipt_id:reused.receipt?.id,...verify(after,snap(back))}
    if(scheduled.length){
      let live=back,early=0,ontime=0,extra=0
      const checks=[]
      const last=Math.max(...after.jobs.map(j=>j.at))
      if(after.jobs.some(j=>j.at==null))throw Error('Use a receipt-driven delay probe for '+c.id)
      for(let turn=after.current+1;turn<=last+1;turn++){
        if(after.jobs.some(j=>j.at===turn))live=restore(live)
        const before=snap(live)
        live.advance(turn)
        const next=snap(live)
        if(after.jobs.some(j=>j.at===turn))live=restore(live)
        const post=snap(live)
        const applied=next.jobs.filter(j=>j.done&&!before.jobs.some(b=>b.index===j.index&&b.done))
        early+=applied.filter(j=>j.done<j.at).length
        ontime+=applied.filter(j=>j.done===j.at).length
        extra+=applied.filter(j=>j.done>j.at).length+Math.abs(post.applied-next.applied)
        if(after.jobs.some(j=>Math.abs(turn-j.at)<=1))
          checks.push({turn,hash:post.hash,jobs:post.jobs.map(j=>({index:j.index,due:j.at,done:j.done,wait:j.wait,text:j.evidence?.text}))})
      }
      out.delay={scheduled,applied_before_due:early,applied_on_due:ontime,applied_again:extra,checks}
    }
  }
  runs.set(c.id,out)
  return out
}
for(const {case_id,event_id,kind,setup} of cases){
  try{
    const e=table.get(event_id)
    const c=e.choices.find(t=>t.id===setup.choice_id)??e.choices[0]
    const observed=kind==='eligibility'?probeRule(e,c,setup.probe):play(e,c,cases.some(t=>t.tier==='full'))[kind]
    if(!observed)throw Error('missing probe '+kind)
    results.push({case_id,status:'observed',...observed,evidence:'node story-trace.mjs · '+case_id+' · '+(observed.receipt_id??observed.after_hash??observed.checks?.at(-1)?.hash)})
  }catch(error){results.push({case_id,status:'not_run',reason:error.message})}
}
writeFileSync(output,JSON.stringify({trace_kind:'game_runtime',manifest_sha256,game_version:version,adapter_version:'V7.1',results},null,2))
console.log('Recorded',results.length,'rows;',results.filter(t=>t.status==='not_run').length,'not run')
