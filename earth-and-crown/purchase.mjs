import {quote,reserveImport,continueImport} from './trade.mjs'
import {sample} from './turns.ts'
import {items,installed,owned} from './equipment.mjs'
import {goods,room} from './production.mjs'
import inputs from './content/v7/production.json' with {type:'json'}
import atlas from './atlas.json' with {type:'json'}
import {transact} from './vendor/dot/ledger.mjs'

function routeFor(s,city) {
  const actor=s.actors[0]
  const partners=inputs.relations.filter(r=>r.map===s.map&&r.parties.includes(actor)&&!r.embargo&&!r.war)
  const sites=atlas[s.map].cities, dst=sites.find(t=>t.id===city)??s.civic.towns.find(t=>t.id===city)
  const nearest=new Map()
  for(const t of sites)if(t.isCity){
    const distance=(t.col-dst.col)**2+(t.row-dst.row)**2
    nearest.set(t.legal,Math.min(nearest.get(t.legal)??Infinity,distance))
  }
  const distance=r=>nearest.get(r.parties.find(k=>k!==actor))??Infinity
  partners.sort((a,b)=>distance(a)-distance(b))
  for(const r of partners){
    const origin=r.parties.find(k=>k!==actor)
    try{
      return quote(s,city,{id:'supplier',origin,good:'gear',quantity:1,maxPriceBP:100000,recheck:6})
    }catch(e){
      if(!/货源|通行|移动|禁运/.test(e.message))throw e
    }
  }
}
export function shelf(s,city){
  const month=Math.ceil(s.turn/6)
  const route=routeFor(s,city)
  if(!route)return []
  const gear=s.civic.cities[city].prices?.gear?.priceCents??goods.gear.price*100
  const eligible=[...items.values()].filter(t=>t.tech.every(k=>s.civic.research.completed.includes(k)))
  return eligible.map(t=>({t,rank:sample(s.seed,month,'purchase',t.id,0)}))
    .sort((a,b)=>a.rank-b.rank||a.t.id.localeCompare(b.t.id)).slice(0,4).map(({t})=>{
      const price=t.kind==='纪念物'?t.price*100:Math.max(1,Math.round(t.price*gear/goods.gear.price))
      const tariff=Math.round(price*route.tariffCents/route.valueCents)
      const sold=s.civic.trades.some(o=>o.item===t.id&&o.period===month&&!['已取消','退回'].includes(o.status))
      return {...route,period:month,item:t.id,offer:'item/'+t.id,unitPriceCents:price,valueCents:price,
        tariffCents:tariff,escrowCents:price+tariff+route.haulCents,sold}
    })
}
function targets(s,city,item){
  const c=s.civic.cities[city]
  switch(item.slot){
    case 'country':case 'research':return [s.actors[0]]
    case 'unit':case 'army':case 'air':return (s.civic.forces?.groups??[]).filter(g=>g.at===city)
      .flatMap(g=>item.slot==='army'?[g.id]:g.units.filter(u=>u.hp>0&&(item.slot!=='air'||u.air)).map(u=>u.id))
    case 'factory':return c.buildings.CIV||c.buildings.MIL?[city]:[]
    case 'port':return atlas[s.map].cities.find(t=>t.id===city)?.port?[city]:[]
    case 'depot':return c.buildings.DEPOT?[city]:[]
    case 'city':return !item.oneUse||atlas[s.map].cities.some(t=>t.id===city&&t.mobile)||s.freight.moves[city]?[city]:[]
    case 'convoy':return [city]
    default:return []
  }
}
function order(s,b){
  const {city,id,action,target}=b
  const trades=s.civic.trades
  if(action==='buy'){
    const q=shelf(s,city).find(x=>x.item===id)
    if(!q||q.sold||q.source!==b.source)throw Error('缺货、限购或科技条件不足')
    return reserveImport(s,q,b)
  }
  const o=trades.find(t=>t.id===id&&t.item&&t.city===city)
  if(!o)throw Error('订单不存在')
  if(['ShipImport','ReturnImport','ReceiveImport','CancelImport'].includes(action))return continueImport(s,action,b)
  if(!owned(o))throw Error('需签收有效物品')
  const t=items.get(o.item)
  if(action==='equip'){
    if(o.target||!targets(s,city,t).includes(target))throw Error('安装位不符')
    const active=trades.filter(x=>installed(s,x))
    if(active.some(x=>x.item===o.item))throw Error('同名效果不可叠加')
    const relic=t.kind==='纪念物'
    const slots=active.filter(x=>{
      const a=items.get(x.item)
      return relic?a.kind===t.kind:a.kind===t.kind&&a.slot===t.slot&&x.target===target
    })
    if(slots.length>=(relic?3:t.slot==='army'?2:1))throw Error('装备位已满')
    o.target=target
    if(t.duration&&!t.oneUse)o.expires??=s.turn+t.duration
    return '已安装 '+t.name
  }
  if(action==='remove'&&o.target){
    if(room(s,s.civic.cities[city])<1+(t.stat==='storage'?t.amount:0))throw Error('仓容不足')
    delete o.target
    return '已卸下 '+t.name
  }
  if(action==='repair'&&t.oneUse&&installed(s,o)){
    const damage=s.weather.damage[city]
    if(!damage||damage.hull>=100||!Number.isFinite(damage.hull)||s.civic.cities[city].service)throw Error('当前无需行城维修')
    s.civic.cities[city].service=s.turn+Math.max(1,6+t.amount)
    consume(s,o)
    return '备用履带已使用，4 回合完成维修'
  }
}
function consume(s,o){
  const op={account:'@item/'+o.id,key:'gear',quantity:1,reservation:'use/'+o.id}
  const result=transact(s.ledger,{id:op.reservation,actions:[{...op,type:'reserve'},{...op,type:'consume'}]})
  if(!result.accepted||result.replayed)throw Error('物品核销失败')
  s.ledger=result.state
  o.consumed=s.turn
  delete o.target
}
export const purchase={order,
  turn(s){
    for(const o of s.civic.trades){
      if(owned(o)&&o.expires===s.turn+1)consume(s,o)
      const c=o.item&&s.civic.cities[o.city]
      if(c?.service===s.turn+1){
        s.weather.damage[c.id].hull=100
        delete c.service
      }
    }
  },
  view(s,city){
    const offers=shelf(s,city).map(({route,...q})=>({...q,distance:route.distance}))
    const orders=s.civic.trades.filter(o=>o.item&&o.city===city).map(({route,...o})=>({...o,
      targets:targets(s,city,items.get(o.item)),loads:s.freight.shipments.filter(m=>m.trade===o.id).map(m=>[m.pathIndex,m.distance,m.wait])}))
    return {orders,offers}
  }
}
