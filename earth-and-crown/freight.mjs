import {dispatchHaul,signHaul} from './haul.mjs'
import {earn} from './officers.mjs'
import {networkFor} from './roads.mjs'
import {room,goods} from './production.mjs'
import {relation as bilateral} from './relations.mjs'
import {tradeAccess} from './trade.mjs'
import {borderChecks} from './transit.mjs'
import {moveCommand,moveTurn,options} from './relocation.mjs'
import {sail,sailing,validateChart} from './sea.mjs'
import {tripProfile,traffic,batches,schedule,reroute} from './traffic.mjs'
import {transact} from './vendor/dot/ledger.mjs'
import {createGrid,createPlaceIndex} from './vendor/dot/map.mjs'
import {routing} from './routes.mjs'
import atlas from './atlas.json' with {type:'json'}
import fields from './content/v7/fields.json' with {type:'json'}

import {coastRows} from './coast.mjs'
const maps=new Map()
export function world(map,network){
  const prior=map===1096&&network?.coast?.side==='before'
  const key=prior?'south':map
  if(!maps.has(key)){
    const grid=createGrid(prior?{...atlas[map].grid,rows:coastRows('before')}:atlas[map].grid)
    const sites=createPlaceIndex(atlas[map].cities,map)
    if(map===1096&&!prior)validateChart(grid,sites)
    maps.set(key,{grid,sites,policy:borderChecks(map,atlas[map],grid),net:routing(map,sites,grid)})
  }
  return maps.get(key)
}

export function openingStock(map,authorized){
  const balances={'@cargo':{}}
  for(const site of atlas[map].cities){
    if((!site.isCity&&!fields[map].info[site.id].port)||!authorized(site))continue
    balances[site.id]={...fields[map].info[site.id].storage}
  }
  return balances
}

