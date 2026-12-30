import {definitions,relation,otherCountries} from './relations.mjs'
import {controller} from './foreign.mjs'
import {castBallot,ballot} from './council.mjs'
import {retreat} from './maneuver.mjs'
import {operate} from './freight.mjs'
import {residents} from './people.mjs'

function exchangePOW(s,[count],{actor}){
  const pool=s.civic.combat.pool
  const ours=pool.find(p=>p.actor===actor&&p.captured>=count)
  const theirs=pool.find(p=>p.actor!==actor&&p.captured>=count)
  if(!ours||!theirs)throw Error('双方须有可核对的被俘人员')
  for(const row of [ours,theirs]){
    row.captured-=count
    row.exchanged=(row.exchanged??0)+count
  }
  s.civic.logistics.resettle.push({city:ours.city,unit:ours.unit,count,turn:s.turn,from:theirs.actor})
  return '双方各释放 '+count+' 人，本方进入安置队列'
}
function jointDefence(s,args,{actor,e}){
  const cities=e.places.filter(id=>controller(s,id)===actor)
  if(cities.length<2)throw Error('至少两个受控地点才能共同防御')
  s.civic.gov.localDefence=[...new Set([...(s.civic.gov.localDefence??[]),...cities])]
  return cities.join('、')+' 联防，驻防部队防御提高 5%'
}
function referendum(s,[minimum],{actor}){
  const cities=residents(s).filter(c=>controller(s,c.id)===actor&&
    c.population>0&&!c.shortage&&c.infectionStress<60)
  if(cities.length<minimum)throw Error('至少三城须有居民、无短缺且疫情压力低于 60')
  const g=s.civic.gov,vote=castBallot(g)
  const passed=vote.support>=50
  const goal=s.civic.events.fields.exile?'恢复政府':'地方自治'
  g.referendum={turn:s.turn,cities:cities.map(c=>c.id),goal,support:vote.support,passed}
  if(passed){
    if(goal==='恢复政府')s.civic.events.fields.exile=0
    else (g.grants??={}).autonomy=(g.grants.autonomy??0)+1
  }
  return goal+' · '+cities.length+' 城同意表决，支持 '+vote.support+'% · '+(passed?'通过':'否决')
}
function conferenceOrder(s,id,to,meta,duration){
  const actions=s.civic.foreign.actions,d=definitions.get(id)
  const prior=actions.findLast(a=>a.to===to&&a.id===id)
  if(prior?.status==='谈判中'||prior?.cooldown>s.turn||relation(s,to).active.some(t=>t.id===id))
    throw Error(to+' 已有同类谈判、冷却或条约')
  const a={id,to,key:'D'+(actions.length+1),city:meta.city.id,source:meta.choice,status:'谈判中',
    submitted:s.turn,ready:s.turn+d.negotiation,cooldown:s.turn+d.cooldown,duration:duration??d.expires}
  actions.push(a)
  return a.key
}
function delegates(s,{e,actor}){
  return [...new Set(e.places.map(id=>controller(s,id)))].filter(id=>otherCountries(s).some(t=>t.id===id)&&id!==actor)
}
function proposePass(s,[count],meta){
  const others=delegates(s,meta)
  if(others.length+1!==count)throw Error('四方未齐')
  const orders=others.map(to=>conferenceOrder(s,'PASS',to,meta))
  return {orders,text:others.join('、')+' 分别审议通行申请，交战或关系不足时拒签'}
}
function guarantee(s,[duration],meta){
  const to=delegates(s,meta).find(id=>{
    const r=relation(s,id)
    return !r.war&&r.relation>=definitions.get('GUAR').relationMin
  })
  if(!to)throw Error('须先改善与和平谈判方的关系')
  const order=conferenceOrder(s,'GUAR',to,meta,duration)
  return {order,text:'以贸易特许向 '+to+' 申请 '+duration+' 回合保证'}
}
function withdraw(s,[n],{e}){
  const troops=s.civic.forces.groups.filter(g=>!g.order&&g.units.some(u=>u.hp))
    .sort((a,b)=>Number(e.places.includes(b.at))-Number(e.places.includes(a.at))).slice(0,n)
  if(troops.length!==n||!troops.every(g=>retreat(s,g)))throw Error('可撤出部队或安全退路不足')
  return '撤退命令已下达 '+troops.map(g=>g.id).join('、')
}
export const conference={exchangePOW,jointDefence,referendum,proposePass,guarantee,withdraw}

