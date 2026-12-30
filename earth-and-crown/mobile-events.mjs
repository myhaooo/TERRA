import {operate} from './freight.mjs'
import {networkFor} from './roads.mjs'
import {residents,capacity,migration,routeFor,onMigrationRoute} from './people.mjs'
import {controller} from './foreign.mjs'

function move(s,[id,prep],meta){
  if(meta.city.id!==id)throw Error('请选择迁城目标 '+id)
  operate(s,{kind:'Move',body:{city:id,percent:80}},meta.receiptId)
  const m=s.freight.moves[id]
  if(m.remaining!==prep||m.load!==4)throw Error('迁城与装载费用不匹配')
  m.orderEvent=meta.choice
  m.cohorts=[Math.floor(m.manifest.population/2),Math.ceil(m.manifest.population/2)]
  return id+' 随行八成居民分两批，准备 '+prep+' 回合，装载与里程共需能源 '+m.fuel
}
export function shelter(s,city,n,target){
  const homes=residents(s).filter(c=>c.id!==city.id&&(!target||c.id===target)&&
    !s.freight.moves[c.id]&&capacity(s,c)>=n&&!s.civic.foreign.control[c.id]?.occupier)
  const sites=networkFor(s).sites,src=sites.get(city.id)
  const distance=c=>Math.abs(src.col-sites.get(c.id).col)+Math.abs(src.row-sites.get(c.id).row)
  const dest=homes.sort((a,b)=>distance(a)-distance(b)).find(c=>routeFor(s,city.id,c.id))
  if(!dest)throw Error('无可抵达的空余住房')
  const r=migration(s,{kind:'Migrate',body:{city:city.id,target:dest.id,count:n}})
  return r.batch+' · '+city.id+' → '+dest.id+' · '+n+' 人'
}
function evacuateCore(s,n){
  const core=s.freight.moves.URS07
  const {grid,net}=networkFor(s),t=traffic(s.map,s.turn,s.sky,s.civic.network)
  const retreat=core.path.slice(0,core.pathIndex+1)
  if(retreat.some(p=>!grid.get(...p).passable||grid.get(...p).region!=='URS'))throw Error('核心城回撤路线受阻')
  const sites=residents(s).filter(c=>!s.freight.moves[c.id]&&capacity(s,c)>=n&&controller(s,c.id)==='URS')
  let best
  for(const site of sites){
    const path=net.plan('URS07',site.id,t.closures,{actor:'URS',turn:s.turn,purpose:'civil',permits:[]})
    if(!path.ok||path.segments.some(x=>x.through.some(id=>id!=='URS')))continue
    if(!best||path.distance<best.path.distance)best={site,path}
  }
  if(!best||core.manifest.population<n)throw Error('无合法接收城或随行居民不足')
  const corridor={via:'URS07',core:core.orderId,roads:best.path.segments.map(x=>x.roadId),length:core.pathIndex+best.path.distance}
  const r=migration(s,{kind:'Migrate',body:{city:'URS07',target:best.site.id,count:n}},corridor)
  core.manifest.population-=n
  return r.batch+' · 核心城 → '+best.site.id+' · '+n+' 人'
}
function evacuate(s,[n],{city,key,choice}){
  if(choice==='B09.B'&&s.freight.moves.URS07?.coreTarget&&s.civic.events.fields.crisisActive)return evacuateCore(s,n*100)
  if(key==='evacuateWorkers'&&city.workforce.factory<n)throw Error('技工不足')
  if(key==='evacuateWorkers'){
    city.workforce.factory-=n
    city.workforce.free+=n
  }
  if(choice==='A40.B')return Array.from({length:n},()=>shelter(s,city,100)).join('、')
  const result=shelter(s,city,key==='evacuateWorkers'?n:n*100)
  if(key==='evacuateWorkers')s.civic.migrations.at(-1).technicians=n
  return result
}
function resettleDelay(s,[n]){
  s.civic.logistics.settleAfter=s.turn+n
  return '第 '+(s.turn+n)+' 回合重开安置队列'
}
function pause(s,[id,n],meta){
  const m=s.freight.moves[id]
  if(!m||!['driving','docking'].includes(m.phase))throw Error('行城未启程或已接驳')
  if(meta.key==='restartDelay')m.restartDelay=n
  else {
    const home=s.civic.cities[id]
    if(meta.choice==='A14.A'&&(!m.old.population||home.workforce.free<=home.fromFree+(home.lockedLabor??0)))throw Error('没有可随行的留守工人')
    m.pauseUntil=s.turn+n
  }
  return id+(meta.key==='restartDelay'?' 接驳后延迟复工 ':' 暂停 ')+n+' 回合'
}
export const mobilities={move,evacuate,resettleDelay,evacuateWorkers:evacuate,pauseCity:pause,restartDelay:pause}