function requireRule(valid,code){
  if(!valid)throw Error(code)
}
function book(state,id,actions){
  const result=transact(state.ledger,{id,actions})
  requireRule(result.accepted&&!result.replayed,result.reason??'STALE')
  state.ledger=result.state
}
export const freshFreight=()=>({shipments:[],moves:{}})
function allowed(state,account){
  return typeof account==='string'&&!account.startsWith('@')&&!state.blocked?.includes(account)&&Object.hasOwn(state.ledger.balances,account)
}
function access(state){
  return {actor:state.actors[0],turn:state.turn,purpose:'military',permits:traffic(state.map,state.turn,state.sky,state.civic?.network).permits}
}
function civilGates(state){
  const d=state.civic?.events?.decisions
  if(state.map===1096&&state.epoch[0]===1096){
    if(state.actors[0]==='BOL'&&!d?.B14&&!state.civic.finance.claims)return ['BOL01']
    if(state.actors[0]==='SIR'&&!d?.B15&&!state.civic.logistics.witness)return ['SIR02']
  }
  if(state.map!==1029||!d)return []
  const sites=d.C07?['P7']:d.C11?.choice==='C11.A'?['B3']:d.C11?['B2','B5']:[]
  return sites.filter(k=>!state.civic.foreign.control[k]?.occupier)
}
function road(state,source,target,via){
  if(via!=null){
    requireRule(civilGates(state).includes(via),'NO_RIGHT')
    if(via==='SIR02'){
      if(source!=='SIR01'||target!=='SIR02'||state.civic.logistics.witness)throw Error('须由沃尔西尼前往七丘城，限一份传票')
      return road(state,source,target)
    }
    if(via==='BOL01'){
      if(state.civic.finance.claims)throw Error('本次通关已有在办税单')
      const legs=[road(state,source,via),road(state,via,'BOL02'),road(state,'BOL02',target)]
      return {distance:legs.reduce((sum,r)=>sum+r.distance,0),segments:legs.flatMap(r=>r.segments)}
    }
    const a=road(state,source,via),b=road(state,via,target)
    if(!a.segments.length||!b.segments.length||a.segments.at(-1).roadId===b.segments[0].roadId)
      throw Error('该道口需要原路折返，请改选其他站点')
    return {distance:a.distance+b.distance,segments:[...a.segments,...b.segments]}
  }
  const {net}=networkFor(state)
  const roads=traffic(state.map,state.turn,state.sky,state.civic?.network)
  let closures=roads.closures
  if(state.civic?.finance?.detour){
    const avoid=[...roads.roads.values()].filter(r=>r.ends.some(k=>['BOL01','BOL02'].includes(k))).map(r=>r.id)
    closures={...closures,closedRoads:[...closures.closedRoads,...avoid]}
  }
  const route=net.plan(source,target,closures,access(state))
  requireRule(route.ok,route.reason)
  return route
}
function terminals(state,source,target,address){
  requireRule(['site','mobile'].includes(address),'CORRUPT')
  if(address==='site')requireRule(options(state.map).includes(target),'CORRUPT')
  const origin=state.freight.moves[source]
  const destination=state.freight.moves[target]
  if(origin&&!origin.link)throw Error('行城未接驳，不能发车')
  return {start:origin?.link??source,
    station:address==='mobile'&&destination?.phase==='docked'?destination.link:target}
}
import {grainPurpose,signGrain} from './grain-court.mjs'
export function quoteTrip(state,body){
  const purpose=grainPurpose(state,body)
  const {source,target,quantity}=body
  if(body.cargo!=='med'&&state.civic?.network?.medOnly?.sites.some(id=>id===source||id===target))throw Error('仅限医疗物资')
  requireRule(allowed(state,source)&&allowed(state,target),'NO_RIGHT')
  requireRule(source!==target&&Number.isSafeInteger(quantity)&&quantity>=1&&quantity<=12,'CORRUPT')
  const cargo=body.cargo??'supply'
  requireRule(['supply','energy','food','med'].includes(cargo),'CORRUPT')
  requireRule(state.ledger.balances[source][cargo]>=quantity,'NO_STOCK')
  const {start,station}=terminals(state,source,target,body.address??'mobile')
  const mode=body.mode??'road'
  if(body.via!=null&&(mode!=='road'||cargo==='supply'))throw Error('战后道口只办民用公路货运')
  if(mode==='sea'){
    const {id,distance,days,rounds,capacity,path}=sailing(state,source,target)
    const used=state.freight.shipments.filter(s=>s.sea===id&&s.created===state.turn).reduce((n,s)=>n+s.quantity,0)
    requireRule(used+quantity<=capacity,'CAPACITY')
    return {...(purpose?{purpose}:{}),distance,days,rounds,capacity:capacity-used,railTiles:0,parts:[quantity],
      segments:[],path:Array.isArray(path)?path.map(p=>p.slice()):[]}
  }
  const route=road(state,start,station,body.via)
  requireRule(['road','rail'].includes(mode),'CORRUPT')
  const conditions=traffic(state.map,state.turn,state.sky,state.civic?.network)
  const parts=batches(route,quantity,conditions,mode)
  const profile=tripProfile(route,conditions,mode)
  const fast=mode==='road'&&cargo!=='supply'&&route.segments.find(k=>state.civic.network?.fastTrade?.includes(k.roadId))
  if(fast&&!state.civic.foreign.control.P7?.occupier){
    const lead=route.segments.slice(0,route.segments.indexOf(fast)).reduce((n,k)=>n+k.length,0)
    profile.rounds=Math.max(Math.floor(lead/6)+1,profile.rounds-2)
  }
  const segments=route.segments.map(leg=>({
    roadId:leg.roadId,from:leg.from,to:leg.to,length:leg.length,
    capacity:conditions.capacity(leg,mode),rail:Boolean(conditions.rail(leg)),
    closed:conditions.capacity(leg,mode)<=0,
    path:leg.path.map(p=>p.slice())
  }))
  const path=(route.path??segments.flatMap((seg,i)=>i?seg.path.slice(1):seg.path)).map(p=>p.slice())
  return {...(purpose?{purpose}:{}),distance:route.distance,...profile,rounds:profile.rounds+parts.length-1,capacity:Math.min(12,...route.segments.map(leg=>conditions.capacity(leg,mode))),parts,segments,path}
}
function load(state,source,target,quantity,issued,cargo='supply',mode='road',address='mobile',via){
  const {start,station}=terminals(state,source,target,address)
  const sea=mode==='sea'?sailing(state,source,target):null
  const route=sea?{segments:[],distance:sea.distance}:road(state,start,station,via)
  const shipments=state.freight.shipments
  const sequence=shipments.length+1
  const parts=batches(route,quantity,traffic(state.map,state.turn,state.sky,state.civic?.network),mode)
  const receiver=issued?'@issue/'+target:target
  if(issued)state.ledger.balances[receiver]??={}
  return parts.map((amount,i)=>{
    const shipmentId='S'+(shipments.length+1)
    const trial=sea&&state.civic?.network?.trials?.[sea.id]
    const voyage=sea?{sea:sea.id,...(trial?.until>state.turn&&trial.actor===state.actors[0]?{trial:trial.start}:{}),days:sea.days,daysLeft:sea.days,path:sea.path}:{}
    shipments.push({...voyage,...(via?{via}:{}),station,address,shipmentId,source,target,receiver,quantity:amount,cargo,batch:i+1,sequence,
      mode,stage:'road',priority:cargo==='food'?0:1,totalTravel:0,wait:'',
      created:state.turn,segments:route.segments,distance:route.distance,pathIndex:0,
      status:route.distance?'moving':'arrived',receipt:null})
    return shipmentId
  })
}

