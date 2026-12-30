import {groupBonus} from './towers.mjs'
import {townPlan,found} from './towns.mjs'
import {completeRoad,roadOptions} from './roads.mjs'
import {world} from './freight.mjs'
import atlas from './atlas.json' with {type:'json'}
import inputs from './content/v7/production.json' with {type:'json'}
import {calendarAt} from './turns.ts'
import {buildings,unload,post,landValue} from './production.mjs'
import {local} from './people.mjs'
import {cash} from './finance.mjs'
import {transact} from './vendor/dot/ledger.mjs'
import {traffic} from './traffic.mjs'
const types=['CIV','MIL','DEPOT','MILL','REFINE','YARD','LAB','CLINIC','FARM','FOREST','IRON','ORIG','FILTER','TOWN','BLOCK','ROAD','RAIL','BRIDGE','STATION','TRENCH','BUNKER','TOWER','FORT','AA','STRIP']
const materials=['steel','timber']
export function estimate(type,level,segments=1){
  const b=buildings[type],cost={...b.cost}
  for(const key in cost){
    const base=cost[key]*(key==='cash'?100:1)
    cost[key]=key==='labor'?base:Math.ceil(base*(100+45*level)/100)*segments
  }
  return {cost,turns:Math.ceil(b.turns*(100+25*level)/100)*segments}
}
export function survey(s,city,type,target={}){
  const c=local(s,city),b=buildings[type]
  if(!types.includes(type))throw Error('工地类型无效')
  const ready=s.civic.research?.completed??inputs.ready[s.map+'/'+s.actors[0]]
  const year=calendarAt(s.epoch,s.turn).date[0]
  const missing=b.requires.filter(k=>!ready.includes(k)||inputs.years[k]>year)
  const isRoad=['ROAD','BRIDGE','RAIL','STATION'].includes(type)
  const edges=roadOptions(s,city,type)
  const edge=target.edge?edges.find(r=>r.id===target.edge):edges[0]
  const key=isRoad?'edge/'+edge?.id:city+'/'+type
  const level=isRoad?(s.civic.network.edges[edge?.id]?.levels[type]??(type==='RAIL'?edge?.rail:0)??0):(c.buildings[type]??0)
  const {cost,turns}=estimate(type,level,edge&&['ROAD','RAIL'].includes(type)?Math.ceil(edge.length/10):1)
  const reasons=[]
  if(isRoad&&(!edge||edge.reason))reasons.push(edge?.reason??'无合法路段')
  const town=type==='TOWN'?townPlan(s,c,target,reasons):null
  const choices=plots(s,city,type)
  const plot=choices.find(p=>p.key===target.plot)??(!target.plot?choices[0]:undefined)
  if(landTypes[type]&&(!plot||plot.reason))reasons.push(plot?.reason??'没有合法地块')
  if(missing.length)reasons.push('缺技术 '+missing.join('、'))
  if(level>=b.maxLevel)reasons.push('达到等级上限')
  if(s.civic.projects.some(p=>p.key===key&&!p.ended))reasons.push('同址施工中')
  if(s.freight.moves[city])reasons.push('行城已申请迁移')
  const road=traffic(s.map,s.turn,s.sky,s.civic?.network)
  if(![...road.roads.values()].some(r=>r.ends.includes(city)&&road.capacity({roadId:r.id})>0))reasons.push('仓站断联')
  const free=s.ledger.balances[city]
  if(town){cost.food=1;if(free.food<1)reasons.push('开仓口粮不足')}
  if(s.civic.treasury<cost.cash)reasons.push('资金不足')
  for(const k of materials)if(cost[k]>free[k])reasons.push((k==='steel'?'钢铁':'木材')+'缺 '+(cost[k]-free[k]))
  if(cost.labor>c.workforce.build-(c.construction??0))reasons.push('建设岗位不足')
  if(!c.plan?.includes('REC01')||!c.buildings.CIV)reasons.push('须先排产民用加工')
  return {city,type,key,level,cost,turns,reasons,town,road:edge??null,plot:plot?.key??null}
}
function materialsEntry(s,p,type,fraction=0){
  const actions=[]
  for(const key of p.town?[...materials,'food']:materials){
    const entry={account:p.city,key,reservation:p.id+'/'+key}
    const quantity=p.cost[key]
    if(type==='reserve')actions.push({...entry,type,quantity})
    else{
      const used=key==='food'?0:Math.ceil(quantity*fraction)
      if(used)actions.push({...entry,type:'consume',quantity:used})
      if(quantity>used)actions.push({...entry,type:'release',quantity:quantity-used})
    }
  }
  if(!actions.length)return
  const tx=transact(s.ledger,{id:p.id+'/'+type,actions})
  if(!tx.accepted||tx.replayed)throw Error('工地预留不符')
  s.ledger=tx.state
}
function end(s,c,p,cancel){
  const fraction=p.spent/(p.cost.ip*1e6)
  materialsEntry(s,p,cancel?'cancel':'finish',fraction)
  c.construction-=p.cost.labor
  p.ended=s.turn
  if(cancel){
    p.status='已取消'
    cash(s,Math.floor(p.cost.cash*(1-fraction)),'撤销 '+p.id,c.id)
    for(const k of materials)post(s,c,k,Math.floor(Math.ceil(p.cost[k]*fraction)*0.3),'施工回收')
  }else{
    p.status='已完工'
    if(p.town){found(s,c,p);return}
    if(p.type==='BLOCK')c.housing+=buildings.BLOCK.effect.housing
    if(p.road)completeRoad(s,p)
    c.buildings[p.type]=p.road?(c.buildings[p.type]??0)+1:p.level+1
    unload(s,c)
  }
}
export function build(s,{kind,body}){
  const list=s.civic.projects
  let p=list.find(x=>x.id===body.id)
  if(kind==='Build'){
    const plan=survey(s,body.city,body.type,body.target)
    if(plan.reasons.length)throw Error(plan.reasons.join('、'))
    const c=local(s,body.city)
    p={...plan,id:'P'+(list.length+1),created:s.turn,status:'施工',days:0,spent:0}
    materialsEntry(s,p,'reserve')
    cash(s,-p.cost.cash,'工地预留 '+p.id,c.id)
    c.construction=(c.construction??0)+p.cost.labor
    list.push(p)
  }else{
    if(!p||p.ended)throw Error('工程已关闭')
    const c=local(s,p.city)
    if(kind==='CancelBuild')end(s,c,p,true)
    else if(kind==='PauseBuild'&&p.status==='施工')p.status='暂停'
    else if(kind==='ResumeBuild'&&p.status==='暂停'&&!(p.auditUntil>s.turn))p.status='施工'
    else throw Error('状态不符')
  }
  return {status:p.id+' '+p.status,project:p.id,city:p.city}
}
export function work(s){
  for(const p of s.civic.projects){
    if(p.ended||p.status!=='施工'||s.blocked.includes(p.city))continue
    const c=local(s,p.city)
    if(p.type==='FORT'&&c.noRepairUntil>s.turn){p.wait='城防维修冻结';continue}
    if(p.town){
      if(c.population-c.active-c.wounded<6000||!traffic(s.map,s.turn,s.sky,s.civic.network).capacity({roadId:p.town.road})){
        p.wait='迁入人口不足或道路中断'
        continue
      }
      p.wait=''
    }
    p.days++
    p.speedCredit=(p.speedCredit??0)+(s.civic.research?.effects.buildBP??0)+Math.max(0,...(s.civic.forces?.groups??[]).filter(g=>g.at===p.city).map(g=>groupBonus(s,g,'buildBP')))
    if(s.turn%6||c.factory?.turn!==s.turn)continue
    const total=p.cost.ip*1e6
    const bonus=Math.floor(total*p.speedCredit/10000)
    p.speedCredit=0
    const numerator=Math.min(total*p.turns,total*p.days+bonus)+(p.remainder??0)
    const credit=s.civic.gov?.industryCredit??0
    const increment=Math.min(c.factory.civil+credit,Math.floor(numerator/p.turns))
    p.remainder=numerator%p.turns
    const used=Math.min(total-p.spent,increment)
    p.spent+=used
    p.days=0
    const external=Math.max(0,used-c.factory.civil)
    if(external){
      s.civic.gov.industryCredit-=external
      p.usedCredit=(p.usedCredit??0)+external
    }
    c.factory.civil-=used-external
    if(p.spent===total)end(s,c,p,false)
  }
}
export function worksView(s,city,q){
  return {types,network:s.civic.network,edges:roadOptions(s,city,q.type),plots:plots(s,city,q.type),plan:survey(s,city,q.type??'CIV',q.target),list:s.civic.projects.filter(p=>p.city===city)}
}

const landTypes={FARM:'food',FOREST:'timber',IRON:'iron',ORIG:'ore'}
export function plots(s,city,type){
  const material=landTypes[type]
  if(!material)return []
  const {sites,grid}=world(s.map,s.civic?.network),t=sites.get(city)
  if(!t)return []
  const out=[]
  for(let y=t.row-2;y<=t.row+2;y++)for(let x=t.col-2;x<=t.col+2;x++){
    const cell=grid.get(x,y)
    if(!cell?.passable||cell.region!==s.actors[0])continue
    if(atlas[s.map].cities.some(p=>p.col===x&&p.row===y))continue
    const key=x+','+y
    const occupied=s.civic.projects.some(p=>p.plot===key&&p.status!=='已取消'&&(p.type!==type||p.city!==city||!p.ended))
    const value=landValue(s.map,grid,x,y,material)
    out.push({key,value,reason:occupied?'已有工地':value<3?'潜力低于 3':''})
  }
  return out.sort((a,b)=>Number(!!a.reason)-Number(!!b.reason)||b.value-a.value)
}
