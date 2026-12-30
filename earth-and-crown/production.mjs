import {equipped,storedWeight} from './equipment.mjs'
import inputs from './content/v7/production.json' with {type:'json'}
import fields from './content/v7/fields.json' with {type:'json'}
import {resourceAt} from './vendor/dot/map.mjs'
import {gridRate} from './continental.mjs'
import {farmOutput,extractOutput,foodRequirement,infectionUpdate} from './vendor/dot/economy.mjs'
import {local,residents} from './people.mjs'

export const buildings=Object.fromEntries(inputs.buildings.map(b=>[b.id,b]))
export const goods=Object.fromEntries(inputs.resources.filter(x=>x.kind==='仓储').map(x=>[x.id,x]))
export const weight=items=>Object.entries(items).reduce((n,[k,v])=>n+v*goods[k].weight,0)
export function room(s,c){
  const held=Object.values(s.ledger.reservations).filter(h=>h.account===c.id).reduce((n,h)=>n+h.quantity*goods[h.key].weight,0)
  return Math.max(0,100+80*(c.buildings.DEPOT??0)+(c.protectedDepot?10:0)+equipped(s,'storage',c.id)-storedWeight(s,c.id)-held-weight(s.ledger.balances[c.id]))
}
export function landValue(map,grid,x,y,k){
  const cell=resourceAt(fields[map].resource,grid,x,y)
  return cell?.[k]??0
}
export function initProduction(s){
  for(const c of Object.values(s.civic.cities)){
    const info=fields[s.map].info[c.id]
    c.buildings={...info.buildings}
    c.potential={...info.potential}
    c.allocation=[30,35,35]
    c.clinic=false
    c.queue={}
    c.flows=[]
  }
}
// Called only inside a command or turn draft. A single authoritative balance per good.
export function post(s,c,key,n,reason){
  if(!n)return
  const stock=s.ledger.balances[c.id]
  const after=(stock[key]??0)+n
  if(!Object.hasOwn(goods,key)||!Number.isSafeInteger(after)||after<0)throw Error('库存变动无效')
  stock[key]=after
  c.flows.push({turn:s.turn,key,n,reason})
}
export function unload(s,c){
  for(const [key,n] of Object.entries(c.queue)){
    const admitted=Math.min(n,Math.floor(room(s,c)/goods[key].weight))
    post(s,c,key,admitted,'产出入库')
    c.queue[key]-=admitted
  }
}
export function configure(s,{body}){
  const {city,allocation,clinic}=body,c=local(s,city)
  if(typeof clinic!=='boolean'||!Array.isArray(allocation)||allocation.length!==3||
    !allocation.every(x=>Number.isInteger(x)&&x>=0)||allocation.reduce((n,x)=>n+x,0)!==100)throw Error('采集比例合计须为 100%')
  c.allocation=[...allocation];c.clinic=clinic
  return {city,status:'更新采集与诊疗'}
}
export function condition(s,c){
  return s.weather?.damage?.[c.id]?.facilities??100
}
export function harvest(c,health){
  const p=c.potential,b=c.buildings,w=c.workforce
  const amounts=c.allocation.map(n=>Math.floor(w.extract*n/100))
  amounts[c.allocation.indexOf(Math.max(...c.allocation))]+=w.extract-amounts.reduce((x,y)=>x+y,0)
  const bonus=(id,k)=>Math.floor((b[id]??0)*buildings[id].effect[k+'Yield']*health/100)
  const out={food:w.farm?farmOutput(w.farm,p.food)+bonus('FARM','food'):0}
  for(const [i,k] of ['timber','iron','ore'].entries()){
    const labor=amounts[i]
    out[k]=labor?extractOutput(labor,p[k])+bonus(['FOREST','IRON','ORIG'][i],k):0
  }
  return out
}
function treat(s,c){
  const stock=s.ledger.balances[c.id]
  const capacity=Math.floor((c.buildings.CLINIC??0)*condition(s,c)/100)
  const cost=10000+gridRate(s)
  const carry=c.clinicCarry??0
  const limit=Math.max(0,Math.floor((stock.energy*10000-carry)/cost))
  const loads=c.clinic?Math.min(capacity,c.infectionStress,limit,stock.med):0
  if(loads&&cost!==10000)c.clinicCarry=(loads*cost+carry)%10000
  post(s,c,'energy',-Math.floor((loads*cost+carry)/10000),'诊所供能')
  post(s,c,'med',-loads,'诊疗')
  return loads*500
}
export function priorityCare(s){
  if(s.turn%6===0)for(const c of residents(s))c.treatment=treat(s,c)
}
export function gather(s,c){
  const health=condition(s,c),stock=s.ledger.balances[c.id]
  const b=c.buildings,need=foodRequirement(c.population)
  const out=harvest(c,health)
  const effects=s.civic.research?.effects
  const rules=s.civic.gov?.modifiers??{}
  if(c.workforce.farm)out.food+=rules.foodYield??0
  const horse=c.id==='U19'&&s.civic.events?.decisions.A25
  if(horse?.spring&&!horse.harvest){
    const loss=Math.min(2,out.food)
    out.food-=loss
    horse.harvest=s.turn
    horse.evidence.push({text:'第 '+s.turn+' 回合 · 叶列茨军垦地减收 '+loss+' 份粮食'})
  }
  const mine=(effects?.mineBP??0)+(rules.mineBP??0)
  if(mine){
    c.mineCarry??={iron:0,ore:0}
    for(const key of ['iron','ore']){
      const bonus=out[key]*Math.min(6000,mine)+c.mineCarry[key]
      out[key]+=Math.floor(bonus/10000)
      c.mineCarry[key]=bonus%10000
    }
  }
  const right=s.civic.logistics?.concession
  if(c.mineUntil>s.turn){out.iron=0;out.ore=0}
  if(right?.depot===c.id&&right.access===false)out.ore=0
  const available=stock.food+(c.queue.food??0)+out.food
  const used=Math.min(available,need),taken=Math.min(stock.food,used)
  post(s,c,'food',-taken,'居民口粮')
  for(const [k,n] of Object.entries(out))c.queue[k]=(c.queue[k]??0)+n
  c.queue.food-=used-taken
  unload(s,c)
  if(c.id==='L6'&&s.civic.events?.decisions.A26){
    const restored=s.civic.events.decisions.A26.choice==='A26.A'||s.civic.events.delayed.some(t=>t.meta.choice==='A26.B'&&t.done)
    if(restored)c.forage=Math.min(Math.floor(buildings.FARM.effect.foodYield*health/100),out.food,Math.max(0,stock.food-need))
  }
  const treated=c.treatment??treat(s,c),pressure=c.infectionStress
  delete c.treatment
  const mined=(c.oreCarry??0)+out.ore
  const exposure=Math.floor(mined/4)
  c.oreCarry=mined%4
  const reduction=Math.min(10000,2400*(b.FILTER??0)*health/100-(effects?.exposureBP??0))
  const protection=exposure*reduction+(c.filterCarry??0)
  const mitigation=Math.floor(protection/10000)
  c.filterCarry=protection%10000
  c.infectionStress=infectionUpdate({pressure,oreOutput:out.ore,mitigation,treated})
  c.infectionStress=Math.max(0,Math.min(100,c.infectionStress+(rules.infectionStress??0)))
  c.harvest={turn:s.turn,need,used,out,treated,mitigation,pressure,exposure,
    shortage:need?Math.floor((need-used)*10000/need):0}
}
export function gatherAll(s){
  for(const c of residents(s))gather(s,c)
}

