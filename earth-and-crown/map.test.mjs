import test from 'node:test'
import assert from 'node:assert/strict'
import atlas from './atlas.json' with {type:'json'}
import {createGrid} from './vendor/dot/map.mjs'

test('T008 odd-r centers, ratio, corners, trailing spaces and limits',()=>{
  for(const [map,w,h] of [[1029,384,256],[1096,864,560]]){
    const g=createGrid(atlas[map].grid)
    assert.deepEqual([g.width,g.height],[w,h])
    for(const r of [0,1,24,25,h-2,h-1])for(const c of [0,1,w-2,w-1]){
      assert.deepEqual(g.pick(...g.center(c,r)),[c,r])
      assert.deepEqual(g.pickNormalized(...g.normalize(c,r)),[c,r])
    }
    assert.equal(g.center(2,0)[1]*2,Math.sqrt(.75))
    assert.equal(g.neighbors(2,1).length,6)
    assert.equal(g.get(w,0),null);assert.equal(g.pick(-1,5),null)
    if(map===1096){assert.equal(g.get(w-1,h-1).terrain,'~');assert.equal(g.get(w-1,0).region,null)}
  }
})
import borders from './content/v7/borders.json' with {type:'json'}
test('T010 ring parity matches both claims including hole and sea',()=>{
  for(const map of [1029,1096]){
    const {grid,cities,countries}=atlas[map]
    const g=createGrid(grid)
    function inside(zone,col,row){
      const [x,y]=g.center(col,row)
      let flag=false
      for(const ring of zone.rings)for(let k=1;k<ring.length;k++){
        const [u,v]=ring[k-1],[a,b]=ring[k]
        if((v>y)!==(b>y)&&x<(a-u)*(y-v)/(b-v)+u)flag=!flag
      }
      return flag
    }
    for(const zone of borders[map]){
      const n=countries.find(n=>n.id===zone.region)
      const city=cities.find(t=>t.id===n.seat)
      assert.ok(inside(zone,city.col,city.row))
      for(const ring of zone.rings)assert.deepEqual(ring[0],ring.at(-1))
      if(map===1096)assert.ok(!inside(zone,863,559))
      if(zone.rings.length===2){
        let empty=0
        const [x,y]=zone.rings[1][0]
        const [c,r]=g.pick(x,y)
        for(const [i,j] of g.neighbors(c,r)){
          assert.equal(inside(zone,i,j),g.get(i,j).region===zone.region)
          if(!inside(zone,i,j))empty++
        }
        assert.ok(empty)
      }
    }
  }
})
import {createPlaceIndex} from './vendor/dot/map.mjs'
test('T011 all places, exact aliases and stable cross-map IDs',()=>{
  const indexes=[1029,1096].map(y=>createPlaceIndex(atlas[y].cities,y))
  assert.deepEqual(indexes.map(i=>i.stats()),[{places:485,cities:360},{places:613,cities:509}])
  assert.equal(indexes[0].search('西钟大桥')[0].name,'凡尔登')
  assert.equal(indexes[1].byPlaceId(indexes[0].get('L1').placeId).name,'崔林特尔梅')
})
import {resourceAt} from './vendor/dot/map.mjs'
import fields from './content/v7/fields.json' with {type:'json'}
import {readFileSync} from 'node:fs'
const read=(m,f)=>JSON.parse(readFileSync('../大地与冠冕_开发预备包/02_地图与地理数据/'+m+'/'+f+'.json','utf8'))
test('T012 raw potential, city summary and inaccessible cells',()=>{
  for(const m of [1029,1096]){
    const g=createGrid(atlas[m].grid),source=read(m,'resources')
    const {info,resource}=fields[m]
    const original=read(m,'places')
    for(const {col,row,id,storage,buildings} of original.filter(t=>t.isCity).slice(0,3)){
      for(const k of ['food','timber','iron','ore'])assert.equal(resourceAt(resource,g,col,row)[k],Number(source.layers[k][row][col]))
      assert.deepEqual(info[id].storage,storage)
      assert.deepEqual(info[id].buildings,buildings)
    }
    if(m===1096)for(const [x,y] of [[863,559],[0,0]])assert.ok(Object.values(resourceAt(resource,g,x,y)).every(n=>n===0))
  }
})