function dispatch(state,commandId){
  const order=state.commands[commandId]
  requireRule(order?.status==='locked'&&order.actor===state.actors[0],'PREREQUISITE')
  const actions=[],ids=[]
  for(const [i,line] of order.proposal.reservations.entries()){
    requireRule(allowed(state,line.target),'NO_RIGHT')
    actions.push({...order.actions[i],type:'consume',to:'@cargo'})
    ids.push(...load(state,line.account,line.target,line.quantity,true))
  }
  book(state,'dispatch/'+commandId,actions)
  order.status='dispatched'
  return {status:'装车',ids}
}

export function operate(state,request,id){
  const {kind,body}=request
  if(kind==='Move'||kind==='CancelMove')return moveCommand(state,networkFor(state),request,id)
  if(kind==='Dispatch')return dispatch(state,body.commandId)
  if(kind==='Send'){
    const {purpose}=quoteTrip(state,body)
    const {source,target,quantity}=body
    const cargo=body.cargo??'supply'
    const reserve={account:source,key:cargo,quantity,reservation:id}
    book(state,id,[{...reserve,type:'reserve'},{...reserve,type:'consume',to:'@cargo'}])
    if(['BOL01','SIR02'].includes(body.via)&&state.freight.shipments.some(m=>m.via===body.via))throw Error('已受理该批车队')
    const ids=load(state,source,target,quantity,false,cargo,body.mode,body.address,body.via)
    if(purpose)for(const shipment of ids)(state.civic.finance.court.freight??={})[shipment]=purpose
    return {status:'发车',ids}
  }
  const item=state.freight.shipments.find(s=>s.shipmentId===body.shipmentId)
  requireRule(item,'PREREQUISITE')
  if(item.aid)throw Error('请在外交面板签收')
  if(item.trade)throw Error('请在贸易账本操作')
  const {shipmentId,quantity,cargo}=item
  if(item.custody)throw Error('手稿扣留中，待通行许可或恢复控制')
  if(kind==='Reroute'&&!item.sea&&['paused','moving'].includes(item.status)){
    reroute(state,item,networkFor(state).net,access(state))
    return {status:'改道',shipmentId,distance:item.distance}
  }
  if(kind==='Pause'&&item.status==='moving'){
    item.status='paused'
    return {status:'暂停',shipmentId}
  }
  if(kind==='Resume'&&item.status==='paused'){
    if(item.coastHold){
      sailing(state,item.source,item.target)
      item.status=item.coastHold==='arrived'?'arrived':'moving'
      item.wait=''
      delete item.coastHold
    }else item.status='moving'
    return {status:'续行',shipmentId}
  }
  requireRule(kind==='Receive'&&item.status==='arrived'&&!item.receipt,'PREREQUISITE')
  if(item.haul)return signHaul(state,item,id)
  if(item.exhibit){
    const asset=state.freight.exhibits[item.exhibit]
    if(!asset.ids.includes(shipmentId)||asset.received+quantity>asset.count||state.civic.foreign.control[item.target]?.occupier)
      throw Error('展品清单或接收权限失效')
    asset.received+=quantity
    if(asset.received===asset.count)asset.arrived=state.turn
    item.status='received'
    item.receipt={id,turn:state.turn,quantity,receiver:item.target}
    return {status:'已签收 '+asset.title,shipmentId}
  }
  if(item.sea){
    sailing(state,item.source,item.target)
  }
  const destination=state.freight.moves[item.target]
  const receiver=item.address==='site'&&destination&&destination.phase!=='preparing'?destination.siteId:item.receiver
  if(item.address==='mobile'&&destination&&destination.phase!=='preparing'){
    requireRule(destination.link&&item.station===destination.link,'PREREQUISITE')
  }
  const receivingCity=state.civic?.cities[receiver]
  if(receivingCity&&room(state,receivingCity)<quantity*goods[cargo].weight)throw Error('仓容不足，待卸货')
  book(state,'delivery/'+shipmentId,[{type:'transfer',account:'@cargo',to:receiver,key:cargo,quantity}])
  item.status='received'
  item.receipt={id,turn:state.turn,quantity,receiver}
  if(cargo==='food'&&state.civic?.finance?.court)signGrain(state,item)
  const mission=state.civic?.logistics?.orders.find(t=>!t.rewarded&&t.team&&t.ids.includes(shipmentId))
  if(mission){
    const team=state.civic.forces.groups.find(g=>g.id===mission.team)
    if(team)earn(state,team,2,'signed_delivery')
    mission.rewarded=true
  }
  return {status:'签收',shipmentId,receiver,quantity}
}

