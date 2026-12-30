import {networkFor} from './roads.mjs'
import {traffic} from './traffic.mjs'

// The A24 contract is one empty return run. The debt is the order itself,
// never an extra pile of goods or a second spendable grant.
const controlled=(s,id)=>{
  const r=s.civic.foreign.control[id]??networkFor(s).sites.get(id)?.rights
  return r&&(r.occupier??r.admin)===s.actors[0]&&!s.blocked.includes(id)
}
export function oweHaul(s,e,meta,n){
  if(n!==1||meta.choice!=='A24.B'||s.freight.haul||e.nation!==s.actors[0])throw Error('无效或重复的运输欠单')
  const [source,,target]=e.places
  if(![source,target].every(k=>controlled(s,k)))throw Error('军械厂或接收站失守，无法订立运输合同')
  s.freight.haul={source,target,order:meta.receiptId,created:s.turn,due:s.turn+6,
    booked:s.turn,deferred:false,log:[]}
}
function wagon(s,h){
  return h.shipmentId&&s.freight.shipments.find(x=>x.shipmentId===h.shipmentId&&x.haul===h.order)
}
export function haulView(s){
  const h=s.freight.haul
  if(!h)return
  const item=wagon(s,h)
  const state=item?.receipt?'已偿付':item?.status==='arrived'?'待签收':item?'在途':
    h.booked!=null?'已排车':s.turn<h.due?'待排车':'逾期待排车'
  return {...h,state,wait:item?.wait||h.wait,paid:item?.receipt?.turn,balance:item?.receipt?0:1,
    names:[h.source,h.target].map(k=>networkFor(s).sites.get(k).name)}
}
export function haulOrder(s,b,key){
  const h=s.freight.haul
  if(!h||b.order!==h.order||h.shipmentId||Object.keys(b).some(x=>!['domain','city','action','order'].includes(x)))
    throw Error('运输欠单不存在或已发车')
  let status
  if(b.action==='bookHaul'&&h.booked==null){
    h.booked=s.turn
    status='已排车，本回合结束时出发'
  }else if(b.action==='cancelHaul'&&h.booked!=null){
    h.booked=null
    status='已撤销排车，欠运一次仍须偿付'
  }else if(b.action==='deferHaul'&&!h.deferred&&s.turn<=h.due){
    h.deferred=true
    h.booked=null
    h.due+=6
    status='已延期至第 '+h.due+' 回合，请在到期前重新排车'
  }else throw Error('当前不可撤销、延期或重复排车')
  delete h.wait
  h.log.push({turn:s.turn,key,action:b.action})
  return {status}
}
export function dispatchHaul(s,load){
  const h=s.freight.haul
  if(!h||h.shipmentId||h.booked==null)return
  if(![h.source,h.target].every(k=>controlled(s,k))){h.wait='待恢复两端调度权';return}
  try{
    const [id]=load(s,h.source,h.target,1,false,'返程空车')
    const truck=s.freight.shipments.at(-1)
    truck.haul=h.order
    h.shipmentId=id
    delete h.wait
  }catch(err){
    if(!['NO_PATH','NO_RIGHT','CAPACITY','BLOCKED','NO_PERMIT'].includes(err.message))throw err
    h.wait='无可用通路，保留排车'
  }
}
export function signHaul(s,item,id){
  const h=s.freight.haul
  if(!h||wagon(s,h)!==item||item.target!==h.target||item.receipt||!controlled(s,h.target))throw Error('欠单或接收权限不符')
  item.status='received'
  item.receipt={id,turn:s.turn,quantity:1,receiver:h.target}
  return {status:'返程空车已签收，运输欠单已偿付',shipmentId:item.shipmentId}
}

// Use the mine and arsenal's real roads, even after the event window closes.
export function mineConnected(s,crew){
  if(crew.sites.some(k=>!controlled(s,k)||s.civic.events.fields.cutTurns?.[k]>0))return false
  const {net}=networkFor(s),t=traffic(s.map,s.turn,s.sky,s.civic.network)
  const access={actor:s.actors[0],turn:s.turn,purpose:'military',permits:t.permits}
  const [plant,mine]=crew.sites
  return [mine,crew.city].every(id=>{
    if(id===plant)return true
    const path=net.plan(plant,id,t.closures,access)
    return path.ok&&path.segments.every(leg=>t.capacity(leg)>0&&leg.through.every(n=>n===access.actor)&&
      ![leg.from,leg.to].some(x=>s.civic.foreign.control[x]?.occupier))
  })
}