const scale=1000000
const sequence=['REC04','REC03','REC01','REC02','REC05','REC06','REC07','REC08','REC09']
const recipes=sequence.map(id=>inputs.recipes.find(r=>r.id===id))
export function scheduleProduction(s,{body}){
  const c=local(s,body.city)
  if(!Array.isArray(body.lines)||new Set(body.lines).size!==body.lines.length||
     body.lines.some(id=>!sequence.includes(id)))throw Error('排产无效')
  c.plan=sequence.filter(id=>body.lines.includes(id))
  return {city:c.id,status:'已排产 '+c.plan.length+' 类'}
}
import {mineConnected} from './haul.mjs'
export function manufacture(s,c){
  if(c.factory?.turn===s.turn)return
  const stock=s.ledger.balances[c.id],carry=c.productionRemainders
  let workers=c.workforce.factory*scale
  const factory=c.factory={turn:s.turn,lines:[],civil:0,military:0,repair:0,rp:0}
  const moving=s.freight?.moves?.[c.id]
  if(s.turn<c.factoryUntil||moving?.orderEvent&&moving.phase!=='docked'){
    factory.lines.push({id:'STOP',reason:'停工或迁城',output:{}})
    return
  }
  const extra=s.civic.gov?.grants?.monthlyIP
  const crew=s.civic.projectsCrews?.find(p=>p.city===c.id&&p.done)
  if(extra&&crew){
    crew.frozen=!mineConnected(s,crew)
    if(!crew.frozen)factory.civil+=extra*1e6
  }
  const health=condition(s,c)
  const effects=s.civic.research?.effects
  for(const r of recipes){
    if(!c.plan?.includes(r.id))continue
    const level=c.buildings[r.facility]??0
    const pool=r.facility==='MIL'?'military':'civil'
    const amount=k=>k==='ip'?factory[pool]:k==='cash'?s.civic.treasury*10000+(carry.cash??0):
      (stock[k]??0)*scale+(carry[k]??0)
    let rate=level*scale,reason=level?'满产':'缺少设施'
    const limit=(v,msg)=>{if(v<rate){rate=Math.max(0,Math.floor(v));reason=msg}}
    limit(level*health*10000,'设施受损')
    limit(workers/r.workers,'工人不足')
    // The industrial discount affects both feasibility and the actual debit.
    const saving=equipped(s,'energyCostBP',c.id)
    const energyBP=r.facility==='LAB'?10000:Math.max(5000,10000+(effects?.energyCostBP??0)+saving+gridRate(s))
    const minimumBP=saving && level && r.input.energy?Math.ceil(10000/(r.input.energy*level)):0
    const effectiveBP=Math.max(energyBP,minimumBP)
    const input=Object.entries(r.input)
    for(const [k,n] of input)limit(k==='energy'?amount(k)*10000/(n*effectiveBP):amount(k)/n,(goods[k]?.name??(k==='ip'?'工时':'经费'))+'不足')
    const entry={id:r.id,rate,level,reason,input:{},output:{}}
    factory.lines.push(entry)
    if(!rate)continue
    workers-=r.workers*rate
    for(const [k,n] of input){
      const quantity=k==='energy'?Math.ceil(n*rate*effectiveBP/10000):n*rate
      const left=amount(k)-quantity
      entry.input[k]=quantity
      if(k==='ip')factory[pool]=left
      else if(k==='cash'){
        const amount=Math.floor(left/10000)-s.civic.treasury
        s.civic.finance?.entries.push({turn:s.turn,city:c.id,amount,reason:r.name})
        s.civic.treasury+=amount
        carry.cash=left%10000
      }else{
        post(s,c,k,Math.floor(left/scale)-stock[k],r.name)
        carry[k]=left%scale
      }
    }
    for(const [k,n] of Object.entries(r.output)){
      const mods=s.civic.gov?.modifiers
      const bonus=k==='ip'?mods?.[pool==='civil'?'civilIPBP':'milIPBP']:k==='gear'?effects?.gearBP:k==='repair'?effects?.repairBP:0
      const created=n*rate+Math.floor(n*rate*Math.min(6000,(bonus??0)+equipped(s,'outputBP',c.id))/10000)
      entry.output[k]=created
      if(k==='ip')factory[pool]+=created
      else if(k==='rp'||k==='repair')factory[k]+=created
      else{
        const units=(carry[k]??0)+created
        carry[k]=units%scale
        const count=Math.floor(units/scale),admitted=Math.min(count,Math.floor(room(s,c)/goods[k].weight))
        post(s,c,k,admitted,r.name)
        c.queue[k]=(c.queue[k]??0)+count-admitted
      }
    }
  }
  const lab=Math.floor((c.buildings.LAB??0)*health/100)
  factory.rp+=Math.floor(factory.rp*Math.min(6000,lab*buildings.LAB.effect.researchBP)/10000)
  c.researchWork=(c.researchWork??0)+factory.rp
  const grants=s.civic.gov?.grants
  if(c.inspectionDue>0&&factory.civil>0){
    const used=Math.min(c.inspectionDue*1e6,factory.civil)
    factory.civil-=used
    factory.inspection=used
    c.inspectionDue-=used/1e6
  }
  if(grants?.repair>0&&factory.repair>0){
    grants.repair--
    factory.repair+=1e6
  }
  if(c.repairHands&&factory.repair)factory.repair+=Math.floor(factory.repair*Math.min(c.repairHands,c.workforce.factory)/Math.max(1,c.workforce.factory))
  c.repairWork=(c.repairWork??0)+factory.repair
  unload(s,c)
}
export function runPlants(s){
  for(const c of residents(s))manufacture(s,c)
}
