import sites from './content/v7/identities.json' with {type:'json'}
import atlas from './atlas.json' with {type:'json'}
import {identityIndex,reconcileInheritance} from './vendor/dot/history.mjs'
import {controller} from './foreign.mjs'
import {resize} from './people.mjs'
import {resetLabor} from './labor.mjs'
import {inheritLayers} from './history.mjs'

export const identities=identityIndex(sites)
const oldSites=new Map(atlas[1029].cities.map(t=>[t.id,t]))
const owns=(s,id)=>!s.blocked.includes(id)&&controller(s,id)===s.actors[0]
export function verifyParent(j,scenario,gameId){
  const valid=(x,keys)=>x&&Object.keys(x).sort().join(' ')===keys.split(' ').sort().join(' ')
  const a=j?.scenario
  if(!valid(j,'version gameId scenario requests turn history freight systems weather')||
    !valid(a,'map epoch actor seed name')||!valid(j.systems,'weatherFrom economyFrom')||
    j.version!==2||typeof j.gameId!=='string'||!j.gameId||j.gameId===gameId||
    !Number.isSafeInteger(j.turn)||j.turn<1||a.map!==1029||scenario.map!==1096||
    JSON.stringify(a.epoch)!=='[1029,8,1]'||a.seed!==scenario.seed||
    !atlas[1029].countries.some(x=>x.id===a.actor)||
    (a.actor!=='GAU'&&a.actor!==scenario.actor))throw Error('继承源档字段、阵营或年代不符')
}
// Called once, before the first order of a fresh modern campaign. Only replayed state is trusted.
export function transfer(old,s){
  if(s.map!==1096||old.map!==1029||s.turn!==1||s.civic.inheritance||old.gameId===s.gameId)
    throw Error('须在独立的现代副本中继承一次')
  const parentId=old.gameId,actor=old.actors[0],same=actor===s.actors[0],a=old.civic
  const source=[],proposed=[],rows=[],replacements=[]
  for(const [id,c] of Object.entries(a.cities)){
    const t=oldSites.get(id),link=identities.lookup(1029,id,1096),to=link.target?.id
    const placeId=t?.placeId??'town/'+id,move=old.freight.moves[id],damage=old.weather.damage[id]
    let reason=damage?.facilities===0?'仓库已毁':move&&move.phase!=='preparing'?'城体已离开旧址':
      !to||placeId!==link.placeId?'无对应地点':!same||!owns(old,id)||!s.civic.cities[to]||!owns(s,to)?'权属待核':''
    const stock={...old.ledger.balances[id]}
    for(const h of Object.values(old.ledger.reservations))if(h.account===id)stock[h.key]=(stock[h.key]??0)+h.quantity
    if(!reason){
      const dest=structuredClone(s.civic.cities[to])
      try{
        resize(dest,c.population-dest.population)
        Object.assign(dest,{monthPopulation:c.population,housing:c.housing,buildings:{...c.buildings},infrastructure:c.infrastructure})
        resetLabor(dest,true)
        replacements.push({to,dest,stock,damage})
      }catch(error){
        if(!['岗位已锁定','人口不足'].includes(error.message))throw error
        reason='现役人口待核'
      }
    }
    const oldName=a.gov.names?.[id]?.name??t?.name??a.towns.find(x=>x.id===id)?.name??id
    rows.push({id,to,placeId,region:t?.region??actor,oldName,name:link.target?.name,reason,population:c.population})
    const status=!reason?'anchored':damage?.facilities===0?'destroyed':move&&move.phase!=='preparing'?'moved':'uncertain'
    const record=(key,amount)=>{
      const line={id:id+'/'+key,key,amount}
      source.push({...line,siteId:id,placeId,status})
      proposed.push({...line,mode:'replaceNotAdd',origin:'inheritance',...(reason?{disposition:'hold',reason}:{disposition:'match',siteId:to,placeId})})
    }
    record('population',c.population)
    for(const [k,n] of Object.entries(stock))record('stock/'+k,n)
    for(const [k,n] of Object.entries(c.buildings))record('building/'+k,n)
  }
  for(const [id,account] of Object.entries(old.ledger.balances)){
    if(a.cities[id]||id.startsWith('@seller/'))continue
    for(const [key,amount] of Object.entries(account))if(amount>0){
      const line={id:id+'/'+key,key:'stock/'+key,amount}
      source.push({...line,siteId:id,placeId:id,status:'uncertain'})
      proposed.push({...line,mode:'replaceNotAdd',origin:'inheritance',disposition:'hold',reason:'在途或专户，待清算'})
    }
  }
  const ledger=reconcileInheritance(identities,{mode:'inherited',fromMap:1029,toMap:1096,parentId,source,proposed})
  const decisions=structuredClone(a.events.decisions)
  inheritLayers(s,{confirmed:[],flags:a.era.flags,side:'after'})
  s.civic.events.history=Object.keys(decisions)
  Object.assign(s.civic.events.flags,a.events.flags)
  for(const {to,dest,stock,damage} of replacements){
    s.civic.cities[to]=dest
    s.ledger.balances[to]=stock
    if(damage)s.weather.damage[to]={...damage}
  }
  const {credit,defaults,arrears,debt}=a.finance
  const finance=structuredClone({credit,defaults,arrears,debt})
  if(same){
    s.civic.treasury=a.treasury
    Object.assign(s.civic.finance,structuredClone(finance),{opening:a.treasury})
  }
  s.civic.inheritance={parentId,turn:old.turn,actor,rows,ledger,same,finance,treasury:a.treasury,
    decisions,records:structuredClone(a.era.records),matched:replacements.length}
}
