import costs from './content/v7/country-costs.json' with {type:'json'}
import {countryEffect} from './country-stories.mjs'
import {districtDecision} from './local-events.mjs'
import {recordSettlement} from './continental.mjs'
import {installRelay} from './provincial.mjs'
import {reportPosts,contractFailure} from './front-contracts.mjs'
import {oweHaul} from './haul.mjs'
import {mineDepots} from './convoys.mjs'
import {campaign} from './war-stories.mjs'
import {hasOperation,runOperation,validateOperation} from './event-registry.mjs'
import {foreignHandlers,foreignAction,validateForeign} from './foreign-events.mjs'
import {towerHandlers,towerAction,validateAction,warningCost} from './tower-actions.mjs'
import stats from './content/v7/eventStats.json' with {type:'json'}
import {definitions} from './relations.mjs'
import {cash} from './finance.mjs'
import {post,room,goods} from './production.mjs'
import {local} from './people.mjs'
import {courtReview} from './grain-court.mjs'
import {shiftCoast} from './coast.mjs'
import {war} from './war.mjs'
import {works} from './works-events.mjs'

// The outer request shell owns the atomic draft. Never accept effects from the client.
const handlers=new Map(Object.keys(towerHandlers).map(key=>[key,(s,args,meta)=>towerAction(s,key,args,meta)]))
function registered(key,choice){
  if(key==='cargo'&&choice==='A12.A')return (s,args,meta)=>towerAction(s,key,args,meta)
  return handlers.get(key)
}
const safeInt=Number.isSafeInteger
const industrialCosts = new Map([['A11.A',3],['A22.A',2],['A26.A',2],['A29.B',2],['A31.A',4],['C11.A',6],['A32.A',2],['A34.A',3],['A35.A',2],['B09.A',8],['A45.A',2],['A37.A',4],['A41.B',3],['C02.A',6]])
function allowedDelta(choice,key,value) {
  if (!safeInt(value)||!Object.hasOwn(stats,key)) return false
  if(key==='infectionStress')return choice[0]==='N'
  if (key==='ip') return costs[choice]===value||choice==='C03.B'&&value===8||['A24.B','A44.B'].includes(choice)&&value===6||['A45.B','C08.B'].includes(choice)&&value===4||['C01.B','A03.A'].includes(choice)&&value===2||industrialCosts.get(choice)===-value
  return Object.hasOwn(goods,key)||stats[key].mode==='overrideIfMissing'||['energy','supply','cash','stability','veto','goodwill','reserve','pp'].includes(key)
}

