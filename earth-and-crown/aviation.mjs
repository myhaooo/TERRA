import {post,buildings} from './production.mjs'
import {world} from './freight.mjs'
import {groupFor,types,unitFor} from './forces.mjs'
import {observe,opponents,point,legal} from './maneuver.mjs'
import {hostile} from './war.mjs'
import {hexDistance} from './vendor/dot/map.mjs'
import {damage,hit,targets,rout,lose} from './combat.mjs'
import {fortifications} from './fortifications.mjs'
import {sample} from './turns.ts'

export function interception(sources){
  const live=new Map(sources.filter(a=>a.observed&&a.ammo>0).map(a=>[a.id,a]))
  const p=1-[...live.values()].reduce((x,a)=>x*(1-a.rate),1)
  return {p:Math.min(.85,p),active:[...live.values()]}
}
function sources(s,pos){
  const aa=[]
  for(const g of opponents(s)){
    const d=hexDistance(g.position,pos)
    if(d>3||!hostile(s,g.actor,pos))continue
    const f=fortifications(s,g),observed=d<=2+f.sight
    if(f.aa){
      const stock=s.ledger.balances[g.at]
      aa.push({id:g.at,rate:f.aa,observed,ammo:stock.supply,use:()=>post(s,s.civic.cities[g.at],'supply',-1,'防空')})
    }
    for(const u of g.units.filter(u=>u.type==='FLAK'&&u.hp))aa.push({id:u.id,rate:.22,observed,ammo:u.supply,use:()=>u.supply--})
  }
  return aa
}
const danger=(s,p)=>s.sky.events.some(e=>e.start<=s.turn&&s.turn<=e.end&&hexDistance(e.center,p)<=e.radius)
const licensed=s=>s.map===1096&&s.civic.research.completed.includes('T13')
const slots=(s,c)=>(c.buildings.STRIP??0)*buildings.STRIP.effect.sorties-s.civic.aviation.flights.filter(f=>f.city===c.id&&f.turn===s.turn).length
const range=(s,u)=>types.get(u.type).ap+(s.civic.research.effects.sortieRange??0)
function order(s,b){
  if(b.action!=='sortie')return
  if(!licensed(s))throw Error('仅现代剧本，须完成低空导航')
  const {city,group,id,target,enemy,victim}=b
  const c=s.civic.cities[city],g=groupFor(s,group),u=unitFor(g,id)
  if(!u.air||u.flying||g.at!==city||g.order||slots(s,c)<1)throw Error('须驻防本地并有可用机组及起降位')
  const grid=world(s.map,s.civic?.network).grid
  if(!Array.isArray(target)||target.length!==2||!target.every(Number.isSafeInteger)||!grid.get(...target)||
    !legal(s,g,target,'attack')(grid.get(...target))||hexDistance(g.position,target)*2>range(s,u))throw Error('超出航程或无许可')
  if(danger(s,target)||danger(s,g.position))throw Error('危险天气停飞')
  if(u.type==='AIR'){
    const t=targets(s).find(x=>x.id===enemy&&!hexDistance(x.position,target))
    if(!t)throw Error('缺少目视敌军')
    unitFor(t,victim)
  }
  post(s,c,'energy',-2,'低空出动')
  post(s,c,'supply',-1,'低空出动')
  const flights=s.civic.aviation.flights,sortieId='FL'+(flights.length+1)
  flights.push({sortieId,turn:s.turn,city,group,id,target,enemy,victim,status:'待起飞'})
  u.flying=sortieId
  return '已锁定航次 '+sortieId
}
function resolve(s,f){
  const g=groupFor(s,f.group),u=g.units.find(u=>u.id===f.id)
  delete u.flying
  f.done=true
  if(!u.hp||g.at!==f.city||g.order||danger(s,f.target)||danger(s,g.position))return '中断返航'
  const {p,active}=interception(sources(s,f.target))
  f.probability=p;f.checked=active.map(x=>x.id)
  active.forEach(a=>a.use())
  if(sample(s.seed,s.turn,'air',f.sortieId,0)<p){
    u.hp=Math.max(0,u.hp-Math.round(.3*types.get(u.type).hp))
    if(!u.hp)lose(s,g,u,u.people)
    return '遭拦截返航'
  }
  if(u.type==='EYE'){
    observe(s,f.target,2)
    for(const e of opponents(s))if(hexDistance(f.target,e.position)<=2)s.civic.aviation.intel[e.id]=s.turn+2
    return '侦察完成'
  }
  const t=targets(s).find(x=>x.id===f.enemy&&!hexDistance(x.position,f.target)),v=t?.units.find(x=>x.id===f.victim&&x.hp)
  if(!v)return '失去目标返航'
  hit(s,g,u,t,v,damage(u,v,{cover:fortifications(s,t).cover}))
  rout(s,t)
  return '支援完成'
}
export const aviation={
  open(s){s.civic.aviation={flights:[],damage:{},intel:{}}},
  order,turn(s){
    for(const f of s.civic.aviation.flights)if(!f.done)f.status=resolve(s,f)
    for(const g of s.civic.forces.groups)if(g.at&&s.civic.cities[g.at]?.buildings.TOWER){
      const sight=fortifications(s,g).sight
      if(sight)observe(s,g.position,sight+2)
    }
  },view(s,city){
    const groups=s.civic.forces.groups.filter(g=>g.at===city)
    const units=groups.flatMap(g=>g.units.filter(u=>u.hp&&u.air&&!u.flying).map(u=>({group:g.id,id:u.id,range:range(s,u),type:u.type})))
    return {sites:groups.map(g=>({id:g.id,...fortifications(s,g)})),licensed:licensed(s),slots:slots(s,s.civic.cities[city]),units,
      position:point(s,city),foes:targets(s).flatMap(g=>g.units.filter(u=>u.hp).map(u=>({enemy:g.id,victim:u.id,target:g.position}))),
      flights:s.civic.aviation.flights.slice(-6)}
  }
}
