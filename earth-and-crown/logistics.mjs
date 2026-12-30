import {earn,trigger} from './officers.mjs'
import {bonus} from './towers.mjs'
import {operate} from './freight.mjs'
import {local,resize} from './people.mjs'
import {condition,buildings,post} from './production.mjs'
import {types,groupFor} from './forces.mjs'
import {point} from './maneuver.mjs'
import {hexDistance} from './vendor/dot/map.mjs'
export const capacity=(s,c)=>Math.max(0,Math.floor(((c.buildings.CLINIC??0)*buildings.CLINIC.effect.beds+(c.aidStations??0)*3+(c.storyBeds??0))*condition(s,c)/100)
  -(s.turn%6?0:c.treatment??0)-((s.civic.logistics.exchangeBeds?.[c.id]?.until??0)>s.turn?s.civic.logistics.exchangeBeds[c.id].count:0)-(s.weather.beds??0)-(s.civic.logistics.beds[c.id]?.count??0))
const cost=g=>g.units.filter(u=>u.hp).reduce((n,u)=>n+12-u.supply,0)
export function nursing(s){
  const {beds,resettle}=s.civic.logistics
  for(const [city,b] of Object.entries(beds)){
    if(b.end>s.turn)continue
    const c=s.civic.cities[city]
    c.wounded-=b.count
    resize(c,0)
    delete beds[city]
  }
  for(const r of s.civic.combat.pool){
    if(r.actor!==s.actors[0])continue
    if(r.missing&&s.turn-r.turn>=12&&!r.queued){
      resettle.push({city:r.city,unit:r.unit,count:r.missing,turn:s.turn})
      r.queued=true
    }
    if(!r.wounded||s.blocked.includes(r.city))continue
    const c=s.civic.cities[r.city],stock=s.ledger.balances[c.id]
    const n=Math.min(capacity(s,c),r.wounded)
    if(!n){r.wait='等待病床';continue}
    if(!stock.med||!stock.energy){r.wait='等待药品或能源';continue}
    post(s,c,'med',-1,'军医收治')
    post(s,c,'energy',-1,'军医供能')
    const team=s.civic.forces?.groups.find(g=>g.at===r.city&&g.units.some(u=>u.hp&&u.type==='MED'))
    if(team&&!r.rescued){earn(s,team,2,'triage');r.rescued=true}
    const b=beds[c.id]??={count:0,end:s.turn+2}
    b.count+=n;r.wounded-=n;r.wait=r.wounded?'等待病床':'已收治'
  }
}
function turn(s){
  for(const g of s.civic.forces.groups)for(const u of g.units.filter(u=>u.hp)){
    if(s.turn%2===0)u.supply=Math.max(0,u.supply-types.get(u.type).supply2)
    u.hungry=u.supply?0:(u.hungry??0)+1
    if(u.hungry===1)u.morale=Math.min(100,u.morale+bonus(s,g,u,'morale'))
    if(u.hungry>=3)u.morale=Math.max(0,u.morale-5)
  }
  nursing(s)
}
function order(s,b,id){
  const {city,group,action,cargo,quantity,target}=b
  const c=local(s,city),orders=s.civic.logistics.orders
  if(action==='send'){
    if(!['supply','med'].includes(cargo))throw Error('物资不符')
    const shipment=operate(s,{kind:'Send',body:{source:city,target,quantity,cargo}},id)
    const team=s.civic.forces.groups.find(g=>g.at===city&&g.units.some(u=>u.hp))
    if(team)trigger(s,team,'dispatch')
    orders.push({source:city,target,quantity,cargo,ids:shipment.ids,team:team?.id})
    return '已发车 '+shipment.ids.join('、')
  }
  if(action==='receive'){
    if(!orders.some(t=>t.target===city&&t.ids.includes(b.shipmentId)))throw Error('无此运单')
    return operate(s,{kind:'Receive',body:{shipmentId:b.shipmentId}},id)
  }
  if(action!=='restock')return
  const g=groupFor(s,group)
  if(g.at!==city||hexDistance(point(s,city),g.position))throw Error('须在本地驻扎')
  const stock=s.ledger.balances[city]
  const ration=Math.min(cost(g),stock.supply)
  const cavalry=g.units.filter(u=>u.type==='CAV'&&u.hp).reduce((v,u)=>v+12-u.supply,0)
  const forage=Math.min(c.forage??0,stock.food,cavalry,cost(g)-ration)
  const n=ration+forage
  if(!n)throw Error('无需或无可用军需')
  post(s,c,'supply',-ration,'部队领用 '+group)
  if(forage){
    post(s,c,'food',-forage,'牧场补饲 '+group)
    c.forage-=forage
  }
  const units=g.units.filter(u=>u.hp)
  function issue(list,left){
    for(const u of list.sort((a,b)=>a.supply-b.supply)){
      const add=Math.min(12-u.supply,left)
      u.supply+=add;left-=add
      if(add){u.hungry=0;u.morale=Math.max(70,u.morale)}
    }
  }
  if(forage)issue(units.filter(u=>u.type==='CAV'),forage)
  issue(units,ration)
  return '已补给 '+n+(forage?'，含牧场补饲 '+forage:'')
}
export const logistics={open(s){s.civic.logistics={orders:[],beds:{},resettle:[]}},order,turn,
  view(s,city){
    const l=s.civic.logistics,c=local(s,city)
    return {forage:Math.min(c.forage??0,s.ledger.balances[city].food),groups:s.civic.forces.groups.map(g=>({id:g.id,at:g.at,need:cost(g),hungry:Math.max(0,...g.units.filter(u=>u.hp).map(u=>u.hungry??0))})),
      targets:Object.keys(s.civic.cities).filter(t=>t!==city&&!s.blocked.includes(t)),free:capacity(s,c),inCare:l.beds[city]?.count??0,
      cases:s.civic.combat.pool.filter(t=>t.actor===s.actors[0]&&t.city===city&&t.wounded),queue:l.resettle,
      orders:l.orders.flatMap(t=>t.ids).map(id=>s.freight.shipments.find(i=>i.shipmentId===id)).filter(t=>!t.receipt)}
  }
}
