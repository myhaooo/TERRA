import {equipped} from './equipment.mjs'
import civic from './content/v7/civic.json' with {type:'json'}
import atlas from './atlas.json' with {type:'json'}
import forces from './content/v7/mobilization.json' with {type:'json'}
import {fiscalStatic,cents} from './vendor/dot/economy.mjs'
import {buildings} from './production.mjs'
import {calendarAt} from './turns.ts'
import {traffic} from './traffic.mjs'
import {localRights} from './transit.mjs'

const maintenance=b=>Object.entries(b).reduce((sum,[k,n])=>sum+buildings[k].upkeep100*n,0)
const startFor=(map,actor)=>civic.starts.find(t=>t.id===actor&&t.map===map)
export function baseline(map,actor,scenario){
  const start=startFor(map,actor)
  return fiscalStatic({map,stability:start.stability,taxBaseCents:cents(start.taxBase),workers:start.workers,
    active:forces[map][actor].active,maintenanceCents:maintenance(start.buildings),treasuryCents:cents(start.treasury),
    taxFactorBP:{基准:10000,封锁:6500,贸易繁荣:11500}[scenario]})
}
export function initFinance(s){
  const a=s.civic
  a.finance={opening:a.treasury,months:[],debt:[],credit:100,defaults:0,arrears:0,entries:[],accrual:{},seat:startFor(s.map,s.actors[0]).seat}
}
export function cash(s,amount,reason,city){
  if(!Number.isSafeInteger(amount)||s.civic.treasury+amount<0)throw Error('国库不足')
  s.civic.treasury+=amount
  s.civic.finance.entries.push({turn:s.turn,city,amount,reason})
}
export function reach(s,from){
  const t=traffic(s.map,s.turn,s.sky,s.civic?.network),links=new Map()
  for(const road of t.roads.values()){
    if(!t.capacity({roadId:road.id})||road.through.some(n=>n!==s.actors[0])||road.ends.some(id=>s.blocked.includes(id)))continue
    for(const id of road.ends){
      if(!links.has(id))links.set(id,[])
      links.get(id).push(...road.ends)
    }
  }
  const seen=new Set([from])
  for(const id of seen)for(const other of links.get(id)??[])seen.add(other)
  return seen
}
export function accrue(s){
  const a=s.civic,actor=s.actors[0],{days}=calendarAt(s.epoch,s.turn)
  for(const t of [...atlas[s.map].cities,...(a.towns??[])]){
    if(!t.isCity||t.region!==actor)continue
    const r=s.civic.foreign?.control[t.id]??localRights(t)
    const percent=r.occupier?(r.occupier===actor?60:0):r.tax===actor?100:0
    const c=a.cities[t.id]
    c.controlDays=(c.controlDays??0)+(c.noTaxesUntil>s.turn?0:days*percent)
  }
}
export function ceiling(f){
  if(f.defaults>=2||f.months.length<6||f.months.slice(-6).some(m=>m.net>=0))return 0
  return Math.max(0,f.months.slice(-3).reduce((n,m)=>n+m.revenue,0)-f.debt.reduce((n,b)=>n+b.principal,0))
}
export function borrow(s,{body}){
  const f=s.civic.finance,amount=body.amount
  if(s.civic.foreign?.control[f.seat]?.occupier&&!f.plates)throw Error('印版失守')
  if(!Number.isSafeInteger(amount)||amount<=0||amount>ceiling(f))throw Error('超出可抵押额度')
  const id='D'+(f.debt.length+1)
  f.debt.push({id,principal:amount,part:Math.ceil(amount/6),interest:0})
  cash(s,amount,'发行债券 '+id)
  return {status:'借入 '+(amount/100).toFixed(2),id,amount}
}
export function serviceDebt(s){
  const a=s.civic,f=a.finance
  let due=0,paid=0
  for(const b of f.debt){
    if(!b.principal&&!b.interest)continue
    b.interest+=Math.round(b.principal*Math.max(0,150+equipped(s,'loanRateBP')+(a.gov?.modifiers.debtRateBP??0))/10000)
    const installment=Math.min(b.part,b.principal)
    due+=installment+b.interest
    const interest=Math.min(a.treasury,b.interest)
    b.interest-=interest
    const principal=Math.min(a.treasury-interest,installment)
    b.principal-=principal
    a.treasury-=principal+interest
    paid+=interest+principal
  }
  if(paid<due){f.defaults++;f.credit=Math.max(0,f.credit-8)}
  return {due,paid}
}
export function closeFinance(s){
  const a=s.civic,f=a.finance,{date,days}=calendarAt(s.epoch,s.turn)
  const monthKey=date.slice(0,2).join('-')
  if(f.months.at(-1)?.monthKey===monthKey)return
  const connected=reach(s,f.seat),stability=Math.max(0,a.stability-s.weather.cold)
  const totals={revenue:0,maintenance:0,services:0,payroll:0},rows={}
  function book(key,micro){
    const v=(f.accrual[key]??0)+micro
    f.accrual[key]=v%1000000
    return Math.trunc(v/1000000)
  }
  for(const c of Object.values(a.cities)){
    const control=c.controlDays??0
    c.controlDays=0
    const tax=Math.trunc(cents(c.incomeBase)*(300+stability)*(s.map===1029?84:100)*control/(4*(25+days)))
    let taxBP=Math.min(f.taxFreeze?.until>s.turn?f.taxFreeze.ceiling:6000,a.gov?.modifiers.taxBP??0)
    const veto=taxBP>0&&tax>0&&f.vetoes?.find(v=>v.city===c.id&&!v.used)
    if(veto){
      veto.used=s.turn
      s.civic.events.values.veto--
      f.entries.push({turn:s.turn,city:c.id,amount:0,reason:'选帝侯行使一次本区加税否决权'})
      taxBP=0
    }
    const total=(c.taxCarry??0)+tax+Math.trunc(tax*taxBP/10000)
    c.taxCarry=total%1000000
    c.localCash=(c.localCash??0)+Math.trunc(total/1000000)
    const revenue=connected.has(c.id)?c.localCash:0
    c.localCash-=revenue
    const row=rows[c.id]={revenue,maintenance:Math.round(maintenance(c.buildings)*(10000+(a.gov?.modifiers.upkeepBP??0))/10000),services:book('services',c.available*2500),
      payroll:book('payroll',c.active*125000),control,localCash:c.localCash}
    const job=a.logistics?.mineRoad
    if(job?.finished&&job.city===c.id)row.maintenance-=Math.floor(row.maintenance/10)
    for(const k in totals)totals[k]+=row[k]
    row.growth=c.lastGrowth?.delta??0
    row.foodShortageBP=c.shortage??0
    row.delivered=s.freight.shipments.filter(m=>m.target===c.id&&m.receipt&&m.receipt.turn>s.turn-6&&!m.returning).map(m=>({id:m.shipmentId,quantity:m.quantity,good:m.cargo}))
    row.ip=c.factory?.civil??0
    row.energy=c.factory?.lines.find(l=>l.id==='REC04')?.output.energy??0
    row.stop=c.factory?.lines.filter(l=>l.reason!=='满产').map(l=>l.reason)??[]
  }
  if(a.logistics?.northernOffice&&a.gov.grants?.tax<0){
    const waiver=-100*a.gov.grants.tax
    let left=waiver
    for(const row of Object.values(rows)){
      const loss=Math.min(row.revenue,left)
      row.revenue-=loss;totals.revenue-=loss;left-=loss
      if(!left)break
    }
    f.entries.push({turn:s.turn,city:f.seat,amount:left-waiver,reason:'北方仓站地方保管减税（已计入收入）'})
  }
  if(f.customsWaiver){
    let left=f.customsWaiver
    for(const row of Object.values(rows)){
      const loss=Math.min(row.revenue,left)
      row.revenue-=loss;totals.revenue-=loss;left-=loss
      if(!left)break
    }
    f.entries.push({turn:s.turn,city:f.seat,amount:left-f.customsWaiver,reason:'搜救免关税（已从收入扣减）'})
    delete f.customsWaiver
  }
  const aid=f.aidRepayment
  if(aid?.remaining){
    let left=Math.min(aid.remaining,aid.installment)*100
    const start=left
    for(const row of Object.values(rows)){
      const part=Math.min(row.revenue,left)
      row.revenue-=part;totals.revenue-=part;left-=part
      if(!left)break
    }
    aid.remaining=(Math.round(aid.remaining*100)-start+left)/100
    f.entries.push({turn:s.turn,city:aid.city,amount:left-start,reason:'军械外援抵还（已计入收入）'})
    if(!aid.remaining)s.civic.gov.grants.tax+=aid.installment
  }
  if(f.detour&&!f.detour.collected&&f.claims?.length===3){
    cash(s,300,'双区税单清缴',f.detour.city)
    f.detour.collected=s.turn
  }
  if(f.checkpoint?.crossed){
    const t=f.checkpoint,income=t.rate*100
    cash(s,income,'P7 商运过路税',t.city)
    cash(s,-Math.floor(income/2),'关卡守军分成',t.city)
    t.collected=s.turn
    delete t.crossed
  }
  for(const load of f.gateFreight??[]){
    if(load.settled)continue
    const row=rows[load.source]
    // The gate's share comes from already-collected origin tax. Never issue a second tax receipt.
    const share=row?Math.min(row.revenue,100):0
    if(share&&load.actor!==s.actors[0]){row.revenue-=share;totals.revenue-=share}
    load.settled=s.turn
    load.share=share
    f.entries.push({turn:s.turn,city:load.source,amount:load.actor===s.actors[0]?0:-share,
      reason:load.gate+' 民用商运 '+load.shipment+' · '+load.actor+' 管制方分税 '+share/100+'（已计入收入）'})
  }
  const {revenue,maintenance:upkeep,services,payroll}=totals
  const policyCash=(a.gov?.modifiers.monthlyCash??0)*100
  if(policyCash)f.entries.push({turn:s.turn,city:f.seat,amount:policyCash,reason:'施政收支'})
  const owed=upkeep+services+payroll+f.arrears-Math.min(0,policyCash)
  a.treasury+=Math.max(0,policyCash)
  const settled=Math.min(a.treasury+revenue,owed)
  f.arrears=owed-settled
  a.treasury+=revenue-settled
  const debt=serviceDebt(s)
  const net=a.treasury-f.opening
  f.months.push({monthKey,...totals,rows,debt,net,opening:f.opening,closing:a.treasury,arrears:f.arrears,entries:f.entries})
  f.entries=[]
  f.opening=a.treasury
}
export function budgetView(s,city){
  const f=s.civic.finance
  const months=f.months.map(({rows,...m})=>({...m,city:rows[city]}))
  const samples=['基准','封锁','贸易繁荣'].map(k=>({name:k,...baseline(s.map,s.actors[0],k)}))
  return {months,samples,ceiling:ceiling(f),credit:f.credit,debt:f.debt,entries:f.entries}
}
