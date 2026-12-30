// Run original country acceptance cases on the same command path as player saves.
// Only the probe instructions are inputs. Outcomes are read from actual game state.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {openCampaign,ordersFrom} from './warehouse.mjs'
import {start} from './story-fixtures.mjs'
import {countryGoal} from './country-stories.mjs'
import {types} from './forces.mjs'
import {ability} from './towers.mjs'
import {room} from './production.mjs'
import {focus} from './focus.mjs'
import {researchView,researchOrder} from './research.mjs'
import {execute} from './vendor/dot/commands.mjs'
import {domainOrder} from './domains.mjs'

const hash=s=>createHash('sha256').update(JSON.stringify(s)).digest('hex')
const play=(actor,map,id,open=openCampaign)=>ordersFrom(open,true)(start(actor,map),id)
const run=(w,n)=>{for(let i=0;i<n;i++)w.advance(w.view().turn+1)}
function issue(w,kind,body){
  const req=w.operation(kind,body),r=w.submit(req)
  assert.ok(r.accepted,JSON.stringify(body)+' '+r.reason)
  assert.ok(w.submit(req).replayed)
  return r.receipt.id
}
export function openingRecord(actor,map){
  const w=play(actor,map,'start-'+actor+'-'+map),s=w.snapshot(),city=w.view().account
  const team=s.civic.forces.groups.find(g=>g.units.some(u=>u.type==='SPEC_'+actor))
  const unit=team?.units.find(u=>u.type==='SPEC_'+actor)
  assert.ok(unit?.hp,actor+' lacks starting specialty')
  const roster=w.economy(city,'officers').rows
  const goal=countryGoal(map,actor)
  const overview=w.economy(city,'review')
  return {seat:s.civic.finance.seat,station:team.at,starting_unit:unit.type,focus:w.economy(city,'focus').rows.find(x=>!x.reason)?.id,
    objective_visible:!!(goal&&(overview.modern?overview.goal:overview.activeAny?.length)),goal,
    roster_ids:roster.map(o=>o.id),roles:roster.map(({id,period,role,unlock,available})=>({id,period,role,unlock,available})),stateHash:hash(s)}
}

const activeContexts={snow:{terrain:'i'},open_charge:{steps:2,terrain:'.'},adjacent_factory:{runningFactory:true},powered_tower:{network:true},
  own_territory:{legal:true,admin:true},forest:{terrain:'f'},escorting_refugees:{escort:'refugees',together:true},urban:{city:true},
  escorting_envoy:{escort:'envoy',together:true},coast:{sea:true,light:true},repair_rail:{repairing:true,railDamage:true},
  desert:{terrain:'d',water:1},adjacent_ally:{ally:true},disaster:{disaster:true},cut_supply:{hungry:1},
  new_town:{age:0},mountain:{terrain:'m'},stale_intel:{stale:6},after_capture:{participated:true,sinceCapture:1}}
export function specialty(type,present){
  const a=types.get(type).ability
  const context=present?activeContexts[a.condition]:{terrain:'.'}
  assert.ok(context,'No specialty scene '+a.condition)
  const n=ability(type,context)
  return {active:n!==0,stat:a.stat,observed_bonus:n,context,condition:a.condition}
}

