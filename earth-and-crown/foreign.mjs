import {definitions,relation,improve,otherCountries,permits} from './relations.mjs'
import {cash} from './finance.mjs'
import {local,residents} from './people.mjs'
import {networkFor} from './roads.mjs'
import {traffic} from './traffic.mjs'
import {transact} from './vendor/dot/ledger.mjs'
import atlas from './atlas.json' with {type:'json'}

const allowed=['REL','TRADE','BAN','PASS','MED','AID']
export function controller(s,id,sites) {
  const admin=s.civic.foreign?.control?.[id]??(sites??networkFor(s).sites).get(id)?.rights
  return admin?.occupier??admin?.admin
}
export function offer(s,to,id,turn=s.turn){
  let d=definitions.get(id)
  const f=s.civic.foreign,g=s.civic.gov
  if(id==='TRADE'&&g.grants?.tradeLicense>0&&s.civic.events?.decisions.C05?.choice==='C05.A'&&!f.actions.some(a=>a.license==='C05.A')){
    d={...d,cash:Math.max(0,d.cash-1),license:true}
  }
  if(!d)throw Error('未知外交行动')
  if(s.civic.events?.decisions.B04&&['TRADE','PASS','TRUCE','PEACE'].includes(id)){
    d={...d,negotiation:Math.max(1,d.negotiation+(g.grants?.tradeTime??0))}
  }
  const r=relation(s,to,s.actors[0],turn)
  const earlier=f.actions.filter(a=>a.to===to&&a.id===id).at(-1)
  const reason=earlier?.status==='谈判中'?'谈判中':turn<earlier?.cooldown?'冷却至 '+earlier.cooldown:
    r.active.some(t=>t.id===id)?'协议有效期内':
    r.relation<d.relationMin?'关系至少 '+d.relationMin:
    d.requires==='peace'&&r.war?'须先和平':
    d.requires==='war'&&!r.war?'尚未交战':
    id==='BAN'&&r.relation>0?'仅限竞争方':
    id==='MED'&&!residents(s).some(c=>c.buildings.CLINIC)?'缺少诊所':
    id==='AID'&&(r.war||r.embargo)?'援助通道受限':
    g.pp<d.pp?'政治点不足':s.civic.treasury<d.cash*100?'经费不足':''
  return {...d,reason}
}
function aidRoute(s,city,to){
  const {net,sites}=networkFor(s)
  const dest=atlas[s.map].cities.filter(t=>t.legal===to&&t.isCity&&t.rights.admin===to&&!t.rights.occupier)
  const src=sites.get(city),dist=t=>Math.abs(t.col-src.col)+Math.abs(t.row-src.row)
  const t=traffic(s.map,s.turn,s.sky,s.civic.network)
  const auth={turn:s.turn,actor:s.actors[0],purpose:'military',permits:[...t.permits,
    {actor:s.actors[0],grantor:to,purpose:'military',map:s.map,permitUntil:s.turn}]}
  for(const place of dest.sort((a,b)=>dist(a)-dist(b))){
    const route=net.plan(city,place.id,t.closures,auth)
    if(route.ok)return {route,place:place.id}
  }
  throw Error('无合法援助路线')
}
function book(s,id,actions){
  const out=transact(s.ledger,{id,actions})
  if(!out.accepted||out.replayed)throw Error('援助物资不足或已处理')
  s.ledger=out.state
}
export function propose(s,{id,to,city},scope=allowed){
  if(!scope.includes(id))throw Error('未知外交行动')
  const d=offer(s,to,id)
  if(d.reason)throw Error(d.reason)
  const list=s.civic.foreign.actions,key='D'+(list.length+1)
  if(id==='AID'){
    aidRoute(s,city,to)
    book(s,key+'/hold',[{type:'reserve',account:city,key:'supply',quantity:1,reservation:key}])
  }
  if(d.license)s.civic.gov.grants.tradeLicense--
  s.civic.gov.pp-=d.pp
  cash(s,-d.cash*100,d.name+' '+to,city)
  const a={key,id,to,city,submitted:s.turn,ready:s.turn+d.negotiation,cooldown:s.turn+d.cooldown,status:'谈判中'}
  if(d.license)a.license='C05.A'
  list.push(a)
  return a
}
export function settle(s,a,decision,turn){
  if(a.status!=='谈判中'||turn<a.ready)throw Error('非待决行动')
  const d=definitions.get(a.id),r=relation(s,a.to)
  const aid={account:a.city,key:'supply',quantity:1,reservation:a.key}
  if(decision!=='签署'){
    if(decision==='驱逐'&&a.id==='REL')cash(s,d.cash*50,'驱逐退款',a.city)
    if(a.id==='AID')book(s,a.key+'/release',[{...aid,type:'release'}])
    a.status=decision
    return
  }
  if(a.id==='AID'){
    const {place,route}=aidRoute(s,a.city,a.to)
    book(s,a.key+'/send',[{...aid,type:'consume',to:'@cargo'}])
    const shipments=s.freight.shipments,sequence=shipments.length+1
    a.shipment='S'+sequence
    shipments.push({shipmentId:a.shipment,aid:a.to,source:a.city,target:place,station:place,receiver:'@issue/aid-'+a.key,
      quantity:1,cargo:'supply',address:'site',batch:1,sequence,mode:'road',stage:'road',priority:1,totalTravel:0,
      created:turn,segments:route.segments,distance:route.distance,pathIndex:0,wait:'',status:'moving',receipt:null})
    a.status='待签收'
  }else a.status='签署'
  improve(s,a.to,d.onAccept.relation)
  s.civic.foreign.agreements.push({id:a.id,key:r.key,to:a.to,parties:r.parties,from:turn,until:turn+(a.duration??d.expires),
    scope:a.scope??d.description,source:a.key,...(a.cells?{cells:a.cells}:{})})
  s.civic.network.permits=permits(s)
}
function after(s){
  const f=s.civic.foreign,turn=s.turn+1
  for(const a of f.actions){
    if(a.status!=='谈判中'||turn<a.ready||!allowed.includes(a.id))continue
    const r=relation(s,a.to)
    const dependency=a.requiresDeclaration&&f.actions.find(t=>t.key===a.requiresDeclaration)
    const lostSite=a.eventSites?.some(([site,owner])=>controller(s,site)!==owner)
    const rejected=lostSite||r.relation<definitions.get(a.id).relationMin||r.war&& !['BAN','MED'].includes(a.id)||
      (a.requiresDeclaration&&(dependency?.status!=='宣战'||!relation(s,dependency.to).war))||
      (a.id==='AID'&&r.embargo)
    try{settle(s,a,rejected?a.id==='REL'?'驱逐':'拒绝':'签署',turn)}
    catch(e){
      if(e.message!=='无合法援助路线')throw e
      settle(s,a,'路线中断',turn)
    }
  }
}
function order(s,b){
  if(b.action==='propose'){
    const a=propose(s,b)
    return '已提交 '+a.key+' · 第 '+a.ready+' 回合答复'
  }
  const a=s.civic.foreign.actions.find(t=>t.key===b.key)
  if(!a||a.status!=='待签收')throw Error('无待签收援助')
  const m=s.freight.shipments.find(m=>m.shipmentId===a.shipment)
  if(b.action!=='deliver'||m.status!=='arrived'||relation(s,a.to).war)throw Error('尚未到达或交战中')
  local(s,a.city)
  s.ledger.balances[m.receiver]={}
  book(s,a.key+'/receipt',[{type:'transfer',account:'@cargo',key:'supply',quantity:1,to:m.receiver}])
  m.status='received'
  m.receipt={turn:s.turn,id:a.key,quantity:1,receiver:m.receiver}
  a.status='已签收'
  s.civic.gov.goodwill=Math.min(100,s.civic.gov.goodwill+1)
  return '援助签收 · 信誉 +1'
}
export const foreign={open(s){s.civic.foreign={actions:[],agreements:[],changes:{},control:{}}},after,order,
  view(s,city,{to}){
    const options=otherCountries(s)
    to??=options[0].id
    const r=relation(s,to)
    return {options,to,r,pp:s.civic.gov.pp,actions:allowed.map(id=>offer(s,to,id)),
      history:s.civic.foreign.actions.filter(a=>a.to===to)}
  }
}
