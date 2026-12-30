import rules from './content/v7/objectives.json' with {type:'json'}
import {evaluateObjectives,reviewStatus} from './vendor/dot/history.mjs'
import {foodRequirement} from './vendor/dot/economy.mjs'
import {traffic} from './traffic.mjs'
import {online} from './tower-grid.mjs'
import {controller} from './foreign.mjs'
import {networkFor} from './roads.mjs'
import {localRights} from './transit.mjs'
import {calendarAt} from './turns.ts'

const distinct=items=>new Set(items).size
const delivered=s=>s.freight.shipments.filter(m=>m.receipt?.id&&!m.returning&&m.status==='received')
const effective=(s,t)=>!t.ended&&t.from<=s.turn&&s.turn<t.until
const controlled=(s,id)=>!s.blocked.includes(id)&&controller(s,id)===s.actors[0]
const towers=s=>Object.values(s.civic.towers.nodes).filter(t=>t.owner===s.actors[0]&&online(t,s.turn)).length
const settled=s=>s.civic.migrations.filter(m=>m.receipt)
const producing=c=>c.factory?.lines.some(l=>l.rate>0)

function taxRights(s,id){
  const site=networkFor(s).sites.get(id)
  const r=s.civic.foreign.control[id]??(site&&localRights(site))
  return !!r&&!r.occupier&&r.tax===s.actors[0]
}
// Adjacency is rebuilt at the review instant, including destroyed links and moving terminals.
function connections(s){
  const t=traffic(s.map,s.turn,s.sky,s.civic.network)
  const neighbors=new Map(),gates=new Set(),roads=new Set()
  for(const r of t.roads.values()){
    if(!t.capacity({roadId:r.id})||r.through.some(n=>n!==s.actors[0]))continue
    const [a,b]=r.ends
    if(r.ends.some(k=>s.blocked.includes(k)||s.civic.foreign.control[k]?.occupier))continue
    for(const [from,to] of [[a,b],[b,a]]){
      if(!neighbors.has(from))neighbors.set(from,new Set())
      neighbors.get(from).add(to)
    }
    roads.add(r.id)
    for(const id of [...r.ends,...r.gates])gates.add(id)
  }
  const station=id=>s.freight.moves[id]?s.freight.moves[id].link:id
  const seat=station(s.civic.finance.seat)
  const live=new Set(neighbors.has(seat)?[seat]:[])
  for(const k of live)for(const to of neighbors.get(k))live.add(to)
  return {roads,gates,connected:id=>live.has(station(id))}
}