// Follow a city only via a confirmed road connection. Finish the old journey first.
function forward(state,item){
  const m=state.freight.moves[item.target]
  if(!m||m.phase==='preparing'||item.address==='site'||!['arrived','waiting'].includes(item.status))return
  if(!m.link){
    item.status='waiting'
    item.wait='城体尚未接驳'
    return
  }
  if(item.station===m.link)return
  let route
  try{route=road(state,item.station,m.link)}
  catch{item.status='waiting';item.wait='接驳站不可达';return}
  item.station=m.link
  item.distance=route.distance
  item.pathIndex=0
  item.segments=route.segments
  item.status=route.distance?'moving':'arrived'
  item.stage='road'
  item.wait=''
}
export function travel(state){
  dispatchHaul(state,load)
  if(state.freight.shipments.some(m=>m.status==='reserved'))shipReserved(state)
  if(Object.keys(state.freight.moves).length)moveTurn(state,networkFor(state))
  if(state.freight.shipments.some(s=>s.status==='moving'&&!s.sea)){
    const {grid,policy}=networkFor(state)
    const permit=access(state)
    const custody=state.civic?.foreign?.control??{}
    schedule(state,(segment,offset,item)=>{
      if(item.choice==='A39.A'||['A41.A','A44.A'].includes(item.exhibit)){
        const road=traffic(state.map,state.turn,state.sky,state.civic.network).roads.get(segment.roadId)
        const lost=road.ends.find(id=>custody[id]?.occupier&&custody[id].occupier!==state.actors[0])
        if(item.choice==='A39.A'&&lost)return false
        if(item.exhibit==='A44.A'&&lost){
          item.status='captured'
          item.captured={at:lost,actor:custody[lost].occupier,turn:state.turn}
          state.freight.exhibits[item.exhibit].capture=item.captured
          return false
        }
        if(item.exhibit==='A41.A'){
          if(lost){
            const actor=custody[lost].occupier
            const passage=bilateral(state,actor).active.some(r=>r.id==='PASS'&&(r.grantor??r.to)===actor&&(!r.beneficiary||r.beneficiary===state.actors[0])&&
              (!r.cells||r.cells.length&&segment.path.every(p=>r.cells.includes(p.join(',')))))
            if(!passage){
              item.custody??={site:lost,actor,since:state.turn}
              return false
            }
          }
          if(item.custody){item.released=state.turn;delete item.custody}
        }
      }
      if(item.trade)return tradeAccess(state,item,segment,offset)
      const path=segment.path.slice(offset)
      const request=segment.withdraw?{...permit,withdrawing:true}:{...permit}
      if(item.aid){
        const r=bilateral(state,item.aid)
        if(r.war||r.embargo)return false
        request.permits=[...permit.permits,{actor:state.actors[0],purpose:'military',map:state.map,grantor:item.aid,permitUntil:state.turn}]
      }
      const check=policy(request,grid.get(...path[0]),grid.get(...path.at(-1)))
      return !check.audit(path).length
    })
  }
  for(const item of state.freight.shipments){
    const vow=state.civic?.network?.medOnly
    if(vow&&!vow.breach&&item.sequence>vow.prior&&item.totalTravel>0&&item.cargo!=='med'&&!item.trade&&
      vow.sites.some(k=>item.source===k||item.target===k)){
      vow.breach={turn:state.turn,shipmentId:item.shipmentId}
      state.civic.gov.ballotPenalty=4
    }
    if(item.sea&&item.status==='moving')sail(state,item)
    if(!item.trade)forward(state,item)
  }
}

