// Engine-independent helpers for the fictional Earth and Crown V7 board.
// No I/O, no dependencies, no change to source objects or save files.
const H = Math.sqrt(3)/2, R = 1/Math.sqrt(3);
const strCmp=(a,b)=>a<b?-1:a>b?1:0;
const clone=x=>JSON.parse(JSON.stringify(x));
const fail=msg=>{throw new Error(msg)};
const coord=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isInteger);
const eq=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const validId=x=>typeof x==="string"&&x.length>0;
const positiveInt=x=>Number.isSafeInteger(x)&&x>0;

export function hexCenter(col,row){
  if(!Number.isInteger(col)||!Number.isInteger(row))fail("integer cell required");
  return [col+0.5+0.5*(row&1),(row+0.5)*H];
}
export function hexDistance(a,b){
  if(!coord(a)||!coord(b))fail("integer cell required");
  const q=a[0]-Math.floor(a[1]/2)-b[0]+Math.floor(b[1]/2), r=a[1]-b[1];
  return Math.max(Math.abs(q),Math.abs(r),Math.abs(q+r));
}
export function hexNeighbors(col,row){
  if(!Number.isInteger(col)||!Number.isInteger(row))fail("integer cell required");
  const d=row&1;
  return [[col-1,row],[col+1,row],[col-1+d,row-1],[col+d,row-1],[col-1+d,row+1],[col+d,row+1]];
}
export function createGrid(grid) {
  if(!positiveInt(grid?.width)||!positiveInt(grid?.height)||grid.layout!=="odd-r"||grid.yDown!==true)fail("unsupported grid");
  const {width:W,height:h}=grid;
  for(const field of ["rows","claims"]){
    if(!Array.isArray(grid[field])||grid[field].length!==h||grid[field].some(r=>typeof r!=="string"||r.length!==W))fail("invalid "+field+" dimension");
  }
  if(!Array.isArray(grid.codes)||!grid.key||new Set(grid.codes).size!==grid.codes.length)fail("missing codes/key");
  const rows=grid.rows.slice(), claims=grid.claims.slice(), codes=grid.codes.slice(), key=clone(grid.key);
  for(let r=0;r<h;r++)for(let c=0;c<W;c++){
    if(!Object.hasOwn(key,rows[r][c]))fail("unknown terrain");
    const owner=claims[r][c]; if(owner!==" "&&!(owner.charCodeAt(0)>=65&&owner.charCodeAt(0)<65+codes.length))fail("unknown claim");
  }
  const contains=(c,r)=>Number.isInteger(c)&&Number.isInteger(r)&&c>=0&&c<W&&r>=0&&r<h;
  const get=(c,r)=>{
    if(!contains(c,r))return null;
    const terrain=rows[r][c], ch=claims[r][c], [name,cost]=key[terrain];
    return {col:c,row:r,terrain,name,cost,passable:cost!==null,region:ch===" "?null:codes[ch.charCodeAt(0)-65]};
  };
  const normalize=(c,r)=>contains(c,r)?[(c+.5+.5*(r&1))/(W+.5),(r+.5)/h]:null;
  // Exact polygon containment, not a rectangular or nearest-centre approximation.
  const pick=(x,y)=>{
    if(!Number.isFinite(x)||!Number.isFinite(y))return null;
    const rr=Math.floor(y/H), candidates=[];
    for(let r=rr-1;r<=rr+1;r++){
      const cc=Math.floor(x-.5*(r&1));
      for(let c=cc-1;c<=cc+1;c++){
        if(!contains(c,r))continue;
        const [cx,cy]=hexCenter(c,r),dx=Math.abs(x-cx),dy=Math.abs(y-cy);
        if(dx<=.5+1e-10&&dy<=R*(1-dx)+1e-10)candidates.push([c,r]);
      }
    }
    candidates.sort((a,b)=>a[1]-b[1]||a[0]-b[0]);
    return candidates[0]??null;
  };
  return Object.freeze({width:W,height:h,contains,get,
    normalize,center:(c,r)=>contains(c,r)?hexCenter(c,r):null,pick,
    pickNormalized:(u,v)=>Number.isFinite(u)&&Number.isFinite(v)?pick(u*(W+.5),v*h*H):null,
    neighbors:(c,r)=>contains(c,r)?hexNeighbors(c,r).filter(([a,b])=>contains(a,b)):[],
    stats:()=>{let passable=0,water=0;for(let r=0;r<h;r++)for(let c=0;c<W;c++){passable+=key[rows[r][c]][1]!==null;water+=rows[r][c]==="~";}return {cells:W*h,passable,water};},
    visibleChunks:(bounds,size=32)=>{
      if(!positiveInt(size)||!bounds||!["minCol","maxCol","minRow","maxRow"].every(k=>Number.isFinite(bounds[k])))fail("invalid viewport");
      const x0=Math.max(0,Math.floor(bounds.minCol/size)),x1=Math.min(Math.ceil(W/size)-1,Math.floor(bounds.maxCol/size));
      const y0=Math.max(0,Math.floor(bounds.minRow/size)),y1=Math.min(Math.ceil(h/size)-1,Math.floor(bounds.maxRow/size));
      const out=[];for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)out.push({col:x,row:y});return out;
    }
  });
}
const norm=s=>String(s).normalize("NFKC").trim().toLowerCase();
export function createPlaceIndex(places,map,identities={}){
  if(!Array.isArray(places))fail("places array required");
  const byId=new Map(),byPlace=new Map(),names=new Map();
  for(const row of places){
    if(!validId(row.id)||!validId(row.placeId)||byId.has(row.id)||byPlace.has(row.placeId))fail("duplicate/invalid place");
    const p=clone(row);byId.set(p.id,p);byPlace.set(p.placeId,p);
    const cross=identities[p.placeId]??{};
    for(const label of [p.id,p.placeId,p.name,...(p.otherNames??[]),...Object.values(cross).map(x=>x.name)]){
      const k=norm(label);if(!k)continue;
      if(!names.has(k))names.set(k,new Set());names.get(k).add(p.id);
    }
  }
  const get=id=>byId.has(id)?clone(byId.get(id)):null;
  return Object.freeze({map,get,byPlaceId:id=>byPlace.has(id)?clone(byPlace.get(id)):null,
    search:query=>{
      const q=norm(query);if(!q)return [];
      const ranks=new Map();for(const [k,ids] of names)if(k.includes(q))for(const id of ids)ranks.set(id,Math.min(ranks.get(id)??2,k===q?0:k.startsWith(q)?1:2));
      return [...ranks.keys()].sort((a,b)=>ranks.get(a)-ranks.get(b)||strCmp(a,b)).map(get);
    }, stats:()=>({places:byId.size,cities:[...byId.values()].filter(p=>p.isCity).length})});
}
export function resourceAt(resource,grid,col,row){
  const cell=grid.get(col,row);if(!cell)return null;
  const layers=resource?.layers;
  if(!layers||typeof layers!=="object")fail("resource layers missing");
  const out={};for(const [name,rows] of Object.entries(layers)){
    if(!Array.isArray(rows)||rows.length!==grid.height||typeof rows[row]!=="string"||rows[row].length!==grid.width||!/^\d$/.test(rows[row][col]))fail("invalid resource layer "+name);
    out[name]=cell.passable?Number(rows[row][col]):0;
  }return out;
}

