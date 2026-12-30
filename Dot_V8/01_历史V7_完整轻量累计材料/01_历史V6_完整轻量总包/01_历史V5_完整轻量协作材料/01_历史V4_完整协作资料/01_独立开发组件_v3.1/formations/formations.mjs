// Fictional V7 state bookkeeping only. No battle, equipment performance, or route solver.
const copy=x=>JSON.parse(JSON.stringify(x));
const require=(ok,code)=>{if(!ok)throw Error(code)};
const nat=x=>Number.isSafeInteger(x)&&x>=0;
const own=(o,k)=>Object.hasOwn(o,k);
const get=(o,k)=>{require(own(o,k),'UNKNOWN_ID');return o[k];};
const key=x=>typeof x==='string'&&x.length>0&&!['__proto__','constructor','prototype'].includes(x);
const inc=(o,k,v)=>{require(key(k),'INVALID_KEY');o[k]=(o[k]??0)+v};
const canonical=x=>x===null||typeof x!=='object'?JSON.stringify(x):Array.isArray(x)?'['+x.map(canonical).join(',')+']':'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
const def=(rules,id)=>{const r=rules.levels.find(x=>x.id===id);require(r,'BAD_LEVEL');return r;};
function validate(s,rules,{newIds=[]}={}){
 const parents={},officerIds=new Set();
 for(const [id,n] of Object.entries(s.nodes)){
  require(id===n.id&&key(id)&&key(n.at)&&Array.isArray(n.children)&&Array.isArray(n.officers),'BAD_NODE');
  const d=def(rules,n.level);
  require(n.children.length<=d.max&&new Set(n.children).size===n.children.length,'CAPACITY_OR_DUPLICATE');
  if(newIds.includes(id)){require(n.children.length>=d.min,'UNDER_MIN');if(n.level==='GRP')require(n.children.filter(c=>get(s.nodes,c).level==='ARM').length>=2,'UNDER_MIN_ARM');}
  if(d.max===0){require(nat(n.strength)&&key(n.unit)&&key(n.equipmentId),'BAD_LEAF');}else require(!own(n,'strength')&&!own(n,'equipmentId'),'PARENT_HAS_OWN_STOCK');
  if(n.level==='GRP')for(const [level,max] of Object.entries(rules.groupCap))require(n.children.filter(x=>get(s.nodes,x).level===level).length<=max,'GROUP_CAPACITY');
  for(const child of n.children){require(d.accept.includes(get(s.nodes,child).level),'WRONG_LEVEL');require(!own(parents,child),'MULTIPLE_PARENTS');parents[child]=id;}
  require(n.officers.length<=d.leaderSlots&&new Set(n.officers.map(o=>o.role)).size===n.officers.length,'OFFICER_CAPACITY');
  if(d.leaderSlots===1)require(n.officers.every(o=>o.role===rules.roles[0]),'ROLE_NOT_ALLOWED');
  for(const o of n.officers){require(key(o.id)&&rules.roles.includes(o.role)&&!officerIds.has(o.id),'DUPLICATE_OFFICER');officerIds.add(o.id);}
 }
 for(const id of Object.keys(s.nodes)){let c=id,seen=new Set();while(own(parents,c)){require(!seen.has(c),'CYCLE');seen.add(c);c=parents[c];}}
 return parents;
}
export function initHierarchy(row,rules){
 const nodes={};for(const n of row.nodes){require(key(n.id)&&!own(nodes,n.id),'DUPLICATE_ID');require(n.officers.length===0,'LEGACY_OFFICER_MAPPING_REQUIRED');
 const leaf=def(rules,n.level).max===0;
 nodes[n.id]={id:n.id,level:n.level,at:n.at,children:[...n.children],officers:[],...(leaf?{unit:n.unit,strength:n.strength,equipmentId:n.weapon,hull:n.hull??null}:{})};}
 const s={map:row.map,nation:row.nation,nodes,receipts:{},history:{},revision:0};validate(s,rules,{newIds:Object.keys(nodes)});return s;
}
export function leafIds(s,rules,ids){validate(s,rules);let leaves=new Set();function visit(id){const n=get(s.nodes,id);if(def(rules,n.level).max===0)leaves.add(id);else n.children.forEach(visit);}ids.forEach(visit);return [...leaves].sort();}
export function totals(s,rules,ids=Object.keys(s.nodes)){const result={strength:0,equipmentRecords:{},leafCount:0};for(const id of leafIds(s,rules,ids)){const n=get(s.nodes,id);result.strength+=n.strength;inc(result.equipmentRecords,n.equipmentId,1);result.leafCount++;}return result;}
export const parentIndex=(s,rules)=>validate(s,rules);
export function compareOpening(row,legacy,unitRows,rules){
 require(row.map===legacy.map&&row.nation===legacy.nation,'WRONG_OPENING');
 const s=initHierarchy(row,rules),seen=new Set();
 for(const group of legacy.groups)group.units.forEach((unit,i)=>{
  const id=[row.map,row.nation,group.id,i+1].join('-'),n=get(s.nodes,id),u=unitRows.find(x=>x.id===unit);require(u&&n.unit===unit&&n.at===group.at&&n.strength===u.labor&&n.equipmentId===u.equipment,'LEGACY_MISMATCH');seen.add(id);
 });
 const all=leafIds(s,rules,Object.keys(s.nodes));require(seen.size===all.length&&all.every(x=>seen.has(x)),'LEAF_MISMATCH');
 const t=totals(s,rules);require(t.strength===legacy.active,'HEADCOUNT_MISMATCH');return t;
}
function tx(s,token,payload,fn){require(key(token),'BAD_TOKEN');const value=canonical(payload);if(own(s.receipts,token)){require(s.receipts[token]===value,'TX_CONFLICT');return {state:copy(s),replayed:true};}
 const n=copy(s);fn(n);n.receipts[token]=value;n.revision++;return {state:n,replayed:false};}
