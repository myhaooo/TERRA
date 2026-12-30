import {reviewEnd} from './review.mjs'
import {active,detect,timer,finishStop,finishParent} from './crisis.mjs'
import {settle} from './decisions.mjs'
import {scan,table} from './events.mjs'
import {supplyCheck,roadInterruptions} from './war-stories.mjs'
import {initializeDomains,monthlyDomains,domainTurn,domainOrder,domainView} from './domains.mjs'
import {openResearch,researchOrder,advanceResearch} from './research.mjs'
import {priorityCare} from './production.mjs'
import {openEconomy,economyOrder,economyTurn,economyView} from './economy.mjs'
import {laborChange,laborOrder,resetLabor} from './labor.mjs'
import {openAccounts,accounts,trace} from './civic.mjs'
import {forecast,weatherState,finishWeather,weatherView} from './weather.mjs'
import {motion,moveQuote} from './relocation.mjs'
import {world,openingStock,freshFreight,operate,travel,transportView,quoteTrip} from './freight.mjs'
import * as shell from './vendor/dot/commands.mjs'
import data from './content/v7/depots.json' with { type:'json' }
import atlas from './atlas.json' with { type:'json' }

export function indexDepots(catalog, maps) {
  if(catalog.version!=='V7')throw Error('depots.json · version')
  const index=new Map()
  for (const row of catalog.depots) {
    const key = JSON.stringify([row.map,row.actor])
    const {admin,occupier,legal} = row.rights
    const map=maps[row.map]
    if(index.has(key))throw Error('depots.json · 重复键 '+key)
    if(!map?.countries.some(n=>n.id===row.actor))throw Error('depots.json · actor '+key)
    if(!map.cities.some(p=>p.id===row.account&&p.isCity&&p.legal===row.actor))
      throw Error('depots.json · account '+key)
    if(admin!==row.actor||legal!==admin||occupier||catalog.restricted.some(([m,id])=>m===row.map&&id===row.account))
      throw Error('depots.json · rights '+key)
    if(!Number.isSafeInteger(row.stock)||row.stock<0)throw Error('depots.json · stock '+key)
    index.set(key, row)
  }
  return index
}
let depots
export function canInspect(scenario, place) {
  const rights=place.rights
  return place.legal===scenario.actor && rights?.legal===scenario.actor &&
    rights.admin===scenario.actor && !rights.occupier
}
const deny = (reason,extra={}) => ({
  accepted:false,reason,rule:reason,entityId:null,required:null,available:null,nextAction:null,...extra
})
const pending = state => Object.values(state.commands).find(c=>c.status==='reserved')

export function openCampaign(scenario,gameId,weatherFrom=1) {
  const {map,actor,epoch,seed}=scenario
  const balances=openingStock(map,t=>t.legal===actor)
  const state=shell.createCommandState({gameId,map,epoch,seed,actors:[actor],phase:'orders',
    balances})
  state.blocked=atlas[map].cities.filter(t=>t.legal===actor&&!canInspect(scenario,t)).map(t=>t.id)
  openAccounts(state)
  state.freight=freshFreight()
  openEconomy(state)
  openResearch(state)
  initializeDomains(state)
  state.weather=weatherState(weatherFrom)
  state.sky=forecast(state)
  scan(state,'beforeOrders')
  return state
}

