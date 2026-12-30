import atlas from './atlas.json' with {type:'json'}
import eras from './content/v7/eras.json' with {type:'json'}
import chart from './content/v7/sea.json' with {type:'json'}
import {coastalPatch as transform} from './vendor/dot/history.mjs'
import {createGrid,createPlaceIndex,hexDistance} from './vendor/dot/map.mjs'
import {routing} from './routes.mjs'
const south=eras.layers.find(e=>e.id==='south')
export const cells=south.coastalPatch
const modern=atlas[1096]
export const coastalPatch=(rows,direction)=>transform(rows,cells,direction)
const prior=coastalPatch(modern.grid.rows,'reverse').rows
export const coastRows=side=>side==='before'?prior:modern.grid.rows

export function verifyCoast(rows,edges={},towns=[]){
  const grid=createGrid({...modern.grid,rows})
  const sites=createPlaceIndex([...modern.cities,...towns],1096)
  routing(1096,sites,grid,edges)
  const open=[],blocked=[]
  for(const r of chart.routes){
    const valid=r.ports.every((id,i)=>{
      const t=sites.get(id)
      return t&&grid.get(t.col,t.row).passable&&hexDistance([t.col,t.row],r.berths[i])===1&&
        hexDistance(r.berths[i],i?r.path.at(-1):r.path[0])===0
    })&&r.path.every((p,i)=>grid.get(...p)?.terrain==='~'&&(!i||hexDistance(p,r.path[i-1])===1))
    ;(valid?open:blocked).push(r.id)
  }
  return {open,blocked,roads:modern.roads.length+Object.values(edges).filter(r=>r.extra).length}
}
export function shiftCoast(s,direction){
  const net=s.civic.network
  if(s.map!==1096||s.civic.era.mode!=='inherited')throw Error('独立开局不能改写海岸')
  const side=direction==='reverse'?'before':'after'
  const patch=coastalPatch(coastRows(net.coast?.side),direction)
  const report=verifyCoast(patch.rows,net.edges,s.civic.towns)
  const before=side==='before'
  const enabled=before?south.seaRoutesEnabled.filter(id=>report.open.includes(id)):[]
  net.coast={side,enabled,closed:before?south.portsClosed:[],terminal:before?south.landTerminal:'SIE01',...report}
  net.surveys={}
  net.trials={}
  const paused=[]
  for(const x of s.freight.shipments){
    if(!x.sea||x.receipt||!['moving','paused','arrived'].includes(x.status))continue
    if(enabled.includes(x.sea)&&!net.coast.closed.some(p=>[x.source,x.target].includes(p)))continue
    x.coastHold=x.coastHold??x.status
    x.status='paused';x.wait='停航待改道'
    paused.push(x.shipmentId)
    const trade=x.trade&&s.civic.trades.find(t=>t.id===x.trade)
    if(trade)trade.blocked='停航待改道'
  }
  return {side,changed:patch.changed,paused,...report}
}
