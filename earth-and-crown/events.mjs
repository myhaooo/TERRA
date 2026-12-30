import {countrySignals,countryGuide,countryRule} from './country-stories.mjs'
import {districtSignals,districtGuide,districtRule} from './local-events.mjs'
import {localSignals,localGuide,officeReady} from './provincial.mjs'
import {modernSignals,guide} from './continental.mjs'
import {queuedHere} from './traffic.mjs'
import {welcomeFamilies} from './people.mjs'
import {useTow,retryTransfer} from './mobile-events.mjs'
import {haulOrder,haulView} from './haul.mjs'
import {heavyLane} from './roads.mjs'
import {campaign,describe,reviewFront,frontStatus} from './war-stories.mjs'
import {transportChecks} from './convoys.mjs'
import stats from './content/v7/eventStats.json' with {type:'json'}
import {foreignChecks,eventActor,resolveCease,useCorridor} from './foreign-events.mjs'
import {towerChecks} from './tower-actions.mjs'
import {decide,settle} from './decisions.mjs'
import catalog from './content/v7/events.json' with {type:'json'}
import {compare,windowStatus} from './vendor/dot/event-window.mjs'
import {calendarAt} from './turns.ts'
export const table=new Map(catalog.rows.map(e=>[e.id,e]))
const byMap=new Map()
for(const e of table.values()){
  if(!byMap.has(e.map))byMap.set(e.map,[])
  byMap.get(e.map).push(e)
}
function context(s){
  const [year,month]=calendarAt(s.epoch,s.turn).date
  return {year,month,turn:s.turn,modernTurn:s.map===1096?s.turn:undefined}
}
function eventContext(s,e,fallback){
  const clock=s.civic.crisis?.clock
  if(e.id!=='B09'||!clock||clock.closed)return fallback
  const [year,month]=calendarAt(s.epoch,clock.parentTurn).date
  return {...fallback,year,month}
}
function testedFields(s,e){
  const t=e.trigger
  const list=[...(t.check?[t.check]:[]),...(t.all??[])]
  return e.id==='B03'&&s.civic.events.fields.defenderWon===1?list.filter(q=>q.field!=='modulesDue'):list
}
function matches(s,e){
  return s.map===e.map&&eventActor(s,e)===s.actors[0]&&s.civic.gov.nation===s.actors[0]&&
    Object.values(s.civic.cities).some(c=>!s.blocked.includes(c.id))
}
import {gateChecks} from './gate-events.mjs'
import {worksChecks} from './works-events.mjs'
const checks={service:s=>s.civic.forces.groups.some(g=>g.units.some(u=>u.hp)),...worksChecks,...gateChecks,queue:(s,f,e)=>queuedHere(s,e.places)||f.queueTurns>=2&&s.civic.migrations.some(m=>!m.receipt&&m.city===m.target&&!m.roads?.length),moving:(s,x,e)=>e.places.some(id=>['driving','docking'].includes(s.freight.moves[id]?.phase)),...transportChecks,...foreignChecks,...towerChecks,open:s=>Object.keys(s.civic.cities).some(id=>!s.blocked.includes(id)&&!s.civic.foreign.control[id]?.occupier),movingCore:(s,x)=>x.coreDetached===1&&x.powered===1&&x.headingToLungmen===1&&x.alertHours===36}
export function eligible(s,e,phase){
  const t=e.trigger,d=s.civic.events
  if(!matches(s,e)||phase!==t.phase||d.decisions[e.id]||d.expired.includes(e.id)||windowStatus(t,eventContext(s,e,context(s)))!=='inside')return false
  if(s.civic.era?.background.includes(e.id)&&s.epoch[0]===s.map)return false
  const prev=t.historyOrDecision
  const child=e.id==='D11'&&s.civic.crisis?.clock&&!s.civic.crisis.clock.closed
  if(prev&&!child&&!d.decisions[prev]&&!d.history.includes(prev))return false
  if(e.id==='B09'&&s.civic.crisis?.clock?.closed)return false
  const fields=d.fields
  for(const q of testedFields(s,e)){
    if(!Object.hasOwn(fields,q.field)||!compare(fields[q.field],q))return false
  }
  return domainRule(s,e)
}
export function domainRule(s,e){
  if(s.map!==e.map)return false
  const t=e.trigger,fields=s.civic.events.fields
  if(e.id[0]==='N'&&campaign(e))return countryRule(s,e)
  if(e.id[0]==='D'&&!districtRule(s,e))return false
  if(Object.hasOwn(checks,t.rule))return checks[t.rule](s,fields,e)===true
  if(e.id==='B17')return officeReady(s)&&testedFields(s,e).every(q=>compare(fields[q.field],q))
  if(e.id==='B12'&&fields.labSite){
    const lab=s.civic.cities[fields.labSite]
    return fields.classifiedRequest===1&&fields.energy>=6&&s.ledger.balances[fields.labSite].energy>=6&&
      !!lab?.plan?.includes('REC09')&&lab.plan.includes('REC02')&&!s.blocked.includes(lab.id)&&!s.civic.foreign.control[lab.id]?.occupier
  }
  if(t.rule==='legacy')return fields.exile===1||e.places.some(id=>s.civic.cities[id]&&!s.blocked.includes(id)&&!s.civic.foreign.control[id]?.occupier)
  return !!t.all?.length&&testedFields(s,e).every(q=>compare(fields[q.field],q))
}
export function priority(d,e){
  const {priority,boostIf:b}=e.trigger
  return priority+(b&&d.flags[b.flag]===b.is?b.priorityPlus:0)
}
export function scan(s,phase,only){
  if(!s.civic.events)return
  if(phase==='beforeOrders'){modernSignals(s);localSignals(s);districtSignals(s);settle(s,table);retryTransfer(s);welcomeFamilies(s);reviewFront(s)}
  // A delayed effect may have committed a new state draft.
  const d=s.civic.events
  countrySignals(s,table)
  if(s.civic.forces)d.fields.activeFormations=s.civic.forces.groups.filter(g=>g.units.some(u=>u.hp)).length
  const c=context(s)
  for(const e of byMap.get(s.map)??[]){
    if(only&&e.id!==only)continue
    if(eventActor(s,e)!==s.actors[0]||d.decisions[e.id]||d.expired.includes(e.id))continue
    if(windowStatus(e.trigger,eventContext(s,e,c))==='after'){
      d.expired.push(e.id)
      d.watch=d.watch.filter(id=>id!==e.id)
      d.queue=d.queue.filter(id=>id!==e.id)
    }else if(eligible(s,e,phase)&&!d.queue.includes(e.id))d.queue.push(e.id)
  }
  d.queue.sort((a,b)=>priority(d,table.get(b))-priority(d,table.get(a))||a.localeCompare(b))
}
function schedules(c){
  return c.effects.filter(x=>x.after&&x.op!=='flag').map(x=>(x.after==='arrival'?'签收时':x.after+' 回合后')+'结算 '+(stats[x.key]?.name??c.text))
}
function grainReview(s,e){
  return e.id==='C09'&&s.civic.events.decisions.A04?.choice!=='A04.A'
}
function choiceLabel(s,e,c){
  if(e.id==='B03'&&s.civic.events.fields.defenderWon===1)return c.id==='B03.A'?'守胜，申请双边停火':'守胜，提出无赔偿和约'
  if(grainReview(s,e))return c.id==='C09.A'?'统一粮秣标准，立即放行两批':'分三个月核验，每月优先一批'
  if(c.id==='C10.B'&&!s.civic.events.fields.exile)return '地方自治表决，须至少三城同意'
  return c.text
}
function reason(s,e,c,city){
  try{
    const draft=structuredClone(s)
    decide(draft,e,c,city,'quote')
    const receipt=draft.civic.events.decisions[e.id]
    const values=campaign(e)?[]:c.effects.filter(x=>x.op==='delta'&&x.after===0&&!(x.key==='cash'&&c.id==='A06.B'))
    const labels={goodwill:'信誉',cash:'资金',reserve:'北境预备'}
    const summary=values.map(x=>(labels[x.key]??stats[x.key].name)+' '+(x.value>=0?'+':'')+x.value)
    return {preview:[...receipt.evidence.map(item=>item.text),...summary,...(grainReview(s,e)?[]:schedules(c))].join(' · ')}
  }catch(err){
    if(err.message.startsWith('行动尚未接入')||err.message.startsWith('未接入数值'))
      return {reason:'行动尚未接入，当前仅供预览'}
    const reasons={NO_STOCK:'发货城库存不足',NO_PATH:'未找到可通行的运输路线',NO_RIGHT:'需要本方仓库调度权'}
    if(e.id==='A48'&&err.message.includes('暂无待'))return {reason:'请先在「迁徙与安置」登记一批真实居民。首都安全时按回乡名单核对。'}
    return {reason:reasons[err.message]??err.message}
  }
}
// A one-turn post-order choice must be available before the calendar advances.
// Check again against the final orders on submission, using the same phase guard.
function pending(s,e){
  const t=e.trigger
  if(e.id[0]==='N'&&!campaign(e))return false
  const single=t.phase==='afterOrders'&&Array.isArray(t.window)&&t.window[0]===t.window[1]&&s.turn===t.window[0]
  return (s.civic.events.queue.includes(e.id)||single||campaign(e)&&t.phase==='afterOrders')&&eligible(s,e,t.phase)
}
export const events={
  afterDiplomacy:resolveCease,
  order(s,b,id){
    if(['bookHaul','cancelHaul','deferHaul'].includes(b.action))return haulOrder(s,b,id)
    if(b.action==='useTow'&&Object.keys(b).length===3)return useTow(s,id)
    if(b.action==='evacuate')return useCorridor(s,b)
    if(Object.keys(b).some(k=>!['domain','city','action','event','choice'].includes(k)))throw Error('只能提交既定事件选项')
    const e=table.get(b.event),c=e?.choices.find(t=>t.id===b.choice)
    if(b.action!=='decide'||!c||!pending(s,e))throw Error('已决或窗口未开启')
    return decide(s,e,c,b.city,id)
  },
  open(s){s.civic.events={queue:[],expired:[],decisions:{},fields:{},flags:{},history:[],watch:[],bound:{},values:{},delayed:[]}},
  view(s,city){
    const d=s.civic.events
    const rows=(byMap.get(s.map)??[]).filter(e=>pending(s,e))
    rows.sort((a,b)=>priority(d,b)-priority(d,a)||a.id.localeCompare(b.id))
    const orders=Object.values(d.decisions).flatMap(choice=>choice.evidence.map(item=>item.orders??item.order)).flat().filter(Boolean)
    const actions=s.civic.foreign.actions.filter(a=>orders.includes(a.key)).map(a=>({
      key:a.key,status:a.status,ready:a.ready,signatures:a.signatures,
      until:s.civic.foreign.agreements.find(t=>t.source===a.key&&!t.ended)?.until
    }))
    return {guide:[...guide(s),...localGuide(s),...districtGuide(s),...countryGuide(s)],district:s.civic.logistics.district,tow:s.civic.logistics.tractor,medical:s.civic.network.medOnly&&{...s.civic.network.medOnly,pending:!!s.civic.gov.ballotPenalty},haul:haulView(s),industry:(s.civic.gov.industryCredit??0)/1e6,crews:s.civic.projectsCrews,lane:heavyLane(s),actions,corridors:s.civic.network.relief??[],turn:s.turn,rows:rows.map(e=>({
      ...describe(s,e),priority:priority(d,e),id:e.id,title:e.title,body:e.body,until:Array.isArray(e.trigger.window)?e.trigger.window[1]:null,choices:e.choices.map(c=>({id:c.id,text:choiceLabel(s,e,c),...reason(s,e,c,city)}))})),
      expired:d.expired,watch:d.watch,decisions:Object.values(d.decisions).map(t=>({...t,front:frontStatus(s,t),...describe(s,table.get(t.event),t.turn)})),pending:d.delayed,values:d.values}
  }
}