import {routing} from './routes.mjs'
function buildMap(map){
  const grid=createGrid(atlas[map].grid)
  const sites=createPlaceIndex(atlas[map].cities,map)
  return {grid,sites,net:routing(map,sites,grid)}
}
test('T013 authentic bidirectional roads, G01, self, disconnected and unknown',()=>{
  for(const map of [1029,1096]){
    const {net,sites}=buildMap(map)
    const roads=read(map,'routes').roads
    assert.equal(net.stats().roads,map===1029?859:1200)
    assert.deepEqual(atlas[map].roads,roads.map(r=>r.path))
    const [a,b]=map===1029?['G4','T1']:roads[0].ends
    const out=net.plan(a,b),back=net.plan(b,a)
    if(map===1029)assert.deepEqual([out.distance,out.rounds],[49,9])
    assert.equal(back.distance,out.distance)
    assert.deepEqual(back.path,out.path.toReversed())
    assert.equal(out.path.length,out.distance+1)
    for(const seg of back.segments){
      const r=roads.find(r=>r.id===seg.roadId)
      assert.equal(seg.capacity,r.capacity)
      assert.deepEqual(seg.path,r.ends[0]===seg.from?r.path:r.path.toReversed())
    }
    assert.equal(net.plan(a,a).distance,0)
    assert.deepEqual(net.plan(a,a).path,[[sites.get(a).col,sites.get(a).row]])
    const blocked=net.restore({map,closedRoads:roads.filter(r=>r.ends.includes(a)).map(r=>r.id)})
    assert.equal(net.plan(a,b,blocked).reason,'NO_PATH')
    assert.equal(net.plan('absent',a).reason,'UNKNOWN_PLACE')
  }
})

import {overland,courierDrill,march} from './routes.mjs'
import {hexDistance} from './vendor/dot/map.mjs'
test('T014 G01/G02 road closures in both directions, station hold, diversion and single handoff',()=>{
  const {net}=buildMap(1029)
  const initial=net.initialState()
  const close=closedGates=>net.restore({map:1029,closedGates})
  const b3=close(['B3']),all=close(net.corridors)
  assert.equal(net.corridors.length,7)
  const unaffected=net.plan('G1','G20')
  for(const [state,distance,rounds] of [[initial,49,9],[b3,110,19],[close(['B2','B3','B4']),176,30],[all,null,undefined]]){
    for(const pair of [['G4','T1'],['T1','G4']]){
      const plan=net.plan(...pair,state)
      assert.deepEqual([plan.distance,plan.rounds],[distance,rounds])
    }
    assert.deepEqual(net.plan('G1','G20',state),unaffected)
  }
  for(const [a,b] of [['B3','T1'],['T1','B3']]){
    assert.equal(net.plan(a,b,b3).distance,97)
    assert.equal(net.plan(a,b,net.setClosure(b3,{kind:'gate',id:'B3',closed:false})).distance,22)
  }
  assert.equal(net.plan('P1','T2',close(['P1'])).ok,false)
  const courier=courierDrill(net,'G4','T1',initial)
  assert.equal(courier.receive('T1'),false)
  assert.ok(courier.advance(initial))
  const paused=courier.status()
  assert.deepEqual([paused.at,paused.travelled],['B3',27])
  assert.equal(courier.advance(all),false)
  assert.deepEqual(courier.status(),paused)
  for(let n=0;n<20&&courier.status().at!=='T1';n++)assert.ok(courier.advance(b3))
  assert.ok(!courier.status().roads.includes('FR0007'))
  assert.equal(courier.status().travelled,27+97)
  assert.equal(courier.receive('G4'),false)
  assert.ok(courier.receive('T1'))
  assert.equal(courier.receive('T1'),false)
  assert.deepEqual([courier.status().inTransit,courier.status().received],[0,1])
})
test('T014 foot terrain costs, fatigue and impassable cells',()=>{
  const {net,grid}=buildMap(1029)
  for(const pair of [['B3','T1'],['T1','B3']]){
    const {path,steps,turns,cost}=net.walk(...pair)
    assert.ok(steps.some(s=>s.terrain==='m'))
    assert.ok(steps.every((s,i)=>s.passable&&hexDistance(path[i],path[i+1])===1))
    assert.equal(cost,steps.reduce((sum,s)=>sum+grid.get(s.col,s.row).cost,0))
    assert.equal(turns.reduce((sum,t)=>sum+t.spent,0),cost)
    assert.equal(turns.at(-1).end,path.length-1)
    assert.equal(turns[12].fatigue,2)
  }
  assert.deepEqual(march([{cost:6},{cost:2}],4).map(s=>[s.end,s.bank,s.spent]),[[0,4,0],[1,0,6],[2,0,2]])
  for(const symbol of '~#?'){
    const g=createGrid({...atlas[1029].grid,width:3,height:1,rows:['.'+symbol+'.'],claims:['   ']})
    assert.equal(overland(g,[0,0],[2,0]).ok,false)
  }
})

