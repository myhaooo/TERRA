import {initialLabor,populationGrowth,foodRequirement} from './vendor/dot/economy.mjs'
import {validateLabor} from './labor.mjs'
import {traffic,waitAt,onLane} from './traffic.mjs'
import {networkFor} from './roads.mjs'

export function local(state,id){
  if(typeof id!=='string'||!Object.hasOwn(state.civic.cities,id)||state.blocked.includes(id))throw Error('NO_RIGHT')
  return state.civic.cities[id]
}
export function residents(state){
  return Object.values(state.civic.cities).filter(c=>!state.blocked.includes(c.id))
}
export function initPeople(s){
  const a=s.civic
  a.migrations=[]
  a.losses={}
  for(const c of Object.values(a.cities)){
    c.housing=Math.floor(c.population*110/100)
    c.wage=100+3*c.market+2*c.infrastructure
    c.shortage=0
    c.hungry=0
    c.departed=0
    c.monthPopulation=c.population
  }
}
export function resize(c,change){
  const next=c.population+change
  if(!Number.isSafeInteger(next)||next<c.active+c.wounded)throw Error('人口不足')
  const goal=Math.max(c.active,initialLabor(next)+Math.floor(next*(c.laborBP??0)/10000)-c.wounded)
  const w={...c.workforce}
  let remove=c.available-goal
  if(remove<0)w.free-=remove
  const locked={free:c.fromFree+(c.lockedLabor??0),military:c.fromMilitary,build:c.construction??0}
  for(const job of ['free','trade','build','factory','extract','farm','military']){
    if(remove<=0)break
    const n=Math.min(remove,w[job]-(locked[job]??0))
    w[job]-=n
    remove-=n
  }
  if(remove>0)throw Error('岗位已锁定')
  Object.assign(c,{workforce:w,available:goal,population:next})
  validateLabor(c)
}
// Loss events are supplied by the simulation, never by a player command.
export function casualties(s,{id,city,killed,wounded}){
  if(typeof id!=='string'||!id||![killed,wounded].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('CORRUPT')
  if(Object.hasOwn(s.civic.losses,id))return s.civic.losses[id]
  const c=structuredClone(local(s,city)),n=killed+wounded
  if(n>c.active)throw Error('NO_ACTIVE')
  const military=Math.min(n,c.fromMilitary)
  c.active-=n;c.fromMilitary-=military;c.fromFree-=n-military
  c.workforce.military-=military;c.workforce.free-=n-military
  c.wounded+=wounded;c.available-=n
  resize(c,-killed)
  s.civic.cities[city]=c
  return s.civic.losses[id]={city,killed,wounded,turn:s.turn}
}
export function grow(c,stability,shortage){
  const growth=populationGrowth({population:c.population,market:c.market,stability,
    infectionStress:c.infectionStress,foodShortageBP:c.shortage,remainder:c.remainder})
  const delta=Math.max(c.active+c.wounded-c.population,growth.delta)
  resize(c,delta)
  c.lastGrowth={delta,appliedBP:c.shortage}
  c.remainder=growth.remainder
  c.shortage=shortage
  c.hungry=shortage>2000?c.hungry+1:0
  c.departed=0
  c.monthPopulation=c.population
}
export function monthPeople(s){
  const a=s.civic
  let severe=false
  for(const c of residents(s)){
    const need=foodRequirement(c.population)
    const missing=Math.max(0,need-(s.ledger.balances[c.id].food??0))
    grow(c,Math.max(0,a.stability-s.weather.cold),c.harvest?.shortage??(need?Math.floor(10000*missing/need):0))
    if(c.hungry>=2)severe=true
  }
  if(severe)a.stability=Math.max(0,a.stability-5)
}
export function capacity(s,c){
  const held=s.civic.migrations.filter(m=>m.target===c.id&&!m.receipt).reduce((n,m)=>n+m.count,0)
  return Math.max(0,c.housing-c.population-held)
}
export function routeFor(s,source,target){
  const road=traffic(s.map,s.turn,s.sky,s.civic?.network)
  const from=s.freight.moves[source],to=s.freight.moves[target]
  if((from&&!from.link)||(to&&!to.link))return null
  const result=networkFor(s).net.plan(from?.link??source,to?.link??target,road.closures,
    {actor:s.actors[0],turn:s.turn,purpose:'civil',permits:[]})
  if(!result.ok||result.segments.some(seg=>seg.through.some(id=>id!==s.actors[0])))return null
  return result
}
export function candidates(s,source){
  const c=local(s,source)
  if(s.freight.moves[c.id])return []
  return residents(s).filter(t=>t.id!==source&&!s.freight.moves[t.id]).map(t=>{
    const space=capacity(s,t),route=routeFor(s,source,t.id)
    const rounds=route?Math.max(1,route.rounds):0
    const score=t.wage+Math.floor(space*100/t.housing)-t.infectionStress-rounds
    return {id:t.id,space,rounds,score,wage:t.wage,pollution:t.infectionStress,reason:!space?'住房已满':!route?'道路不通':''}
  }).sort((a,b)=>Number(!!a.reason)-Number(!!b.reason)||b.score-a.score||a.id.localeCompare(b.id))
}
export function migration(s,{kind,body},corridor=null){
  const list=s.civic.migrations
  if(kind==='Settle'){
    const m=list.find(x=>x.id===body.batch)
    if(s.civic.logistics?.settleAfter>s.turn)throw Error('安置队列延后')
    if(!m||m.receipt||m.left||s.freight.moves[m.target])throw Error('暂不能安置')
    const referral=s.civic.logistics?.referral
    if(referral?.batch===m.id&&!referral.done)throw Error('待改派车队暂不能安置')
    const city=local(s,m.target)
    if(city.population+m.count>city.housing)throw Error('住房不足')
    resize(city,m.count)
    if(m.technicians){
      const jobs=Math.min(m.technicians,city.workforce.free-city.fromFree)
      city.workforce.free-=jobs
      city.workforce.factory+=jobs
      validateLabor(city)
    }
    if(m.research)city.researchWork=(city.researchWork??0)+m.research
    if(m.rights)city.returnees=(city.returnees??0)+m.count
    if(m.rights?.fair){
      const entry=s.civic.events.decisions.A20
      if(entry)entry.evidence.push({text:'返乡集市 · '+m.id+' 核对 '+m.returnOf+' 的旧登记，免除一次产权纠纷，返乡 '+m.count+' 人'})
    }
    m.receipt=s.turn
    return {status:'已安置 '+m.count+' 人',batch:m.id,city:m.target}
  }
  const {city,target,count}=body
  const c=local(s,city),dest=local(s,target)
  if(!Number.isSafeInteger(count)||count<=0||target===city)throw Error('人数无效')
  const deeds=s.civic.logistics?.deeds
  const family=s.civic.logistics?.district?.families.find(f=>f.from===target&&f.to===city&&f.people===count&&!f.returnBatch)
  const bonus=family&&deeds?.city===city?deeds.bonus:0
  if(c.departed+count>Math.floor(c.monthPopulation*(10+bonus)/1000))throw Error('超出本月迁出上限')
  if(count>capacity(s,dest))throw Error('住房不足')
  const rescue=city==='URS07'&&s.civic.events?.fields.crisisActive===1&&corridor?.core&&corridor.core===s.freight.moves[city]?.orderId
  if((s.freight.moves[city]&&!rescue)||s.freight.moves[target])throw Error('迁城期间暂停迁徙')
  const route=corridor?{rounds:networkFor(s).net.movementRounds(corridor.length),segments:corridor.roads.map(roadId=>({roadId}))}:routeFor(s,city,target)
  if(!route)throw Error('道路不通')
  resize(c,-count)
  c.departed+=count
  const m={id:'M'+(list.length+1),city,target,count,turn:s.turn,left:Math.max(1,route.rounds),wait:'',receipt:null,
    roads:route.segments.map(r=>r.roadId)}
  if(corridor){
    m.via=corridor.via
    const transferable=Math.max(0,(c.researchWork??0)-(c.researchSpent??0))
    m.research=Math.floor(transferable*count/(c.population+count))
    if(m.research)c.researchWork-=m.research
  }
  if(family){
    family.returnBatch=m.id
    m.returnOf=family.batch
    if(s.civic.events?.decisions.A20?.choice==='A20.A'&&s.turn-family.turn>=72){
      m.rights={turn:s.turn,city:target,count,fair:true}
    }
  }
  list.push(m)
  return {status:'迁出 '+count+' 人',batch:m.id,city,target,count}
}
export function onMigrationRoute(s,m,sites){
  if([m.city,m.via,m.target].some(k=>sites.includes(k)))return true
  if(!m.roads?.length)return false
  const roads=traffic(s.map,s.turn,s.sky,s.civic.network).roads
  return m.roads.some(id=>onLane(roads.get(id),sites))
}
export function transitPeople(s){
  const roads=traffic(s.map,s.turn,s.sky,s.civic?.network)
  for(const m of s.civic.migrations){
    if(m.receipt||!m.left)continue
    if(m.delayUntil>s.turn){
      if(!m.protection?.charges||m.protection.until<=s.turn){m.wait='撤离迟滞';continue}
      m.protection.charges--;delete m.delayUntil
    }
    if(m.audit&&!m.audit.done&&!m.audit.atStation){
      if(m.audit.due>s.turn){m.wait='核验名单';continue}
      m.audit.done=s.turn
    }
    const blocked=m.roads.find(roadId=>!roads.capacity({roadId}))
    if(blocked){
      m.stall=waitAt(m.stall,blocked,s.turn)
      m.wait='封路待命'
      continue
    }
    if(m.trucks&&!s.ledger.balances[m.city]?.food){m.wait='缺粮待命';continue}
    const relief=s.civic.logistics?.priority
    if(relief?.slots&&!m.priority&&m.roads.some(id=>onLane(roads.roads.get(id),relief.sites))){
      m.priority=s.turn
      relief.slots--
      relief.batches.push(m.id)
    }
    const grants=s.civic.gov?.grants
    if(grants?.spareSeats>0&&!m.audit&&!m.express&&m.left>1){
      m.express=s.turn
      grants.spareSeats--
    }
    m.wait=''
    delete m.stall
    m.started??=s.turn
    m.left=Math.max(0,m.left-1-(m.trucks??0)-(m.express===s.turn||m.priority===s.turn?1:0))
    if(!m.left&&m.audit?.atStation&&!m.audit.done)m.audit.done=s.turn
  }
}

// A temporary district accepts actual arrivals only. Never mint a replacement
// population, duplicate a receipt or consume a place while a convoy is delayed.
export function welcomeFamilies(s){
  const a=s.civic,d=a.logistics?.district
  if(!d?.slots||a.logistics.settleAfter>s.turn)return
  for(const m of a.migrations){
    if(!d.slots)break
    if(m.receipt||m.left||![m.city,m.target,m.via].some(k=>d.sites.includes(k)))continue
    const c=a.cities[m.target]
    if(!c||s.blocked.includes(m.target)||s.freight.moves[m.target]||a.foreign.control[m.target]?.occupier)continue
    c.housing+=m.count
    m.district={origin:m.city,turn:s.turn}
    migration(s,{kind:'Settle',body:{batch:m.id}})
    d.slots--
    d.families.push({batch:m.id,people:m.count,from:m.city,to:m.target,turn:s.turn})
  }
}
