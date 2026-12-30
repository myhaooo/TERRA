import {world} from './freight.mjs'
import network from './content/v7/network.json' with {type:'json'}
import atlas from './atlas.json' with {type:'json'}
import {Heap} from './vendor/dot/map.mjs'
import {writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const report={}
for(const map of [1029,1096]){
  const {grid,net,sites}=world(map)
  const vertices=atlas[map].cities,adj=new Map(vertices.map(t=>[t.id,[]]))
  for(const {ends:[a,b],length} of network[map].roads){
    adj.get(a).push([b,length])
    adj.get(b).push([a,length])
  }
  const longest={distance:0}
  let failed=0
  for(const {id:start} of vertices){
    const heap=new Heap(),dist=new Map([[start,0]])
    heap.push({id:start,d:0})
    while(heap.size){
      const {id,d}=heap.pop()
      if(dist.get(id)!==d)continue
      if(d>longest.distance)Object.assign(longest,{from:start,to:id,distance:d})
      for(const [next,weight] of adj.get(id)){
        if((dist.get(next)??Infinity)<=d+weight)continue
        dist.set(next,d+weight)
        heap.push({id:next,d:d+weight})
      }
    }
    failed+=vertices.length-dist.size
  }
  const count=vertices.filter(t=>t.isCity).length
  const {passable}=grid.stats()
  assert.equal(passable,map===1029?95582:273881)
  assert.equal(failed,0)
  const route=net.plan(longest.from,longest.to)
  assert.equal(route.distance,longest.distance)
  const elapsed=[]
  for(let n=0;n<40;n++){
    const start=performance.now()
    const back=net.plan(longest.to,longest.from)
    elapsed.push(performance.now()-start)
    assert.equal(back.distance,route.distance)
  }
  elapsed.sort((a,b)=>a-b)
  report[map]={passable,density:Number((count*10000/passable).toFixed(2)),count,
    places:vertices.length,edges:net.stats().roads,failed,...longest,rounds:route.rounds}
  console.log(map,report[map],sites.get(longest.from).name,sites.get(longest.to).name,
    'median, P95, max ms',[19,37,39].map(i=>elapsed[i].toFixed(2)))
}
if(process.argv.includes('--write'))writeFileSync('content/v7/geography.json',JSON.stringify(report,null,2)+'\n')
