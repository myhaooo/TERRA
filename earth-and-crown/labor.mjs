import {detach} from './forces.mjs'
import {checkWorkforce,registerActive,reassign} from './vendor/dot/economy.mjs'
import atlas from './atlas.json' with {type:'json'}
import forces from './content/v7/mobilization.json' with {type:'json'}

export function validateLabor(c){
  checkWorkforce(c.workforce,c.available)
  if(![c.fromMilitary,c.fromFree,c.active,c.wounded].every(n=>Number.isSafeInteger(n)&&n>=0)
    ||c.active!==c.fromMilitary+c.fromFree||c.fromMilitary>c.workforce.military||c.fromFree>c.workforce.free
    ||c.active+c.wounded>c.population)throw Error('岗位重复登记')
}
export function trainingSlots(adjustable,trust=50,rateBP=10000){
  return Math.floor(adjustable*(150+trust)*rateBP/80000000)
}
function resetMonth(c){
  c.trained=0
  c.quota=trainingSlots(c.workforce.military+c.workforce.free-c.active,c.trust)
}
export function resetLabor(c,monthEnd){
  c.used=0
  c.emergency=false
  if(monthEnd)resetMonth(c)
}
export function openLabor(state){
  const {cities}=state.civic, list=Object.values(cities)
  const data=forces[state.map][state.actors[0]]
  // A unit's station is not necessarily its recruiting city. Respect the national split.
  const demand=new Map(list.map(c=>[c.id,0]))
  for(const g of data.groups){
    if(!demand.has(g.at)){
      if(!atlas[state.map].cities.some(t=>t.id===g.at&&t.region===state.actors[0]&&!t.isCity))throw Error('未知驻地 '+g.at)
      continue
    }
    demand.set(g.at,demand.get(g.at)+g.labor)
  }
  let left=data.active,military=0
  for(const c of list){
    c.active=Math.min(c.workforce.military,demand.get(c.id))
    left-=c.active
  }
  for(const k of ['military','free'])for(const c of list){
    const n=Math.min(left,c.workforce[k]-(k==='military'?c.active:0))
    c.active+=n
    left-=n
  }
  for(const c of list){
    const {active,fromMilitary,fromFree}=registerActive(c.workforce,c.available,c.active)
    Object.assign(c,{active,fromMilitary,fromFree,wounded:0,trust:50,unrest:0})
    military+=fromMilitary
    resetLabor(c,true)
    validateLabor(c)
  }
  if(left||military!==data.fromMilitary||data.active-military!==data.fromFree)throw Error('现役名册不符')
}
export function laborChange(state,{kind,body}){
  const {city,count,from,to,emergency}=body
  if(!Object.hasOwn(state.civic.cities,city)||typeof city!=='string'||state.blocked.includes(city))throw Error('NO_RIGHT')
  const c=structuredClone(state.civic.cities[city]),w=c.workforce
  if(!Number.isSafeInteger(count)||count<1)throw Error('CORRUPT')
  let status
  if(kind==='Reassign'){
    if(typeof emergency!=='boolean')throw Error('CORRUPT')
    const move=reassign(w,c.available,{from,to,count,emergency,perTurnUsed:c.used,locked:{military:c.fromMilitary,free:c.fromFree+(c.lockedLabor??0),build:c.construction??0}})
    c.workforce=move.workforce
    c.used=move.perTurnUsed
    if(emergency&&!c.emergency){c.unrest+=2;c.emergency=true}
    status=emergency?'紧急改派':'改派'
  }else if(kind==='Recruit'){
    if(state.civic.network?.trainingUntil>state.turn)throw Error('补员暂停')
    if(count>c.quota-c.trained)throw Error('TRAINING_LIMIT')
    const m=Math.min(count,w.military-c.fromMilitary)
    if(count-m>w.free-c.fromFree-(c.lockedLabor??0))throw Error('NO_LABOR')
    c.fromMilitary+=m;c.fromFree+=count-m;c.active+=count;c.trained+=count
    status='征募登记'
  }else if(kind==='Demobilize'){
    if(count>c.active)throw Error('NO_ACTIVE')
    const f=Math.min(count,c.fromFree)
    c.active-=count;c.fromFree-=f;c.fromMilitary-=count-f
    w.military-=count-f;w.free+=count-f
    status='复员'
  }else throw Error('UNSUPPORTED')
  validateLabor(c)
  return {c,receipt:{status:status+' '+count+' 人',city,count,active:c.active,unrest:c.unrest,used:c.used}}
}
export function laborOrder(state,r){
  const {c,receipt}=laborChange(state,r)
  if(r.kind==='Demobilize')detach(state,r.body.city,r.body.count)
  state.civic.cities[c.id]=c
  return receipt
}