function warMetrics(s,links){
  const a=s.civic,seat=a.finance.seat,actor=s.actors[0]
  const controlledCities=Object.values(a.cities).filter(c=>controlled(s,c.id))
  const home=Number(controlled(s,seat))
  const capitalSafe=Number(home&&links.connected(seat)&&!a.cities[seat]?.shortage)
  const signed=delivered(s)
  const active=a.foreign.agreements.filter(t=>effective(s,t))
  if(actor==='GAU'){
    const sites=networkFor(s).sites,center=sites.get(seat).row
    const sides=signed.filter(m=>m.cargo==='supply'&&sites.get(m.target)).map(m=>Math.sign(sites.get(m.target).row-center))
    const gear=signed.filter(m=>m.cargo==='gear'&&sites.get(m.target)?.legal!==actor)
    const peace=active.some(t=>t.id==='PEACE'&&(t.guarantor||active.some(p=>p.id==='GUAR'&&p.to===t.to)))
    return {selfRule:home,factories:controlledCities.filter(producing).length,peakTowers:a.review.peakTowers,
      wings:distinct(sides.filter(Boolean)),peaceOrEvac:Number(peace||distinct(gear.map(m=>m.shipmentId))>=2)}
  }
  if(actor==='LEI')return {capitalSafe,towers:towers(s),settled:settled(s).length,
    taxSeats:controlledCities.filter(c=>taxRights(s,c.id)).length,
    resonanceOrWarn:Number(!!a.towers.resonated||a.towers.warnings>=2)}
  if(actor==='VIC'){
    const aid=signed.filter(t=>t.aid)
    const monitor=a.foreign.agreements.some(t=>t.id==='TRUCE'&&t.mediator===actor&&t.from<=s.turn)
    const pledge=a.events.decisions.A06
    const promise=pledge?.evidence.some(e=>a.foreign.actions.some(t=>t.key===e.order&&
      (t.id==='PASS'&&t.status==='签署'||t.id==='AID'&&t.status==='已签收')))??false
    return {seatOpen:home,southRoutes:['B6','B7'].filter(id=>links.gates.has(id)&&controlled(s,id)).length,
      flagship:Number(a.forces.groups.some(g=>g.units.some(u=>u.type==='SHIP'&&u.hp>0))),
      promise:Number(promise),aidOrMonitor:Number(aid.length>=2||monitor)}
  }
  const fulfilled=a.logistics.orders.filter(o=>o.cargo==='supply'&&o.ids.length&&o.ids.every(k=>signed.some(m=>m.shipmentId===k)))
  const rotation=Object.values(a.maneuver.returns??{}).some(r=>r.arrived&&r.choice==='C04.B')
  return {capitalSafe,reserve:a.gov.grants?.reserve??a.events.fields.reserve??5,
    snowPasses:['P2','P3'].filter(id=>links.gates.has(id)&&controlled(s,id)).length,
    frontFactories:controlledCities.filter(c=>producing(c)&&nearBorder(s,c.id)).length,
    rotationOrSupply:Number(rotation||fulfilled.length>=2)}
}
function nearBorder(s,id){
  const {sites,grid}=networkFor(s),c=sites.get(id)
  if(!c)return false
  for(let x=c.col-6;x<=c.col+6;x++)for(let y=c.row-6;y<=c.row+6;y++){
    const region=grid.get(x,y)?.region
    if(region&&region!==s.actors[0])return true
  }
  return false
}

function splitPaths(rows,links){
  const paths=rows.filter(m=>m.segments?.length&&m.segments.every(r=>links.roads.has(r.roadId)))
  for(const m of paths){
    const used=new Set(m.segments.map(seg=>seg.roadId))
    if(paths.some(t=>t.source!==m.source&&t.segments.every(seg=>!used.has(seg.roadId))))return 2
  }
  return paths.length?1:0
}
function promises(s){
  const from=Math.max(1,s.turn-rules[1096].review+1)
  const seen=new Set()
  let fulfilled=0
  for(const t of s.civic.foreign.agreements){
    if(!t.source||!t.parties?.includes(s.actors[0])||t.from>s.turn)continue
    const id=[t.source,t.key,t.id,t.from].join('/')
    const delivery=t.id==='AID'&&delivered(s).find(m=>m.aid&&m.receipt.id===t.source)
    const due=delivery?delivery.receipt.turn:t.ended??t.until
    if(!Number.isSafeInteger(due)||due<from||due>s.turn||seen.has(id))continue
    seen.add(id)
    if(delivery||t.id!=='AID'&&(!t.ended||t.ended>=t.until)&&!t.breached)fulfilled++
  }
  return {due:seen.size,fulfilled}
}