export function reparent(s,rules,{childId,parentId=null,blockedIds=[],token}){
 return tx(s,token,['reparent',childId,parentId],n=>{
 const idx=validate(n,rules),child=get(n.nodes,childId);require(!blockedIds.includes(childId)&&!leafIds(n,rules,[childId]).some(x=>blockedIds.includes(x)),'LOCKED_NODE');
 const old=idx[childId];require((old??null)!==parentId,'ALREADY_ATTACHED');if(old)get(n.nodes,old).children=get(n.nodes,old).children.filter(x=>x!==childId);
 if(parentId!==null)get(n.nodes,parentId).children.push(child.id);validate(n,rules);
 });
}
export function createParent(s,rules,{id,level,at,children,token,blockedIds=[]}){
 return tx(s,token,['createParent',id,level,at,children],n=>{
 const idx=validate(n,rules);require(key(id)&&!own(n.nodes,id)&&def(rules,level).max>0,'INVALID_PARENT');
 for(const child of children){require(!own(idx,child),'ALREADY_ATTACHED');require(!blockedIds.includes(child)&&!leafIds(n,rules,[child]).some(x=>blockedIds.includes(x)),'LOCKED_NODE');}
 n.nodes[id]={id,level,at,children:[...children],officers:[]};validate(n,rules,{newIds:[id]});
 });
}
export function officerEligible(row,{nation,year,completed=[],unavailableIds=[]}){return row.nation===nation&&year>=row.period&&year<=row.availableUntil&&(row.unlock==='开局在册'||completed.includes(row.unlock))&&!unavailableIds.includes(row.id);}
export function roster(rows,context){return rows.filter(r=>officerEligible(r,context)).map(copy);}
export function appoint(s,rules,rows,{nodeId,officerId,role,year,turn,completed=[],unavailableIds=[],blockedIds=[],token}){
 return tx(s,token,['appoint',nodeId,officerId,role,year,turn],n=>{
 validate(n,rules);const node=get(n.nodes,nodeId),person=rows.find(x=>x.id===officerId);require(person&&officerEligible(person,{nation:s.nation,year,completed,unavailableIds}),'OFFICER_UNAVAILABLE');require(nat(turn),'BAD_TURN');
 require(!blockedIds.includes(nodeId)&&!leafIds(n,rules,[nodeId]).some(x=>blockedIds.includes(x)),'LOCKED_NODE');
 require(!Object.values(n.nodes).some(x=>x.officers.some(o=>o.id===officerId)),'DUPLICATE_OFFICER');
 require(!node.officers.some(o=>o.role===role),'ROLE_OCCUPIED');require((n.history[officerId]??0)<=turn,'HANDOVER_PENDING');
 node.officers.push({id:officerId,role,readyTurn:turn+1});validate(n,rules);
 });
}
export function recall(s,rules,{nodeId,officerId,turn,token,blockedIds=[]}){
 return tx(s,token,['recall',nodeId,officerId,turn],n=>{
 const node=get(n.nodes,nodeId);require(nat(turn)&&node.officers.some(o=>o.id===officerId),'OFFICER_NOT_ASSIGNED');require(!blockedIds.includes(nodeId)&&!leafIds(n,rules,[nodeId]).some(x=>blockedIds.includes(x)),'LOCKED_NODE');
 node.officers=node.officers.filter(o=>o.id!==officerId);n.history[officerId]=turn+1;validate(n,rules);
 });
}
// An abstract headcount ledger; callers supply already-authorized route/arrival and
// available abstract gear capacity. No route generation or operational advice.
export function initPersonnel(units){const nodes={};for(const u of units){require(key(u.id)&&!own(nodes,u.id)&&nat(u.actual)&&nat(u.nominal)&&u.actual<=u.nominal&&key(u.category),'BAD_PERSONNEL');nodes[u.id]=copy(u);}
 return {nodes,transit:{},reserve:0,injured:0,lost:0,receipts:{},revision:0};
}
export function peopleTotal(s){return Object.values(s.nodes).reduce((a,u)=>a+u.actual,0)+Object.values(s.transit).filter(x=>x.status==='in_transit').reduce((a,x)=>a+x.quantity,0)+s.reserve+s.injured+s.lost;}
export function submitReplenishment(s,{orderId,sourceId,targetId,quantity,authorized,token}){
 return tx(s,token,['replenish',orderId,sourceId,targetId,quantity],n=>{
 const from=get(n.nodes,sourceId),to=get(n.nodes,targetId);require(sourceId!==targetId&&from.category===to.category&&authorized===true&&key(orderId)&&!own(n.transit,orderId)&&nat(quantity)&&quantity>0,'INVALID_ORDER');
 require(quantity<=Math.max(0,Math.floor((5*from.actual-3*from.nominal)/5))&&quantity<=to.nominal-to.actual,'QUANTITY_LIMIT');require(!Object.values(n.transit).some(x=>x.targetId===targetId&&x.status==='in_transit'),'TARGET_RESERVED');
 from.actual-=quantity;n.transit[orderId]={sourceId,targetId,quantity,status:'in_transit'};
 });
}
export function receiveReplenishment(s,{orderId,injured=0,lost=0,availableEquipment,authorized,token}){
 return tx(s,token,['receive',orderId,injured,lost,availableEquipment],n=>{
 const x=get(n.transit,orderId),to=get(n.nodes,x.targetId);require(x.status==='in_transit'&&authorized===true&&nat(injured)&&nat(lost)&&injured+lost<=x.quantity&&nat(availableEquipment),'INVALID_RECEIPT');const survivors=x.quantity-injured-lost;
 const arrived=Math.min(survivors,to.nominal-to.actual,availableEquipment);to.actual+=arrived;n.injured+=injured;n.lost+=lost;n.reserve+=survivors-arrived;x.status='received';x.arrived=arrived;x.injured=injured;x.lost=lost;
 });
}
