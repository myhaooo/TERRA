import {calendarAt} from './turns.ts'
import {networkFor} from './roads.mjs'
import {controller} from './foreign.mjs'
import {traffic} from './traffic.mjs'
import {permits,relation} from './relations.mjs'
import {ballot} from './council.mjs'
import release from './content/v7/campaign.json' with {type:'json'}

// Only the route actually covered by a current civil permit may carry an invitation.
function envoys(s,year){
  const a=s.civic,d=a.events,f=d.fields,t=s.turn
  if(year<1097||year>1099||d.decisions.B11&&(!a.foreign.summit||a.foreign.summit.closed))return
  const treaties=a.foreign.agreements.filter(p=>p.id==='PASS'&&!p.ended&&p.from<=t&&t<p.until)
  if(!treaties.length&&!a.foreign.messengers)return
  const roads=traffic(s.map,t,s.sky,a.network),{net,grid,sites,policy}=networkFor(s)
  const auth={actor:'LAT',purpose:'civil',turn:t,permits:permits(s)}
  const list=a.foreign.messengers??=[]
  for(const p of treaties){
    if(list.some(m=>m.to===p.to)||controller(s,'LAT01')!=='LAT')continue
    const dest=p.to+'01',r=relation(s,p.to)
    if(!sites.get(dest)||r.embargo||r.war)continue
    const route=net.plan('LAT01',dest,roads.closures,auth)
    if(!route.ok)continue
    list.push({to:p.to,dest,from:t,source:p.source,at:0,length:route.distance,segments:route.segments})
  }
  if(!list.length)return
  f.invitationsSent=list.length
  for(const m of list){
    if(m.arrived||m.last===t||t<=m.from)continue
    m.last=t
    let start=0,left=6
    const r=relation(s,m.to)
    m.wait=''
    if(r.war||r.embargo){m.wait='交战或禁运';continue}
    for(const leg of m.segments){
      if(!left)break
      if(start+leg.length<=m.at){start+=leg.length;continue}
      if(!roads.capacity(leg)){m.wait='沿线封路';break}
      const offset=m.at-start,n=Math.min(left,leg.length-offset)
      const section=leg.path.slice(offset,offset+n+1)
      if(policy(auth,grid.get(...section[0]),grid.get(...section.at(-1))).audit(section).length){
        m.wait='等待通行许可'
        break
      }
      m.at+=n;left-=n;start+=leg.length
    }
    if(m.at===m.length&&controller(s,m.dest)===m.to)m.arrived=t
  }
  f.delegates=list.filter(m=>m.arrived).map(m=>m.to)
}
export function modernSignals(s){
  if(s.map!==1096||release.limits.B<7)return
  const a=s.civic,n=s.actors[0],d=a.events,f=d.fields
  const renaming=a.gov.names?.LEI01
  if(n==='LEI'&&renaming?.deferred&&f.newCourt&&controller(s,'LEI01')===n&&ballot(a.gov).status==='pass'){
    const job=a.projects.find(p=>p.type==='TOWER'&&p.status==='已完工'&&p.ended>renaming.turn&&controller(s,p.city)===n)
    if(job){
      renaming.deferred=false
      renaming.confirmed=s.turn
      renaming.project=job.id
      d.decisions.B07?.evidence.push({text:'重建 '+job.id+' 完工，重新确认首都与议会支持，启用 '+renaming.name})
    }
  }
  if(s.epoch[0]!==1096)return
  const [year,month]=calendarAt(s.epoch,s.turn).date
  if(n==='KJE'&&year===1097&&!d.decisions.B10)
    f.clanVotesPending=Number([12,1,2].includes(month)&&a.gov.seats.length===3&&controller(s,'KJE01')===n)
  if(n==='LAT')envoys(s,year)
  if(n==='COL'&&year>=1097&&!d.decisions.B12){
    const site=['COL02','COL03','COL01'].find(k=>{
      const c=a.cities[k]
      return c?.buildings.LAB&&c.buildings.MIL&&c.plan?.includes('REC09')&&c.plan.includes('REC02')&&
        controller(s,k)===n&&!s.blocked.includes(k)&&s.ledger.balances[k].energy>=6
    })
    f.classifiedRequest=Number(!!site)
    f.energy=site?s.ledger.balances[site].energy:0
    if(site)f.labSite=site
    else delete f.labSite
  }
}
export function gridRate(s){
  return ((s.civic.gov?.grants?.gridLoad??40)-40)*100
}

