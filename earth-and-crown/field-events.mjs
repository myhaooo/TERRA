import {laborOrder} from './labor.mjs'
import {maneuver,point,retreat} from './maneuver.mjs'
import {hexDistance} from './vendor/dot/map.mjs'
import {controller} from './foreign.mjs'

function available(s,type){
  return s.civic.forces.groups.filter(g=>!g.order&&!(g.lockUntil>s.turn)&&!(g.engineeringUntil>s.turn)&&
    g.units.some(u=>u.hp&&(!type||u.type===type)))
}
function militia(s,[n],{city}){
  laborOrder(s,{kind:'Recruit',body:{city:city.id,count:n*100}})
  const home=s.civic.cities[city.id]
  home.militia=(home.militia??0)+n
  return city.id+' 动员 '+n+' 支百人民兵，计入在役与本地防御'
}
function protectConvoy(s,[duration]){
  const m=s.freight.shipments.find(t=>t.status==='moving'&&!t.trade&&!t.sea&&!t.protection)
    ??s.civic.migrations.find(t=>t.left&&!t.protection)
  if(!m)throw Error('缺少可护送的撤离车队')
  m.protection={until:s.turn+duration,charges:1}
  return '护送 '+(m.id??m.shipmentId)+'，六回合内抵消一次迟滞'
}
function march(s,g,target,meta){
  maneuver.order(s,{action:'move',city:meta.city.id,group:g.id,target:point(s,target)},meta.receiptId+'/'+g.id)
  g.order.source=meta.choice
}
function orderSouth(s,[n],meta){
  const declaration=s.civic.foreign.actions.find(a=>a.id==='WAR'&&a.eventBasis===meta.choice)
  if(!declaration)throw Error('需要同期宣战议案')
  const dest=meta.e.places.at(-1)
  if(controller(s,dest)!==meta.actor)throw Error('南线集合点已易手')
  const groups=available(s).filter(g=>g.at!==dest&&g.units.some(u=>u.hp&&['CAV','GUARD','INF'].includes(u.type))).slice(0,n)
  if(groups.length<n)throw Error('预备队不足')
  for(const g of groups){
    march(s,g,dest,meta)
    g.order.declaration=declaration.key
  }
  return '宣战获准后南调至 '+dest+' · '+groups.map(g=>g.id).join('、')
}
function sight(s,[amount,duration],{key,choice}){
  const m=s.civic.maneuver
  ;(m.scouting??=[]).push({amount,both:key==='sightBoth',until:s.turn+duration})
  if(choice==='A25.A')return {text:'本方视距 +'+amount+'，持续 '+duration+' 回合',until:s.turn+duration}
  return (key==='sightBoth'?'双方':'本方')+'视距 '+amount+'，持续 '+duration+' 回合'
}
function rest(s,[n],{key}){
  const g=available(s,key==='restCav'?'CAV':'GUARD')[0]
  if(!g)throw Error('无可调动的骑兵或守军')
  g.lockUntil=s.turn+n
  g.status=key==='restCav'?'整休':'驻守'
  return g.id+' '+g.status+'至第 '+g.lockUntil+' 回合'
}
export const fieldActions={militia,protectConvoy,orderSouth,sightBoth:sight,restCav:rest,lockGuard:rest}
import {traffic} from './traffic.mjs'
import {moveExhibit} from './freight.mjs'
function boostNorth(s,[bonus,duration],meta){
  const net=s.civic.network,roads=[...traffic(s.map,s.turn,s.sky,net).roads.values()]
    .filter(r=>r.ends.some(k=>meta.e.places.includes(k)&&controller(s,k)===meta.actor)).map(r=>r.id)
  if(!roads.length)throw Error('北线已失去接驳点')
  ;(net.gateRules??=[]).push({choice:meta.choice,roads,from:s.turn,until:s.turn+duration,bonus})
  return {text:'北线 '+roads.length+' 条道路增容 '+bonus+'，持续 '+duration+' 回合',until:s.turn+duration}
}
function reserveDelay(s,[n]){
  const g=available(s,'INF')[0]
  if(!g)throw Error('无可暂缓的增援队')
  g.lockUntil=s.turn+n
  return g.status=g.id+' 暂缓增援 '+n+' 回合'
}
function recall(s,[n],meta){
  const seat=s.civic.finance.seat,records=s.civic.maneuver.returns??={}
  if(controller(s,seat)!==meta.actor||s.blocked.includes(seat))throw Error('集结地失守')
  const shipments=[]
  const home=point(s,seat)
  for(const g of available(s).filter(g=>g.at&&g.at!==seat).sort((a,b)=>hexDistance(a.position,home)-hexDistance(b.position,home))){
    try{march(s,g,seat,meta)}catch{continue}
    const key='return/'+g.order.id
    g.order.returnKey=key
    records[key]={group:g.id,source:g.at,target:seat,turn:s.turn,choice:meta.choice}
    shipments.push(key)
    if(shipments.length===n)break
  }
  if(shipments.length<n)throw Error('可召回编组或通路不足')
  return {text:'召回至 '+seat+' · '+shipments.map(id=>records[id].group).join('、'),shipments}
}
function armGuard(s,[n]){
  const guards=available(s,'GUARD').flatMap(g=>g.units.filter(u=>u.hp&&u.type==='GUARD')).slice(0,n)
  if(guards.length<n)throw Error('缺少守军')
  for(const u of guards){u.reinforced=s.turn;u.morale=Math.min(100,u.morale+5)}
  return '守军换装 · '+guards.map(u=>u.id).join('、')
}
function sendMessengers(s,[n],meta){
  const source=meta.e.places.at(-1),targets=meta.e.places.slice(0,n)
  const runs=targets.map(id=>moveExhibit(s,{...meta,choice:meta.choice+'-'+id},source,id,1,'密函'))
  return {text:runs.map(x=>x.text).join('、'),shipments:runs.flatMap(x=>x.shipments)}
}
Object.assign(fieldActions,{vision:sight,boostNorth,reserveDelay,recall,armGuard,sendMessengers})
import {mobilities} from './mobile-events.mjs'
import {online} from './tower-grid.mjs'
import {improve,relation} from './relations.mjs'
function frostShield(s,[n],{actor,e}){
  const nodes=s.civic.towers.nodes
  const targets=e.places.filter(id=>nodes[id]?.owner===actor&&online(nodes[id],s.turn)&&!nodes[id].frostShield).slice(0,n)
  if(targets.length!==n)throw Error('可包覆的在线己方塔不足')
  for(const id of targets)nodes[id].frostShield=1
  return targets.join('、')+' 各免一次低温凝冻'
}
function withdrawPhases(s,[n]){
  const groups=[]
  for(const g of available(s,'INF')){
    if(!retreat(s,g))continue
    g.lockUntil=s.turn+groups.length
    g.order.deadline=g.lockUntil+6
    g.order.withdrawPhase=groups.length+1
    groups.push(g.id)
    if(groups.length===n)break
  }
  if(groups.length<n)throw Error('撤退路线不足')
  return '依次撤退 · '+groups.join(' → ')
}
function guardDepot(s,[n]){
  const g=available(s,'GUARD').find(g=>s.civic.cities[g.at]?.buildings.DEPOT&&controller(s,g.at)===g.actor)
  if(!g)throw Error('无驻仓守军')
  g.lockUntil=s.turn+n
  s.civic.cities[g.at].guardUntil=g.lockUntil
  return g.status=g.at+' 粮仓留守 · '+g.id
}
function searchFleet(s,[n],{e,actor}){
  const g=available(s).find(g=>e.places.includes(g.at)&&controller(s,g.at)===actor)
  if(!g)throw Error('失联海区没有可用岸勤队')
  const f=s.civic.events.fields
  const missing=f.missingShips??n
  if(!Number.isSafeInteger(missing)||missing<n)throw Error('无待搜船只')
  g.lockUntil=s.turn+n
  f.fleetSearch={port:g.at,unit:g.id,missing,n,until:g.lockUntil}
  return g.status='岸基搜救 · '+g.at+' · '+n+' 回合，放弃本期关税 4'
}
export function fieldTurn(s){
  const f=s.civic.events?.fields,job=f?.fleetSearch
  if(!job||job.done||s.turn+1<job.until)return
  const g=s.civic.forces.groups.find(g=>g.id===job.unit)
  const safe=g?.at===job.port&&g.units.some(u=>u.hp)&&controller(s,job.port)===g.actor
  job.done=s.turn+1
  job.saved=safe?job.n:0
  f.missingShips=job.missing-job.saved
  if(g)g.status=safe?'搜救归航':'搜救中断'
}
function recoverIfLost(s,[ally],{e,city}){
  const f=s.civic.events.fields
  const lost=[...new Set((f.lostModules??[]).map(a=>a.city).filter(id=>id?.startsWith(ally)))]
  if(relation(s,ally).war)throw Error('双方交战')
  if(!lost.length){
    const result=mobilities.evacuate(s,[1],{city,key:'evacuate'})
    f.westernAid={ally,lost,recovered:[],fallback:'保护侨民',turn:s.turn}
    return '无失地，保护侨民 · '+result
  }
  const control=s.civic.foreign.control
  const recovered=lost.filter(id=>control[id]?.admin===ally&&control[id].occupier==='URS'&&
    s.civic.maneuver.armies.URS&&!s.civic.maneuver.armies.URS.some(g=>g.at===id&&g.units.some(u=>u.hp)))
  for(const id of recovered)delete control[id].occupier
  improve(s,ally,1)
  f.westernAid={ally,lost,recovered,at:e.places.at(-1),turn:s.turn}
  return '协调骑士团 · '+(recovered.length?'解除无人驻防的占领 '+recovered.join('、'):'未发现可收复的空防区，仅改善关系')
}
Object.assign(fieldActions,{frostShield,withdrawPhases,hireGuard:militia,guardDepot,searchFleet,recoverIfLost})
import {networkFor} from './roads.mjs'
import {maritime} from './sea.mjs'
function clearOutposts(s,[n],meta){
  const m=s.civic.maneuver
  const list=Object.entries(m.returns??{}).filter(([,r])=>r.choice===meta.choice&&r.turn===s.turn)
  if(new Set(list.map(([,r])=>r.source)).size!==n)throw Error('未收到两处前哨的撤离令')
  for(const [key,r] of list){
    const g=s.civic.forces.groups.find(g=>g.id===r.group&&g.order?.returnKey===key)
    if(!g)throw Error('撤离令已撤销')
    g.home=r.target
    ;(m.vacating??={})[r.source]=key
  }
  return '撤出前哨并变更驻地 · '+list.map(([,r])=>r.source).join('、')
}
function survey(s,[id],{actor,choice}){
  const net=s.civic.network
  const r=maritime(s.map,s.turn,actor,net).routes.find(r=>r.id===id)
  if(!r||r.missing.includes('封港')||!r.ports.some(k=>actor===controller(s,k)))throw Error('没有可用勘测港')
  ;(net.surveys??={})[id]={actor,choice,at:s.turn}
  return id+' 完成测绘，开放仍须满足航标、协定及通航要求'
}
function scoutsLock(s,[n]){
  const g=available(s).find(g=>g.units.some(u=>u.hp&&['EYE','BOW','CAV'].includes(u.type)))
  if(!g)throw Error('无空闲侦察队')
  g.lockUntil=s.turn+n
  return g.status='复核坐标 · '+g.id+' 至 '+g.lockUntil+' 回合'
}
function requireMedical(s,[n],{e,actor,choice}){
  const [target,source]=e.places
  const {net}=networkFor(s),t=traffic(s.map,s.turn,s.sky,s.civic.network)
  const permits=t.permits.filter(p=>p.purpose==='medical'&&p.actor===actor&&p.grantor===controller(s,target))
  if(!permits.length)throw Error('缺少当地医疗许可')
  const path=net.plan(source,target,t.closures,{actor,turn:s.turn,purpose:'medical',cargo:['wounded'],permits})
  if(!path.ok)throw Error('医疗转送通路不可用')
  const queue=s.civic.network.medical??={}
  if(queue[choice])throw Error('救护车已登记')
  queue[choice]={source,target,count:n,turn:s.turn,distance:path.distance,segments:path.segments}
  return '登记医疗转送 '+n+' 班 · '+source+' → '+target+' · '+path.distance+' 格'
}
Object.assign(fieldActions,{clearOutposts,survey,scoutsLock,requireMedical})
