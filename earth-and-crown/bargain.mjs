import {relation,otherCountries,improve} from './relations.mjs'
import {offer,propose} from './foreign.mjs'
import {initPlay,playPhase,addDemand,addSupporter,resolvePlay} from './vendor/dot/government.mjs'
import {traffic} from './traffic.mjs'
const demands=['减免边税','设置公证席','开放救援通道']
export function claims(s,to){
  const r=relation(s,to)
  if(r.war)return []
  const list=[]
  if(r.relation<0||/争议|边境|旧约|矿权/.test(r.issue))list.push(r.issue)
  if(r.embargo)list.push('撤回制裁')
  return list
}
function finish(s,p,outcome,turn){
  const f=s.civic.foreign,g=s.civic.gov
  const {state,goodwillDelta}=resolvePlay(p,turn,outcome)
  state.end=turn
  f.plays[p.to]=state
  g.goodwill=Math.max(-100,g.goodwill+goodwillDelta)
  f.actions.find(a=>a.key===p.id).status=outcome
  if(['accepted','mediated'].includes(outcome)){
    improve(s,p.to,outcome==='accepted'?8:4)
    f.agreements.push({id:'SETTLEMENT',key:relation(s,p.to).key,to:p.to,from:turn,until:turn+18,
      scope:'争端暂缓 · '+p.main,source:p.id,parties:[p.from,p.to]})
  }
}
function supportOrders(s,p){
  const f=s.civic.foreign
  return f.actions.filter(a=>a.id==='AID'&&a.to!==p.to&&a.status==='待签收'&&!a.pledged&&relation(s,a.to).relation>=0)
}
function order(s,b){
  const f=s.civic.foreign,to=b.to
  f.plays??={}
  const p=f.plays[to]
  if(b.action==='open'){
    if(p?.status==='open'||relation(s,to).active.some(t=>t.id==='SETTLEMENT'))throw Error('争端已受理或调停中')
    if(!claims(s,to).includes(b.claim))throw Error('缺少可核对的主张')
    const a=propose(s,{...b,id:'BARGAIN'},['BARGAIN'])
    f.plays[to]=initPlay(a.key,s.actors[0],to,b.claim,relation(s,to).key,s.turn)
    improve(s,to,-6)
    return '已公开主张 '+b.claim
  }
  if(!p||p.id!==b.id||p.status!=='open')throw Error('博弈已结束或编号不符')
  const phase=playPhase(p.start,s.turn)
  if(b.action==='add'){
    if(phase===3||!demands.includes(b.demand))throw Error('要求已锁定')
    f.plays[to]=addDemand(p,s.turn,b.demand)
    return '紧张 +8'
  }
  if(b.action==='invite'){
    const aid=supportOrders(s,p).find(a=>a.key===b.key)
    if(!aid)throw Error('缺少可担保的援助运单')
    const m=s.freight.shipments.find(t=>t.shipmentId===aid.shipment)
    const t=traffic(s.map,s.turn,s.sky,s.civic.network)
    const routeValid=!!m&&!m.wait&&m.segments.every(l=>t.capacity(l)>0)
    const inventoryReserved=!!m&&!m.receipt&&s.ledger.balances['@cargo'].supply>=m.quantity
    f.plays[to]=addSupporter(p,s.turn,aid.to,{orderId:aid.key,inventoryReserved,routeValid})
    aid.pledged=p.id
    return '担保已绑定 '+aid.key
  }
  if(b.action==='withdraw'){finish(s,p,'withdrawn',s.turn);return '撤回 · 信誉 −4'}
  if(b.action==='mediate'){
    if(phase===1||relation(s,to).relation+10*p.supporters.length < -40)throw Error('对方尚未同意调停')
    finish(s,p,'mediated',s.turn)
    return '调停达成'
  }
}
function after(s){
  for(const p of Object.values(s.civic.foreign.plays??{})){
    if(p.status!=='open'||s.turn+1<p.start+18)continue
    const claim=s.civic.foreign.reparationTension
    const accepted=relation(s,p.to).relation+12*p.supporters.length-p.tension-(claim?.to===p.to?claim.amount:0)>=0
    finish(s,p,accepted?'accepted':'failed',s.turn+1)
  }
}
export const bargain={order,after,view(s,city,{to}){
  const options=otherCountries(s)
  to??=options.find(t=>claims(s,t.id).length)?.id??options[0].id
  const p=s.civic.foreign.plays?.[to]
  return {options,to,r:relation(s,to),pp:s.civic.gov.pp,p,claims:claims(s,to),demands,
    cost:offer(s,to,'BARGAIN'),phase:p?playPhase(p.start,s.turn):0,orders:p?supportOrders(s,p):[]}
}}
