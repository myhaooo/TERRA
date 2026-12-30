import ops from './content/v7/foreignOps.json' with {type:'json'}
import {castBallot} from './council.mjs'
import {cash} from './finance.mjs'
import {propose,controller} from './foreign.mjs'
import {terms} from './war.mjs'
import {relation,otherCountries,definitions,permits} from './relations.mjs'
import {networkFor} from './roads.mjs'
import {traffic} from './traffic.mjs'
import {capacity,residents,migration} from './people.mjs'

export function eventActor(s,e) {
  return e.actor==='首个目标实控方'?controller(s,e.places[0]):e.nation
}
function neutral(s) {
  return !otherCountries(s).some(t=>relation(s,t.id).war) &&
    !s.civic.foreign.actions.some(a=>a.id==='WAR'&&a.status==='谈判中')
}
export const foreignChecks={
  neutral,
  chapter:(s,fields,e)=>s.turn===162 && eventActor(s,e)===s.actors[0]
}
export function validateForeign(s,e,c,x) {
  const spec=ops[x.key]
  if(!spec)return
  const expected=spec.targets[c.id]
  const matches=Array.isArray(x.args)&&spec.signatures.some(sig=>
    sig.length===x.args.length&&sig.every((kind,i)=>kind==='int'?
      Number.isSafeInteger(x.args[i]):kind==='string'&&typeof x.args[i]==='string'))
  if(!matches||!expected||expected.some((arg,i)=>arg!==x.args[i]))throw Error('参数或事件目标不符')
  if(s.map!==e.map||eventActor(s,e)!==s.actors[0]||!c.id.startsWith(e.id+'.'))throw Error('无事件决策权')
}

function roads(s) {
  const {closures,permits:active,capacity:space}=traffic(s.map,s.turn,s.sky,s.civic.network)
  const {net}=networkFor(s)
  return (from,to,actor,purpose='civil',grants=[])=>{
    const route=net.plan(from,to,closures,{actor,turn:s.turn,purpose,permits:[...active,...grants]})
    if(!route.ok||route.segments.some(leg=>!space(leg)))throw Error(from+' 至 '+to+' 缺少可通行线路')
    return route
  }
}

function war(s,[to],meta) {
  if(!neutral(s))throw Error('本国已参战或正在宣战')
  const vote=castBallot(s.civic.gov)
  if(vote.status==='blocked')throw Error('议会支持不足 30%，无法授权')
  const f=s.civic.foreign
  f.authorizations??=[]
  const basis={id:meta.choice,to,from:s.turn,until:s.turn+definitions.get('WAR').negotiation+1}
  f.authorizations.push(basis)
  const plan=terms(s,to,'WAR')
  if(plan.reason)throw Error(plan.reason)
  if(s.civic.gov.pp<plan.pp+vote.negotiationPP)throw Error('宣战及议会磋商政治点不足')
  s.civic.gov.pp-=vote.negotiationPP
  const a=propose(s,{id:'WAR',to,city:meta.city},['WAR'])
  Object.assign(a,{basis:basis.id,eventBasis:basis.id,negotiationPP:vote.negotiationPP})
  return {order:a.key,text:'对高卢宣战 · 议会支持 '+vote.support+'% · '+(plan.pp+vote.negotiationPP)+' 政治点、'+plan.cash+' 资金 · 第 '+a.ready+' 回合复核'}
}