import {types} from './forces.mjs'
import {traffic,onLane} from './traffic.mjs'
import {options} from './relocation.mjs'
function readyTractors(s,n){
  s.civic.logistics.tractor={n,ready:s.turn}
  return n+' 辆牵引车待命，可为一支受阻的车队改道'
}
function repairShip(s,[n],meta){
  if(meta?.choice==='A23.A'&&['V21',meta.city.id].some(id=>controller(s,id)!==meta.actor))throw Error('陆行舰厂失守，保留完工进度')
  const max=types.get('SHIP').hp
  const damaged=s.civic.forces.groups.filter(g=>!g.order).flatMap(g=>g.units).filter(u=>u.type==='SHIP'&&u.hp>0&&u.hp<max).slice(0,n)
  if(damaged.length<n&&meta?.choice==='A23.A')return '无待修舰，改装牵引车 · '+readyTractors(s,2)
  if(damaged.length<n)throw Error('无在役受损陆行战舰')
  for(const u of damaged)u.hp=max
  return '陆行战舰修复 '+damaged.map(u=>u.id).join('、')
}
export function useTow(s,id){
  const held=s.civic.logistics.tractor
  if(!held||held.used)throw Error('无可用牵引车')
  const text=tow(s,[held.n],{choice:'A23',receiptId:id})
  held.used=s.turn
  return text
}
function tow(s,[n],meta){
  const truck=s.freight.shipments.find(m=>m.wait&&m.status==='moving'&&!m.trade&&!m.aid&&!m.sea&&!m.towed)
  if(!truck&&meta.choice==='A23.B')return readyTractors(s,n)
  if(!truck)throw Error('缺少受阻车队')
  operate(s,{kind:'Reroute',body:{shipmentId:truck.shipmentId}},meta.receiptId)
  truck.towed=s.turn
  ;(s.civic.network.adjustments??=[]).push({amount:-n,from:s.turn,until:s.turn+1,choice:meta.choice})
  return '动用 '+n+' 辆牵引车改道 '+truck.shipmentId
}
function pathVia(s,from,via,target,purpose){
  const t=traffic(s.map,s.turn,s.sky,s.civic.network)
  const {net}=networkFor(s)
  const plan=(a,b)=>net.plan(a,b,t.closures,{actor:s.actors[0],turn:s.turn,purpose,permits:t.permits})
  const legs=via?[plan(from,via),plan(via,target)]:[plan(from,target)]
  if(legs.some(r=>!r.ok))throw Error('中转路线不通')
  const segments=legs.flatMap(r=>r.segments)
  if(segments.some(leg=>!t.capacity(leg)))throw Error('道路封闭')
  const length=legs.reduce((n,r)=>n+r.distance,0)
  return {segments,length,rounds:net.movementRounds(length)}
}
function transfer(s,job){
  const {via,sites}=job,roads=traffic(s.map,s.turn,s.sky,s.civic.network).roads
  const matching=s.civic.migrations.filter(x=>{
    if(x.receipt)return false
    if(job.batch)return x.id===job.batch
    if([x.city,x.via,x.target].some(id=>sites.includes(id)))return true
    if(via&&x.roads?.some(id=>onLane(roads.get(id),sites)))return true
    return x.city===x.target&&!x.roads?.length
  })
  const queued=via&&matching.find(x=>x.stall?.count>=2&&onLane(roads.get(x.stall.road),sites))
  const m=queued||matching[0]
  if(!m)return '等候沿线民车登记'
  job.batch=m.id
  if(!via&&m.target===job.target){
    job.done=s.turn
    return
  }
  if(m.left&&m.started)return '途中车辆抵站后再改派'
  const from=m.left?m.city:m.target
  if(s.blocked.includes(from)||controller(s,from)!==s.actors[0]||s.freight.moves[from])return '起点暂不可调度'
  if(via&&controller(s,via)!==s.actors[0])return '救济所已易手，申请跨区支援'
  const choices=via?residents(s).filter(c=>c.buildings.CLINIC&&beds(s,c)>0):[s.civic.cities[job.target]]
  for(const dest of choices){
    const target=dest?.id
    if(!dest||target===from||s.blocked.includes(target)||s.freight.moves[target]||controller(s,target)!==s.actors[0]||
      capacity(s,dest)+(target===m.target?m.count:0)<m.count)continue
    let path
    try{path=pathVia(s,from,via,target,'civil')}catch{continue}
    if(path.segments.some(r=>r.through.some(id=>id!==s.actors[0])))continue
    Object.assign(m,{redirectFrom:from,target,via,left:Math.max(1,path.rounds),roads:path.segments.map(r=>r.roadId),wait:''})
    delete m.started
    delete m.stall
    Object.assign(job,{target,done:s.turn})
    return
  }
  return via?'救济所无空位或道路不通，申请跨区支援':'格林登暂无可达的空余住房'
}
function transferText(job){
  return (job.batch??'民车')+(job.done?' 改派至 '+job.target+(job.via?' 经 '+job.via:''):' · '+job.wait)
}
function redirect(s,[id],{key,e}){
  const via=key==='moveCivilians'?id:null
  const job=s.civic.logistics.referral={via,target:via?null:id,sites:e.places,event:e.id,from:s.turn}
  job.wait=transfer(s,job)
  if(job.wait&&!via&&!s.civic.migrations.find(m=>m.id===job.batch)?.started)throw Error(job.wait)
  return transferText(job)
}
export function retryTransfer(s){
  const job=s.civic.logistics.referral
  if(!job||job.done)return
  job.wait=transfer(s,job)
  if(job.done)s.civic.events.decisions[job.event].evidence.push({text:'第 '+s.turn+' 回合 · '+transferText(job)})
}
function split(s,args,{e}){
  const list=s.freight.shipments
  const item=list.find(m=>!m.haul&&m.status==='moving'&&m.quantity>=2&&!m.pathIndex&&!m.aid&&!m.trade&&!m.exhibit&&!m.choice&&!m.sea)
  if(!item)throw Error('须有未离站的两份以上普通货物')
  const via=args[0]==='branch'?e.places.slice(0,2):args
  const paths=via.map(id=>pathVia(s,item.source,id,item.station,'military'))
  if(JSON.stringify(paths[0].segments)===JSON.stringify(paths[1].segments))throw Error('分流路线重合')
  const other={...item,shipmentId:'S'+(list.length+1),sequence:list.length+1,quantity:Math.floor(item.quantity/2)}
  item.quantity-=other.quantity
  list.push(other)
  for(const [index,m] of [item,other].entries()){
    const p=paths[index]
    if(p.segments.some(r=>r.capacity<m.quantity))throw Error('分路运量不足')
    Object.assign(m,{via:via[index],segments:p.segments,distance:p.length})
  }
  return '分流 '+item.shipmentId+'、'+other.shipmentId+' 经 '+via.join('、')
}
function repairCity(s,[target],{e,actor,choice}){
  const id=target==='local'?e.places.find(k=>options(s.map).includes(k)):target
  const damage=s.weather.damage[id]
  if(controller(s,id)!==actor||s.blocked.includes(id))throw Error('城体不在本方控制下')
  if(choice==='A32.A'&&s.freight.moves[id]&&(!damage||damage.hull>=100)){
    const m=s.freight.moves[id]
    m.inspected=s.turn
    m.slowed=false
    delete m.speedLimit
    return id+' 履带检修完毕，恢复正常速度'
  }
  if(!damage||damage.hull>=100)throw Error('无可修复的受损城体')
  damage.hull=100
  const m=s.freight.moves[id]
  if(m){m.slowed=false;delete m.speedLimit;m.wait=''}
  return id+' 城体修复至 100%'
}
Object.assign(mobilities,{repairShip,tow,relocate:redirect,moveCivilians:redirect,split,repairCity})

