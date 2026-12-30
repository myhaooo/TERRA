import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {createGrid,createPlaceIndex,createRoadNetwork,resourceAt,hexCenter,hexDistance,hexNeighbors,splitCapacity} from "./map_transport.mjs";

const root=process.env.V7_MAP_FIXTURE;
if(!root)throw Error("Run python run_tests.py <V7 source>");
const read=f=>JSON.parse(fs.readFileSync(path.join(root,f),"utf8"));
const identities=read("identities.json"), maps={};
for(const [year,dims,expected] of [[1029,[384,256],[485,360,859,0,0,95582]],[1096,[864,560],[613,509,1200,177,4,273881]]]){
 const raw=read(year+"/grid.json"),places=read(year+"/places.json"),data=read(year+"/routes.json"),resource=read(year+"/resources.json");
 const grid=createGrid(raw),index=createPlaceIndex(places,year,identities),net=createRoadNetwork(data,index,grid);
 maps[year]={raw,places,data,resource,grid,index,net};
 test(year+" real data counts",()=>{assert.deepEqual([grid.width,grid.height],dims);const n=net.stats();assert.deepEqual([index.stats().places,index.stats().cities,n.roads,n.rail,n.sea,grid.stats().passable],expected)});
 test(year+" centre round trip every actual cell",()=>{for(let r=0;r<grid.height;r++)for(let c=0;c<grid.width;c++){assert.deepEqual(grid.pick(...grid.center(c,r)),[c,r]);assert.deepEqual(grid.pickNormalized(...grid.normalize(c,r)),[c,r]);}});
 test(year+" six adjacency and edge",()=>{for(const p of [[0,0],[1,1],[56,84],[grid.width-1,grid.height-1]])for(const a of grid.neighbors(...p)){assert.equal(hexDistance(p,a),1);assert.ok(grid.contains(...a));assert.ok(grid.neighbors(...a).some(n=>n[0]===p[0]&&n[1]===p[1]));}assert.equal(grid.get(-1,0),null);assert.equal(grid.pick(-100,0),null);assert.equal(grid.pick(0,-100),null)});
 test(year+" place data coordinates/ownership and normalized values",()=>{for(const p of places){const a=index.get(p.id),cell=grid.get(p.col,p.row),[u,v]=grid.normalize(p.col,p.row);assert.equal(a.name,p.name);assert.equal(cell.region,p.region);assert.equal(cell.terrain,p.terrain);assert.ok(Math.abs(u-p.u)<1e-6&&Math.abs(v-p.v)<1e-6);assert.equal(index.byPlaceId(p.placeId).id,p.id)}});
 test(year+" source immutability",()=>{const p=index.get(places[0].id);p.name="modified";assert.equal(index.get(p.id).name,places[0].name);assert.equal(raw.rows.length,grid.height)});
 test(year+" resources three cell samples",()=>{for(const p of places.slice(0,3))for(const [name,rows] of Object.entries(resource.layers))assert.equal(resourceAt(resource,grid,p.col,p.row)[name],Number(rows[p.row][p.col]));if(year===1096){let r=raw.rows.findIndex(x=>x.includes("~")),c=raw.rows[r].indexOf("~");assert.ok(Object.values(resourceAt(resource,grid,c,r)).every(x=>x===0))}});
 test(year+" viewport chunk clipping",()=>{assert.equal(grid.visibleChunks({minCol:0,maxCol:31,minRow:0,maxRow:31}).length,1);assert.equal(grid.visibleChunks({minCol:-500,maxCol:-100,minRow:0,maxRow:20}).length,0);assert.equal(grid.visibleChunks({minCol:0,maxCol:32,minRow:0,maxRow:32}).length,4)});
}
test("V7 exact G01 detour sequence and restore",()=>{
 const n=maps[1029].net;const start=n.initialState(),one=n.setClosure(start,{kind:"gate",id:"B3",closed:true}),three=["B2","B4"].reduce((s,id)=>n.setClosure(s,{kind:"gate",id,closed:true}),one);
 let all=start;for(let i=1;i<=7;i++)all=n.setClosure(all,{kind:"gate",id:"B"+i,closed:true});
 assert.deepEqual([start,one,three,all].map(state=>n.shortest("G4","T1",{state}).distance),[49,110,176,null]);
 assert.deepEqual([start,one,three].map(state=>n.movementRounds(n.shortest("G4","T1",{state}).distance)),[9,19,30]);
 assert.equal(n.shortest("G4","T1",{state:n.restore(start)}).distance,49);
 assert.equal(n.shortest("G4","T1",{state:n.setClosure(one,{kind:"gate",id:"B3",closed:false})}).distance,49);
 assert.equal(start.closedGates.length,0);assert.equal(one.closedGates.length,1);
});
test("G01 route continuity both directions, same-place and invalid endpoint",()=>{
 const n=maps[1029].net,a=n.shortest("G4","T1"),b=n.shortest("T1","G4");
 assert.equal(a.distance,b.distance);assert.equal(a.path.length,50);
 for(const result of [a,b])for(let i=1;i<result.path.length;i++)assert.equal(hexDistance(result.path[i-1],result.path[i]),1);
 assert.equal(n.shortest("G4","G4").distance,0);
 assert.equal(n.shortest("G4","missing").reason,"UNKNOWN_PLACE");
 assert.equal(n.shortest("G4","T1",{allowRoad:()=>false}).reason,"NO_PATH");
});
test("rollback/reject invalid closure and cross-map state",()=>{
 const n=maps[1029].net,s=n.initialState();assert.throws(()=>n.setClosure(s,{kind:"gate",id:"missing",closed:true}));
 assert.throws(()=>maps[1096].net.restore(s));assert.equal(n.shortest("G4","T1",{state:s}).distance,49);
 const road=n.shortest("G4","T1").segments[0].roadId,t=n.setClosure(s,{kind:"road",id:road,closed:true});assert.notEqual(n.shortest("G4","T1",{state:t}).segments?.[0]?.roadId,road);
});
test("alias search and cross-map ID isolation",()=>{
 assert.ok(maps[1029].index.search("西钟大桥").some(p=>p.name.includes("凡尔登")));
 assert.ok(maps[1096].index.search("维杜尼亚").some(p=>p.name==="崔林特尔梅"));
 assert.equal(maps[1096].index.get("G4"),null);
});
test("hex boundary ties and no extrapolation",()=>{
 const grid=maps[1029].grid;
 assert.deepEqual(grid.pick(1,hexCenter(0,0)[1]),[0,0]);
 assert.equal(grid.pick(-0.1,hexCenter(0,0)[1]),null);
});
test("pure batch sizing",()=>{assert.deepEqual(splitCapacity(12,3),[3,3,3,3]);assert.deepEqual(splitCapacity(5,3),[3,2]);assert.deepEqual(splitCapacity(0,3),[]);assert.throws(()=>splitCapacity(7,0));});
test("invalid source data rejected (bad claims, duplicate places, corrupt path and incorrect through)",()=>{
 const {raw,places,data,grid,index}=maps[1029];
 const bad=structuredClone(raw);bad.claims[0]="Z"+bad.claims[0].slice(1);assert.throws(()=>createGrid(bad));
 assert.throws(()=>createPlaceIndex([places[0],places[0]],1029));
 const badRoad=structuredClone(data);badRoad.roads[0].path[1]=[-1,0];assert.throws(()=>createRoadNetwork(badRoad,index,grid));
 const badRegion=structuredClone(data);badRegion.roads[0].through=[];assert.throws(()=>createRoadNetwork(badRegion,index,grid));
});