import {improve} from './relations.mjs'
import {networkFor} from './roads.mjs'
function arbitration(s,[n],meta){
  const [to]=delegates(s,meta)
  if(!to||relation(s,to).embargo)throw Error('仲裁使团无法赴会')
  improve(s,to,n)
  s.civic.foreign.arbitration={judge:to,site:meta.e.places[0],turn:s.turn}
  return to+' 调停，双边关系 +'+n
}
function recognise(s,[id],{actor}){
  if(id!==actor||s.civic.forces.groups.filter(g=>g.order?.stance==='retreat').length<2)
    throw Error('承认自治须先达成两支部队撤军安排')
  const g=s.civic.gov
  g.recognition={country:id,by:'SAR',turn:s.turn,terms:'自治'}
  improve(s,'SAR',1)
  return '登记米诺斯自治与撤军，改善对萨尔贡关系'
}
function proposeAid(s,[n],meta){
  const allies=otherCountries(s).filter(t=>{
    const r=relation(s,t.id)
    return !r.war&&!r.embargo&&r.relation>=definitions.get('GUAR').relationMin
  }).sort((a,b)=>relation(s,b.id).relation-relation(s,a.id).relation).slice(0,n)
  if(allies.length!==n)throw Error('缺少愿意提供防务保证的第三方')
  const orders=allies.map(t=>conferenceOrder(s,'GUAR',t.id,meta))
  return {orders,text:'向'+allies.map(t=>t.name).join('、')+' 洽商防务增援，待对方答复'}
}
function nameOrder(s,[id],meta){
  const t=networkFor(s).sites.get(id)
  if(!t?.historical.length||s.blocked.includes(id)||controller(s,id)!==meta.actor||s.civic.events.fields.newCourt!==1||
    ballot(s.civic.gov).status!=='pass')throw Error('须掌握首都并获得议会支持')
  const deferred=meta.key==='deferRename'
  const entry={old:t.historical[0],name:t.name,turn:s.turn,deferred}
  const names=s.civic.gov.names??={}
  names[id]=entry
  return deferred?'重建前沿用 '+entry.old:entry.old+' 更名为 '+entry.name+'，旧名保留检索'
}
Object.assign(conference,{arbitration,defencePact:jointDefence,recognise,proposeAid,rename:nameOrder,deferRename:nameOrder})

