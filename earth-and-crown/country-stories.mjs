import release from './content/v7/campaign.json' with {type:'json'}
import objectives from './content/v7/objectives.json' with {type:'json'}
import {controller} from './foreign.mjs'
import {otherCountries,relation} from './relations.mjs'
import {reach} from './finance.mjs'
import {condition} from './production.mjs'
import {compare} from './vendor/dot/event-window.mjs'

export function countryGoal(map,actor){
  const rules=objectives[map]
  if(map===1096)return rules.active[actor]?.label??''
  const row=rules.rules[actor]
  return row?.metrics.filter(m=>row.activeAny.includes(m.index)).map(m=>m.label).join(' 或 ')??''
}
const live=(s,c)=>!!c&&!s.blocked?.includes(c.id)&&controller(s,c.id)===s.actors[0]
function factories(s){
  return Object.values(s.civic.cities).reduce((n,c)=>n+(live(s,c)&&condition(s,c)>0&&
    !(c.factoryUntil>s.turn)&&(!s.freight?.moves?.[c.id]||s.freight.moves[c.id].phase==='docked')&&c.workforce?.factory>0?c.buildings?.CIV??0:0),0)
}
function local(s,e){
  const a=s.civic
  return e.places.some(k=>!s.blocked?.includes(k)&&controller(s,k)===s.actors[0]||
    a.logistics?.district?.sites.includes(k)&&a.logistics.district.slots>0||
    a.logistics?.priority?.sites.includes(k)&&a.logistics.priority.slots>0)
}
function merchant(s){
  const a=s.civic,seat=a?.finance?.seat
  if(!seat||!a.cities||!a.foreign||!a.network||!s.blocked)return false
  const anchor=live(s,a.cities[seat])?seat:Object.keys(a.cities).find(id=>live(s,a.cities[id])&&a.cities[id].buildings?.DEPOT>0)
  if(!anchor)return false
  const seen=reach(s,anchor)
  return [...seen].some(id=>id!==anchor&&live(s,a.cities[id])&&a.cities[id].buildings?.DEPOT>0)
}
function contacts(s){
  if(!s.civic?.foreign)return 0
  return otherCountries(s).filter(o=>{
    const r=relation(s,o.id)
    return !r.war&&!r.embargo
  }).length
}
export function countrySignals(s,table){
  const ids=release.national[s.actors[0]]
  if(!ids)return
  const a=s.civic,f=a.events.fields
  const current=ids.map(k=>table.get(k)).filter(e=>e?.map===s.map&&!a.events.decisions[e.id])
  if(current.some(e=>e.trigger.rule==='work'))f.totalCIV=factories(s)
  if(current.some(e=>e.trigger.rule==='local'))f.localOpen=Number(current.some(e=>e.trigger.rule==='local'&&local(s,e)))
  if(current.some(e=>e.trigger.rule==='merchant'))f.reachable=Number(merchant(s))
  if(current.some(e=>e.trigger.rule==='border'))f.foreignContact=contacts(s)
  if(current.some(e=>e.trigger.rule==='government'))f.pp=a.gov.pp
}
export function countryRule(s,e){
  const t=e.trigger,f=s.civic.events.fields
  if(t.check&&!compare(f[t.check.field],t.check))return false
  switch(t.rule){
    case 'work':return factories(s)>0
    case 'local':return local(s,e)
    case 'service':return s.civic.forces.groups.some(g=>g.units.some(u=>u.hp))
    case 'merchant':return merchant(s)
    case 'border':return contacts(s)>=1
    case 'government':return s.civic.gov.pp>=12
    default:return false
  }
}
export function countryGuide(s){
  const actor=s.actors[0]
  if(!release.national[actor])return []
  const a=s.civic,g=a.gov.grants??{}
  const balance=[['heat','供暖'],['repair','维修储备'],['reserve','预备'],['study','科研'],['rescue','救助'],['archive','档案']]
    .filter(([k])=>g[k]!=null).map(([k,n])=>n+' '+g[k]).join(' · ')
  return ['国家目标 · '+countryGoal(s.map,actor),...(balance?[balance]:[])]
}
export function countryEffect(s,e,meta,key,value){
  const a=s.civic,c=a.cities[meta.city]
  if(key==='infectionStress'){
    if(!live(s,c)||c.infectionStress+value<0)throw Error('请选择感染压力不低于 '+(-value)+' 的在控城市')
    c.infectionStress+=value
    return {evidence:{text:meta.city+' 感染压力 '+value+' → '+c.infectionStress}}
  }
  if(key==='unrest')c.unrest=Math.max(0,(c.unrest??0)+value)
  if(key==='loyalty'||key==='justice'||key==='autonomy')c.trust=Math.max(0,Math.min(100,c.trust+value))
  if(key==='shelter'){
    const r=a.logistics.district??={sites:[],slots:0,families:[],turn:s.turn}
    r.sites=[...new Set([...r.sites,...e.places,meta.city])]
    r.slots+=value
  }
  if(key==='rescue'){
    const r=a.logistics.priority??={sites:[],slots:0,batches:[]}
    r.sites=[...new Set([...r.sites,...e.places,meta.city])]
    r.slots+=value
  }
  if(key==='risk'&&e.id==='NURS09')c.inspectionDue=(c.inspectionDue??0)+value
}