export function paths(actor,map){
  const out={},receipts=[]
  for(const n of [2,3]){
    const w=play(actor,map,'path-'+actor+'-'+n)
    const city=w.view().account,v=()=>w.economy(city,'focus')
    for(const num of [1,n,n+2,6]){
      const id=actor+'_F'+num
      const row=v().rows.find(f=>f.id===id)
      for(let i=0;i<30&&v().pp<row.pp;i++)run(w,6)
      const turn=w.view().turn,pp=v().pp
      const receipt=issue(w,'National',{city,action:'start',domain:'focus',id})
      const cost=pp-v().pp
      assert.ok(v().current.id===id&&cost===row.pp)
      run(w,row.turns-1)
      assert.ok(!v().reports.some(r=>r.id===id))
      run(w,1)
      const g=w.snapshot().civic.gov,r=g.reports.at(-1)
      assert.equal(r.id,id)
      assert.ok(r.deliveries.every(d=>!d.status.startsWith('待')||d.key==='water'&&d.status==='待接水源'),id+' delivery '+JSON.stringify(r.deliveries))
      const observed={completed:g.completed.includes(id),focus_id:r.id,turns:r.turn-turn,pp_cost:cost,
        flag:g.flags.find(f=>f===row.setsFlag),effects:r.applied,on_complete:Object.fromEntries(r.deliveries.map(d=>[d.key,d.n])),
        charge_count:g.reports.filter(r=>r.id===id).length,receipt,deliveries:r.deliveries}
      out[id+'/complete']=observed
      receipts.push({branch:n,turn,id,receipt,received:r})
      if(num===n){
        const other=actor+'_F'+(5-n)
        const before_hash=hash(w.snapshot())
        const attempt=w.submit(w.operation('National',{city,action:'start',domain:'focus',id:other}))
        assert.match(attempt.reason,/互斥/)
        out[id+'/exclusive/'+other]={eligible:attempt.accepted,reason:attempt.reason,before_hash,after_hash:hash(w.snapshot())}
      }
    }
    const j=JSON.parse(w.checkpoint())
    const r=ordersFrom(openCampaign,true)(j.scenario,j.gameId,j)
    assert.equal(hash(r.snapshot()),hash(w.snapshot()))
  }
  return {out,receipts}
}
export function techs(actor,map){
  const w=play(actor,map,'tech-'+actor),city=w.view().account
  const view=()=>w.economy(city,'research'),out={}
  function complete(id){
    const r=view()
    if(r.completed.includes(id))return
    const t=[...r.rows,...r.national].find(t=>t.id===id)
    for(const k of t.requires)complete(k)
    const from=w.view().turn
    const receipt=issue(w,'StartResearch',{id,slot:0})
    for(let i=0;i<t.turns&& !view().completed.includes(id);i++)run(w,1)
    const end=view()
    const awards=end.awards.filter(a=>a.id===id)
    assert.ok(awards.length,id+' not finished')
    if(t.nation===actor){
      out[id+'/complete']={completed:end.completed.includes(id),tech_id:awards[0].id,turns:w.view().turn-from,
        applied_effect:Object.fromEntries(Object.keys(awards[0].effect).map(k=>[k,end.special[k]])),
        completion_count:awards.length,receipt}
    }
  }
  for(const t of view().national)complete(t.id)
  return out
}
function absent(actor,map,id,isFocus){
  const s=openCampaign(start(actor,map),'missing-'+id)
  if(!isFocus){
    const r=s.civic.research,t=researchView(s).national.find(t=>t.id===id)
    r.completed=r.completed.filter(k=>!t.requires.includes(k))
  }
  const before_hash=hash(s)
  const body=isFocus?{domain:'focus',city:Object.keys(s.civic.cities).find(k=>!s.blocked.includes(k)),action:'start',id}:{slot:0,id}
  const r=execute(s,{schema:6,gameId:s.gameId,map:s.map,actor,kind:isFocus?'National':'StartResearch',turn:s.turn,phase:s.phase,
    expectedRevision:s.revision,idempotencyKey:'missing',body},isFocus?domainOrder:researchOrder)
  const q=isFocus?focus.view(s).rows:researchView(s).national
  assert.match(r.reason,/前置|需完成|缺少/)
  return {eligible:!q.find(t=>t.id===id).reason||r.accepted,reason:r.reason,before_hash,after_hash:hash(s)}
}

