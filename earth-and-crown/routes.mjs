import atlas from './atlas.json' with {type:'json'}
import {borderChecks} from './transit.mjs'
import networks from './content/v7/network.json' with {type:'json'}
import {createRoadNetwork,Heap,hexDistance} from './vendor/dot/map.mjs'

/**
 * @typedef {{map:number,actor:string,grantor:string,purpose:string,
 *   permitUntil:number,validFrom?:number,site?:string}} Permit
 * @typedef {{actor:string,turn:number,purpose:string,permits?:Permit[],
 *   cargo?:string[],withdrawing?:boolean}} Transit
 */
export function routing(map,index,grid,delta={}){
  const data=networks[map]
  if(index.map!==map||data.roads.length!==atlas[map].roads.length)throw Error('路网与地图不符')
  const roads=data.roads.map((r,i)=>({...r,path:atlas[map].roads[i],...delta[r.id]}))
  roads.push(...Object.values(delta).filter(r=>r.extra))
  if(data.river!==null)throw Error('V7 不使用旧河道')
  for(const gate of data.corridors){
    const road=roads.find(r=>r.id===gate.roadId)
    if(!road?.gates.includes(gate.id)||gate.blocksOffRoad!==false||
       gate.ends.some(id=>!road.ends.includes(id)))throw Error('道口配置错误 '+gate.id)
  }
  const net=createRoadNetwork({roads,sea:{length:data.seaCount}},index,grid)
  const permission=borderChecks(map,atlas[map],grid)
  const siteCell=site=>grid.get(site.col,site.row)
  /** @param {Transit} [request]
   * @returns {{ok:false,reason:string,blocked?:string[],distance:null,
   * denials?:Array<{party:string,role:string,reason:string,site:string|null,col:number,row:number}>} |
   * {ok:true, distance:number,path:number[][],bottleneck:number|null,rounds:number,
   * segments:Array<{roadId:string,from:string,to:string,length:number,capacity:number,path:number[][],through:string[]}>}} */
  function plan(from,to,state=net.initialState(),request=undefined){
    const allowed=edge=>!delta[edge.roadId]?.civilOnly||request?.purpose==='civil'
    const limit=request&&request.purpose!=='civil'&&Object.values(delta).some(e=>e.civilOnly)
    let route=net.shortest(from,to,{state,...(limit?{allowRoad:allowed}:{})})
    if(!route.ok)return route
    if(request){
      const policy=permission(request,siteCell(index.get(from)),siteCell(index.get(to)))
      const denials=policy.audit(route.path)
      if(denials.length){
        if(from===to)return {ok:false,reason:'NO_RIGHT',distance:null,denials}
        const allowRoad=edge=>allowed(edge)&&policy.audit(edge.path).length===0
        route=net.shortest(from,to,{state,allowRoad})
        if(!route.ok)return {ok:false,reason:'NO_RIGHT',distance:null,denials}
      }
    }
    for(const s of route.segments){
      s.through=[...new Set(s.path.map(p=>grid.get(...p).region).filter(Boolean))]
    }
    return {...route,rounds:net.movementRounds(route.distance)}
  }
  /** @param {Transit} [request] */
  function walk(from,to,request=undefined){
    const a=index.get(from),b=index.get(to)
    if(!a||!b)return {ok:false,reason:'UNKNOWN_PLACE'}
    const policy=request?permission(request,siteCell(a),siteCell(b)):null
    const result=overland(grid,[a.col,a.row],[b.col,b.row],policy?.allow)
    if(!result.ok)return result
    return {...result,turns:march(result.steps,data.infantryAP)}
  }
  return {...net,plan,walk,corridors:data.corridors.map(g=>g.id)}
}

// A foot column pays the cost of each entered hex. Two AP is the cheapest V7 terrain.
export function overland(grid,start,goal,allow=()=>true){
  const origin=grid.get(...start),dest=grid.get(...goal)
  if(!origin?.passable||!dest?.passable||!allow(origin)||!allow(dest))return {ok:false,reason:'IMPASSABLE'}
  const {width,height}=grid
  const cost=new Int32Array(width*height).fill(2147483647)
  const previous=new Int32Array(cost.length)
  const key=(x,y)=>y*width+x
  const coord=id=>[id%width,Math.floor(id/width)]
  const first=key(...start),last=key(...goal),heap=new Heap()
  cost[first]=0
  heap.push({id:first,d:0,spent:0})
  while(heap.size){
    const {id,spent}=heap.pop()
    if(spent!==cost[id])continue
    if(id===last){
      const path=[goal]
      for(let i=last;i!==first;i=previous[i])path.push(coord(previous[i]))
      path.reverse()
      const steps=path.slice(1).map(point=>grid.get(...point))
      return {ok:true,path,distance:steps.length,cost:spent,steps}
    }
    const previousCell=grid.get(...coord(id))
    for(const point of grid.neighbors(...coord(id))){
      const next=key(...point)
      if(cost[next]<=spent+2)continue
      const cell=grid.get(...point)
      if(!cell.passable||spent+cell.cost>=cost[next]||!allow(cell,previousCell))continue
      cost[next]=spent+cell.cost
      previous[next]=id
      heap.push({id:next,spent:cost[next],d:cost[next]+2*hexDistance(point,goal)})
    }
  }
  return {ok:false,reason:'NO_PATH'}
}

// One sealed dispatch in the pre-game map drill. A station handoff is atomic.
// Changing gates only affects departures. Already traversed legs remain in the log.
export function courierDrill(net,from,to,state){
  if(from===to||!net.plan(from,to,state).ok)throw Error('无法发车')
  let at=from,travelled=0,delivered=false
  const legs=[]
  function status(){
    return {at,to,travelled,inTransit:delivered?0:1,received:delivered?1:0,roads:legs.slice()}
  }
  function advance(closures){
    if(delivered||at===to)return false
    const route=net.plan(at,to,closures)
    if(!route.ok)return false
    const leg=route.segments[0]
    travelled+=leg.path.length-1
    at=leg.to
    legs.push(leg.roadId)
    return true
  }
  function receive(station){
    if(delivered||at!==to||station!==to)return false
    delivered=true
    return true
  }
  return {status,advance,receive}
}

// A high-cost hex can take several turns. Bank only toward that hex.
export function march(steps,baseAP){
  if(!Number.isSafeInteger(baseAP)||baseAP<1)throw Error('行动点无效')
  const turns=[]
  let position=0,bank=0
  while(position<steps.length){
    const start=position
    const fatigue=Math.floor(turns.length/6)
    const budget=Math.max(1,baseAP-(fatigue>=2?2:0))
    let remaining=budget,spent=0
    while(position<steps.length){
      const cost=steps[position].cost
      if(!Number.isSafeInteger(cost)||cost<=0)throw Error('地表不可通行')
      if(cost>budget){
        if(position!==start)break
        bank=Math.min(cost,bank+remaining)
        if(bank===cost){
          position++
          spent=cost
          bank=0
        }
        break
      }
      if(cost>remaining)break
      remaining-=cost
      spent+=cost
      position++
    }
    turns.push({start,end:position,spent,bank,fatigue})
  }
  return turns
}