function requestPass(s,[gate],meta,e) {
  const f=s.civic.foreign,actor=s.actors[0]
  const declaration=f.actions.find(a=>a.eventBasis===meta.choice)
  if(!declaration||controller(s,gate)!==actor)throw Error('须持有参战议案和坎特伯雷控制权')
  const dest=e.places.at(-1),to=controller(s,dest)
  if(to!==networkFor(s).sites.get(dest).legal||to===actor)throw Error('盟方廊道已易手')
  const d=definitions.get('PASS')
  if(relation(s,to).relation<d.relationMin)throw Error('先改善与莱塔尼亚的关系至 '+d.relationMin+'，再申请借道')
  const cells=roads(s)(gate,dest,actor,'military',[{actor,grantor:to,map:s.map,purpose:'military',permitUntil:s.turn}])
  const a=propose(s,{id:'PASS',to,city:meta.city})
  Object.assign(a,{cells:cells.path.map(p=>p.join(',')),scope:gate+' ↔ '+dest,
    eventSites:[[gate,actor],[dest,to]],requiresDeclaration:declaration.key})
  return {order:a.key,text:a.scope+' 申请借道 · '+d.pp+' 政治点、'+d.cash+' 资金 · 第 '+a.ready+' 回合签署后生效'}
}

function aid(s,[duration],meta,e) {
  const to=controller(s,e.places.at(-1))
  if(to!==networkFor(s).sites.get(e.places.at(-1)).legal)throw Error('接收方廊道已易手')
  // The AID order owns the treasury debit and the reservation. Never book both costs.
  const a=propose(s,{id:'AID',to,city:meta.city})
  a.duration=duration
  a.eventSites=[[e.places.at(-1),to],[meta.city,s.actors[0]]]
  const d=definitions.get('AID')
  return {order:a.key,text:'保持中立 · '+d.pp+' 政治点、'+d.cash+' 资金，预留军需 1 · 协议 '+duration+' 回合 · 第 '+a.ready+' 回合答复，签收后增加信誉'}
}

function civilPass(s,args,meta,e) {
  const f=s.civic.foreign,actor=s.actors[0]
  const parties=['GAU','LEI']
  if(!relation(s,parties[0],parties[1]).war)throw Error('双方已停战')
  if(!e.places.every(id=>controller(s,id)===actor))throw Error('通行证所列站点已易手')
  const plan=roads(s)
  const path=e.places.slice(1).flatMap((to,i)=>plan(e.places[i],to,actor).path)
  const cells=[...new Set(path.map(p=>p.join(',')))]
  for(const to of parties) {
    const r=relation(s,to)
    f.agreements.push({id:'CIVIL',source:meta.choice,key:r.key,to,parties:r.parties,
      grantor:actor,beneficiary:to,cells,scope:e.places.join(' ↔ '),neutralOnly:true,
      from:s.turn,until:Number.MAX_SAFE_INTEGER})
  }
  s.civic.network.permits=permits(s)
  return {text:'高卢与莱塔尼亚民车可经 '+e.places.join(' ↔ ')+'，本国参战时失效'}
}

// GAU's listed reception points are facilities, not towns. Record the exact roads
// and continue to the nearest reachable residential site with available housing.
function openCorridor(s,[count],meta,e) {
  const [source,...ends]=e.places
  const plan=roads(s),actor=s.actors[0]
  if(ends.length!==count||controller(s,source)!==actor)throw Error('接收方或通道数量不符')
  const {sites}=networkFor(s)
  const grant=actor===e.nation?[]:[{actor:e.nation,grantor:actor,map:s.map,purpose:'civil',permitUntil:s.turn}]
  const towns=residents(s).filter(c=>c.id!==source && controller(s,c.id)===actor &&
    !s.freight.moves[c.id]&&capacity(s,c)>0)
  const links=ends.map(via=>{
    const first=plan(source,via,e.nation,'civil',grant)
    const station=sites.get(via)
    const distance=c=>{
      const town=sites.get(c.id)
      return Math.abs(station.col-town.col)+Math.abs(station.row-town.row)
    }
    for(const c of [...towns].sort((a,b)=>distance(a)-distance(b))){
      let tail
      try{tail=plan(via,c.id,e.nation,'civil',grant)}catch{continue}
      if(tail.segments.some(leg=>leg.to===source))continue
      const segments=[...first.segments,...tail.segments]
      if(grant.length) {
        const r=relation(s,e.nation)
        s.civic.foreign.agreements.push({id:'CIVIL',key:r.key,source:meta.choice,parties:r.parties,
          grantor:actor,beneficiary:e.nation,to:e.nation,from:s.turn,until:Number.MAX_SAFE_INTEGER,
          cells:[...first.path,...tail.path].map(p=>p.join(',')),scope:'安全通道 '+via})
      }
      return {source,via,target:c.id,roads:segments.map(leg=>leg.roadId),length:first.distance+tail.distance}
    }
    throw Error(via+' 周边暂无可接收居民的合法城市')
  })
  if(grant.length)s.civic.network.permits=permits(s)
  s.civic.network.relief=links
  return {text:'安全通道 '+links.map(r=>r.source+' → '+r.via+' → '+r.target).join('、')+' · 安置后转交随行研究工时'}
}