function objective(s,links,cities){
  const a=s.civic,actor=s.actors[0],r=a.review,seat=a.finance.seat
  const signed=delivered(s),agreements=a.foreign.agreements.filter(t=>effective(s,t))
  const homes=settled(s)
  const ok=cities.filter(c=>controlled(s,c.id))
  switch(actor){
    case 'URS':return {supplyPaths:splitPaths(signed.filter(m=>m.target===seat&&m.cargo==='energy'),links)}
    case 'KAZ':{
      const guards=a.forces.groups.filter(g=>r.posts.includes(g.at)).flatMap(g=>g.units).filter(u=>u.hp).length
      return {evacSigned:distinct(homes.filter(m=>m.contract).map(m=>m.contract)),
        frontRatioBP:r.guards?Math.floor(10000*guards/r.guards):0}
    }
    case 'VIC':return {dualCounties:distinct(ok.filter(c=>taxRights(s,c.id)&&c.county).map(c=>c.county))}
    case 'LEI':return {taxSeats:ok.filter(c=>taxRights(s,c.id)).length,liveCycles:liveCycles(s)}
    case 'YEN':return {settled:homes.length,tradeLines:distinct(signed.filter(m=>m.trade&&m.receipt.turn>s.turn-6).map(m=>m.source+'/'+m.target))}
    case 'HIG':return {sharedTurns:r.sharedTurns,autonomyPacts:agreements.filter(t=>t.autonomy).length}
    case 'KZD':return {settled:homes.length,waterMonths:availableMonths(s,ok,'water')}
    case 'SIR':return {contractCities:Math.max(0,...agreements.map(t=>distinct((t.cities??[]).filter(id=>t.families?.[id]).map(id=>t.families[id]))))}
    case 'LAT':return {neutralDelivered:distinct(signed.filter(m=>m.agreement&&a.foreign.agreements.some(t=>t.source===m.agreement&&t.neutralOnly)).map(m=>m.agreement))}
    case 'IBR':{
      const trips=signed.filter(t=>t.sea&&t.trial)
      return {trialRoutes:distinct(trips.filter(x=>trips.some(y=>y.sea===x.sea&&y.source===x.target&&y.target===x.source)).map(t=>t.sea)),winterPorts:r.winterPorts}
    }
    case 'RIM':return {minersSettled:homes.filter(m=>m.miners).length,orePaths:splitPaths(signed.filter(m=>m.cargo==='ore'),links)}
    case 'SAR':return {seals:distinct(agreements.flatMap(t=>t.seals??[])),openConvoys:signed.filter(t=>t.trade&&t.escort===false).length}
    case 'MIN':return {consentingCities:distinct(agreements.filter(t=>t.id==='ALLY').flatMap(t=>t.consentingCities??[])),foodMonths:availableMonths(s,ok,'food')}
    case 'SIE':return {settled:homes.length,cleanEvacTax:Number(r.evacuating&&!r.taxConflict)}
    case 'BOL':return {taxSettled:distinct(a.finance.clearing?.resolvedSites??[]),localSolventMonths:r.solvent}
    case 'COL':return {hospitalTurns:r.hospitalTurns,jointStudies:(a.research.completed??[]).filter(t=>t.joint).length}
    case 'KJE':return {positiveOwners:(a.network.shares??[]).filter(n=>n>0).length,railTrials:signed.filter(m=>m.trial&&m.mode==='rail'&&m.positiveOwners>=3).length}
    case 'SAM':return {onTimeLines:distinct(signed.filter(m=>m.scoutLine&&m.receipt.turn<=m.deadline).map(m=>m.scoutLine)),
      extractions:Object.values(a.maneuver.returns??{}).filter(x=>x.arrived&&x.wasMissing).length,
      noneMissing:Number(!a.forces.groups.some(g=>g.missing))}
  }
}
function liveCycles(s){
  const parent=new Map()
  function root(id){while(parent.has(id))id=parent.get(id);return id}
  let cycles=0
  for(const link of s.civic.towers.links){
    if(link.until<=s.turn||!link.ends.every(id=>s.civic.towers.nodes[id]?.owner===s.actors[0]&&online(s.civic.towers.nodes[id],s.turn)))continue
    const [a,b]=link.ends.map(root)
    if(a===b)cycles++
    else parent.set(a,b)
  }
  return cycles
}
function availableMonths(s,cities,key){
  const need=cities.reduce((n,c)=>n+(key==='food'?foodRequirement(c.population):c.waterDemand??0),0)
  if(!need)return 0
  return Math.floor(cities.reduce((n,c)=>n+(s.ledger.balances[c.id]?.[key]??0),0)/need)
}
import ports from './content/v7/fields.json' with {type:'json'}
function recordModern(s){
  const a=s.civic,r=a.review,actor=s.actors[0],cities=Object.values(a.cities)
  r.stability+=a.stability
  if(actor==='COL'){
    const hospitals=cities.filter(c=>c.buildings.CLINIC)
    const on=hospitals.length&&hospitals.every(c=>controlled(s,c.id)&&s.ledger.balances[c.id].energy>0)
    r.hospitalTurns=on?r.hospitalTurns+1:0
  }
  if(actor==='HIG'){
    const posts=a.forces.groups.filter(g=>g.at&&g.guardSchedule)
    r.sharedTurns=posts.some(g=>posts.some(o=>o.at!==g.at&&o.guardSchedule===g.guardSchedule))?r.sharedTurns+1:0
  }
  if(actor==='SIE'){
    r.evacuating ||= Object.values(s.freight.moves).some(m=>m.phase!=='preparing')
    if(r.evacuating&&a.events.fields.taxClaims>1)r.taxConflict=true
  }
  if(s.turn%6)return
  const served=c=>controlled(s,c.id)&&c.harvest?.turn===s.turn&&!c.shortage&&
    !(s.weather.heating[c.id]?.turn===s.turn&&s.weather.heating[c.id].missing)
  if(actor==='IBR'){
    const month=calendarAt(s.epoch,s.turn).date[1]
    const ids=cities.filter(c=>ports[1096].info[c.id]?.port&&served(c)).map(c=>c.id)
    if(month===12)r.supplied=ids
    if(month<=2&&r.supplied)r.supplied=r.supplied.filter(id=>ids.includes(id))
    if(month===2)r.winterPorts=r.supplied?.length??0
  }
  const rows=Object.values(a.finance.months.at(-1)?.rows??{})
  r.solvent=rows.length&&rows.reduce((n,c)=>n+c.revenue-c.maintenance-c.services-c.payroll,0)>=0?r.solvent+1:0
  r.months.push({stability:r.stability,served:cities.filter(served).length,count:cities.length})
  if(r.months.length>rules[1096].review/6)r.months.shift()
  r.stability=0
}
export function metrics(s){
  const links=connections(s)
  if(s.map===1029)return warMetrics(s,links)
  const {months}=s.civic.review,cities=Object.values(s.civic.cities)
  const sum=key=>months.reduce((n,row)=>n+row[key],0)
  const total=rows=>rows.reduce((n,c)=>n+c.population,0)
  return {meanStability:months.length?sum('stability')/(6*months.length):s.civic.stability,
    servedCityMonths:sum('served'),cityMonths:sum('count'),population:total(cities),
    populationOnLiveRoutes:total(cities.filter(c=>controlled(s,c.id)&&links.connected(c.id))),
    ...promises(s),...objective(s,links,cities)}
}
function status(s,turnCompleted){
  return reviewStatus(rules,{map:s.map,turn:s.turn,turnCompleted,reviewed:s.civic.review.reports.map(x=>x.turn)})
}
function evaluate(s){
  const nation=s.actors[0],map=s.map
  const values=metrics(s)
  return {...evaluateObjectives(rules,{nation,map,metrics:values}),nation,turn:s.turn,metrics:values}
}
export function reviewEnd(s){
  const r=s.civic.review
  if(r.last>=s.turn)return
  if(s.map===1029)r.peakTowers=Math.max(r.peakTowers,towers(s))
  else recordModern(s)
  const point=status(s,true)
  if(point.due)r.reports.push({key:point.reviewKey,...evaluate(s)})
  r.last=s.turn
}
export const review={
  open(s){
    const front=s.actors[0]==='KAZ'?s.civic.forces.groups.filter(g=>nearBorder(s,g.at)):[]
    s.civic.review={last:0,peakTowers:towers(s),months:[],reports:[],stability:0,solvent:0,sharedTurns:0,
      hospitalTurns:0,winterPorts:0,evacuating:false,taxConflict:false,posts:front.map(g=>g.at),guards:front.flatMap(g=>g.units).length}
  },
  view(s){
    const state=status(s,false)
    const nation=s.actors[0],reports=s.civic.review.reports
    const report=reports.at(-1)??evaluate(s)
    const next=s.turn===state.first&&!reports.length?s.turn:
      s.map===1096&&(s.turn-state.first)%72===0&&s.turn>=state.first?s.turn:state.next
    return {stage:state.stage,next,report,all:reports.map(t=>({turn:t.turn,score:t.score})),
      activeAny:rules[1029].rules[nation]?.activeAny,goal:rules[1096].active[nation]?.how,modern:s.map===1096}
  }
}
