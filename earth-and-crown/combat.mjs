import {earn,injure,officerEffect} from './officers.mjs'
import {bonus} from './towers.mjs'
import {types,unitFor,groupFor} from './forces.mjs'
import {point,retreat} from './maneuver.mjs'
import {hostile} from './war.mjs'
import {casualties} from './people.mjs'
import {hexDistance} from './vendor/dot/map.mjs'
import {fortifications} from './fortifications.mjs'
import {world} from './freight.mjs'

export function damage(a,b,{cover=0,counter=false,bonus=1,forest=false,hill=false}={}){
  const x=types.get(a.type),y=types.get(b.type)
  if(!x.attack||!a.hp||!b.hp)return 0
  const base=x.damageType==='physical'?Math.max(.15*x.attack,x.attack-.65*y.defense):x.attack*(1-Math.min(80,y.resist)/100)
  return Math.min(b.hp,Math.max(1,Math.round(base*(x.counters.includes(b.type)?1+x.counterBP/10000:1)*
    (.65+a.morale*.005)*(a.hungry>=2?.75:1)*(counter?.65:1)*(hill?1.08:1)*(forest&&b.type==='BOW'?.9:1)*
    (1-Math.min(.45,cover))*bonus)))
}
export function lose(s,g,u,n,captive=false){
  const pool=s.civic.combat.pool
  const killed=captive?0:Math.round(n*.25),wounded=captive?0:Math.round(n*.55)
  const tally={killed,wounded,missing:captive?0:n-killed-wounded,captured:captive?n:0}
  u.people-=n
  if(!u.people)u.hp=0
  const left={...tally}
  for(const [city,home] of Object.entries(g.actor===s.actors[0]?u.homes:{[g.home]:n})){
    let remain=Math.min(n,home)
    if(!remain)continue
    const row={city,actor:g.actor,turn:s.turn,unit:u.id}
    n-=remain
    if(g.actor===s.actors[0])u.homes[city]-=remain
    for(const k of Object.keys(left)){
      row[k]=Math.min(left[k],remain)
      left[k]-=row[k];remain-=row[k]
    }
    pool.push(row)
    if(g.actor===s.actors[0])casualties(s,{id:'combat-'+pool.length,city,killed:row.killed,wounded:row.wounded+row.captured+row.missing})
  }
  if(n)throw Error('兵籍失配')
  return tally
}
function sight(s,e){
  const contact=s.civic.maneuver.lastSeen[e.id]
  return contact&&hexDistance(e.position,contact.position)===0&&(s.turn===contact.turn||s.civic.aviation?.intel[e.id]>=s.turn||
    s.civic.forces.groups.some(g=>g.units.some(u=>u.hp)&&hexDistance(e.position,g.position)<=2))
}
export function targets(s){
  return Object.values(s.civic.maneuver.armies).flat().filter(e=>sight(s,e)&&e.units.some(u=>u.hp)&&hostile(s,e.actor,e.position))
}
export function eligible(s,g,u,d,counter){
  const t=types.get(u.type)
  return !(g.delayedUntil>=s.turn)&&u.hp&&t.attack&&!u.air&&d<=t.range+bonus(s,g,u,'range')+officerEffect(s,g,'range')&&u[counter?'counter':'attack']!==s.turn&&
    !(u.type==='SIEGE'&&g.moved>=s.turn-1)
}
function result(s,g,u,e,v,counter=false){
  const {grid}=world(s.map,s.civic?.network)
  const terrain=grid.get(...e.position).terrain
  const {cover}=fortifications(s,e)
  const pact=e.actor===s.actors[0]?((s.civic.gov.localDefence?.includes(e.at)?500:0)+
    Math.min(1500,(s.civic.cities[e.at]?.militia??0)*300+(s.civic.cities[e.at]?.guardUntil>s.turn?300:0))):0
  const scale=(1+(bonus(s,g,u,'attackBP')+officerEffect(s,g,'attackBP'))/10000)/(1+(pact+bonus(s,e,v,'defenseBP')+officerEffect(s,e,'defenseBP'))/10000)
  return damage(u,v,{counter,cover,bonus:scale,hill:grid.get(...g.position).terrain==='h'&&terrain!=='h'&&terrain!=='m',forest:terrain==='f'})
}
export function hit(s,g,u,e,v,hp,counter=false){
  if(!hp)return
  u[counter?'counter':'attack']=s.turn
  u.supply=Math.max(0,u.supply-1)
  const {fort}=fortifications(s,e)
  if(fort){
    const absorb=Math.min(fort,hp)
    s.civic.aviation.damage[e.at]=(s.civic.aviation.damage[e.at]??0)+absorb
    hp-=absorb
  }
  return applyDamage(s,u.id,e,v,hp,counter)
}
export function applyDamage(s,source,e,v,hp,counter=false){
  const n=Math.round(v.people*hp/v.hp)
  v.hp-=hp;v.morale=Math.max(0,v.morale-Math.ceil(hp*.6))
  const losses=lose(s,e,v,n)
  const row={turn:s.turn,from:source,to:v.id,counter,hp,...losses}
  s.civic.combat.log.push(row)
  return row
}
export function rout(s,g){
  if(!g.units.some(u=>u.hp)){g.order=null;g.status='编组覆灭';return}
  if(!g.units.some(u=>u.hp&&u.morale<20))return
  if(g.actor===s.actors[0]){
    if(retreat(s,g))return
  }else{
    const bases=Object.values(s.civic.maneuver.armies[g.actor]).filter(b=>b!==g&&b.at&&b.units.some(u=>u.hp))
      .sort((a,b)=>hexDistance(g.position,a.position)-hexDistance(g.position,b.position))
    const grid=world(s.map,s.civic?.network).grid
    for(const b of bases){
      const path=overland(grid,g.position,point(s,b.at),c=>c.region===g.actor&&!s.civic.forces.groups.some(x=>x.units.some(u=>u.hp)&&!hexDistance(x.position,[c.col,c.row])))
      if(path.ok){g.fallback=path.path.slice(1);return}
    }
  }
  for(const u of g.units)if(u.hp)lose(s,g,u,u.people,true)
  g.status='被围被俘';g.order=null
}
import {overland} from './routes.mjs'
function order(s,b){
  if(b.action!=='attack')return
  const g=groupFor(s,b.group),u=unitFor(g,b.id)
  const e=targets(s).find(x=>x.id===b.enemy)
  if(!e)throw Error('无合法敌对目标或视野已失')
  const v=unitFor(e,b.target),d=hexDistance(g.position,e.position)
  if(!eligible(s,g,u,d,false))throw Error('不可攻击，检查射程、移动与次数')
  const strike=hit(s,g,u,e,v,result(s,g,u,e,v))
  const back=eligible(s,e,v,d,true)&&v.morale>=20?hit(s,e,v,g,u,result(s,e,v,g,u,true),true):null
  earn(s,g,5,'battle')
  if(!u.hp)injure(s,g)
  rout(s,e)
  if(back)rout(s,g)
  return {status:'造成 '+strike.hp+' 伤害 · 反击 '+(back?.hp??0),strike,back}
}
export const combat={
  open(s){s.civic.combat={pool:[],log:[]}},
  turn(s){
    for(const g of Object.values(s.civic.maneuver.armies).flat()){
      if(!g.fallback?.length||g.delayedUntil>=s.turn)continue
      g.position=g.fallback.shift();g.at=null
      if(!g.fallback.length)g.at=s.civic.maneuver.armies[g.actor].find(t=>t.at&&!hexDistance(t.position,g.position))?.at
    }
  },order,view(s){
    const options=[]
    for(const e of targets(s))for(const g of s.civic.forces.groups){
      const d=hexDistance(g.position,e.position)
      for(const u of g.units.filter(x=>eligible(s,g,x,d,false)))for(const v of e.units.filter(x=>x.hp)){
        const hp=result(s,g,u,e,v)
        options.push({group:g.id,id:u.id,enemy:e.id,target:v.id,hp,d,risk:v.hp>hp&&!!eligible(s,e,v,d,true)})
      }
    }
    return {options,log:s.civic.combat.log.slice(-10),pool:s.civic.combat.pool.filter(r=>r.actor===s.actors[0])}
  }
}