function spendIndustry(s,city,value){
  const cities = [city,...Object.keys(s.civic.cities).filter(id=>id!==city)]
  let left = value*1_000_000
  const bank=s.civic.gov.industryCredit??0
  if(bank){s.civic.gov.industryCredit=Math.max(0,bank-left);left=Math.max(0,left-bank)}
  if(!left)return
  for(const id of cities){
    if(s.blocked.includes(id)||s.civic.foreign.control[id]?.occupier)continue
    const factory=s.civic.cities[id].factory
    if(!factory?.civil)continue
    const debit=Math.min(factory.civil,left)
    factory.civil-=debit
    left-=debit
    if(!left)return
  }
  throw Error('可用民用工时不足，须先排产民用加工')
}
function checkEffects(s,e,c){
  for(const x of c.effects){
    if(!(safeInt(x.after)&&x.after>=0||x.after==='arrival'))throw Error('延迟无效')
    if(x.op==='command'){
      if(Object.hasOwn(foreignHandlers,x.key)){validateForeign(s,e,c,x);continue}
      if(hasOperation(x.key)){validateOperation(s,e,c,x);continue}
      validateAction(s,e,c,x)
      if(!registered(x.key,c.id))throw Error('行动尚未接入 · '+x.key)
    }else if(x.op==='delta'){
      if(!allowedDelta(c.id,x.key,x.value))throw Error('未接入数值 '+x.key)
    }else if(x.op!=='flag'||x.key!=='choice.'+e.id||c.id!==e.id+'.'+x.value)throw Error('未登记的效果')
  }
}
// Optional, synchronous observation of the actual draft for offline QA.
// The listener sees only immutable copies. No game command installs one.
let listener
export function auditEffects(callback,work){
  const old=listener
  listener=callback
  try{return work()}finally{listener=old}
}
function apply(s,x,meta,e){
  if(!listener)return effect(s,x,meta,e)
  const before=structuredClone(s)
  const result=effect(s,x,meta,e)
  listener(meta,e.choices.find(c=>c.id===meta.choice).effects.indexOf(x),before,structuredClone(s),result)
  return result
}
function effect(s,x,meta,e){
  const d=s.civic.events,{key,value}=x
  if(x.op==='command'){
    if(hasOperation(key))return runOperation(s,e,meta,x)
    const res=Object.hasOwn(foreignHandlers,key)?foreignAction(s,x,meta,e):registered(key,meta.choice)(s,x.args,meta)
    if(!res?.evidence)throw Error('缺少行动记录')
    return res
  }
  if(x.op==='flag'){d.flags[key]=value;return}
  if(e.id==='C09'){
    const conceded=d.decisions.A04?.choice==='A04.A'
    if(!conceded){
      const both=e.places.filter(k=>s.civic.cities[k]&&!s.blocked.includes(k))
      if(!both.length)throw Error('未控制核粮区')
      const log=s.civic.logistics
      const n=key==='veto'?2:1
      const targets=log.priority={sites:[...e.places],slots:n+(log.priority?.slots??0),batches:log.priority?.batches??[]}
      log.grainStandards??=[]
      log.grainStandards.push({turn:s.turn,districts:both,priority:n})
      return {skipDelta:true,evidence:{text:'未割让税权，统一粮秣标准，沿线粮车优先余 '+targets.slots+' 批，不列旧债'}}
    }
    if(key==='veto'){
      s.civic.finance.vetoes=e.places.filter(k=>s.civic.cities[k]).map(city=>({city,turn:s.turn}))
    }
  }
  // These paired commands debit energy once, only after selecting a legal target.
  if(key==='energy'&&['A02.A','A05.A'].includes(meta.choice))return
  const paired=e.choices.find(c=>c.id===meta.choice).effects.find(t=>t.key==='cargo'&&t.args[0]===key)
  if(paired){
    if(value!==-paired.args[1])throw Error('运单与预留数量不符')
    return
  }
  if(key==='cash'&&meta.choice==='A06.B'){
    if(value!==-definitions.get('AID').cash)throw Error('援助费用与原表不一致')
    return
  }
  if(key==='tax'&&meta.choice==='B02.A'&&value===-4){
    s.civic.finance.customsWaiver=-value*100
    return
  }
  if(['A20.A','A26.A'].includes(meta.choice)&&key==='shelter'){
    const rebuilt=meta.choice==='A26.A'?works.restoreFarm(s,[1],{e,actor:s.actors[0]})+'，':''
    s.civic.logistics.district={sites:[...e.places],slots:value,families:[],turn:s.turn}
    return {evidence:{text:rebuilt+'临时街区已开放，按实际抵达顺序安置 '+value+' 批居民'}}
  }
  if(['A27.A','C08.A'].includes(meta.choice)&&key==='rescue'){
    s.civic.logistics.priority={sites:e.id==='C08'?[...e.places,...mineDepots(s,e.places)]:e.places,slots:value,batches:[]}
    return {evidence:{text:'沿线民车优先，载粮车先过关，迁移车队优先行驶一回合。封路时保留名额'}}
  }
  if(meta.choice==='A33.A'&&key==='shelter'){
    const c=local(s,meta.city)
    c.storyBeds=(c.storyBeds??0)+value
    return {evidence:{text:meta.city+' 医舍开放额外床位 '+value}}
  }
  if(meta.choice==='A14.A'&&key==='rescue'){
    const m=s.freight.moves.L2,c=s.civic.cities.L2
    const n=Math.min(value*100,m.old.population,c.workforce.free-c.fromFree-(c.lockedLabor??0))
    if(n<=0)throw Error('没有可随行的留守工人')
    m.old.population-=n
    m.manifest.population+=n
    c.workforce.free-=n
    c.workforce.build+=n
    return {evidence:{text:'林茨接回 '+n+' 名工人，已转入建设岗位'}}
  }
  if(meta.choice==='A17.B'&&key==='heat'){
    const layers=s.civic.logistics.insulation??={}
    layers.U30=(layers.U30??0)+value
    return {evidence:{text:'沃洛格达前仓防寒 +1，冬月为相邻通路上的一座城市抵扣一份供暖需求'}}
  }
  if(key==='transportDebt'&&meta.choice==='A24.B')return oweHaul(s,e,meta,value)
  if(key==='goodwill'){
    const g=s.civic.gov
    g.goodwill=Math.max(-100,Math.min(100,g.goodwill+value))
    return
  }
  if(key==='pp'){
    const pp=s.civic.gov.pp+value
    if(pp<0)throw Error('政治点不足')
    s.civic.gov.pp=Math.min(200,pp)
    return
  }
  if(key==='credit'){s.civic.finance.credit+=value;return}
  if(key==='mandate'){
    s.civic.gov.support=s.civic.gov.support.map(n=>Math.min(100,Math.max(0,n+value)))
    return
  }
  if(e.id[0]==='N'&&key==='infectionStress')return countryEffect(s,e,meta,key,value)
  if(stats[key].mode==='overrideIfMissing'&&key!=='veto'&&!goods[key]){
    const grants=s.civic.gov.grants??={}
    const amount=(grants[key]??s.civic.events.fields[key]??stats[key].initial)+value
    if(amount<0&&!(key==='study'&&meta.choice==='D12.B')&&key!=='tradeTime'&&!(key==='tax'&&['A43.A','B23.A'].includes(meta.choice))&&!(e.id[0]==='N'&&['study','tax','unrest'].includes(key)))throw Error(stats[key].name+'不足')
    grants[key]=amount
    if(e.id[0]==='N')countryEffect(s,e,meta,key,value)
    if(Object.hasOwn(d.fields,key))d.fields[key]=amount
    if(meta.choice==='C07.B'&&key==='tax'){
      const id='P7'
      if(s.civic.foreign.control[id]?.occupier)throw Error('关卡已失守')
      s.civic.finance.checkpoint={city:meta.city,gate:id,rate:value,from:s.turn}
      return {evidence:{text:'有商运通过 P7 的月份征收两点过路税，半数拨付守军'}}
    }
    if(meta.choice==='A43.A'&&key==='tax'){
      const occupied=s.civic.foreign.control.G3?.occupier===s.actors[0]
      s.civic.logistics.northernOffice={site:occupied?'G3':meta.city,occupied,from:s.turn}
      return {evidence:{text:(occupied?'亚眠实控区恢复地方保管，法理不变':'亚眠尚未占领，改在本国接洽被扣商队')+'，每月少收两点税款'}}
    }
    if(meta.choice==='A41.B'&&key==='copies'){
      const sites=e.places.filter(id=>s.civic.cities[id]?.buildings.DEPOT&&id!==meta.city&&!s.blocked.includes(id)&&!s.civic.foreign.control[id]?.occupier)
      for(const id of Object.keys(s.civic.cities))if(id!==meta.city&&!sites.includes(id)&&
        s.civic.cities[id].buildings.DEPOT&&!s.civic.foreign.control[id]?.occupier&&!s.blocked.includes(id))sites.push(id)
      if(sites.length<value)throw Error('需要两个受控的仓站保管副本')
      s.civic.towers.copies=sites.slice(0,value)
      return {evidence:{text:'手稿副本分藏于 '+s.civic.towers.copies.join('、')+'，战后修塔可少用四点工业'}}
    }
    if(meta.choice==='C01.A'&&key==='justice'){
      const c=local(s,meta.city)
      c.trust=Math.min(100,c.trust+value)
      s.civic.logistics.deeds={city:c.id,bonus:value,turn:s.turn}
      return {evidence:{text:'本地复查战时征用，信任 +2，登记返乡家庭迁出限额提高 2‰'}}
    }
    if(meta.choice==='C03.B'&&key==='shelter'){
      const c=local(s,meta.city),jobs=Math.min(100,c.workforce.free-c.fromFree-(c.lockedLabor??0))
      if(jobs<=0)throw Error('本城没有可安置的待业工人')
      c.workforce.free-=jobs
      c.workforce.factory+=jobs
      c.fitters={count:jobs,turn:s.turn}
      return {evidence:{text:c.id+' 安置钳工 '+jobs+' 人，从待业转入工厂，人口总量不变'}}
    }
    if(meta.choice==='A35.B'&&key==='loyalty'){
      s.civic.gov.support[1]=Math.min(100,s.civic.gov.support[1]+value)
      return {evidence:{text:'军工补贴已拨付，第二议席组支持 '+s.civic.gov.support[1]+'%'}}
    }
    if(e.id==='B17'&&['shelter','relay'].includes(key))return {evidence:{text:installRelay(s,meta.choice.at(-1))}}
    if(meta.choice==='B23.A'&&key==='tax'){
      s.civic.finance.aidRepayment={city:meta.city,remaining:6,installment:-value,from:s.turn}
      return {evidence:{text:'外援军械六份，本期起按月从关税中偿还两点，收入不足时顺延'}}
    }
    if(e.id==='B24'&&key==='civilEfficiency'){
      s.civic.network.academy={turn:s.turn,bonus:value}
      return {evidence:{text:'边镇调度效率 +8%，沿线接驳站商运生效'}}
    }
    if(e.id==='B24'&&key==='shelter'){
      s.civic.logistics.district={sites:e.places,slots:value,families:[],turn:s.turn}
      return {evidence:{text:'两批流动学席，按迁入回执登记'}}
    }
    if(key==='loyalty'&&e.id==='B13'){
      const c=local(s,meta.city)
      c.trust=Math.min(100,c.trust+value)
      return {evidence:{text:'部族共守水井，本地信任 +4'}}
    }
    if(e.id==='B14'&&key==='unrest'){
      local(s,meta.city).unrest+=value
      s.civic.finance.detour={city:meta.city,from:s.turn,source:meta.choice}
      return {evidence:{text:'税款各自结算，本城动荡 +6，后续民用货运回避两处重复征税点'}}
    }
    if(e.id==='B16'&&key==='intel')return reportPosts(s,e)
    if(e.id==='B16'&&key==='rescue'){
      s.civic.logistics.priority={sites:e.places,slots:value,batches:[]}
      return {evidence:{text:'召回沿线调查队，保留两批救援优先权'}}
    }
    if(key==='shelter'&&e.id==='B07'){
      s.civic.logistics.district={sites:e.places,slots:value,families:[],turn:s.turn}
      return {evidence:{text:'两批住房留给失塔地区，塔建成后重核首都更名条件'}}
    }
    if(key==='water'&&e.id==='B08'){
      const site=local(s,meta.city)
      site.waterRepair={turn:s.turn,points:value}
      site.infectionStress=Math.max(0,site.infectionStress-value)
      return {evidence:{text:site.id+' 恢复供水，缓解当地感染压力'}}
    }
    if(key==='gridLoad'&&e.id==='B12'){
      return {evidence:{text:'负荷 '+amount+'，工厂和医院耗能较基准 '+(value>0?'+':'')+value+'%，不额外扣取科研库存'}}
    }
    if(key==='rescue'&&e.id==='B11'){
      const sites=s.civic.foreign.agreements.filter(a=>a.source===meta.choice).map(a=>a.to+'01')
      s.civic.logistics.priority={sites:[...e.places,...sites],slots:value,batches:[]}
      return {evidence:{text:'只为已到会且签署的代表保留救援通道'}}
    }
    if(key==='unrest'&&e.id==='B01'){
      const mine=local(s,s.civic.logistics.concession.depot)
      mine.unrest+=value
      return {evidence:{text:'奥古斯塔矿区工人动荡 +4，两年后按实际货运复核开采权'}}
    }
    if(key==='tension'&&e.id==='B03'){
      s.civic.foreign.reparationTension={to:'URS',amount:value,turn:s.turn}
      return {evidence:{text:'向乌萨斯加速移交，后续对乌交涉增加 10 点紧张'}}
    }
    if(key==='rescue'&&['B02','B05'].includes(e.id)){
      s.civic.logistics.priority={sites:e.places,slots:value,batches:[]}
      return {evidence:{text:'开通当地救济通道，按实际通过的民用批次核销'}}
    }
    if(key==='intel'&&['B04','B05'].includes(e.id))return reportPosts(s,e)
    if(meta.choice==='A36.A'&&key==='intel')return reportPosts(s,e)
    if(e.id==='A30'&&['autonomy','justice'].includes(key)){
      const court=s.civic.finance.court={local:key==='autonomy',sites:e.places,due:s.turn+(key==='justice'?3:0),value}
      courtReview(s)
      const text=court.local?'地方审判即日生效，停战后须退还已签收征粮':'中央核验结束后生效，停战后按战时征收核销'
      return {evidence:{text:text+'，辖内受控城镇信任 +'+value+'。仅战时由辖区调往首府的粮食计入征粮'}}
    }
    return
  }
  if(key==='ip'&&value>0){s.civic.gov.industryCredit=(s.civic.gov.industryCredit??0)+value*1e6;return}
  if(key==='ip'&&meta.choice==='C02.A'&&warningCost(s)<-value){
    const cost=warningCost(s)
    spendIndustry(s,meta.city,cost)
    return {net:-cost,evidence:{text:'按保管仓查验有效副本，免除四点工业'}}
  }
  if(key==='ip')return spendIndustry(s,meta.city,-value)
  if(goods[key]&&s.civic.foreign.control[meta.city]?.occupier)throw Error('仓库受占领管制')
  if(goods[key]&&value<0&&s.ledger.balances[meta.city][key]<-value)throw Error(stats[key].name+'不足')
  if(goods[key]&&value>0&&room(s,local(s,meta.city))<goods[key].weight*value)
    throw Error('仓容不足，请选择有空位的自有城市')
  if(meta.choice==='A38.A'&&key==='cash'){
    const f=s.civic.finance,paid=Math.min(f.arrears,-value*100)
    cash(s,value*100,paid?'冬季旧账与自愿募捐':'冬季自愿募捐',meta.city)
    f.arrears-=paid
    return {evidence:{text:'偿还欠款 '+paid/100+'，自愿募捐 '+(-value-paid/100)+'。停战后保留余款记录'}}
  }
  if(key==='cash')cash(s,value*100,meta.choice,meta.city)
  else if(key==='stability')s.civic.stability=Math.max(0,Math.min(100,s.civic.stability+value))
  else if(key==='veto')d.values[key]=(d.values[key]??stats[key].initial)+value
  else post(s,local(s,meta.city),key,value,meta.choice)
}
export function decide(s,e,c,city,receiptId){
  const d=s.civic.events
  if(d.decisions[e.id])throw Error('已决事项')
  checkEffects(s,e,c)
  if(c.id==='A28.A')city=e.places[0]
  const meta={event:e.id,choice:c.id,city,receiptId,turn:s.turn,idempotencyKey:JSON.stringify([s.gameId,s.actors[0],e.id,1])}
  const tokens=[],evidence=[],changes=[],applied=[]
  if(e.id==='B01'){
    const depots=mineDepots(s,['RIM04']).filter(k=>!s.freight.moves[k])
    const depot=depots[0]
    if(!depot)throw Error('奥古斯塔没有可调度的本方接驳仓')
    s.civic.logistics.concession={site:'RIM04',depot,depots,from:s.turn,due:s.turn+144,exclusive:c.id==='B01.A'}
    evidence.push({text:'奥古斯塔经 '+depot+' 接驳，使用现有仓储。第 '+(s.turn+144)+' 回合复核两年货运量与自治'})
  }
  if(e.id==='B02'&&s.civic.network.coast?.side==='before'){
    const {changed,paused}=shiftCoast(s,'forward')
    s.civic.era.side='after'
    evidence.push({text:'旧航线永久停航，重核 '+changed+' 格海岸，暂停 '+paused.length+' 批在途货船'})
  }
  if(e.id==='B03'&&d.fields.defenderWon===1){
    const result=war.order(s,{city,id:c.id==='B03.A'?'TRUCE':'PEACE',action:'submit',to:'URS',amount:0})
    const order=s.civic.foreign.actions.at(-1).key
    evidence.push({text:'守胜后改为双边交涉，不移交工业地块。'+result,order})
    d.decisions[e.id]={...meta,applied:[],flag:c.id.at(-1),substitute:order,evidence}
    d.flags['choice.B03']=c.id.at(-1)
    d.queue=d.queue.filter(k=>k!==e.id)
    d.watch=d.watch.filter(k=>k!==e.id)
    if(!d.watch.includes('B05')&&!d.expired.includes('B05')&&!d.decisions.B05)d.watch.push('B05')
    return {status:'已决 '+c.id,choice:c.id,evidence}
  }
  if(c.id==='C09.B'&&d.decisions.A04?.choice!=='A04.A')evidence.push({text:'未割让税权，改为三次粮秣核验，不扣款、不生成旧债'})
  if(c.id==='C09.A'&&d.decisions.A04?.choice==='A04.A')evidence.push({text:'L7 和 L13 各可否决一次本区新增税率'})
  if(e.id==='C08')evidence.push({text:'下一场暴雪时核对仍在途的工人，滞留会损失一点稳定并启动搜救'})
  for(const [index,x] of c.effects.entries())if(x.after===0){
    const r=apply(s,x,meta,e)
    applied.push(index)
    if(r?.shipments?.length)tokens.push(...r.shipments)
    if(r)evidence.push(r.evidence)
    if(campaign(e)&&!r?.skipDelta&&x.op==='delta'&&!(x.key==='energy'&&['A02.A','A05.A'].includes(c.id))&&
      !(x.key==='cash'&&c.id==='A06.B')&&!c.effects.some(a=>a.key==='cargo'&&a.args[0]===x.key))
      changes.push({text:stats[x.key].name+' '+(x.value>=0?'+':'')+(r?.net??x.value)})
  }
  for(const [index,x] of c.effects.entries())if(x.after!==0){
    const arrival=x.after==='arrival'
    if(arrival){
      if(!tokens.length||tokens.some(id=>d.bound[id]&&d.bound[id]!==c.id||
        !(s.civic.maneuver?.returns?.[id]?.choice===c.id&&s.civic.maneuver.returns[id].turn===s.turn)&&
        !s.freight.shipments.some(t=>t.shipmentId===id&&t.created===s.turn&&!t.receipt)))throw Error('缺少专属在途运单')
      for(const id of tokens)d.bound[id]=c.id
    }
    let target=meta
    if(c.id==='C04.A'&&x.key==='food'){
      local(s,'U5')
      if(s.civic.foreign.control.U5?.occupier)throw Error('边镇失守，无法安排屯垦')
      target={...meta,city:'U5'}
      evidence.push({text:'两月后粮食 +2 送到 U5，满仓或失守时暂缓'})
    }
    d.delayed.push({meta:target,index,at:arrival?null:s.turn+x.after,shipments:arrival?tokens:[]})
  }
  const outcome=recordSettlement(s,e,meta)??districtDecision(s,e,meta)
  if(outcome)evidence.push({text:outcome})
  d.decisions[e.id]={...meta,applied,flag:d.flags['choice.'+e.id],evidence:[...evidence,...changes]}
  d.queue=d.queue.filter(id=>id!==e.id)
  d.watch=[...new Set([...d.watch,...(c.followUps??e.followUps??[])])].filter(id=>!d.decisions[id]&&!d.expired.includes(id))
  return {status:'已决 '+c.id,choice:c.id,evidence}
}
export function arrived(s,job){
  return job.shipments.length>0&&job.shipments.every(id=>s.civic.events.bound[id]===job.meta.choice&&
    (s.civic.maneuver?.returns?.[id]?.arrived>=job.meta.turn||
    s.freight.shipments.some(t=>t.shipmentId===id&&t.status==='received'&&t.receipt?.id&&t.receipt.turn>=job.meta.turn)))
}
export function settle(s,table,arrivalOnly=false){
  const list=s.civic.events.delayed
  for(let i=0;i<list.length;i++){
    const job=s.civic.events.delayed[i]
    if(job.done||job.cancelled||arrivalOnly&&job.at!==null)continue
    if(contractFailure(s,job))continue
    if(!(job.at===null?arrived(s,job):s.turn>=job.at))continue
    const {meta,index}=job
    const draft=structuredClone(s)
    try{
      const e=table.get(meta.event),c=e.choices.find(t=>t.id===meta.choice)
      checkEffects(draft,e,c)
      const result=apply(draft,c.effects[index],meta,e)
      const x=c.effects[index]
      const evidence=result?.evidence??(x.op==='delta'?{text:stats[x.key].name+' '+(x.value>0?'+':'')+x.value}:undefined)
      Object.assign(draft.civic.events.delayed[i],{done:s.turn,wait:null,evidence})
      Object.assign(s,draft)
    }catch(error){if(!contractFailure(s,job,error))job.wait=error.message}
  }
}