// One private ledger per exercise. Callers receive projections, never the mutable state.
import {verifyParent,transfer} from './inheritance.mjs'
// Only code can choose an opening provider. The save loader always uses the
// canonical one. Controlled scenarios share the same request and replay path.
export function ordersFrom(opening,inspect=false){
  return (scenario, gameId, journal, parent=journal?.inheritance)=>replay(scenario,gameId,journal,parent,undefined,opening,inspect)
}
export const createOrders=ordersFrom(openCampaign)
function replay(scenario,gameId,journal,parent,child,opening=openCampaign,inspect=false){
  depots??=indexDepots(data,atlas)
  const {map,actor}=scenario
  const depot=depots.get(JSON.stringify([map,actor]))
  if (!depot) throw Error('depots.json · 无可用仓库')
  const {account,stock}=depot
  const preset=data.preset
  const split=preset.map===map && preset.account===account ? preset.parts : []
  const total=split.reduce((n,p)=>n+p.quantity,0)
  const systems={weatherFrom:journal?.systems?.weatherFrom??journal?.turn??1}
  if(!Number.isSafeInteger(systems.weatherFrom)||systems.weatherFrom<1||systems.weatherFrom>(journal?.turn??1))throw Error('季节版本损坏')
  systems.economyFrom=journal?.systems?.economyFrom??journal?.turn??1
  if(!Number.isSafeInteger(systems.economyFrom)||systems.economyFrom<1||systems.economyFrom>(journal?.turn??1))throw Error('经济版本损坏')
  let state=opening(scenario,gameId,systems.weatherFrom)
  if(state.ledger.balances[account]?.supply!==stock)throw Error('开局军需投影不一致')
  if(parent!==undefined){
    verifyParent(parent,scenario,gameId)
    parent=structuredClone(parent)
    replay(parent.scenario,parent.gameId,parent,undefined,state)
    scan(state,'beforeOrders')
  }
  const requests=[]
  const policy = {
    observe(s,who) {
      if(who!==actor||s.blocked.includes(account)) throw Error('NO_RIGHT')
      return {...shell.stockView(s,account,'supply'),hasOrder:!!pending(s)}
    },
    plan(obs,r) {
      if(r.kind!=='Reserve')return deny('UNSUPPORTED')
      if(r.body?.account!==account)return deny('NO_RIGHT')
      const quantity=r.body.quantity
      if(!Number.isSafeInteger(quantity)||quantity<=0||
          Object.keys(r.body).some(k=>!['quantity','account'].includes(k)))return deny('CORRUPT')
      if(quantity>obs.free)return deny('NO_STOCK',{entityId:account,required:quantity,available:obs.free,nextAction:'REDUCE'})
      if(obs.hasOrder)return deny('LOCKED',{nextAction:'WITHDRAW'})
      const lines=quantity===total?split:[{target:account,quantity}]
      if(lines.some(p=>state.blocked.includes(p.target)))return deny('NO_RIGHT')
      return {accepted:true, reservations:lines.map(p=>({account,key:'supply',...p})),
        stock:obs.stock,quantity,freeAfter:obs.free-quantity}
    }
  }
  function request(kind,quantity) {
    const body=kind==='Reserve'?{account,quantity}:kind==='Withdraw'?{commandId:pending(state)?.id??null}:{}
    return {schema:6,gameId,map,actor,kind,turn:state.turn,phase:state.phase,expectedRevision:state.revision,
      idempotencyKey:[state.turn,state.revision,kind].join('-'),body}
  }
  function project(result){
    const {state:_,...out}=result
    return out
  }
  function quote(r){return project(shell.quote(state,r,policy))}
  function issueNational(draft,r,id){
    const b=r.body
    const deciding=b.domain==='events'&&b.action==='decide'&&['B09','D11'].includes(b.event)
    if(active(draft)&&b.domain!=='crisis'&&!(deciding&&!draft.civic.crisis.interrupted))throw Error('局部危机期间普通命令暂停')
    const out=domainOrder(draft,r,id)
    if(deciding&&b.choice==='B09.A'&&active(draft))finishStop(draft)
    if(draft.civic.crisis?.clock.turn===draft.turn+1)finishTurn(draft)
    return out
  }
  function apply(r){
    if(!r || r.actor!==actor || r.map!==map || r.gameId!==gameId)return deny('NO_RIGHT')
    const repeated=state.receipts[JSON.stringify([state.gameId,actor,r.idempotencyKey])]
    if(active(state)&&r.kind!=='National'&&!repeated)return deny('LOCKED')
    let result
    switch(r.kind){
      case 'Reserve': result=shell.submit(state,r,policy);break
      case 'Withdraw':result=shell.withdraw(state,r);break
      case 'Lock':
        result=shell.lock(state,r)
        if(result.accepted&&!result.replayed&&!pending(state))return deny('PREREQUISITE')
        break
      case 'National':result=shell.execute(state,r,issueNational);break
      case 'StartResearch':case 'SwitchResearch':case 'PauseResearch':case 'ResumeResearch':
        result=shell.execute(state,r,researchOrder)
        break
      case 'Reassign':case 'Recruit':case 'Demobilize':
        result=shell.execute(state,r,laborOrder)
        break
      case 'Move':case 'CancelMove':case 'Reroute':case 'Send':case 'Dispatch':case 'Pause':case 'Resume':case 'Receive':
        result=shell.execute(state,r,operate)
        break
      case 'Migrate':case 'Settle':case 'Gather':case 'ShipImport':case 'ReturnImport':case 'CancelImport':case 'ReceiveImport':case 'CancelBuild':case 'PauseBuild':case 'ResumeBuild':case 'RoadControl':case 'Bond':case 'Import':case 'Build':case 'Produce':
        result=shell.execute(state,r,economyOrder)
        break
      default:return deny('UNSUPPORTED')
    }
    if(result.accepted&&!result.replayed){
      requests.push(structuredClone(r))
      state=result.state
      if(state.civic.events.delayed.some(job=>job.at===null&&!job.done))settle(state,table,true)
    }
    return project(result)
  }
  function view(){
    return {review:state.civic.review.reports.at(-1)?.turn,crisis:active(state),account,turn:state.turn,revision:state.revision,...shell.stockView(state,account,'supply'),
      pending:pending(state)?.proposal.quantity??0,locked:state.phase==='lockAndMove',
      history:structuredClone(state.history)}
  }
  function advance(next){
    if(pending(state))throw Error('请先撤回或锁定本回合预留')
    if(!Number.isSafeInteger(next)||next<=state.turn)throw Error('回合不符')
    if(next-state.turn>1000000)throw Error('回合超出范围')
    const draft={...state,ledger:structuredClone(state.ledger),civic:structuredClone(state.civic),weather:structuredClone(state.weather),freight:structuredClone(state.freight),phase:'orders',lockedActors:[]}
    while(draft.turn<next){
      if(active(draft))throw Error('请先处理局部危机')
      finishTurn(draft)
    }
    state=draft
  }
  function finishTurn(draft){
      finishParent(draft)
      if(draft.turn>=systems.economyFrom)priorityCare(draft)
      roadInterruptions(draft)
      supplyCheck(draft,table.get('A04'),table.get('A08'),table.get('A28'),table.get('A30'),table.get('A36'))
      scan(draft,'afterOrders')
      travel(draft)
      finishWeather(draft)
      advanceResearch(draft)
      domainTurn(draft)
      if(draft.civic.events.delayed.some(job=>job.at===null&&!job.done))settle(draft,table,true)
      if(draft.turn>=systems.economyFrom)economyTurn(draft)
      monthlyDomains(draft)
      scan(draft,'interrupt')
      reviewEnd(draft)
      for(const c of Object.values(draft.civic.cities))resetLabor(c,draft.turn%6===0)
      draft.revision++
      draft.turn++
      draft.sky=forecast(draft)
      scan(draft,'beforeOrders')
      detect(draft)
  }
  function checkpoint(){
    return JSON.stringify({version:2,gameId,scenario,requests,turn:state.turn,history:state.history,
      freight:state.freight,systems,weather:state.weather,...(parent?{inheritance:parent}:{})})
  }
  // Older v2 builds stored fewer projections. Validate their recorded fields against replay.
  function matchesFreight(saved){
    const live=state.freight
    if(!saved||!Array.isArray(saved.shipments)||saved.shipments.length!==live.shipments.length)return false
    if(JSON.stringify(saved.haul)!==JSON.stringify(live.haul))return false
    if(JSON.stringify(saved.moves??{})!==JSON.stringify(live.moves))return false
    return saved.shipments.every((item,i)=>{
      const computed=live.shipments[i]
      const required=['shipmentId','source','target','receiver','quantity','cargo','batch','created',
        'segments','distance','pathIndex','status','receipt']
      if(!item||!required.every(key=>Object.hasOwn(item,key)))return false
      return Object.keys(item).every(key=>Object.hasOwn(computed,key)&&JSON.stringify(item[key])===JSON.stringify(computed[key]))
    })
  }
  // Replay accepted requests against original stock. Never trust persisted free balances.
  if(journal){
    if(![1,2].includes(journal.version)||journal.gameId!==gameId||!Array.isArray(journal.requests)||
       journal.requests.length!==journal.history?.length)throw Error('军需记录不完整')
    journal.requests.forEach((r,i)=>{
      if(r.turn!==state.turn)advance(r.turn)
      const result=apply(r)
      if(!result.accepted||result.replayed||JSON.stringify(result.receipt)!==JSON.stringify(journal.history[i]))
        throw Error('军需回执无法核对')
    })
    if(journal.turn!==state.turn)advance(journal.turn)
    if(journal.systems&&JSON.stringify(journal.weather)!==JSON.stringify(state.weather))throw Error('灾害记录无法核对')
    const saved=journal.freight
    if(journal.version===2&&!matchesFreight(saved))
      throw Error('运输记录无法核对')
  }
  if(child)return transfer(state,child)
  function inventory(id){
    const town=atlas[map].cities.find(t=>t.id===id)??state.civic.towns.find(t=>t.id===id)
    if(!town||!canInspect(scenario,town)||!state.ledger.balances[id])return
    const stock={...state.ledger.balances[id]}
    for(const h of Object.values(state.ledger.reservations)){
      if(h.account===id)stock[h.key]=(stock[h.key]??0)+h.quantity
    }
    return stock
  }
  function operation(kind,body){
    return {...request(kind),body:structuredClone(body)}
  }
  function preview(body){
    try{return {ok:true,...quoteTrip(state,body)}}
    catch(error){return {ok:false,reason:error.message}}
  }
  return Object.freeze({...(inspect?{snapshot:()=>structuredClone(state)}:{}),view,timer:()=>timer(state),request,quote,submit:apply,checkpoint,operation,preview,inventory,
    laborQuote:(kind,body)=>{
      if(state.phase!=='orders')return {ok:false,reason:'LOCKED'}
      try{return {ok:true,...laborChange(state,{kind,body}).c}}
      catch(error){return {ok:false,reason:error.message}}
    },
    cityName:id=>{const n=state.civic.gov.names?.[id];return n?.deferred?n.old:n?.name},
    towns:()=>structuredClone(state.civic.towns),
    network:()=>structuredClone(state.civic.network),
    economy:(city,mode,query)=>structuredClone(domainView(state,city,mode,query)??economyView(state,city,mode,query)),
    population:id=>id?(state.blocked.includes(id)?undefined:state.civic.cities[id]?.population):
      Object.values(state.civic.cities).reduce((n,c)=>n+c.population,0)+state.civic.migrations.reduce((n,m)=>n+(m.receipt?0:m.count),0),
    accounts:()=>accounts(state),trace:(id,key)=>trace(state,id,key),
    weather:()=>weatherView(state),
    freight:()=>transportView(state),motion:city=>motion(state,city),
    moveQuote:body=>moveQuote(state,world(map,state.civic.network),body),
    advance:turn=>{if(turn!==state.turn+1)throw Error('回合不符');advance(turn)}})
}

