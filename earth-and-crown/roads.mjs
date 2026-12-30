import atlas from './atlas.json' with {type:'json'}
import catalog from './content/v7/network.json' with {type:'json'}
import {createPlaceIndex,hexDistance} from './vendor/dot/map.mjs'
import {world} from './freight.mjs'
import {routing,overland} from './routes.mjs'
import {traffic} from './traffic.mjs'
import {local} from './people.mjs'
const cache=new Map()
export function networkFor(s){
  const base=world(s.map,s.civic?.network),net=s.civic?.network
  if(!net?.version)return base
  const id=JSON.stringify([s.map,net,s.civic.towns])
  if(!cache.has(id)){
    const sites=createPlaceIndex([...atlas[s.map].cities,...(s.civic.towns??[])],s.map)
    const roads=routing(s.map,sites,base.grid,net.edges)
    if(cache.size>=4)cache.delete(cache.keys().next().value)
    cache.set(id,{...base,sites,net:roads})
  }
  return cache.get(id)
}
export function roadOptions(s,city,type){
  if(!['ROAD','RAIL','BRIDGE','STATION'].includes(type))return []
  const {grid,sites}=networkFor(s),start=sites.get(city),t=traffic(s.map,s.turn,s.sky,s.civic.network)
  if(!start)return []
  const rows=[]
  for(const r of t.roads.values()){
    if(!r.ends.includes(city))continue
    const edge=s.civic.network.edges[r.id]
    const pos=catalog[s.map].roads.findIndex(x=>x.id===r.id)
    const path=edge?.path??atlas[s.map].roads[pos]
    const target=r.ends.find(id=>id!==city)
    const gate=r.gates[0]
    const legal=path.every(p=>grid.get(...p)?.region===s.actors[0]&&grid.get(...p)?.passable)
    const reason=!legal||s.blocked.includes(target)?'缺逐格施工权':!t.capacity({roadId:r.id})?'路段封闭':
      type==='BRIDGE'&&!gate?'须绑定在用咽喉':''
    rows.push({id:r.id,ends:r.ends,target,path,gate:gate??null,length:r.length,capacity:r.capacity,rail:r.rail,reason})
  }
  if(type==='ROAD'){
    const origin=[start.col,start.row]
    const near=Object.keys(s.civic.cities).filter(id=>id!==city&&!s.blocked.includes(id)&&!rows.some(r=>r.target===id))
      .map(id=>sites.get(id)).filter(t=>t&&hexDistance(origin,[t.col,t.row])<=24)
    for(const end of near.slice(0,6)){
      const step=overland(grid,origin,[end.col,end.row],t=>t.region===s.actors[0])
      if(!step.ok||step.distance>30)continue
      const ends=[city,end.id].sort(),id='built-'+ends.join('-')
      if(step.path.some(p=>atlas[s.map].cities.some(t=>s.blocked.includes(t.id)&&p[0]===t.col&&p[1]===t.row)))continue
      rows.push({id,target:end.id,ends:[city,end.id],path:step.path,length:step.distance,capacity:0,rail:0,reason:'',fresh:true})
    }
  }
  return rows.sort((a,b)=>Number(!!a.reason)-Number(!!b.reason)||a.length-b.length)
}
export function completeRoad(s,p){
  const n=s.civic.network,r=p.road
  const edge=n.edges[r.id]??={id:r.id,ends:r.ends,path:r.path,length:r.length,through:[s.actors[0]],gates:r.gate?[r.gate]:[],
    capacity:r.capacity,rail:r.rail,extra:!!r.fresh,levels:{},closed:false}
  edge.levels[p.type]=p.level+1
  if(p.type==='ROAD')edge.capacity+=3
  if(p.type==='RAIL')edge.rail++
  if(p.type==='BRIDGE')edge.capacity+=4
  if(p.type==='STATION'){
    edge.capacity+=6
    n.stations[p.city]=(n.stations[p.city]??0)+1
  }
  n.version++
}
// Heavy lanes are distinct from city roads. A maintenance closure blocks new
// convoys only. Reopening never cancels a limit imposed by a campaign decision.
export function heavyLane(s){
  if(s.map!==1029)return
  const site=networkFor(s).sites.get('B3')
  const rights=s.civic.foreign.control[site.id]??site.rights
  if((rights.occupier??rights.admin)!==s.actors[0])return
  const net=s.civic.network,t=traffic(s.map,s.turn,s.sky,net)
  const lanes=[...t.roads.values()].filter(r=>r.gates.includes(site.id))
  if(!lanes.length)return
  return {gate:site.id,roads:lanes.map(r=>r.id),capacity:lanes.reduce((n,r)=>n+t.capacity({roadId:r.id}),0),
    closed:!!net.gateRules?.some(r=>r.maintenance===site.id&&r.closed&&!r.until)}
}
export function roadControl(s,{body}){
  const {city,edge,closed}=body
  local(s,city)
  const n=s.civic.network
  if(edge==='gate/B3'){
    const lane=heavyLane(s)
    if(!lane||typeof closed!=='boolean'||lane.closed===closed||s.civic.foreign.control[city]?.occupier)throw Error('NO_RIGHT')
    const rules=n.gateRules??=[]
    if(closed)rules.push({maintenance:lane.gate,roads:lane.roads,closed:true,from:s.turn})
    else rules.find(r=>r.maintenance===lane.gate&&!r.until).until=s.turn
    n.version++
    return {status:closed?'凡尔登重载道封路检修':'已解除检修，既有限载仍有效',edge,version:n.version}
  }
  if(!Object.hasOwn(n.edges,edge)||!n.edges[edge].ends.includes(city)||typeof closed!=='boolean')throw Error('NO_RIGHT')
  const r=n.edges[edge]
  if(r.closed===closed)throw Error('状态未变')
  r.closed=closed;n.version++
  return {status:closed?'封路检修':'恢复通行',edge,version:n.version}
}
