import {traffic} from './traffic.mjs'
import {controller} from './foreign.mjs'
import {networkFor} from './roads.mjs'
import {hexDistance} from './vendor/dot/map.mjs'
import {opponents,point} from './maneuver.mjs'
import {hostile} from './war.mjs'
import {towerChecks} from './tower-actions.mjs'

function affected(s,id){
  const t=traffic(s.map,s.turn,s.sky,s.civic.network)
  const rows=[...t.roads.values()]
  const gates=rows.filter(r=>r.gates.includes(id))
  return gates.length?gates:rows.filter(r=>r.ends.includes(id))
}
function down(s,id){
  const t=traffic(s.map,s.turn,s.sky,s.civic.network)
  return affected(s,id).some(r=>t.capacity({roadId:r.id})<r.capacity)
}
export const gateChecks={
  gateDown:(s,f)=>down(s,'B3')||f.heavyLimit===1,
  gateThreat:(s,f,e)=>e.id==='A29'?
    s.sky.events.some(a=>/塌方|落石|滑坡/.test(a.kind)&&(e.places.includes(a.site)||a.road&&affected(s,'B1').some(r=>r.id===a.road)))||
      opponents(s,false).some(g=>hostile(s,g.actor,g.position)&&hexDistance(point(s,'B1'),g.position)<=6):
    ['A11','A15'].includes(e.id)?
    down(s,e.id==='A11'?'B3':'B4')||opponents(s).some(g=>hostile(s,g.actor,g.position)&&
      (e.id==='A11'?['B3']:e.places).some(id=>hexDistance(point(s,id),g.position)<=6)):
    e.places.some(id=>down(s,id))||towerChecks.threat(s,f,e),
  snow:(s,f,e)=>s.sky.snow>0||(e.id==='A22'?
    s.sky.events.some(x=>e.places.includes(x.site)&&x.kind.includes('雪')):e.places.some(id=>down(s,id)))
}
function rule(s,meta,id,change){
  const roads=affected(s,id)
  if(!roads.length)throw Error('查无该道口')
  if(!roads.some(r=>r.ends.some(site=>controller(s,site)===meta.actor)))throw Error('无道口管辖权')
  if(s.civic.foreign.control[id]?.occupier&&controller(s,id)!==meta.actor)throw Error('道口易手')
  const n=s.civic.network
  const rules=n.gateRules??=[]
  if(change.limit)for(const row of rules)if(row.gate===id&&row.limit)row.until=s.turn
  rules.push({choice:meta.choice,gate:id,roads:roads.map(r=>r.id),from:s.turn,...change})
  n.version++
}
function gate(s,[id,n,duration],meta){
  if(id==='lock')id=meta.e.places[1]
  const until=s.turn+n
  switch(meta.key){
    case 'setGate':
      rule(s,meta,id,{limit:n})
      return id+' 道口运量调整为 '+n
    case 'gateBoost':
      rule(s,meta,id,{bonus:n,until:s.turn+duration})
      return id+' 运量 +'+n+'，持续 '+duration+' 回合'
    case 'lightOnly':
      rule(s,meta,id,{light:true,until})
      return id+' 限行轻车 '+n+' 回合'
    case 'closeGate':
      rule(s,meta,id,{closed:true,until})
      return id+' 封闭至第 '+until+' 回合'
    case 'clearPass':
      if(meta.choice==='A22.A'&&!s.sky.snow&&!affected(s,id).some(r=>s.sky.roads.includes(r.id))){
        s.civic.gov.industryCredit=(s.civic.gov.industryCredit??0)+2e6
        return '积雪已消，清雪队撤回，返还两点工业额度'
      }
      rule(s,meta,id,{clearSnow:true,until:s.turn+6})
      return id+' 清雪，六回合内维持山口通行'
  }
}
function scoutRoute(s,[id]){
  const t=traffic(s.map,s.turn,s.sky,s.civic.network)
  const report=affected(s,id).map(r=>({road:r.id,capacity:t.capacity({roadId:r.id})}))
  if(!report.length)throw Error('无可侦察路段')
  const intel=s.civic.network.surveys??={}
  const sharedWith=[...new Set(s.civic.foreign.agreements.filter(t=>t.id==='ALLY'&&!t.ended&&t.from<=s.turn&&s.turn<t.until&&t.parties.includes(s.actors[0])).flatMap(t=>t.parties).filter(actor=>actor!==s.actors[0]))]
  intel[id]={turn:s.turn,report,sharedWith}
  return id+' 侦察 · '+report.map(r=>r.road+' 运量 '+r.capacity).join('、')
}
export const gateActions={setGate:gate,gateBoost:gate,scoutRoute,clearPass:gate,closeGate:gate,lightOnly:gate}

