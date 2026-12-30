import release from './content/v7/campaign.json' with {type:'json'}
import {traffic} from './traffic.mjs'
import {networkFor} from './roads.mjs'
import {controller} from './foreign.mjs'
import {calendarAt} from './turns.ts'
import {hexDistance} from './vendor/dot/map.mjs'
import {mineDepots} from './convoys.mjs'

const mailSites=['YEN01','YEN16']
function postalRoute(s,office,target){
  const roads=traffic(s.map,s.turn,s.sky,s.civic.network)
  const actor=s.actors[0]
  if([office,target].some(k=>controller(s,k)!==actor||s.blocked.includes(k)))return
  // Intentionally use physical sites. routeFor follows a moving city's new depot.
  const r=networkFor(s).net.plan(office,target,roads.closures,{actor,turn:s.turn,purpose:'civil',permits:[]})
  if(!r.ok||r.segments.some(leg=>!roads.capacity(leg)||leg.through.some(k=>k!==actor)))return
  return {from:office,to:target,length:r.distance,roads:r.segments.map(leg=>leg.roadId)}
}
export function officeMove(s){
  const move=s.freight.moves.YEN03,receipt=move&&s.receipts[move.orderId]?.receipt
  if(!move||receipt?.kind!=='Move'||receipt.actor!=='YEN'||receipt.id!==move.orderId||
    move.phase!=='docked'||move.link!==move.via||move.spent!==move.fuel||!move.spent||
    move.pathIndex!==move.length||!s.ledger.balances[move.siteId]||move.siteId===move.mobileId||
    !move.old.population||!move.manifest.population||move.link===move.city||
    controller(s,move.city)!=='YEN'||controller(s,move.link)!=='YEN')return
  return move
}
export function officeReady(s){
  const m=officeMove(s),post=s.civic.logistics.postOffice
  if(!m||post?.move!==m.orderId||post.old!==m.siteId||post.routes.length!==2)return false
  return mailSites.every(id=>post.routes.some(r=>r.from===id&&r.to===m.city&&r.address===m.siteId&&r.roads.length)&&
    !!postalRoute(s,id,m.city))
}
export function installRelay(s,side){
  const m=officeMove(s),post=s.civic.logistics.postOffice
  if(!officeReady(s))throw Error('迁城回执或两条旧驿路无法核验')
  const routes=mailSites.map(k=>postalRoute(s,k,m.link))
  if(side==='A'&&!routes.every(Boolean))throw Error('新站未能接入两条驿路')
  post.change={side,due:s.turn+1}
  return side==='A'?'已核实玉门接驳 '+m.link+'，下回合重编百灶和江陵的救援路线':
    '文书队留驻玉门旧址，已拨两份粮，保留两批救济名额'
}
function offices(s){
  const a=s.civic,log=a.logistics,f=a.events.fields
  const m=officeMove(s)
  if(!m){
    if(log.postOffice||s.freight.moves.YEN03){f.cityMoved=0;f.oldMailRoutes=0}
    return
  }
  const post=log.postOffice??={move:m.orderId,old:m.siteId,body:m.mobileId,city:m.city,station:m.link,routes:[],created:s.turn}
  const change=post.change
  if(change){
    if(change.done||s.turn<change.due)return
    const A=change.side==='A',target=A?m.link:m.city
    const lines=mailSites.map(k=>postalRoute(s,k,target))
    if(!lines.every(Boolean)){change.wait='驿路暂不可达';return}
    post.routes=lines.map(r=>({...r,address:A?m.mobileId:m.siteId}))
    f.oldMailRoutes=A?0:post.routes.length
    log.priority={sites:[...mailSites,target],slots:2,batches:[]}
    if(!A)log.district={sites:[...mailSites,m.city],slots:2,families:[],turn:s.turn}
    change.done=s.turn
    delete change.wait
    a.events.decisions.B17.evidence.push({text:'第 '+s.turn+' 回合 · '+(A?'救援驿路转至新站 ':'旧址文书站开始发粮 ')+post.routes.map(x=>x.from+' → '+x.to+' · '+x.length+' 格').join('、')})
    return
  }
  post.routes=mailSites.map(k=>postalRoute(s,k,m.city)).filter(Boolean).map(r=>({...r,address:m.siteId}))
  f.cityMoved=Number(m.city!==m.link&&post.old!==post.body)
  f.oldMailRoutes=post.routes.length
}