export class Heap{
  #a=[];get size(){return this.#a.length}
  push(x){const a=this.#a;let i=a.length;a.push(x);while(i){let p=(i-1)>>1;if(this.cmp(a[p],a[i])<=0)break;[a[p],a[i]]=[a[i],a[p]];i=p;}}
  pop(){const a=this.#a,r=a[0],x=a.pop();if(a.length){a[0]=x;let i=0;for(;;){let j=i*2+1;if(j>=a.length)break;if(j+1<a.length&&this.cmp(a[j+1],a[j])<0)j++;if(this.cmp(a[i],a[j])<=0)break;[a[i],a[j]]=[a[j],a[i]];i=j;}}return r}
  cmp(a,b){return a.d-b.d||strCmp(a.id,b.id)}
}
export function createRoadNetwork(routes,index,grid) {
  if(!Array.isArray(routes?.roads))fail("roads missing");
  const roads=new Map(),adj=new Map(),gateIds=new Set(),endPairs=new Set();
  const seaCount=routes.sea?.length??0;
  for(const road of routes.roads){
    if(!validId(road.id)||roads.has(road.id)||!Array.isArray(road.ends)||road.ends.length!==2||road.ends[0]===road.ends[1]||!positiveInt(road.length)||!positiveInt(road.capacity))fail("invalid road");
    const p=index.get(road.ends[0]),q=index.get(road.ends[1]);
    if(!p||!q||!Array.isArray(road.path)||road.path.length!==road.length+1||!eq(road.path[0],[p.col,p.row])||!eq(road.path.at(-1),[q.col,q.row]))fail("invalid ends "+road.id);
    if(!road.path.every((x,i)=>coord(x)&&grid.get(...x)?.passable&&(i===0||hexDistance(road.path[i-1],x)===1)))fail("invalid path "+road.id);
    if(!Array.isArray(road.gates)||!road.gates.every(validId)||!Array.isArray(road.through)||!road.through.every(validId))fail("invalid gate/through");
    const pair=JSON.stringify(road.ends.slice().sort(strCmp));if(endPairs.has(pair))fail("duplicate road endpoints");endPairs.add(pair);
    const traversed=[...new Set(road.path.map(c=>grid.get(...c).region).filter(x=>x!==null))];
    if(JSON.stringify(traversed)!==JSON.stringify(road.through))fail("invalid through "+road.id);
    const r=clone(road);roads.set(r.id,r);for(const gate of r.gates)gateIds.add(gate);
    for(const [u,v,rev] of [[r.ends[0],r.ends[1],false],[r.ends[1],r.ends[0],true]]){
      if(!adj.has(u))adj.set(u,[]);
      adj.get(u).push({id:r.id,to:v,rev});
    }
  }
  for(const a of adj.values())a.sort((x,y)=>strCmp(x.to,y.to)||strCmp(x.id,y.id));
  const makeState=(input={})=>{
    if(input===null||typeof input!=="object")fail("invalid road state");
    const gates=input.closedGates??[],blocked=input.closedRoads??[];
    if(!Array.isArray(gates)||!gates.every(g=>gateIds.has(g))||!Array.isArray(blocked)||!blocked.every(g=>roads.has(g)))fail("unknown blocked gate/road");
    return Object.freeze({map:index.map,closedGates:Object.freeze([...new Set(gates)].sort(strCmp)),closedRoads:Object.freeze([...new Set(blocked)].sort(strCmp))});
  };
  function setClosure(state,change){
    if(state?.map!==index.map)fail("state belongs to another map");
    const old=makeState(state),g=new Set(old.closedGates),r=new Set(old.closedRoads);
    const {kind,id,closed}=change??{};
    if(typeof closed!=="boolean"||!["gate","road"].includes(kind))fail("invalid closure");
    if(kind==="gate"&&!gateIds.has(id)||kind==="road"&&!roads.has(id))fail("unknown closure");
    const set=kind==="gate"?g:r;closed?set.add(id):set.delete(id);
    return makeState({closedGates:[...g],closedRoads:[...r]});
  }
  function shortest(from,to,{state,allowRoad}={}){
    const fp=index.get(from),tp=index.get(to);
    if(!fp||!tp)return {ok:false,reason:"UNKNOWN_PLACE",distance:null};
    if(state?.map!==undefined&&state.map!==index.map)fail("state belongs to another map");
    const s=makeState(state??{}),gates=new Set(s.closedGates),closed=new Set(s.closedRoads);
    if(allowRoad!==undefined&&typeof allowRoad!=="function")fail("allowRoad must be callable");
    const dist=new Map([[from,0]]),prev=new Map(),h=new Heap(),blocked=new Set();
    h.push({id:from,d:0});
    while(h.size){
      let {id,d}=h.pop();if(d!==dist.get(id))continue;if(id===to)break;
      for(const edge of adj.get(id)??[]){
        const road=roads.get(edge.id);
        const gate=road.gates.find(x=>gates.has(x));if(closed.has(road.id)||gate!==undefined){blocked.add(gate?"gate:"+gate:"road:"+road.id);continue}
        // Caller supplies actual game rights; undefined means unconstrained data baseline only.
        if(allowRoad){
          const path=edge.rev?road.path.slice().reverse():road.path;
          const through=[...new Set(path.map(c=>grid.get(...c).region).filter(x=>x!==null))];
          if(allowRoad({roadId:road.id,from:id,to:edge.to,path,through,capacity:road.capacity,rail:road.rail})!==true){
            blocked.add("permission:"+road.id);
            continue;
          }
        }
        let n=d+road.length;if(n<(dist.get(edge.to)??Infinity)){dist.set(edge.to,n);prev.set(edge.to,{edge,from:id});h.push({id:edge.to,d:n});}
      }
    }
    if(!dist.has(to))return {ok:false,reason:"NO_PATH",distance:null,blocked:[...blocked].sort(strCmp)};
    const parts=[];for(let p=to;p!==from;){const a=prev.get(p),road=roads.get(a.edge.id);parts.push({roadId:road.id,from:a.from,to:p,length:road.length,capacity:road.capacity,path:(a.edge.rev?road.path.slice().reverse():road.path).map(x=>x.slice())});p=a.from;}
    parts.reverse();const path=parts.length?parts.flatMap((seg,i)=>i?seg.path.slice(1):seg.path):[[fp.col,fp.row]];
    return {ok:true,distance:dist.get(to),path,segments:parts,bottleneck:parts.length?Math.min(...parts.map(x=>x.capacity)):null,baselineOnly:!allowRoad};
  }
  return Object.freeze({initialState:()=>makeState(),restore:state=>{if(state?.map!==index.map)fail("state belongs to another map");return makeState(state)},setClosure,shortest,
    stats:()=>({roads:roads.size,rail:[...roads.values()].filter(x=>x.rail>0).length,gates:[...gateIds].sort(strCmp),sea:seaCount}),
    movementRounds:(distance,tilesPerRound=6)=>{if(!Number.isSafeInteger(distance)||distance<0||!positiveInt(tilesPerRound))fail("invalid distance/speed");return Math.ceil(distance/tilesPerRound);}
  });
}
// Pure batch sizing: scheduling of queues/receipts is owned by engine, not this function.
export function splitCapacity(total,capacity){
  if(!Number.isSafeInteger(total)||total<0||!positiveInt(capacity)||Math.ceil(total/capacity)>100000)fail("invalid batch size");
  return Array.from({length:Math.ceil(total/capacity)},(_,i)=>Math.min(capacity,total-i*capacity));
}