export function logisticsProbe(actor,map){
  const out=[]
  let route
  for(const blocked of [false,true]){
    const opening=(...args)=>{
      const s=openCampaign(...args)
      if(blocked)(s.civic.network.gateRules??=[]).push({from:2,until:80,roads:route.roads,closed:true})
      return s
    }
    const w=play(actor,map,'logistics-'+actor+'-'+Number(blocked),opening),s=w.snapshot()
    if(!route){
      const towns=Object.keys(s.civic.cities).filter(k=>!s.blocked.includes(k)&&!k.startsWith('D'))
      if(towns.length<2)towns.push(...Object.keys(s.civic.cities).filter(k=>!s.blocked.includes(k)&&!towns.includes(k)))
      const options=[]
      const destinations=Object.values(s.civic.cities).filter(c=>!s.blocked.includes(c.id)&&room(s,c)>3)
        .sort((a,b)=>room(s,b)-room(s,a)).map(c=>c.id)
      outer:for(const city of towns)for(const target of destinations){
        if(city===target)continue
        const req=w.operation('National',{domain:'logistics',city,target,cargo:'supply',quantity:1,action:'send'})
        const r=execute(s,req,domainOrder)
        if(r.accepted){
          const m=r.state.freight.shipments[0]
          if(m.distance>=12&&m.distance<=140){
            options.push({city,target,roads:m.segments.map(k=>k.roadId),distance:m.distance})
            if(options.length>=3)break outer
          }
        }
      }
      assert.ok(options.length,actor+' no local supply route')
      route=options.sort((a,b)=>a.distance-b.distance)[0]
    }
    const {city,target}=route,stock=s.ledger.balances[city].supply
    const receipt=issue(w,'National',{domain:'logistics',city,target,cargo:'supply',quantity:1,action:'send'})
    const sent=w.snapshot()
    const item=sent.civic.logistics.orders.at(-1),shipmentId=item.ids[0]
    const debits=stock-sent.ledger.balances[city].supply
    assert.equal(debits,item.quantity)
    const shipment=()=>w.snapshot().freight.shipments.find(m=>m.shipmentId===shipmentId)
    for(let i=0;i<(blocked?3:60)&&shipment().status==='moving';i++)run(w,1)
    const req=w.operation('National',{domain:'logistics',city:target,shipmentId,action:'receive'})
    const before=hash(w.snapshot()),received=w.submit(req)
    if(blocked){
      assert.ok(shipment().wait&& !received.accepted,actor+' '+shipment().status)
      assert.equal(hash(w.snapshot()),before)
    }else{
      assert.ok(received.accepted,actor+' '+received.reason+' '+shipment().wait)
      const h=hash(w.snapshot())
      assert.ok(w.submit(req).replayed)
      assert.equal(hash(w.snapshot()),h)
    }
    const end=w.snapshot(),m=shipment()
    const count=end.freight.shipments.filter(r=>item.ids.includes(r.shipmentId)&&r.status==='received'&&r.receipt?.id).length
    out.push({fulfilled:!!(m.receipt?.id&&received.accepted),delivery_count:count,duplicate_debit_count:debits-item.quantity,
      receipt,route,blocked,shipmentId,debits,signed:m.receipt??null,wait:m.wait,transportStatus:m.status,hash:hash(end)})
  }
  return out
}
export function auditCountry(actor,cases){
  const starts=cases.filter(x=>x.setup.probe==='country_start')
  const map=starts.some(x=>x.setup.map===1096)?1096:1029
  const {out,receipts}=paths(actor,map)
  Object.assign(out,techs(actor,map))
  const transport=logisticsProbe(actor,map)
  const results=cases.map(({case_id,setup:q})=>{
    const key=case_id.split('/').slice(1).join('/')
    let actual=out[key]
    switch(q.probe){
      case 'country_start':actual=openingRecord(actor,q.map);break
      case 'conditioned_specialty':actual=specialty(q.unit_id,q.condition_present);break
      case 'real_contract_fulfillment':actual=transport[Number(q.blocked)];break
      case 'focus_missing_prereq':actual=absent(actor,map,q.focus_id,true);break
      case 'tech_missing_prereq':actual=absent(actor,map,q.tech.id,false);break
    }
    assert.ok(actual,case_id)
    return {case_id,status:'observed',evidence:case_id.split('/')[0]+'-national.json#'+key,...actual}
  })
  return {actor,map,receipts,results}
}