export function transportView(state){
  const locked=Object.values(state.commands).filter(c=>c.status==='locked')
  const shipments=state.freight.shipments.map(({segments,path,...item})=>{
    let offset=item.pathIndex
    let position=path?.[offset]
    for(const leg of segments){
      if(offset<=leg.length){
        position=leg.path[offset]
        break
      }
      offset-=leg.length
    }
    if(!position){
      const station=networkFor(state).sites.get(item.station)
      position=[station.col,station.row]
    }
    return {...item,position}
  })
  return structuredClone({turn:state.turn,shipments,...(civilGates(state).length?{civilGates:civilGates(state)}:{}),
    held:locked.map(c=>({commandId:c.id,quantity:c.proposal.quantity})),
    inTransit:Object.values(state.ledger.balances['@cargo']).reduce((a,b)=>a+b,0),
    received:shipments.reduce((n,s)=>n+(s.haul?0:s.receipt?.quantity??0),0)})
}

// Reservations and manifested cargo refer to the same physical batch.
export function queueLoad(s,meta,target,cargo,quantity,issued=false){
  const source=meta.city.id
  const rights=s.civic.foreign.control[target]??networkFor(s).sites.get(target)?.rights
  if(!rights||(rights.occupier??rights.admin)!==s.actors[0]||(!issued&&!allowed(s,target)))throw Error('NO_RIGHT')
  if(s.freight.moves[source]&&!s.freight.moves[source].link)throw Error('发货城未接驳')
  const start=s.freight.shipments.length
  const ids=load(s,source,target,quantity,issued,cargo)
  const actions=s.freight.shipments.slice(start).map(m=>{
    const reservation=meta.receiptId+'/'+m.shipmentId
    m.hold={account:source,key:cargo,quantity:m.quantity,reservation}
    m.status='reserved'
    m.choice=meta.choice
    return {...m.hold,type:'reserve'}
  })
  book(s,actions[0].reservation+'/hold',actions)
  return ids
}
function shipReserved(s){
  const roads=traffic(s.map,s.turn,s.sky,s.civic.network)
  for(const m of s.freight.shipments){
    if(m.status!=='reserved')continue
    const lost=[m.source,m.target].some(id=>s.civic.foreign.control[id]?.occupier&&s.civic.foreign.control[id].occupier!==s.actors[0])
    if(lost){
      book(s,m.hold.reservation+'/release',[{...m.hold,type:'release'}])
      m.status='cancelled'
      m.wait='控制权变更，解除预留'
      for(const job of s.civic.events.delayed)if(job.shipments.includes(m.shipmentId))job.wait='运单撤销'
      continue
    }
    if(m.segments.some(leg=>!roads.capacity(leg))){m.wait='封路，仍在预留';continue}
    book(s,m.hold.reservation+'/send',[{...m.hold,type:'consume',to:'@cargo'}])
    m.status=m.distance?'moving':'arrived'
    m.wait=''
  }
}

// Unique non-fungible exhibits travel on regular wagons and never enter food or supply stocks.
export function moveExhibit(s,meta,source,target,count,title){
  if([source,target].some(id=>(s.civic.foreign.control[id]??networkFor(s).sites.get(id)?.rights)?.admin!==meta.actor||
    s.civic.foreign.control[id]?.occupier))throw Error('接驳点失守')
  const assets=s.freight.exhibits??={}
  if(assets[meta.choice])throw Error('已装车')
  const ids=load(s,source,target,count,false,title)
  assets[meta.choice]={source,target,title,count,ids,received:0}
  for(const item of s.freight.shipments.slice(-ids.length))item.exhibit=meta.choice
  return {text:title+' '+count+' 箱 · '+source+' → '+target+' · '+ids.join('、'),shipments:ids}
}