import {overland} from './routes.mjs'
import {relation,permits} from './relations.mjs'
function speedLimit(s,[id,speed]){
  const m=s.freight.moves[id]
  if(!m||m.phase!=='driving')throw Error('该行城未启程')
  m.slowed=true
  m.speedLimit=speed
  return id+' 限速每回合 '+speed+' 格'
}
function checkpointOff(s,args,{e}){
  const id=e.places[1]
  const roads=affected(s,id)
  if(!roads.length||controller(s,id)!==s.actors[0])throw Error('无权撤卡')
  s.civic.network.fastTrade=roads.map(r=>r.id)
  return id+' 撤卡，商运减少两回合检查时间'
}
function openCheckpoint(s,args,{e,actor,choice}){
  const id=e.places[0],to=controller(s,e.places[1])
  const f=s.civic.foreign
  if(f.arbitration?.judge!==to||controller(s,id)!==actor)throw Error('仲裁或检查站管辖已失效')
  const {net}=networkFor(s)
  const r=relation(s,to)
  const roads=affected(s,id)
  const cells=roads.flatMap(road=>net.plan(...road.ends).path??[]).map(p=>p.join(','))
  if(!cells.length)throw Error('检查站无法接驳')
  f.agreements.push({id:'CIVIL',source:choice,key:r.key,to,parties:r.parties,grantor:actor,beneficiary:to,
    cells,from:s.turn,until:s.turn+72,scope:id+' 仲裁通行'})
  s.civic.network.permits=permits(s)
  return id+' 向仲裁方开放民用检查站一年'
}
function sealRoute(s,args,meta){
  const [from,to]=meta.e.places
  const n=s.civic.network
  const route=networkFor(s).net.plan(from,to,traffic(s.map,s.turn,s.sky,n).closures,{actor:meta.actor,turn:s.turn,purpose:'civil',permits:n.permits??[]})
  if(!route.ok||!route.segments.length)throw Error('没有受控调查路线')
  const first=route.segments[0]
  ;(n.gateRules??=[]).push({choice:meta.choice,gate:from,roads:[first.roadId],from:s.turn,closed:true})
  n.version++
  return '封锁调查线 '+first.roadId
}
function openTrail(s,args,{e,actor}){
  const {sites,grid}=networkFor(s)
  const points=e.places.map(id=>sites.get(id))
  const a=points[0],n=s.civic.network
  for(const b of points.slice(1)){
    if([a,b].some(p=>controller(s,p.id)!==actor))continue
    const route=overland(grid,[a.col,a.row],[b.col,b.row],c=>c.region===actor)
    if(!route.ok)continue
    const id='trail-'+a.id+'-'+b.id
    n.edges[id]={id,ends:[a.id,b.id],through:[actor],gates:[],extra:true,levels:{},closed:false,rail:0,
      capacity:1,path:route.path,length:route.distance,civilOnly:true}
    n.version++
    networkFor(s)
    return '民用小径 '+id+' · '+route.distance+' 格'
  }
  throw Error('缺少安全境内路径')
}
function gateRaise(s,[id,n],meta){
  rule(s,meta,id,{bonus:n})
  return id+' 备用通道运量 +'+n
}
Object.assign(gateActions,{speedLimit,checkpointOff,gateRaise,openCheckpoint,sealRoute,openTrail})