const commercial=m=>!m.trade&&!m.hold&&!m.aid&&['med','food','energy'].includes(m.cargo)
function well(s){
  const a=s.civic,f=a.events.fields,decision=a.events.decisions.B13
  if(decision){
    if(s.turn>=decision.turn+3&&!decision.guideChecked){
      decision.guideChecked=s.turn
      if(decision.choice==='B13.B')a.logistics.priority={sites:['SAR01','SAR06'],slots:1,batches:[]}
      decision.evidence.push({text:decision.choice==='B13.B'?'共守水井，向导为下一批避灾居民引路':'征用期结束，驮运恢复，向导未提供捷径'})
    }
    return
  }
  const dry=[6,7,8].includes(calendarAt(s.epoch,s.turn).date[1])&&s.sky.temperature>0
  const claims=dry?s.freight.shipments.filter(m=>m.status==='moving'&&commercial(m)&&
    [m.source,m.target].includes('SAR01')).map(m=>m.shipmentId):[]
  f.drought=Number(dry)
  f.waterClaims=claims.length
  a.logistics.wellQueue=claims
}
function invoices(s){
  const a=s.civic,f=a.events.fields
  if(a.events.decisions.B14)return
  const m=s.freight.shipments.find(m=>m.via==='BOL01'&&m.cargo!=='supply'&&!m.returning&&!['lost','cancelled'].includes(m.status))
  if(!m)return
  const list=a.finance.claims??=[{actor:'BOL',shipment:m.shipmentId,site:m.source,turn:m.created,kind:'原单'}]
  let distance=0
  for(const leg of m.segments){
    distance+=leg.length
    if(distance>m.pathIndex)break
    if(!['BOL01','BOL02'].includes(leg.to))continue
    const actor=controller(s,leg.to)
    if(!list.some(x=>x.actor===actor))list.push({actor,shipment:m.shipmentId,site:leg.to,turn:s.turn,kind:'过境'})
  }
  f.taxClaims=list.length===3?list.length:0
}
function witness(s){
  const a=s.civic,f=a.events.fields,dec=a.events.decisions.B15
  const m=s.freight.shipments.find(m=>m.via==='SIR02'&&m.source==='SIR01'&&m.target==='SIR02')
  if(!m){if(!dec&&s.freight.shipments.length){f.summons=0;f.familyRoad=0}return}
  const row=a.logistics.witness??={shipment:m.shipmentId,road:m.segments[0].roadId,courts:['SIR01','SIR02'],turn:m.created}
  const open=row.courts.every(id=>controller(s,id)==='SIR')&&m.segments.some(r=>r.roadId===row.road)
  if(!dec){
    f.summons=row.courts.length
    f.familyRoad=Number(open&&m.status==='moving')
  }else if(!row.resolved&&dec.choice==='B15.A'){
    if(m.status==='received'&&open){
      row.resolved=s.turn
      row.recognized=true
      for(const k of row.courts)a.cities[k].trust=Math.min(100,a.cities[k].trust+1)
      dec.evidence.push({text:'证人已签收，法庭互认裁决，两城信任各加一'})
    }else if(!open||['cancelled','captured','lost'].includes(m.status)){
      row.resolved=s.turn
      a.cities.SIR02.factoryUntil=Math.max(s.turn+3,a.cities.SIR02.factoryUntil??0)
      dec.evidence.push({text:'护送失败，七丘城港区工场暂停三回合'})
    }
  }
}
function signal(s){
  const a=s.civic,f=a.events.fields
  if(a.events.decisions.B16)return
  const site=networkFor(s).sites.get('SAM02')
  const seen=a.forces.groups.some(g=>g.units.some(u=>u.hp)&&hexDistance([site.col,site.row],g.position)<=2)
  const obs=a.logistics.watchPost??={site:'SAM02',last:1}
  if(seen)obs.last=s.turn
  f.staleTurns=Math.max(0,s.turn-obs.last)
}
function deepMine(s){
  const a=s.civic,f=a.events.fields
  if(a.events.decisions.B18||s.turn<=1||(s.turn-1)%6)return
  const id=mineDepots(s,['RIM04','RIM09']).find(k=>{
    const c=a.cities[k]
    return c.allocation[2]>=70&&c.harvest?.turn===s.turn-1&&c.harvest.out.ore>0
  })
  if(id){
    a.logistics.echo={city:id,turn:s.turn,ore:a.cities[id].harvest.out.ore}
    f.echoDetected=Number(a.logistics.echo.ore>0)
  }else if(!a.logistics.echo)f.echoDetected=0
}
const signals={SAR:well,BOL:invoices,SIR:witness,SAM:signal,YEN:offices,RIM:deepMine}
export function localSignals(s){
  if(s.map===1096&&s.epoch[0]===1096&&release.limits.B>=13)signals[s.actors[0]]?.(s)
}
export function localGuide(s){
  if(s.map!==1096||release.limits.B<13)return []
  const a=s.civic,d=a.events.decisions,p=a.logistics.postOffice
  switch(s.actors[0]){
    case 'YEN':
      if(!p)return ['在 YEN07 建接驳站，迁移玉门并保留部分居民。接驳后核对百灶与江陵的旧驿路。']
      return ['玉门旧址与现站 '+p.station+' · '+p.routes.map(r=>r.from+' → '+r.to+' '+r.length+' 格').join('、'),...(p.change?.wait?[p.change.wait]:[])]
    case 'SAR':return d.B13?[]:['六月至八月，在长泉镇同时调度两批民用车队，核实取水权。']
    case 'BOL':return d.B14?[]:['经双区核税路线发出民用车队，两区过关后可申请清算。已登记 '+(a.finance.claims?.length??0)+' 张税单。']
    case 'SIR':return d.B15?[]:['从沃尔西尼向七丘城运送民用物资，选择双城传唤路线。']
    case 'RIM':return d.B18?[]:['RIM54 等矿区接驳城将源石开采调至七成以上，月结产出后核查回声。']
    case 'SAM':return d.B16?[]:['罗瓦涅米失去近距离观测 '+(a.events.fields.staleTurns??0)+' 回合。']
    default:return []
  }
}