export function guide(s){
  if(s.map!==1096||release.limits.B<10)return []
  const a=s.civic,d=a.events.decisions,n=s.actors[0]
  if(n==='KJE'&&!d.B10)return ['1097 年冬季，三族议席齐备且首都在控时可议决通商。']
  if(n==='COL'&&!d.B12)return ['1097 年起，在 COL02、COL03 或 COL01 同时安排军用加工与科研，保留 6 份能源，次回合核验发射预算。']
  if(n==='LAT'&&!d.B11){
    const envoys=a.foreign.messengers??[]
    return ['1097 年起，有效借道许可可派出信使。1098 年起安排峰会，医疗条款只限到会方。',...envoys.map(m=>
      m.to+' · 信使 '+m.at+' / '+m.length+' 格 · '+(m.arrived?'已到会':m.wait||'行进中'))]
  }
  return []
}

export function recordSettlement(s,e,meta){
  if(!['B19','B20','B21','B22','B23','B24'].includes(e.id))return
  const a=s.civic,record=a.era.regional??={}
  const row=record[e.id]={turn:s.turn,receipt:meta.receiptId,choice:meta.choice,
    sites:e.places.map(k=>({id:k,admin:controller(s,k)}))}
  if(e.id==='B19'){
    row.column=a.forces.groups.filter(g=>g.order?.stance==='retreat'&&g.order.created===s.turn)
      .map(g=>({unit:g.id,source:g.at,length:g.order.path.length}))
    row.guards=a.forces.groups.filter(g=>g.lockUntil>s.turn&&a.cities[g.at]?.guardUntil>s.turn)
      .map(g=>({unit:g.id,site:g.at,admin:controller(s,g.at),food:s.ledger.balances[g.at].food}))
    const text=row.column.length?row.column.map(g=>g.unit+' 撤出 '+g.length+' 格').join('、'):row.guards.map(g=>g.site+' 余粮 '+g.food).join('、')
    return '驻军核查 · '+text
  }
  if(e.id==='B20'){
    const former=record.B19
    row.previous=former?.receipt??null
    row.rallied=a.events.fields.ralliedTowns??[]
    row.rations=a.finance.rations?.remaining??0
    return (former?'据前次回程记录，撤离 '+former.column.length+' 队，守仓 '+former.guards.length+' 队':'无前次回程回执，仅据实控和本地支持核算')+
      ' · 响应 '+row.rallied.length+' 城，预留 '+row.rations+' 期口粮'
  }
  if(e.id==='B21'){
    row.previous=record.B20?.receipt??null
    row.defended=[...a.gov.localDefence??[]]
    row.recognition=a.gov.recognition??null
    return '驻军管辖按现状保留，'+(row.recognition?'自治承认已登记':'仅在协防地点执行')
  }
  if(e.id==='B22'){
    row.judge=a.foreign.arbitration?.judge??null
    row.permits=a.foreign.agreements.filter(t=>t.source===meta.choice).map(t=>({to:t.to,until:t.until}))
    return row.judge?'仲裁通行仅限已签路线，审判信用留档':'在押人员已交换，未开放关口'
  }
  if(e.id==='B23'){
    row.claims=e.places.map(k=>{
      const r=a.foreign.control[k]??networkFor(s).sites.get(k)?.rights
      return {site:k,legal:r.legal,admin:r.admin,garrison:r.occupier??r.admin,tax:r.tax??r.admin}
    })
    return row.claims.map(k=>k.site+' 法理 '+k.legal+' · 驻军 '+k.garrison+' · 征税 '+k.tax).join('、')
  }
  return meta.choice==='B24.A'?'第 '+(s.turn+144)+' 回合巡查边镇接驳站':'随行学席按安置批次核对'
}
