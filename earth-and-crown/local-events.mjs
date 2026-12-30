// 地方事件只读取本局道路、车队、站点和工厂。没有默认前件。
import {traffic} from './traffic.mjs'
import {controller} from './foreign.mjs'
import {mineDepots} from './convoys.mjs'
import {networkFor} from './roads.mjs'

const owned=(s,k)=>s.civic.cities[k]&&!s.blocked.includes(k)&&controller(s,k)===s.actors[0]
const roads=s=>traffic(s.map,s.turn,s.sky,s.civic.network)
const mountainPass=['XR0824','XR0850'] // 洛桑出境的两条道路
export function passState(s){
  const a=s.civic,t=roads(s)
  const closed=mountainPass.every(k=>t.roads.has(k)&&t.capacity({roadId:k})===0)
  const stock=s.ledger.balances.KJE01?.med
  return {snow:s.sky.snow,closed,stock,low:owned(s,'KJE01')&&stock<6,relay:a.network.snowRelay?.bonus??0}
}
function mountain(s){
  const a=s.civic,n=a.network
  const blocked=s.sky.snow>=10
  // Only weather closures can be cleared. War, damage and orders are respected.
  if(blocked&&!n.snowRelay){
    n.gateRules??=[]
    if(!n.gateRules.some(r=>r.origin==='avalanche'&&r.from===s.turn))
      n.gateRules.push({origin:'avalanche',from:s.turn,until:s.turn+1,roads:mountainPass,closed:true})
  }
  if(n.gateRules)n.gateRules=n.gateRules.filter(r=>r.origin!=='avalanche'||r.until>s.turn)
  a.events.fields.snowRisk=Number(s.sky.snow>0)
}
function scout(s){
  const a=s.civic,obs=a.logistics.watchPost
  if(!obs||a.events.decisions.D08)return
  const target=networkFor(s).sites.get(obs.site)
  const routes=[...roads(s).roads.values()].filter(r=>r.ends.includes(obs.site))
  const co=[target.col,target.row]
  obs.reports=routes.slice(0,2).map(r=>({road:r.id,at:obs.last,position:co}))
}
function contracts(s){
  const a=s.civic,d=a.events,log=a.logistics
  if(!d.decisions.D09){
    const groups=a.forces.groups.filter(g=>g.units.some(u=>u.hp))
    const home=a.migrations.filter(m=>!m.receipt&&m.roads.length&&owned(s,m.target)&&m.target==='KZD52')
    if(!home.length&&!log.contracts)return
    const seen=new Set()
    log.contracts=home.filter(m=>!seen.has(m.city)&&seen.add(m.city)).slice(0,groups.length).map((m,i)=>({
      id:m.id,group:groups[i].id,city:m.target,count:m.count,from:m.city}))
    d.fields.laborContracts=log.contracts.length
    d.fields.labourDebt=log.contracts.length
    return
  }
  for(const job of log.contracts??[]){
    if(job.arrived||!owned(s,job.city))continue
    const m=a.migrations.find(m=>m.id===job.id&&m.receipt&&m.target===job.city&&m.count===job.count)
    if(!m)continue
    job.arrived=m.receipt
    const c=a.cities[m.target]
    c.repairHands=(c.repairHands??0)+m.count
    d.decisions.D09.evidence.push({text:'第 '+m.receipt+' 回合，'+m.count+' 人安置在 '+m.target+'，维修班报到'})
  }
}
function mines(s){
  const a=s.civic,d=a.events,l=a.logistics
  if(d.decisions.D10){
    const work=l.mineRoad
    if(work?.repairAt&&s.turn>=work.repairAt&&!work.finished&&owned(s,work.city)){
      work.finished=s.turn
      d.decisions.D10.evidence.push({text:'第 '+s.turn+' 回合，支线验收，沿线转运站每月维护减免一成'})
    }
    return
  }
  if(s.turn<7)return
  let q=l.mineRoad
  if((s.turn-1)%6===0){
    const bids=[]
    for(const site of ['RIM09','RIM04']){
      const id=mineDepots(s,[site]).find(k=>{
        const c=a.cities[k]
        return !bids.some(b=>b.id===k)&&c.allocation[2]>=70&&c.harvest?.turn===s.turn-1&&c.harvest.out.ore>0
      })
      if(id)bids.push({id,site,ore:a.cities[id].harvest.out.ore})
    }
    const load=bids.reduce((n,b)=>n+b.ore,0)
    if(bids.length===2&&load>roads(s).roads.get('XR0804').capacity){
      q=l.mineRoad={bids,load,road:'XR0804',start:s.turn,until:s.turn+6}
      ;(a.network.gateRules??=[]).push({from:s.turn,until:q.until,roads:[q.road],limit:3,origin:'mineWear'})
    }
  }
  d.fields.queueTurns=q&&s.turn<q.until?s.turn-q.start+1:0
}
function grid(s){
  const a=s.civic,d=a.events
  if(!d.decisions.B12||d.decisions.D12)return
  const site=d.fields.labSite,c=a.cities[site]
  const clinic=['COL03','COL08','COL06','COL02'].find(k=>owned(s,k)&&a.cities[k].clinic&&a.cities[k].buildings.CLINIC)
  const load=Number(!!c?.plan?.includes('REC09'))+Number(!!c?.plan?.includes('REC02'))+Number(!!clinic)
  d.fields.gridLoad=(a.gov.grants?.gridLoad??40)+load*16
  a.network.peak={site,clinic:clinic??null,requests:load}
}
const checks={KJE:mountain,SAM:scout,KZD:contracts,RIM:mines,COL:grid}
export function districtSignals(s){
  if(s.map===1096&&s.epoch[0]===1096)checks[s.actors[0]]?.(s)
}
export function districtRule(s,e){
  const a=s.civic,l=a.logistics,f=a.events.fields
  switch(e.id){
    case 'D07':{
      const p=passState(s)
      return p.snow>0&&p.closed&&p.low
    }
    case 'D08':{
      const [x,y]=l.watchPost?.reports??[]
      return !!y&&x.road!==y.road&&x.at<s.turn&&y.at<s.turn&&x.position.every((v,i)=>v===y.position[i])
    }
    case 'D09':return l.contracts?.length>=2&&l.contracts.every(c=>a.migrations.some(m=>m.id===c.id&&!m.receipt))
    case 'D10':{
      const q=l.mineRoad
      return !!q&&q.bids.length===2&&q.bids.every(b=>owned(s,b.id))&&s.turn<q.until&&roads(s).capacity({roadId:q.road})===3
    }
    case 'D12':{
      const p=a.network.peak,c=a.cities[p?.site]
      return p?.requests===3&&owned(s,p.site)&&owned(s,p.clinic)&&a.cities[p.clinic].clinic&&
        c.plan?.includes('REC02')&&c.plan.includes('REC09')&&!(c.factoryUntil>s.turn)&&f.gridLoad>=80
    }
    default:return true
  }
}
export function districtDecision(s,e,meta){
  const a=s.civic,log=a.logistics,n=a.network
  switch(meta.choice){
    case 'D07.A':
      n.snowRelay={turn:s.turn,bonus:2}
      n.gateRules=n.gateRules.filter(r=>r.origin!=='avalanche')
      n.gateRules.push({from:s.turn,until:Number.MAX_SAFE_INTEGER,roads:mountainPass,bonus:2,origin:'snowRelay'})
      return '洛桑两条出境路恢复通行，常驻接力站额外运量 2，战时封路仍有效'
    case 'D08.B':
      if(log.watchPost)log.watchPost.recheck=s.turn+6
      return '只复核先遣队报告，不揭示境外地图'
    case 'D09.A':case 'D09.B':
      return '按实到安置人口补充维修班，待报到 '+(log.contracts??[]).reduce((v,c)=>v+c.count,0)+' 人'
    case 'D10.A':
      if(log.mineRoad){
        if(!log.mineRoad.bids.some(b=>b.id===meta.city))throw Error('请在投标矿区 '+log.mineRoad.bids.map(b=>b.id).join('、')+' 调遣工兵')
        Object.assign(log.mineRoad,{repairAt:s.turn+6,city:meta.city})
        return '工兵六期验收，矿区八期后复工'
      }
      break
    case 'D11.A':
      n.inspections={turn:s.turn,express:1,sites:e.places.slice(0,2)}
      return '两岸名册已去重，保留一次快速查验'
    case 'D11.B':
      log.priority={sites:e.places,slots:3,batches:[]}
      return '凭许可登记一次转送，为本线留三批优先救助'
    case 'D12.B':
      return '先抵扣可用研究奖励，不足部分逐回合延期，不影响医院开诊'
  }
}
export function districtGuide(s){
  if(s.map!==1096)return []
  const a=s.civic,d=a.events.decisions
  switch(s.actors[0]){
    case 'KJE':{
      const p=passState(s)
      return ['洛桑出境 '+(p.closed?'封闭':'开放')+' · 雪险 '+p.snow.toFixed(1)+' · 首都药品 '+p.stock+' / 6 期'+(p.relay?' · 接力运量 +2':'')]
    }
    case 'KZD':return d.D09?[]:['从两个驻地分批迁往 KZD52，在到达前核对两支佣兵队，预留一辆在途商车。']
    case 'RIM':return d.D10?[]:['将 RIM14 和 RIM54 的源石采集调至七成，月结后查看支线磨损。可备一批尚未出发的两件货物分流。']
    case 'COL':return d.B12&&!d.D12?['保持军工、研究生产，并启用 COL03 或 COL08 诊所。当前峰值 '+(a.events.fields.gridLoad??0)+' / 80。']:[]
    default:return []
  }
}
