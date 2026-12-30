import catalog from './content/v7/network.json' with {type:'json'}
import rules from './content/v7/traffic.json' with {type:'json'}
import {splitCapacity} from './vendor/dot/map.mjs'

const routes=new Map()
export function traffic(map,turn,sky,network){
  const data=catalog[map],policy=rules[map]
  if(!routes.has(map)){
    routes.set(map,new Map(data.roads.map(r=>[r.id,r])))
  }
  const roads=network?.version?new Map(routes.get(map)):routes.get(map)
  const closures={map,closedRoads:[...(sky?.roads??[])],closedGates:[]}
  const adjustments=new Map()
  for(const rule of network?.gateRules??[]){
    if(rule.from>turn||rule.until<=turn)continue
    for(const id of rule.roads){
      if(rule.clearSnow)closures.closedRoads=closures.closedRoads.filter(k=>k!==id)
      const a=adjustments.get(id)??{bonus:0}
      if(rule.limit)a.limit=rule.limit
      if(rule.light)a.light=true
      if(rule.closed)a.closed=true
      a.bonus+=rule.bonus??0
      adjustments.set(id,a)
    }
  }
  for(const [id,a] of adjustments)if(a.closed)closures.closedRoads.push(id)
  for(const edge of Object.values(network?.edges??{})){
    roads.set(edge.id,edge)
    if(edge.closed)closures.closedRoads.push(edge.id)
  }
  const limits=new Map(),damage=new Map()
  for(const change of policy.changes){
    if(turn<change.start||turn>change.until)continue
    if(change.gate)closures.closedGates.push(change.gate)
    if(!change.road)continue
    if(!roads.has(change.road))throw Error('未知道路 '+change.road)
    if(change.closed)closures.closedRoads.push(change.road)
    if(change.damage!=null)damage.set(change.road,change.damage)
    if(change.capacity!=null)limits.set(change.road,change.capacity)
  }
  for(const e of Object.values(network?.edges??{})){
    if(e.parent&&(closures.closedRoads.includes(e.parent)||roads.get(e.parent)?.gates.some(g=>closures.closedGates.includes(g))))closures.closedRoads.push(e.id)
  }
  const blocked=r=>closures.closedRoads.includes(r.id)||r.gates.some(g=>closures.closedGates.includes(g))
  function rail(segment){
    if(network?.coast?.side==='before')return 0
    const road=roads.get(segment.roadId)
    return !segment.withdraw&&!blocked(road)&&(damage.get(road.id)??0)<50?road.rail:0
  }
  const adjustment=(network?.adjustments??[]).reduce((sum,a)=>sum+(a.from<=turn&&turn<a.until?a.amount:0),0)
  function capacity(segment,mode='road'){
    const r=roads.get(segment.roadId)
    const change=adjustments.get(r.id)
    if(!change?.light&&mode==='rail'&&rail(segment))return rail(segment)*catalog.rail.capacity+(network?.railBonus??0)
    const limit=change?.limit??Math.min(r.capacity,limits.get(r.id)??r.capacity)
    if(blocked(r)&&!segment.withdraw)return 0
    const pack=network?.pack
    const share=pack&&turn>=pack.from&&turn<pack.until?100-pack.percent:100
    const total=Math.max(0,Math.floor(limit*share/100)+(change?.bonus??0)+adjustment+(network?.southRoads?.includes(r.id)?network.southBonus:0)+(network?.supplyRoads?.includes(r.id)?1:0))
    const academy=network?.academy
    const extra=academy&&r.ends.some(k=>network.stations?.[k])?Math.floor(total*academy.bonus/100):0
    return change?.light?Math.min(2,total):total+extra
  }
  return {roads,closures,capacity,rail,damage,permits:[...policy.permits,...(network?.permits??[])]}
}

export function tripProfile(route,conditions,mode){
  let rounds=0,tiles=0,train=false,railTiles=0
  for(const segment of route.segments){
    const onTrack=mode==='rail'&&!!conditions.rail(segment)
    if(train!==onTrack){
      rounds+=Math.ceil(tiles/(train?15:6))+1
      tiles=0
      train=onTrack
    }
    tiles+=segment.length
    if(train)railTiles+=segment.length
  }
  rounds+=Math.ceil(tiles/(train?15:6))+(train?1:0)
  if(mode==='rail'&&!railTiles)throw Error('NO_RAIL')
  return {railTiles,rounds}
}
export function batches(route,quantity,conditions,mode='road'){
  const limit=Math.min(12,...route.segments.map(s=>conditions.capacity(s,mode)))
  if(limit<1)throw Error('NO_PATH')
  return splitCapacity(quantity,limit)
}