import {permits} from './relations.mjs'
function stopCore(s,args,{e}){
  const f=s.civic.events.fields
  if(!f.coreDetached||!f.powered||!f.headingToLungmen)throw Error('核心城未构成冲撞威胁')
  f.powered=0
  f.headingToLungmen=0
  const m=s.freight.moves[e.places[0]]
  if(m)m.halted='核心停机'
  return '核心停机，已解除冲撞航向'
}
function passage(s,[n],meta){
  const medical=meta.key==='medTreaty'
  const id=medical?'MED':'TRADE'
  const duration=meta.key==='trialPass'?n:definitions.get(id).expires
  const invited=s.civic.events.fields.delegates
  const candidates=otherCountries(s).filter(t=>{
    const r=relation(s,t.id)
    return (!medical||invited?.includes(t.id))&&!r.war&&!r.embargo&&!r.active.some(a=>a.id===id)&&
      r.relation>=definitions.get(id).relationMin
  }).sort((a,b)=>relation(s,b.id).relation-relation(s,a.id).relation)
  if(!candidates.length)throw Error(medical?'尚无到会签署方':'缺少可通商的伙伴')
  const signed=medical?candidates:candidates.slice(0,1)
  for(const t of signed){
    const r=relation(s,t.id)
    s.civic.foreign.agreements.push({id,key:r.key,to:t.id,parties:r.parties,from:s.turn,until:s.turn+duration,
      source:meta.choice,scope:medical?'救援条款':meta.key==='trialPass'?'三族试运':'蔓珠院监督贸易'})
  }
  s.civic.network.permits=permits(s)
  return signed.map(t=>t.name).join('、')+' · '+(medical?'医疗':'商路')+'通行 '+duration+' 回合'
}
function vote(s,[n],meta){
  const g=s.civic.gov
  if(n!==g.seats.length||!s.civic.events.fields.clanVotesPending)throw Error('缺少待决的三族议案')
  const yes=g.support.filter(v=>v>=50).length
  g.clanVote={turn:s.turn,yes,total:n}
  s.civic.events.fields.clanVotesPending=0
  if(yes<=n/2){
    for(const t of s.civic.foreign.agreements)if(t.source===meta.choice)t.ended=s.turn
    s.civic.network.permits=permits(s)
  }
  return '三族表决 '+yes+'/'+n+' 赞成 · '+(yes>n/2?'保留试运':'终止试运')
}
function postpone(s,[turns],meta){
  const f=s.civic.foreign,field=meta.key==='summitDelay'?'summit':'hearing'
  if(field==='hearing'&&s.civic.logistics.witness){
    const witness=s.civic.logistics.witness
    operate(s,{kind:'Reroute',body:{shipmentId:witness.shipment}},meta.receiptId)
    witness.notary=s.turn
  }
  const due=Math.max(f[field]?.due??0,s.turn)+turns
  f[field]={due,source:meta.choice,city:meta.city.id,from:s.turn}
  return (field==='summit'?'保留代表席位，峰会':'公证听审')+'改至第 '+due+' 回合'
}
export function conferenceTurn(s){
  const f=s.civic.foreign
  for(const kind of ['summit','hearing']){
    const row=f[kind]
    if(!row||row.closed||row.due>s.turn+1)continue
    row.closed=s.turn+1
    const fields=s.civic.events.fields
    if(kind==='summit'){
      row.attended=[...new Set(fields.delegates??[])].filter(id=>otherCountries(s).some(t=>t.id===id))
      for(const to of row.attended)if(!relation(s,to).embargo)improve(s,to,1)
      fields.invitationsSent=0
    }else{
      const witness=s.civic.logistics.witness
      if(witness?.notary&&!s.freight.shipments.some(m=>m.shipmentId===witness.shipment&&m.receipt)){
        delete row.closed
        row.wait='公证车队未签收'
        continue
      }
      delete row.wait
      row.ruling=controller(s,row.city)===s.actors[0]?'审结':'中止'
      if(row.ruling==='审结')fields.summons=0
    }
  }
}
Object.assign(conference,{stopCore,supervisedTrade:passage,trialPass:passage,vote,summitDelay:postpone,medTreaty:passage})

function removeTax(s,[n],{e}){
  const fields=s.civic.events.fields
  if(!(fields.taxClaims>n))throw Error('须保留一张合法税单')
  fields.taxClaims-=n
  s.civic.finance.clearing={site:e.places[0],removed:n,claims:fields.taxClaims,turn:s.turn}
  return '多索雷斯清算所撤销 '+n+' 张重复税单，保留 '+fields.taxClaims+' 张'
}
function tunnelContact(s,args,{e,actor}){
  const [a,b]=e.places
  const {net}=networkFor(s)
  const auth={actor,turn:s.turn,purpose:'civil',permits:s.civic.network.permits??[]}
  const paths=[net.plan(a,b,{},auth),net.plan(b,a,{},auth)]
  if(!paths.every(p=>p.ok))throw Error('两站之间缺少可核验的双向驿路')
  const n=s.civic.network
  n.tunnel={ends:[a,b],routes:paths.map(p=>p.segments.map(x=>x.roadId)),contact:s.turn}
  for(const id of [a,b])n.stations[id]=(n.stations[id]??0)+1
  n.version++
  return a+' 与 '+b+' 建立双向驿站'
}
Object.assign(conference,{removeTax,hearingDelay:postpone,tunnelContact})
