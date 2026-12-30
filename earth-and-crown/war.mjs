import {ballot} from './council.mjs'
import {changeOwner} from './tower-grid.mjs'
import {offer,propose,settle} from './foreign.mjs'
import {relation,otherCountries,update,improve,permits} from './relations.mjs'
import {defensiveResponse} from './vendor/dot/government.mjs'
import {cash} from './finance.mjs'
import atlas from './atlas.json' with {type:'json'}
import {hexDistance} from './vendor/dot/map.mjs'

const allowed=['PACT','ALLY','GUAR','WAR','TRUCE','PEACE']
export function warPermission(s,to,turn=s.turn,eventBasis){
  const f=s.civic.foreign,p=f.plays?.[to]
  const r=relation(s,to,s.actors[0],turn)
  if(r.war||r.nonattack||r.active.some(t=>['ALLY','SETTLEMENT'].includes(t.id)))return
  if(eventBasis)return f.authorizations?.find(a=>a.id===eventBasis&&a.to===to&&!a.used&&turn>=a.from&&turn<a.until)
  if(p?.status==='failed'&&p.warUnlocked&&!p.used)return p
  return f.authorizations?.find(a=>a.to===to&&!a.used&&turn>=a.from&&turn<a.until)
}
export function hostile(s,to,cell){
  const r=relation(s,to)
  return r.war&&!r.active.some(t=>t.id==='TRUCE'&&hexDistance(t.center,cell)<=t.radius)
}
export function defenders(s,attacker,defender,turn){
  return s.civic.foreign.agreements.filter(t=>t.id==='ALLY'&&!t.ended&&defensiveResponse({...t,effective:t.from,expires:t.until},turn,
    {attacker,defender,ally:t.parties.find(k=>k!==defender),passive:true})).map(t=>t.parties.find(k=>k!==defender))
}
export function terms(s,to,id){
  const plan=offer(s,to,id)
  if(id==='WAR'&&!warPermission(s,to))plan.reason='需要有效宣战依据且无和平约束'
  if(s.civic.foreign.actions.some(a=>a.to===to&&a.status==='谈判中'&&allowed.includes(a.id)))plan.reason='已有军政谈判'
  return plan
}
function order(s,b){
  const {id,to,city}=b
  if(b.action!=='submit'||!allowed.includes(id))throw Error('无效条款')
  const plan=terms(s,to,id)
  if(plan.reason)throw Error(plan.reason)
  const t=atlas[s.map].cities.find(t=>t.id===city)??s.civic.towns.find(t=>t.id===city)
  const amount=b.amount??0
  if(!Number.isSafeInteger(amount)||amount<0||amount>10000||amount&&id!=='PEACE')throw Error('赔偿额无效')
  if(s.civic.treasury<amount+plan.cash*100)throw Error('赔偿资金不足')
  const a=propose(s,b,allowed)
  if(id==='WAR')a.basis=warPermission(s,to).id
  if(id==='TRUCE')Object.assign(a,{center:[t.col,t.row],radius:3})
  if(id==='PEACE')a.compensation=amount
  if(id==='GUAR'){
    cash(s,-500,'担保押金 '+a.key,city)
    a.deposit=500
  }
  return '已提交 '+a.key+' · 第 '+a.ready+' 回合处理'
}
function peace(s,a,turn){
  const f=s.civic.foreign
  if(a.compensation){
    if(s.civic.treasury<a.compensation){
      a.breach='赔偿资金不足'
      s.civic.gov.defaults++
    }else{
      cash(s,-a.compensation,'和约赔偿 '+a.key,a.city)
      f.payouts??={}
      f.payouts[a.to]=(f.payouts[a.to]??0)+a.compensation
      a.paid=a.compensation
    }
  }
  update(s,a.to,{war:false,militaryTransit:false})
  a.withdrawals=[]
  a.handover=[]
  for(const [city,control] of Object.entries(f.control)){
    if(control.occupier===s.actors[0]&&control.legal===a.to||control.legal===s.actors[0]&&control.occupier===a.to){
      a.handover.push(city)
      if(s.civic.towers?.nodes[city])changeOwner(s,city,control.legal)
      delete f.control[city]
    }
  }
  for(const group of s.civic.forces?.groups??[]){
    if(group.order?.enemy===a.to||group.foreign===a.to){
      group.order=null
      group.withdraw=true
      a.withdrawals.push(group.id)
    }
  }
  for(const p of Object.values(f.plays??{}))if(p.to===a.to)p.warUnlocked=false
  a.rechecked=s.freight.shipments.filter(m=>m.status==='moving').map(m=>m.shipmentId)
  a.reviewed=turn
}
function after(s){
  const f=s.civic.foreign,turn=s.turn+1
  for(const a of f.actions){
    if(a.deposit&&a.refundAt===turn){
      cash(s,a.deposit,'担保解除 '+a.key,a.city)
      a.deposit=0
    }
    if(a.status!=='谈判中'||a.ready!==turn||!allowed.includes(a.id))continue
    const r=relation(s,a.to,s.actors[0],turn)
    if(a.id==='WAR'){
      const basis=warPermission(s,a.to,turn,a.eventBasis)
      const vote=a.eventBasis&&ballot(s.civic.gov)
      if(!basis||a.basis!==basis.id||vote&&(vote.status==='blocked'||vote.negotiationPP>a.negotiationPP)){
        if(basis&&a.eventBasis)basis.until=turn
        a.status='授权失效'
        continue
      }
      basis.used=turn
      a.status='宣战'
      a.defenders=defenders(s,s.actors[0],a.to,turn)
      update(s,a.to,{war:true,militaryTransit:false})
      improve(s,a.to,-35)
      for(const t of r.active)t.ended=turn
      for(const t of f.agreements)if(t.neutralOnly&&!t.ended)t.ended=turn
      s.civic.network.permits=permits(s)
      continue
    }
    if(r.war!==['TRUCE','PEACE'].includes(a.id)){
      a.status='前提已变'
      if(a.deposit)a.refundAt=turn+1
      continue
    }
    settle(s,a,'签署',turn)
    const treaty=f.agreements.at(-1)
    if(a.id==='TRUCE')Object.assign(treaty,{center:a.center,radius:a.radius})
    if(a.id==='GUAR')a.refundAt=treaty.until
    if(a.id==='PEACE')peace(s,a,turn)
  }
}
export const war={order,after,view(s,city,{to}){
  const options=otherCountries(s)
  to??=options.find(t=>relation(s,t.id).war)?.id??options[0].id
  return {options,to,r:relation(s,to),pp:s.civic.gov.pp,actions:allowed.map(id=>terms(s,to,id)),
    history:s.civic.foreign.actions.filter(a=>a.to===to&&allowed.includes(a.id))}
}}