import {localRights,borderChecks} from './transit.mjs'
test('T015 local border, medical scope, expiry, wrong actor, foot and garrison',()=>{
  const {net,sites}=buildMap(1096)
  const permit={map:1096,actor:'YEN',grantor:'LGD',purpose:'medical',site:'YEN02',permitUntil:2}
  const medical={actor:'YEN',turn:2,purpose:'medical',cargo:['med','wounded'],permits:[permit]}
  const atGate=request=>net.plan('YEN15','YEN02',undefined,request)
  assert.equal(atGate(medical).distance,17)
  assert.equal(atGate({...medical,purpose:'military'}).denials[0].party,'LGD')
  assert.equal(atGate({...medical,turn:3}).denials[0].reason,'许可已到期，仅准撤出')
  assert.equal(atGate({...medical,turn:3,withdrawing:true}).ok,false)
  assert.ok(net.plan('YEN02','YEN15',undefined,{...medical,turn:3,withdrawing:true}).ok)
  assert.throws(()=>atGate({...medical,cargo:['med','gear']}),/医疗许可/)
  for(const patch of [{actor:'VIC'},{map:1029},{site:'YEN15'},{validFrom:3},{permitUntil:NaN}]){
    assert.equal(atGate({...medical,permits:[{...permit,...patch}]}).ok,false)
  }
  assert.ok(net.walk('YEN15','YEN02',medical).ok)
  assert.equal(net.walk('YEN15','YEN02',{...medical,turn:3}).ok,false)
  const city=sites.get('VIC01')
  const before=localRights(city)
  assert.deepEqual([before.legal,before.admin,before.occupier,before.tax],['VIC','VIC','KMC','VIC'])
  const vic={actor:'VIC',purpose:'military',turn:1}
  assert.equal(net.plan('VIC02','VIC01',undefined,vic).denials[0].party,'KMC')
  assert.ok(net.plan('VIC02','VIC01',undefined,{...vic,permits:[
    {actor:'VIC',map:1096,grantor:'KMC',site:'VIC01',purpose:'military',permitUntil:1}
  ]}).ok)
  assert.deepEqual(localRights(sites.get('VIC01')),before)
  assert.equal(localRights(sites.get('VIC02')).tax,'VIC')
  assert.equal(localRights(sites.get('YEN02')).tax,'LGD')
})
test('T015 all parties along the path, directional permits and no re-entry after expiry',()=>{
  const {net,grid,sites}=buildMap(1096)
  const grants=(actor,...ids)=>({turn:1,actor,purpose:'military',permits:ids.map(grantor=>({
    map:1096,actor,grantor,purpose:'military',permitUntil:1
  }))})
  for(const [a,b] of [['URS15','YEN15'],['YEN15','URS15']]){
    const partial=net.plan(a,b,undefined,grants('URS','YEN'))
    assert.deepEqual(partial.denials.map(d=>d.party),['HIG'])
    assert.equal(net.plan(a,b,undefined,grants('URS','YEN','HIG')).distance,22)
  }
  const missing=net.plan('KAZ01','VIC01',undefined,grants('KAZ','KMC','VIC'))
  assert.deepEqual(missing.denials.map(d=>d.party),['KJE','LEI'])
  const toCell=id=>grid.get(sites.get(id).col,sites.get(id).row)
  const policy=borderChecks(1096,atlas[1096],grid)(
    {...grants('YEN','URS','HIG'),turn:2,withdrawing:true},toCell('URS15'),toCell('YEN15'))
  const start=toCell('URS15'),dest=toCell('YEN15')
  assert.equal(policy.allow(start,start),true)
  assert.equal(policy.allow(start,dest),false)
})
