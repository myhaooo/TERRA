import sizes from './content/v7/mobileSizes.json' with {type:'json'}
import {overland} from './routes.mjs'
import config from './content/v7/moves.json' with {type:'json'}
import rules from './content/v7/traffic.json' with {type:'json'}
import fields from './content/v7/fields.json' with {type:'json'}
import {hexDistance} from './vendor/dot/map.mjs'
import {borderChecks} from './transit.mjs'
import atlas from './atlas.json' with {type:'json'}
import {traffic} from './traffic.mjs'
import {transact} from './vendor/dot/ledger.mjs'

export const options=map=>map===1029?config.presets.map(p=>p.id):config.modern.slice()
function conditions(state,world,plan){
  const {map,turn}=state
  const {grid,sites}=world
  const path=plan.path
  const policy=traffic(map,turn,state.sky)
  const check=borderChecks(map,atlas[map],grid)({
    turn,actor:state.actors[0],purpose:'military',permits:policy.permits
  },grid.get(...path[0]),grid.get(...plan.stop))
  const stops=new Set(policy.closures.closedGates.filter(id=>id.startsWith('P')).map(id=>{
    const site=sites.get(id)
    return site.col+','+site.row
  }))
  const blocks=rules[map].changes.filter(change=>change.cell&&change.closed&&change.start<=turn&&turn<=change.until)
  for(const b of blocks)stops.add(b.cell.join(','))
  return (point,previous)=>{
    const cell=grid.get(...point)
    if(!cell?.passable||previous&&hexDistance(previous,point)!==1)return '非法地表'
    if(stops.has(point.join(',')))return '关口封闭'
    if(!check.allow(cell))return '缺少通行许可'
    return ''
  }
}
// A rail depot is only a candidate. The scenario must authorize a built station.
export function candidates(map,city){
  if(map!==1096||!options(map).includes(city))return []
  const from=atlas[map].cities.find(t=>t.id===city)
  const available=atlas[map].cities.filter(t=>{
    const info=fields[map].info[t.id]
    return t.legal===from.legal&&t.isCity&&!options(map).includes(t.id)&&
      (rules[map].stations.includes(t.id)||info.railLinks>0&&info.buildings?.DEPOT)
  })
  const d=t=>hexDistance([from.col,from.row],[t.col,t.row])
  return available.sort((a,b)=>d(a)-d(b)).map(t=>t.id)
}
function modernRoute(state,world,site,station){
  if(!state.civic?.network?.stations[station]&&!candidates(state.map,site.id).includes(station))throw Error('没有合法候选接驳站')
  if(!state.civic?.network?.stations[station]&&!rules[state.map].stations.includes(station))throw Error('候选仓站尚未确认接驳许可')
  if(state.blocked?.includes(station)||!Object.hasOwn(state.ledger.balances,station))throw Error('NO_RIGHT')
  const dock=world.sites.get(station)
  const grid=world.grid
  const origin=[site.col,site.row]
  const taken=new Set(atlas[state.map].cities.map(t=>t.col+','+t.row))
  for(const m of Object.values(state.freight.moves))taken.add(m.stop.join(','))
  const check=conditions(state,world,{path:[origin],stop:[dock.col,dock.row]})
  if(check([dock.col,dock.row])||check(origin))throw Error('NO_RIGHT')
  const stops=grid.neighbors(dock.col,dock.row).filter(p=>!taken.has(p.join(','))&&!check(p))
  stops.sort((a,b)=>hexDistance(origin,a)-hexDistance(origin,b))
  for(const stop of stops){
    const route=overland(grid,origin,stop,cell=>!check([cell.col,cell.row]))
    if(route.ok)return {id:site.id,path:route.path,stop,via:dock.id,tilesPerRound:2,length:route.distance}
  }
  throw Error('NO_PATH')
}
function quote(state,world,body,course){
  const {city,percent}=body
  if(!options(state.map).includes(city)||state.blocked?.includes(city)||!Object.hasOwn(state.ledger.balances,city))throw Error('NO_RIGHT')
  const site=world.sites.get(city)
  const plan=course??(state.map===1029?config.presets.find(p=>p.id===city):modernRoute(state,world,site,body.station))
  if(!plan||plan.length!==plan.path.length-1||hexDistance(plan.stop,plan.path.at(-1))||
     hexDistance([site.col,site.row],plan.path[0]))throw Error('NO_PATH')
  const check=conditions(state,world,plan)
  for(const [i,point] of plan.path.entries()){
    const reason=check(point,plan.path[i-1])
    if(reason)throw Error(reason)
  }
  if(!Number.isInteger(percent)||percent<1||percent>100)throw Error('CORRUPT')
  const size=state.civic?.cities[city]?.mobilitySize
  const profile=size&&sizes[size]
  if(size&&!profile)throw Error('未知迁城规模')
  const load=profile?.launch_energy??config.loadCosts[city]??0
  const interval=profile?Number(profile.energy_per_tile.split('/')[1]):6
  const fuel=load+Math.ceil(plan.length/interval)
  const available=state.ledger.balances[city].energy
  if(state.civic?.cities[city]?.construction)throw Error('须先结束工地')
  if(state.civic?.migrations?.some(m=>!m.receipt&&m.target===city))throw Error('请先安置迁入居民')
  const present=state.civic?.cities[city]?.population??site.population
  const population=Math.floor(present*percent/100)
  const [distance,period=1]=profile?profile.speed.split('/').map(Number):[plan.tilesPerRound]
  const rounds=(profile?.prep??config.preparation)+Math.ceil(plan.length*period/distance)+(profile?.dock??config.docking)
  const schedule=profile?{size,interval,distance,period,dock:profile.dock,cooldown:profile.cooldown,prep:profile.prep}:null
  return {plan,load,fuel,available,rounds,population,left:present-population,...(schedule?{schedule}:{})}
}

