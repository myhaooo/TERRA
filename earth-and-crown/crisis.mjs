import {createCrisisClock,stepCrisisClock,crisisEligible} from './vendor/dot/history.mjs'
import {calendarAt} from './turns.ts'
import {dateAt} from './history.mjs'
import {table,scan,events} from './events.mjs'
import {moveCommand,moveQuote} from './relocation.mjs'
import {networkFor} from './roads.mjs'
import {overland} from './routes.mjs'
import {hexDistance} from './vendor/dot/map.mjs'

export const active=s=>!!s.civic.crisis?.clock&&!s.civic.crisis.clock.closed
const routeBody={city:'URS07',percent:80}
function eligibleRoute(s,city){
  return s.map===1096&&s.actors[0]==='URS'&&city===routeBody.city&&!s.freight.moves.URS07&&
    !s.civic.crisis?.clock&&!s.civic.events.decisions.B09&&!s.civic.foreign.control.URS07?.occupier
}
function approachPlan(s){
  const net=networkFor(s)
  const point=k=>{const site=net.sites.get(k);return [site.col,site.row]}
  const origin=point('URS07'),goal=point('YEN02')
  const route=overland(net.grid,origin,goal)
  if(!route.ok)throw Error('轨迹不可达')
  // Only the domestic leg can be ordered. No foreign entry or port is granted.
  const edge=route.path.findIndex(p=>net.grid.get(...p).region!=='URS')
  if(edge<4)throw Error('缺少合法的本土行城走廊')
  const path=route.path.slice(0,edge),stop=path.at(-1)
  if(Object.values(s.freight.moves).some(m=>hexDistance(m.stop,stop)===0))throw Error('接驳位被占用')
  const plan={id:'URS07',path,stop,via:'URS07',length:path.length-1,tilesPerRound:2,coreTarget:goal}
  const estimate=moveQuote(s,net,routeBody,plan)
  if(!estimate.ok)throw Error(estimate.reason)
  const arrival=dateAt(s,s.turn+estimate.approachTurns).slice(0,7)
  if(!table.get('B09').trigger.months.includes(arrival))throw Error('预计抵达时已过预警窗口')
  if(estimate.available<estimate.fuel)throw Error('能源不足，转移需要 '+estimate.fuel)
  return {net,plan,estimate}
}
function depart(s,b,id){
  if(!eligibleRoute(s,b.city))throw Error('当前不能调度切尔诺伯格核心')
  const {net,plan}=approachPlan(s)
  const r=moveCommand(s,net,{kind:'Move',body:routeBody},id,plan)
  return '核心转移 · 至境内边界 '+plan.length+' 格，预计能源 '+r.fuel+'，接近龙门可能触发预警'
}
export function startAlert(s,metrics,offsetHours){
  if(s.map!==1096||!['URS','YEN'].includes(s.actors[0])||s.civic.crisis?.clock||
    s.civic.events.decisions.B09||s.civic.events.expired.includes('B09'))return false
  const {date:[y,m,d],days}=calendarAt(s.epoch,s.turn)
  if(!Number.isInteger(offsetHours)||offsetHours<0||offsetHours>=days*24)return false
  const date=[y,m,d+Math.floor(offsetHours/24)].map(x=>String(x).padStart(2,'0')).join('-')
  const event=table.get('B09')
  if(!crisisEligible(event,date,metrics).eligible)return false
  const clock=createCrisisClock({event,date,metrics,epoch:s.epoch,parentTurn:s.turn,offsetHours})
  const fields=s.civic.events.fields
  for(const {field} of event.trigger.all)fields[field]=metrics[field]
  fields.crisisActive=1
  s.civic.crisis={clock:{...clock,alertHours:metrics.alertHours,monthKey:date.slice(0,7),settled:[]},interrupted:false}
  scan(s,'interrupt')
  scan(s,'afterOrders','D11')
  return true
}
export function detect(s){
  const m=s.freight.moves.URS07
  if(!m?.coreTarget||m.phase!=='driving'||m.halted||m.wait||m.length-m.pathIndex>2||m.pathIndex===0||s.civic.crisis?.clock)return
  const dist=p=>hexDistance(p,m.coreTarget)
  // The last two domestic hexes are the contact approach. The alert begins
  // 18 hours before the reporting boundary, leaving a second 18 hours after it.
  const metrics={coreDetached:Number(m.link===null&&m.pathIndex>0),
    powered:Number(m.spent>0&&s.ledger.balances.URS07.energy>0),
    headingToLungmen:Number(dist(m.stop)<dist(m.position)&&dist(m.position)<dist(m.path[0])),alertHours:36}
  if(startAlert(s,metrics,calendarAt(s.epoch,s.turn).days*24-18))m.halted='接触区处置中'
}
function close(s){
  const fields=s.civic.events.fields
  fields.crisisActive=0
  fields.alertHours=0
  const m=s.freight.moves.URS07
  if(m?.halted==='接触区处置中')delete m.halted
  const decision=s.civic.events.decisions.B09
  if(decision&&!s.civic.crisis.report){
    const stopped=decision.choice==='B09.A'
    const damage=s.weather.damage.URS07
    const moved=s.civic.migrations.filter(r=>r.turn===decision.turn&&r.city==='URS07'&&r.via==='URS07')
    const report=s.civic.crisis.report={closed:s.turn,hours:s.civic.crisis.clock.elapsedHours,
      hull:damage?.hull??100,facilities:damage?.facilities??100,evacuated:moved.reduce((n,r)=>n+r.count,0),
      batches:moved.map(r=>r.id),stopped,goodwill:s.civic.gov.goodwill}
    if(stopped)s.civic.foreign.inquiry={to:'YEN',from:s.turn,basis:decision.receiptId,site:'URS07',status:'待跨境核查'}
    decision.evidence.push({text:'处置结束 · 城体 '+report.hull+'% · 设施 '+report.facilities+'% · 已出发 '+report.evacuated+
      ' 人 · 外交信誉 '+report.goodwill+(stopped?' · 已立跨境调查案':' · 交涉渠道保留')})
  }
  s.civic.events.queue=s.civic.events.queue.filter(id=>!['B09','D11'].includes(id))
}
// Only the unused part of the ordinary turn runs after the interrupt.
// Development, movement and tax receipts still post at a single turn boundary.
export function finishParent(s){
  const clock=s.civic.crisis?.clock
  if(!clock||clock.turn<s.turn)return
  const duration=calendarAt(s.epoch,s.turn).days*24
  const before=s.turn===clock.parentTurn?clock.startOffsetHours:0
  const crossed=clock.turn===s.turn+1
  const used=crossed?duration:clock.offsetHours
  const after=duration-used
  const hours=used-before
  const already=clock.settled.reduce((total,row)=>total+row.hours,0)
  if((!crossed&&!clock.closed)||after<0||hours<0||hours+already+(crossed?clock.offsetHours:0)!==clock.elapsedHours)
    throw Error('危机时间与父回合不符')
  if(clock.settled.some(row=>row.turn===s.turn))throw Error('本回合已结算')
  clock.settled.push({turn:s.turn,before,hours,after})
}
export function timer(s){
  const c=s.civic.crisis?.clock
  if(!c)return {hoursUsed:0,parent:null}
  const hoursUsed=c.turn===s.turn?c.offsetHours:0
  return {hoursUsed,parent:structuredClone({...c,interrupted:s.civic.crisis.interrupted})}
}
export function finishStop(s){
  const x=s.civic.crisis
  x.clock=stepCrisisClock(x.clock,{stop:true})
  close(s)
}
export const crisis={
  order(s,b,id){
    if(Object.keys(b).some(k=>!['domain','action','city'].includes(k)))throw Error('不可指定时钟或触发字段')
    if(b.action==='depart')return depart(s,b,id)
    if(!active(s))throw Error('没有进行中的危机')
    const x=s.civic.crisis,c=x.clock
    if(b.action==='pause'&&!x.interrupted){x.interrupted=true;return '中断处置 · 时间已冻结'}
    if(b.action==='resume'&&x.interrupted){x.interrupted=false;return '继续处置 · 未重复计时'}
    if(b.action!=='step'||x.interrupted)throw Error('请先恢复危机时钟')
    if(c.steps===5&&s.actors[0]==='URS'&&!s.civic.events.decisions.B09){
      const row=events.view(s,b.city).rows.find(e=>e.id==='B09')
      if(row?.choices.some(x=>!x.reason))throw Error('请先决定停机或疏散')
      if(!s.civic.events.expired.includes('B09'))s.civic.events.expired.push('B09')
      x.unresolved=true
    }
    const next=stepCrisisClock(c)
    next.monthKey=dateAt(s,next.turn).slice(0,7)
    x.clock=next
    if(next.closed)close(s)
    return (x.unresolved?'无可执行方案，预警到期 · ':'')+'第 '+next.steps+' 段 · 已用 '+next.elapsedHours+' 小时'
  },
  view(s,city){
    const x=s.civic.crisis
    const state=timer(s)
    let depart
    if(eligibleRoute(s,city)){
      try{depart=approachPlan(s).estimate}
      catch(error){depart={reason:error.message}}
    }
    const move=s.freight.moves.URS07
    return {...state,active:active(s),depart,
      approaching:!!move?.coreTarget&&!x&&['preparing','driving'].includes(move.phase),
      left:calendarAt(s.epoch,s.turn).days*24-state.hoursUsed,
      closedMonths:s.civic.finance.months.map(m=>m.monthKey.replace(/-(\d)$/,'-0$1'))}
  }
}
