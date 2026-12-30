import {onMigrationRoute} from './people.mjs'
import {foodRequirement} from './vendor/dot/economy.mjs'
import {queueLoad} from './freight.mjs'
import {towerAction} from './tower-actions.mjs'
import {networkFor} from './roads.mjs'
import {traffic} from './traffic.mjs'
import {controller} from './foreign.mjs'
import {otherCountries,relation} from './relations.mjs'
import {post} from './production.mjs'

const atWar=s=>otherCountries(s).some(t=>relation(s,t.id).war)
export function mineDepots(s,places){
  const {roads}=traffic(s.map,s.turn,s.sky,s.civic.network)
  const adjacent=[...roads.values()].filter(r=>r.ends.some(k=>places.includes(k))).flatMap(r=>r.ends)
  return [...new Set(adjacent.filter(k=>s.civic.cities[k]&&!s.blocked.includes(k)&&controller(s,k)===s.actors[0]))]
}
export const transportChecks={
  war:atWar,
  displaced:(s,x,e)=>s.civic.migrations.some(m=>!m.receipt&&!(e.id==='C06'&&m.rights?.fair)&&(e.id==='A46'?onMigrationRoute(s,m,e.places):[m.city,m.via,m.target].some(id=>e.places.includes(id)))),
  cut:(s,x,e)=>e.places.some(id=>x.cutTurns?.[id]>=2),
  low:(s,x,e)=>e.places.some(id=>{
    if(x.stockTurns?.[id]<6)return true
    if(e.id==='C08'){
      // Mining sites hold no city ledger. Read their own road-connected supply depots.
      return mineDepots(s,[id]).some(k=>{
        const c=s.civic.cities[k]
        const b=s.ledger.balances[k]
        return b.food<foodRequirement(c.population)||b.energy<(s.weather.heating[k]?.demand??0)
      })
    }
    const stock=s.ledger.balances[id]
    if(['A16','A24','A33','A35'].includes(e.id)&&stock){
      const city=s.civic.cities[id]
      if(!city)return false
      const needs={food:foodRequirement(city.population),energy:0,supply:0}
      for(const flow of city.flows)if(flow.turn>s.turn-6&&flow.n<0&&['energy','supply'].includes(flow.key))
        needs[flow.key]-=flow.n
      if(s.sky.winter)needs.energy+=s.weather.heating[id]?.demand??0
      return Object.entries(needs).some(([key,n])=>stock[key]<n)
    }
    return stock&&['energy','supply','food'].some(key=>stock[key]<6)
  })
}
function dispatch(s,args,meta){
  const shipments=[]
  for(let i=0;i<args.length;i+=2){
    shipments.push(...queueLoad(s,meta,args[i],'supply',args[i+1],true))
  }
  return {shipments,text:meta.city.id+' 预留军需 '+args.filter(Number.isInteger).reduce((n,v)=>n+v,0)+' · '+shipments.join('、')+' 推进时发运'}
}
function cargo(s,[kind,n,dest],meta){
  if(dest==='east'){
    const r=towerAction(s,'cargo',[kind,n,dest],{...meta,city:meta.city.id})
    return r.evidence.text
  }
  const target=dest==='city'?meta.e.places.find(id=>networkFor(s).sites.get(id)?.type==='移动城')??'G4':dest
  const shipments=queueLoad(s,meta,target,kind,n,!s.civic.cities[target])
  return {shipments,text:meta.city.id+' → '+target+' 预留 '+n+' 份'+(kind==='supply'?'军需':'能源')+' · '+shipments.join('、')}
}
function supplyFirst(s,args,{city}){
  const unit=s.civic.forces.groups.flatMap(g=>g.units).filter(u=>u.hp&&u.supply<12).sort((a,b)=>a.supply-b.supply)[0]
  if(!unit)throw Error('军团补给已满')
  post(s,city,'supply',-1,'军团优先补给')
  unit.supply++
  return '军需 1 份交给 '+unit.id
}
function medOnly(s,args,meta){
  s.civic.network.medOnly={sites:meta.e.places,from:s.turn,prior:s.freight.shipments.length}
  return '指定站点仅限医疗物资，违约军运将被拦截'
}
function evacTrucks(s,[n],{e}){
  const batches=s.civic.migrations.filter(m=>!m.receipt&&m.left&&[m.city,m.via,m.target].some(id=>e.places.includes(id))&&!m.trucks)
  if(!batches.length)throw Error('无可接驳的迁移批次')
  for(let i=0;i<n;i++){
    const m=batches[i%batches.length]
    m.trucks=(m.trucks??0)+1
  }
  return '调派车辆 '+n+' 辆，迁移批次 '+batches.slice(0,n).map(m=>m.id).join('、')
}
function supplyRoad(s,[gate],{actor}){
  if(controller(s,gate)!==actor)throw Error('补给山口已易手')
  const n=s.civic.network
  const roads=[...traffic(s.map,s.turn,s.sky,n).roads.values()].filter(r=>r.ends.includes(gate))
  if(!roads.length)throw Error('山路未连接')
  n.supplyRoads=roads.map(r=>r.id)
  return gate+' 补给山路优先通行'
}
export const convoys={dispatch,cargo,supplyFirst,medOnly,evacTrucks,supplyRoad}