export function moveQuote(state,world,body,course){
  try{
    const {plan,...values}=quote(state,world,body,course)
    if(course){
      const profile=values.schedule
      const tilesToWarning=plan.length-2
      values.approachTurns=(profile?.prep??config.preparation)+
        Math.ceil(tilesToWarning*(profile?.period??1)/(profile?.distance??plan.tilesPerRound))
    }
    return {ok:true,...values,length:plan.length,via:plan.via,stop:plan.stop.slice()}
  }catch(e){return {ok:false,reason:e.message}}
}
function debit(state,m,amount,key){
  if(!amount)return true
  const id=m.orderId+'/'+key
  const op={account:m.city,key:'energy',quantity:amount,reservation:id}
  const result=transact(state.ledger,{id,actions:[{...op,type:'reserve'},{...op,type:'consume'}]})
  if(!result.accepted)return false
  state.ledger=result.state
  m.spent+=amount
  return true
}

export function moveCommand(state,world,request,id,course){
  const {body,kind}=request
  const {city}=body
  const moves=state.freight.moves
  const existing=moves[city]
  if(kind==='CancelMove'&&existing?.phase==='preparing'){
    delete moves[city]
    return {status:'取消迁城',city}
  }
  if(kind!=='Move'||existing)throw Error('PREREQUISITE')
  const {plan,load,fuel,available,population,left,schedule}=quote(state,world,body,course)
  if(available<fuel)throw Error('NO_STOCK')
  const buildings=fields[state.map].info[city].buildings
  const equipment={},fixed={}
  for(const [type,count] of Object.entries(buildings)){
    const dest=config.fixed.includes(type)?fixed:equipment
    dest[type]=count
  }
  const site=world.sites.get(city)
  moves[city]={
    city,orderId:id,siteId:'site/'+site.placeId,mobileId:'mobile/'+site.placeId,
    ...plan,...(schedule?{schedule}:{}),phase:'preparing',remaining:schedule?.prep??config.preparation,pathIndex:0,wait:'',
    load,fuel,spent:0,position:plan.path[0],manifest:{population,equipment},
    old:{population:left,buildings:fixed,produces:false},link:city
  }
  return {status:'准备迁城',city,fuel,population}
}

function step(state,world,m){
  m.wait=''
  if(m.pauseUntil>state.turn){m.wait='停靠至第 '+m.pauseUntil+' 回合';return}
  if(m.phase==='preparing'){
    if(m.remaining>1){m.remaining--;return}
    if(!debit(state,m,m.load,'load')){m.wait='装载能源不足';return}
    m.manifest.onDeparture={...state.ledger.balances[m.city]}
    state.ledger.balances[m.siteId]??={}
    m.remaining=0
    m.phase='driving'
    m.link=null
    return
  }
  if(m.phase==='docking'){
    if(--m.remaining===0){
      m.phase='docked'
      m.link=m.via
      if(m.schedule)m.nextMove=state.turn+1+m.schedule.cooldown
      if(m.restartDelay)state.civic.cities[m.city].factoryUntil=state.turn+1+m.restartDelay
    }
    return
  }
  const check=conditions(state,world,m)
  let tiles=m.tilesPerRound
  if(m.schedule){
    const credit=(m.speedCarry??0)+m.schedule.distance
    tiles=Math.floor(credit/m.schedule.period)
    m.speedCarry=credit%m.schedule.period
  }
  if(m.speedLimit)tiles=Math.min(tiles,m.speedLimit)
  for(let n=0;n<tiles&&m.pathIndex<m.length;n++){
    const point=m.path[m.pathIndex+1]
    m.wait=check(point,m.position)
    if(m.wait)return
    if(m.pathIndex%(m.schedule?.interval??6)===0&&!debit(state,m,1,'travel/'+m.pathIndex)){
      m.wait='推进能源不足'
      return
    }
    m.position=point
    m.pathIndex++
  }
  if(m.pathIndex===m.length){
    m.phase='docking'
    m.remaining=m.schedule?.dock??config.docking
  }
}
export function moveTurn(state,world){
  for(const m of Object.values(state.freight.moves)){
    if(m.halted){m.wait=m.halted;continue}
    if(m.phase!=='docked')step(state,world,m)
  }
}
export function motion(state,city){
  const m=state.freight.moves[city]
  if(!m)return null
  const {path,orderId,...view}=m
  return structuredClone({...view,oldStock:state.ledger.balances[m.siteId]??{},energy:state.ledger.balances[city].energy})
}