export function useCorridor(s,b) {
  const link=s.civic.network.relief?.find(r=>r.via===b.via&&r.source===b.city)
  if(!link||![link.source,link.target].every(id=>controller(s,id)===s.actors[0]))throw Error('无可用安全通道')
  const {capacity:space}=traffic(s.map,s.turn,s.sky,s.civic.network)
  if(link.roads.some(roadId=>!space({roadId})))throw Error('安全通道中断')
  return migration(s,{kind:'Migrate',body:{city:b.city,target:link.target,count:b.count}},link)
}

function proposeCease(s,[duration],meta,e) {
  const f=s.civic.foreign
  const d=definitions.get('TRUCE'),mediator=s.actors[0]
  const parties=[...new Set(['GAU',mediator,...otherCountries(s).map(t=>t.id)])]
  const conflicts=parties.filter(id=>id!=='GAU'&&relation(s,id,'GAU').war)
  if(!conflicts.length)throw Error('当前没有可以调停的交战方')
  if(s.civic.gov.pp<d.pp)throw Error('政治点不足')
  const site=networkFor(s).sites.get(e.places.includes(meta.city)?meta.city:e.places[0])
  if(controller(s,site.id)!==mediator)throw Error('通信站已失守')
  s.civic.gov.pp-=d.pp
  cash(s,-d.cash*100,'派遣停火信使',meta.city)
  const a={id:'CEASE',key:'D'+(f.actions.length+1),to:'GAU',city:meta.city,submitted:s.turn,
    ready:s.turn+d.negotiation,duration,station:site.id,center:[site.col,site.row],radius:3,conflicts,status:'谈判中'}
  f.actions.push(a)
  return {order:a.key,text:'信使前往交战各方 · '+site.name+' 周围 3 格 · '+d.pp+' 政治点、'+d.cash+' 资金 · 第 '+a.ready+' 回合答复'}
}

export function resolveCease(s) {
  const f=s.civic.foreign,turn=s.turn+1
  for(const a of f.actions) {
    if(a.id!=='CEASE'||a.status!=='谈判中'||turn<a.ready)continue
    a.signatures=[]
    if(controller(s,a.station)!==s.actors[0]){a.status='通信站失守';continue}
    for(const country of a.conflicts) {
      const r=relation(s,country,'GAU',turn)
      const reachable=r.parties.every(id=>id===s.actors[0]||!relation(s,id,s.actors[0],turn).embargo)
      if(!r.war||!reachable||r.active.some(t=>t.id==='TRUCE'))continue
      f.agreements.push({id:'TRUCE',key:r.key,parties:r.parties,to:'GAU',source:a.key,mediator:s.actors[0],
        from:turn,until:turn+a.duration,center:a.center,radius:a.radius,scope:'信使调停'})
      a.signatures.push(r.parties.join(' ↔ '))
    }
    a.status=a.signatures.length?'签署':'未达成'
  }
}

export const foreignHandlers={war,requestPass,aid,openCorridor,civilPass,proposeCease}
export function foreignAction(s,x,meta,e) {
  if(s.civic.foreign.control[meta.city]?.occupier)throw Error('所选城市受占领管制')
  const evidence=foreignHandlers[x.key](s,x.args,meta,e)
  return {evidence:{turn:s.turn,choice:meta.choice,key:x.key,...evidence}}
}