import {moveExhibit} from './freight.mjs'
function limitRoads(s,amount,duration,meta){
  const changes=s.civic.network.adjustments??=[]
  changes.push({from:s.turn,until:s.turn+duration,amount,choice:meta.choice})
  return '道路可用运量 '+(amount>0?'+':'')+amount+'，持续 '+duration+' 回合'
}
function grainDelay(s,[n],meta){
  const account=s.civic.finance
  account.grainReview={site:meta.city.id,due:s.turn+n,claim:meta.e.places}
  return '征粮暂缓至第 '+(s.turn+n)+' 回合，交中央复核'
}
function armsDelay(s,[n],{city}){
  city.armsDue=s.turn+n
  for(const job of s.civic.forces.jobs)if(job.city===city.id&&!job.done)job.ready+=n
  return city.id+' 军工交付推迟 '+n+' 回合'
}
function exhibit(s,[count],meta){
  const [from,,target]=meta.e.places
  const books=meta.key==='bookCargo'
  return moveExhibit(s,meta,from,target,count,books?'手稿':'量床')
}
Object.assign(convoys,{grainDelay,armsDelay,bookCargo:exhibit,moveMachine:exhibit,
  truckLock:(s,[n],meta)=>limitRoads(s,-n,6,meta),
  capacity:(s,[delta,duration],meta)=>limitRoads(s,delta,duration,meta)})

import {operate} from './freight.mjs'
function moveNow(s,args,{e}){
  const m=s.civic.migrations.find(m=>!m.receipt&&m.left&&e.places.includes(m.city))
  if(!m)throw Error('暂无待出发的撤离名单')
  m.wait=''
  m.express=s.turn
  return '优先启运 '+m.id+'，到站复核'
}
function deliverOre(s,[n],meta){
  const target=meta.e.places[0]
  const shipments=queueLoad(s,meta,target,'ore',n,true)
  return {shipments,text:'运矿至 '+target+'，签收后交付四工业 · '+shipments.join('、')}
}
function packLock(s,[percent],meta){
  s.civic.network.pack={percent,from:s.turn,until:s.turn+3,source:meta.choice}
  return '征用 '+percent+'% 驮畜，三回合后解除'
}
function escort(s,[n],{choice}){
  const witness=choice==='B15.A'&&s.civic.logistics.witness
  const list=s.freight.shipments.filter(m=>m.status==='moving'&&!m.escort&&!m.sea&&(!witness||m.shipmentId===witness.shipment)).slice(0,n)
  if(list.length<n)throw Error('暂无可护送的在途车队')
  for(const m of list){m.escort=choice;m.priority++}
  return '护送 '+list.map(m=>m.shipmentId).join('、')+'，提升通行优先级'
}
function diversion(s,args,meta){
  const m=s.freight.shipments.find(m=>m.status==='moving'&&!m.sea&&!m.trade&&!m.aid&&
    (m.source===meta.city.id||m.segments.some(r=>meta.e.places.includes(r.to))))
  if(!m)throw Error('无可改道的本地车队')
  operate(s,{kind:'Reroute',body:{shipmentId:m.shipmentId}},meta.receiptId)
  return m.shipmentId+' 改走支线，剩余 '+m.distance+' 格'
}
function landConvoy(s,args,meta){
  const [source,target]=meta.e.places
  return moveExhibit(s,meta,source,target,1,'陆路救援队')
}
Object.assign(convoys,{moveNow,deliverOre,packLock,escort,reroute:diversion,landConvoy})

function suspend(s,[turns],meta){
  const trade=meta.key==='tradeStop',key=trade?'tradeUntil':'trainingUntil'
  const n=s.civic.network
  n[key]=Math.max(n[key]??0,s.turn+turns)
  return (trade?'商队停运':'暂停招募与补员')+'，第 '+n[key]+' 回合恢复'
}
Object.assign(convoys,{tradeStop:suspend,trainStop:suspend})
