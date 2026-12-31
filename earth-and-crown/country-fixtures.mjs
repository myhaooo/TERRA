// Controlled date and operating conditions for the original national cases.
// Only loaded from Node acceptance tools. Neither choices nor receipts are injected.
import {forecast} from './weather.mjs'
import {scheduleProduction,manufacture} from './production.mjs'
import {table,eligible,scan,priority,events} from './events.mjs'
import {execute} from './vendor/dot/commands.mjs'
import {domainOrder} from './domains.mjs'
import {openCampaign} from './warehouse.mjs'
import {traffic} from './traffic.mjs'
import {otherCountries,update} from './relations.mjs'

function operateIndustry(s){
  let made=0
  for(const c of Object.values(s.civic.cities)){
    if(s.blocked.includes(c.id)||!c.buildings.CIV||c.factory?.turn===s.turn)continue
    scheduleProduction(s,{body:{city:c.id,lines:['REC01']}})
    manufacture(s,c)
    made+=c.factory.civil
    if(made>=8e6)return
  }
}
export function nationScene(s,e,probe='inside'){
  const a=s.civic,t=e.trigger
  s.turn=Math.max(1,t.window[0])
  s.sky=forecast(s)
  const on=probe!=='rule_false'
  const city=([a.finance.seat,...e.places,...Object.keys(a.cities)]).find(k=>a.cities[k]&&!s.blocked.includes(k))
  if(!on){
    if(t.rule==='work')for(const c of Object.values(a.cities))c.factoryUntil=s.turn+1
    if(t.rule==='service')for(const g of a.forces.groups)for(const u of g.units)u.hp=0
    if(t.rule==='local')s.blocked.push(...e.places.filter(k=>!s.blocked.includes(k)))
    if(t.rule==='merchant'){
      const anchor=a.cities[a.finance.seat]&&!s.blocked.includes(a.finance.seat)?a.finance.seat:
        Object.keys(a.cities).find(id=>!s.blocked.includes(id)&&a.cities[id].buildings?.DEPOT>0)
      const roads=[...traffic(s.map,s.turn,s.sky,a.network).roads.values()].filter(r=>r.ends.includes(anchor)).map(r=>r.id)
      ;(a.network.gateRules??=[]).push({from:s.turn,until:s.turn+1,roads,closed:true})
    }
    if(t.rule==='border')for(const o of otherCountries(s))update(s,o.id,{war:true,embargo:true})
    if(t.rule==='government')a.gov.pp=0
  }
  if(on&&e.choices.some(c=>c.effects.some(x=>x.key==='ip'&&x.value<0)))operateIndustry(s)
  scan(s,t.phase)
  if(!on)return {s,city}
  for(const id of new Set([city,...e.places,...Object.keys(a.cities)])){
    if(!a.cities[id]||s.blocked.includes(id))continue
    const row=events.view(s,id).rows.find(x=>x.id===e.id)
    if(!row)break
    if(row.choices.every(c=>c.preview))return {s,city:id}
  }
  return {s,city}
}

export function priorityProbe(e,present,hash){
  const t=e.trigger,b=t.boostIf
  const s=openCampaign({map:e.map,actor:e.nation,seed:1,epoch:[e.map,e.map===1096?11:8,1]},'priority-'+e.id)
  let state=s,receipt
  if(present){
    const prev=table.get(b.flag.slice(7))
    if(prev.map!==e.map)throw Error('需跨图继承 '+b.flag)
    const {city}=nationScene(s,prev)
    const choice=prev.id+'.'+b.is
    const result=execute(s,{schema:6,gameId:s.gameId,map:s.map,actor:e.nation,kind:'National',turn:s.turn,phase:s.phase,
      expectedRevision:s.revision,idempotencyKey:choice,body:{domain:'events',action:'decide',city,event:prev.id,choice}},domainOrder)
    if(!result.accepted)throw Error('优先级前件 '+choice+' '+result.reason)
    state=result.state
    receipt=state.civic.events.decisions[prev.id].receiptId
  }
  nationScene(state,e)
  const before_hash=hash(state)
  return {before_hash,eligible:eligible(state,e,t.phase),priority:priority(state.civic.events,e),
    priorReceipt:receipt,after_hash:hash(state)}
}