import {laborOrder} from './labor.mjs'
import {capacity as beds} from './logistics.mjs'
function dock(s,[n],{e}){
  const m=e.places.map(id=>s.freight.moves[id]).find(m=>m?.phase==='driving')
  if(!m)throw Error('无正在行驶的行城')
  m.pauseUntil=s.turn+n
  return m.city+' 停靠 '+n+' 回合'
}
function convertTow(s,[n],{e}){
  const teams=s.civic.forces.groups.filter(g=>!g.order).flatMap(g=>g.units)
    .filter(u=>u.type==='TRUCK'&&u.hp&&!u.conversion).slice(0,n)
  if(teams.length<n)throw Error('缺少可改装的运输队')
  for(const u of teams)u.conversion={turn:s.turn,role:'牵引'}
  const net=s.civic.network
  net.southRoads=[...traffic(s.map,s.turn,s.sky,net).roads.values()].filter(r=>r.ends.some(id=>e.places.includes(id))).map(r=>r.id)
  if(!net.southRoads.length)throw Error('南线断联')
  net.southBonus=n
  const factory=residents(s).find(c=>c.workforce.factory>=100&&c.departed+100<=Math.floor(c.monthPopulation/100)&&
    !s.freight.moves[c.id]&&!s.civic.foreign.control[c.id]?.occupier&&residents(s).some(h=>h.id!==c.id&&
    !s.freight.moves[h.id]&&!s.civic.foreign.control[h.id]?.occupier&&capacity(s,h)>=100&&routeFor(s,c.id,h.id)))
  const result=factory?'，转岗钳工 '+evacuate(s,[100],{city:factory,key:'evacuateWorkers'}):'，暂无可安置的邻郡岗位'
  return teams.map(u=>u.id).join('、')+' 转入南线牵引'+result
}
function repatriate(s,[n],{e}){
  const list=s.civic.migrations
  const m=list.find(x=>!x.receipt&&!x.left&&onMigrationRoute(s,x,e.places)&&x.count>=n&&!x.returning)
  if(!m||!s.civic.cities[m.city]||capacity(s,s.civic.cities[m.city])<m.count)throw Error('缺少可返乡人员或住房')
  const route=routeFor(s,m.target,m.city)
  if(!route)throw Error('返乡道路受阻')
  const count=m.count,work=m.research??0,jobs=m.technicians??0
  const base={city:m.target,target:m.city,turn:s.turn,left:Math.max(1,route.rounds),returning:true,receipt:null,
    roads:route.segments.map(leg=>leg.roadId),wait:''}
  for(let i=0;i<n;i++){
    const part=v=>Math.floor(v/n)+Number(i<v%n)
    const row={...base,original:m.id,redirectFrom:base.city,count:part(count),research:part(work),technicians:part(jobs)}
    if(i)list.push({...row,id:'M'+(list.length+1)})
    else Object.assign(m,row)
  }
  return count+' 人分 '+n+' 批返回 '+base.target
}
function register(s,[n]){
  const item=s.freight.exhibits?.['A44.A']
  if(n===1&&item?.arrived&&item.received===item.count&&!item.registered&&!item.capture){
    item.registered=s.turn
    return '登记西关已签收的量床 '+item.ids.join('、')+'，可在下次贸易协定申请中抵扣一笔手续费用'
  }
  const files=s.civic.migrations.filter(m=>m.receipt&&(m.research||m.technicians)&&!m.registered).slice(0,n)
  if(files.length<n)throw Error('尚无已安置的技术转移记录')
  for(const m of files)m.registered=s.turn
  return '登记技术迁移 '+files.map(m=>m.id).join('、')
}
function demobilize(s,[n],{city}){
  return laborOrder(s,{kind:'Demobilize',body:{city:city.id,count:n}}).status
}
function bedsLock(s,[n],{city}){
  if(beds(s,city)<n)throw Error('换俘床位不足')
  const locks=s.civic.logistics.exchangeBeds??={}
  locks[city.id]={count:n,until:s.turn+2}
  return city.id+' 预留换俘床位 '+n+'，两回合后释放'
}
Object.assign(mobilities,{dock,convertTow,repatriate,register,demobilize,bedsLock})

function mobilizeTowns(s,[count],{actor,e}){
  const towns=residents(s).filter(c=>controller(s,c.id)===actor&&c.quota>c.trained&&!c.shortage)
    .sort((a,b)=>Number(e.places.includes(b.id))-Number(e.places.includes(a.id))).slice(0,count)
  if(towns.length<count)throw Error('响应城镇或训练名额不足')
  for(const c of towns)laborOrder(s,{kind:'Recruit',body:{city:c.id,count:1}})
  const g=s.civic.gov
  g.localDefence=[...new Set([...(g.localDefence??[]),...towns.map(c=>c.id)])]
  s.civic.events.fields.ralliedTowns=towns.map(c=>c.id)
  return towns.map(c=>c.id).join('、')+' 各征一名联络员并加入协防'
}
mobilities.mobilizeTowns=mobilizeTowns
