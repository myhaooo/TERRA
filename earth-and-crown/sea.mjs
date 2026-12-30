import chart from './content/v7/sea.json' with {type:'json'}
import rules from './content/v7/traffic.json' with {type:'json'}
import {hexDistance} from './vendor/dot/map.mjs'
import {calendarAt} from './turns.ts'

export function validateChart(grid,index){
  const ids=new Set()
  for(const route of chart.routes){
    const {id,path,days,ports,berths}=route
    if(ids.has(id)||!Number.isSafeInteger(days)||days<1||!path.length||
        ports.length!==2||new Set(ports).size!==2||berths.length!==2)throw Error('航路无效 '+id)
    ids.add(id)
    for(const [i,port] of ports.entries()){
      const p=index.get(port)
      if(!p||hexDistance([p.col,p.row],berths[i])!==1||
          hexDistance(berths[i],i?path.at(-1):path[0])!==0)throw Error('泊位无效 '+id)
    }
    if(path.some((pt,i)=>grid.get(...pt)?.terrain!=='~'||i&&hexDistance(pt,path[i-1])!==1))throw Error('非连续水路 '+id)
  }
}
const labels={light:'航标',treaty:'航行协定',survey:'勘察',B18:'地下联络许可',SEA2:'沿岸航线'}
function policy(map,turn,actor){
  const unlocked=new Set(),blocked=new Set()
  for(const grant of rules[map].unlocks){
    if(grant.actor===actor&&grant.start<=turn&&turn<=grant.until)unlocked.add(grant.id)
  }
  for(const c of rules[map].changes){
    if(c.port&&c.closed&&turn>=c.start&&turn<=c.until)blocked.add(c.port)
  }
  return {unlocked,blocked}
}
export function maritime(map,turn,actor,network){
  if(map!==1096)return {routes:[],layers:[]}
  const {unlocked,blocked}=policy(map,turn,actor)
  const routes=chart.routes.map(r=>{
    const survey=network?.surveys?.[r.id]
    const surveyed=survey?.actor===actor&&survey.at<=turn
    const missing=r.requires.filter(x=>!unlocked.has(x)&&!(x==='survey'&&surveyed)).map(x=>labels[x]??x)
    if(network?.coast?.blocked.includes(r.id))missing.unshift('海岸阻断')
    if(network?.coast?.closed.some(p=>r.ports.includes(p)))missing.unshift('封港')
    const trial=network?.trials?.[r.id]
    if(network?.coast?.enabled.includes(r.id))return {id:r.id,ports:r.ports,days:r.days,capacity:r.capacity,missing:missing.filter(m=>['封港','海岸阻断'].includes(m))}
    if(trial?.actor===actor&&turn>=trial.start&&turn<trial.until&&surveyed){
      for(const what of ['航标','航行协定'])if(missing.includes(what))missing.splice(missing.indexOf(what),1)
    }else if(!r.open&&!unlocked.has(r.id))missing.unshift('航路未开放')
    if(r.ports.some(p=>blocked.has(p)))missing.unshift('封港')
    return {id:r.id,ports:r.ports,days:r.days,capacity:r.capacity,missing}
  })
  const layers=chart.layers.map(l=>{
    const missing=l.requires.filter(x=>!unlocked.has(x)||routes.some(r=>r.id===x&&r.missing.length))
    return {id:l.id,via:l.via,scope:l.scope,missing:missing.map(x=>labels[x]??x)}
  })
  return {routes,layers}
}
export function sailing(state,source,target){
  const info=maritime(state.map,state.turn,state.actors[0],state.civic?.network)
  const entry=info.routes.find(s=>s.ports.includes(source)&&s.ports.includes(target)&&source!==target)
  if(!entry)throw Error('NO_SEA')
  if(entry.missing.length)throw Error(entry.missing.includes('封港')?'PORT_CLOSED':'SEA_LOCKED')
  const r=chart.routes.find(r=>r.id===entry.id)
  const path=r.ports[0]===source?r.path:r.path.slice().reverse()
  let left=r.days,rounds=0
  while(left>0)left-=calendarAt(state.epoch,state.turn+rounds++).days
  return {id:r.id,days:r.days,rounds,distance:path.length-1,capacity:r.capacity,path}
}

export function sail(state,item){
  const {blocked}=policy(state.map,state.turn,state.actors[0])
  if(blocked.has(item.target)||item.daysLeft===item.days&&blocked.has(item.source)){
    item.wait='封港待命'
    return
  }
  item.wait=''
  item.daysLeft=Math.max(0,item.daysLeft-calendarAt(state.epoch,state.turn).days)
  item.pathIndex=Math.floor((item.days-item.daysLeft)*item.distance/item.days)
  item.totalTravel=item.pathIndex
  if(!item.daysLeft)item.status='arrived'
}