function compare(a,b){
  return b.priority-a.priority||a.created-b.created||a.sequence-b.sequence||a.batch-b.batch
}
export function currentLeg(item){
  let offset=item.pathIndex
  for(const leg of item.segments){
    if(offset<leg.length)return {leg,offset}
    offset-=leg.length
  }
}
// Keep consecutive waits on one physical road separate from unrelated delays.
export function waitAt(previous,road,turn){
  if(previous?.road===road&&previous.turn===turn)return previous
  const consecutive=previous?.road===road&&previous.turn===turn-1
  return {road,turn,count:consecutive?previous.count+1:1}
}
export function onLane(road,places){
  return !!road&&[...road.ends,...road.gates].some(id=>places.includes(id))
}
export function queuedHere(s,places){
  const {roads}=traffic(s.map,s.turn,s.sky,s.civic.network)
  const matches=q=>q?.count>=2&&q.turn>=s.turn-1&&onLane(roads.get(q.road),places)
  return s.civic.migrations.some(m=>!m.receipt&&m.left&&m.wait&&matches(m.stall))||
    s.freight.shipments.some(m=>m.status==='moving'&&m.wait&&matches(s.civic.network.stalls?.[m.shipmentId])&&
      currentLeg(m)?.leg.roadId===s.civic.network.stalls[m.shipmentId].road)
}
export function schedule(state,authorized){
  const {shipments}=state.freight
  const active=shipments.filter(s=>s.status==='moving'&&!s.sea).sort(compare)
  if(!active.length)return
  const conditions=traffic(state.map,state.turn,state.sky,state.civic?.network)
  const reserved=new Map()
  const relief=state.civic?.logistics?.priority,priority=new Set()
  if(relief?.slots){
    for(const item of active){
      if(priority.size>=relief.slots)break
      if(item.priority!==0||relief.batches.includes(item.shipmentId))continue
      const road=currentLeg(item)?.leg.roadId
      if(onLane(conditions.roads.get(road),relief.sites))priority.add(item.shipmentId)
    }
    active.sort((a,b)=>Number(priority.has(b.shipmentId))-Number(priority.has(a.shipmentId)))
  }
  for(const s of active){
    const start=s.pathIndex
    s.wait=''
    if(s.protection?.charges&&s.protection.until>state.turn&&s.delayUntil>state.turn){
      s.protection.charges--;delete s.delayUntil
    }
    if(s.delayUntil>state.turn){s.wait='车队迟滞';continue}
    const checks=state.civic?.network?.inspections
    if(checks&&!s.inspected&&onLane(conditions.roads.get(currentLeg(s)?.leg.roadId),checks.sites)){
      s.inspected=state.turn
      if(s.cargo==='med'&&checks.express>0){checks.express--;checks.used=s.shipmentId}
      else if(s.trade){s.wait='两岸核验 · 等待一期';continue}
    }
    if(s.trade&&state.civic?.network?.tradeUntil>state.turn){s.wait='商队停运';continue}
    if(s.stage==='unload'){
      s.stage='road'
      if(s.pathIndex===s.distance)s.status='arrived'
      continue
    }
    const first=currentLeg(s)
    if(!first)continue
    const train=s.mode==='rail'&&conditions.rail(first.leg)&&!first.offset
    if(train&&s.stage==='road'){
      s.stage='loaded'
      continue
    }
    if(s.stage==='loaded'&&!conditions.rail(first.leg)){
      s.stage='road'
      s.wait='停轨换公路'
      continue
    }
    const onTrack=s.stage==='loaded'
    let budget=onTrack?15:6
    const commerce=s.trade||(!s.hold&&!s.aid&&!s.exhibit&&['food','energy','med'].includes(s.cargo))
    const civic=state.civic
    while(budget>0&&s.pathIndex<s.distance){
      const {leg,offset}=currentLeg(s)
      const rail=s.mode==='rail'&&!!conditions.rail(leg)&&(onTrack||!offset)
      if(onTrack!==rail)break
      if(!authorized(leg,offset,s)){
        s.wait=s.captured?'被截获，等待交涉':'通行许可失效'
        break
      }
      const key=leg.roadId+(rail?'/rail':'')
      const limit=conditions.capacity(leg,rail?'rail':'road')
      const used=reserved.get(key)??0
      const weight=s.weight??s.quantity
      if(!limit||used+weight>limit){
        if(limit&&s.protection?.charges&&s.protection.until>state.turn){
          s.protection.charges--
          s.priority++
        }
        s.wait=!limit?'封路截停':s.priority===0?'民用排队':'等待运力'
        break
      }
      reserved.set(key,used+weight)
      s.reservation={turn:state.turn,roadId:leg.roadId,priority:s.priority,
        created:s.created,shipmentId:s.shipmentId,quantity:s.quantity}
      // Gate benefits apply after permit and capacity checks, once per load, in either direction.
      if(commerce&&civic){
        const road=conditions.roads.get(leg.roadId)
        if(!s.expedited&&civic.network?.fastTrade?.includes(road.id)&&!civic.foreign?.control.P7?.occupier){
          budget+=12
          s.expedited=state.turn
        }
        const tariff=civic.finance?.checkpoint
        if(tariff&&!s.checkpoint&&onLane(road,[tariff.gate])&&!civic.foreign.control[tariff.gate]?.occupier){
          s.checkpoint=state.turn
          tariff.crossed=state.turn
        }
        const open=civic.network?.gateRules?.find(rule=>rule.choice?.startsWith('C11.')&&onLane(road,[rule.gate])&&
          rule.roads.some(roadId=>conditions.capacity({roadId})>0)&&
          state.turn>=rule.from&&!(rule.until<=state.turn))
        if(open&&!s.commercialGate){
          const gate=open.gate,rights=civic.foreign.control[gate]
          const actor=rights?.occupier??rights?.admin??state.actors[0]
          s.commercialGate={gate,actor,turn:state.turn}
          ;(civic.finance.gateFreight??=[]).push({gate,actor,source:s.source,shipment:s.shipmentId,turn:state.turn})
        }
      }
      const delta=Math.min(budget,leg.length-offset)
      s.pathIndex+=delta
      s.totalTravel+=delta
      budget-=delta
    }
    const upcoming=currentLeg(s)
    if(s.pathIndex>start&&priority.has(s.shipmentId)){
      relief.slots--
      relief.batches.push(s.shipmentId)
    }
    if(onTrack&&(!upcoming||!conditions.rail(upcoming.leg)))s.stage='unload'
    else if(!upcoming)s.status='arrived'
    const network=state.civic?.network
    if(network&&s.wait&&upcoming){
      const stalls=network.stalls??={}
      stalls[s.shipmentId]=waitAt(stalls[s.shipmentId],upcoming.leg.roadId,state.turn)
      ;(network.waitTurns??={})[s.shipmentId]=stalls[s.shipmentId].count
    }else if(network?.waitTurns){
      delete network.waitTurns[s.shipmentId]
      delete network.stalls?.[s.shipmentId]
    }
  }
}

// Withdraw to the last actual station before joining an alternative road.
export function reroute(state,item,net,permit){
  const current=currentLeg(item)
  if(!current||current.leg.withdraw)throw Error('PREREQUISITE')
  const {leg,offset}=current
  const conditions=traffic(state.map,state.turn,state.sky,state.civic?.network)
  const closed=net.setClosure(conditions.closures,{kind:'road',id:leg.roadId,closed:true})
  const next=net.plan(leg.from,item.station,closed,permit)
  if(!next.ok)throw Error(next.reason)
  if(item.quantity>Math.min(...next.segments.map(s=>conditions.capacity(s,item.mode))))throw Error('CAPACITY')
  if(offset){
    const path=leg.path.slice(0,offset+1).reverse()
    next.segments.unshift({...leg,withdraw:true,path,length:offset,to:leg.from})
  }
  item.segments=next.segments
  item.distance=offset+next.distance
  item.pathIndex=0
  item.wait=''
  item.stage=item.stage==='loaded'?'unload':'road'
  item.status='moving'
}
