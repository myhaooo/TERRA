// Dot v3.1 turn_system/turn_system.mjs · T006 shell. The host supplies the clock.
import {createLedger,transact} from './ledger.mjs'
const clone=x=>JSON.parse(JSON.stringify(x));
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const key=x=>typeof x==='string'&&x.length>0&&!['__proto__','constructor','prototype'].includes(x);
const safe=(x,min=0)=>Number.isSafeInteger(x)&&x>=min;
const requireInt=(x,min=0)=>{if(!safe(x,min))throw RangeError('invalid integer');return x};
const tuple=x=>JSON.stringify(x);
const cmp=(a,b)=>a<b?-1:a>b?1:0;
const canon=x=>{
  if(x===null||typeof x==='boolean'||typeof x==='string'||(typeof x==='number'&&Number.isFinite(x)))return JSON.stringify(x);
  if(Array.isArray(x))return '['+x.map(canon).join(',')+']';
  if(x&&Object.getPrototypeOf(x)===Object.prototype)return '{'+Object.keys(x).sort(cmp).map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}';
  throw Error('non-JSON input');
};
export const REASONS=Object.freeze(['STALE','NO_RIGHT','NO_STOCK','NO_PATH','CAPACITY','OUT_OF_ERA','PREREQUISITE','LOCKED','UNSUPPORTED','CORRUPT']);
export function createCommandState({map,gameId,epoch,seed,actors,revision=0,turn=1,balances,phase='beforeOrders'}){
  if(![1029,1096].includes(map)||!key(gameId)||!Array.isArray(actors)||!actors.length||actors.some(x=>!key(x))||new Set(actors).size!==actors.length)throw Error('invalid scenario');
  if(!['beforeOrders','orders'].includes(phase))throw Error('invalid initial phase');
  requireInt(revision);const clock={epoch:clone(epoch),seed:requireInt(seed),turn:requireInt(turn,1)};
  return {...clock,phase,map,gameId,actors:[...actors].sort(cmp),revision,ledger:createLedger(balances),commands:{},receipts:{},history:[],lockedActors:[]};
}
const ok=(state,receipt,replayed=false)=>({accepted:true,state,receipt:clone(receipt),replayed});
const no=(state,reason,details={})=>({accepted:false,state,reason,rule:reason,entityId:details.entityId??null,required:details.required??null,available:details.available??null,nextAction:details.nextAction??null});
const requestValid=r=>r&&r.schema===6&&key(r.gameId)&&safe(r.map,1)&&key(r.actor)&&safe(r.expectedRevision)&&safe(r.turn,1)&&key(r.phase)&&key(r.kind)&&key(r.idempotencyKey);
const receiptId=(state,r)=>tuple([state.gameId,r.actor,r.idempotencyKey]);
const commandPhase=s=>['beforeOrders','orders'].includes(s.phase);
function validateEnvelope(state,r){
  if(!requestValid(r))return 'CORRUPT';
  if(r.gameId!==state.gameId||r.map!==state.map)return 'NO_RIGHT';
  if(!state.actors.includes(r.actor))return 'NO_RIGHT';
  return null;
}
function validateCurrent(state,r){
  if(r.expectedRevision!==state.revision||r.turn!==state.turn||r.phase!==state.phase)return 'STALE';
  if(r.kind==='Dispatch'&&state.phase==='lockAndMove')return null;
  if(!commandPhase(state)||state.lockedActors.includes(r.actor))return 'LOCKED';
  return null;
}
function reserveActions(plan,commandId){
  if(!Array.isArray(plan.reservations))throw Error('missing reservations');
  return plan.reservations.map((line,i)=>{
    if(!line||!key(line.account)||!key(line.key)||!safe(line.quantity,1))throw Error('invalid reservation');
    return {type:'reserve',account:line.account,key:line.key,quantity:line.quantity,reservation:tuple([commandId,i])};
  });
}
function decide(state,r,{observe,plan}={},id){
  if(typeof observe!=='function'||typeof plan!=='function')return no(state,'UNSUPPORTED');
  try{
    // Adapter is trusted code; its inputs are isolated; never accept costs from the client.
    const observation=observe(clone(state),r.actor);
    const proposal=plan(clone(observation),clone(r));
    if(!proposal||proposal.accepted!==true)return no(state,REASONS.includes(proposal?.reason)?proposal.reason:'UNSUPPORTED',proposal??{});
    canon(proposal);
    const actions=reserveActions(proposal,id);
    const t=actions.length?transact(state.ledger,{id:tuple([id,'reserve']),actions}):{accepted:true,state:state.ledger};
    if(!t.accepted)return no(state,t.reason==='NO_STOCK'?'NO_STOCK':'CORRUPT');
    return {accepted:true,proposal:clone(proposal),actions,ledger:t.state};
  }catch{return no(state,'CORRUPT')}
}
export function quote(state,r,policy){
  const reason=validateEnvelope(state,r)||validateCurrent(state,r);
  if(reason)return no(state,reason);
  let id;
  try{canon(r);id=receiptId(state,r)}catch{return no(state,'CORRUPT')}
  if(own(state.commands,id))return no(state,'LOCKED');
  const d=decide(state,r,policy,id);
  if(!d.accepted)return d;
  return {accepted:true,revision:state.revision,proposal:d.proposal};
}
function commit(state,r,id,fingerprint,change){
  const draft=clone(state);
  const revision=requireInt(state.revision+1);
  const receipt={id,actor:r.actor,kind:r.kind,revision,turn:state.turn,phase:state.phase,...change.receipt};
  Object.assign(draft,change.fields??{});
  draft.revision=revision;
  draft.receipts[id]={fingerprint,receipt:clone(receipt)};
  draft.history.push(clone(receipt));
  return ok(draft,receipt);
}
function preflight(state,r,operation){
  const reason=validateEnvelope(state,r);if(reason)return {result:no(state,reason)};
  try{
    const id=receiptId(state,r),fingerprint=canon([operation,r]);
    // Duplicate lookup before current version and phase checks.
    if(own(state.receipts,id)){
      const stored=state.receipts[id];return {result:stored.fingerprint===fingerprint?ok(state,stored.receipt,true):no(state,'CORRUPT')};
    }
    const stale=validateCurrent(state,r);return stale?{result:no(state,stale)}:{id,fingerprint};
  }catch{return {result:no(state,'CORRUPT')}}
}
export function submit(state,r,policy){
  const p=preflight(state,r,'submit');if(p.result)return p.result;
  const d=decide(state,r,policy,p.id);if(!d.accepted)return d;
  try{
    const entry={id:p.id,actor:r.actor,kind:r.kind,turn:state.turn,status:'reserved',body:clone(r.body??null),proposal:d.proposal,actions:d.actions};
    return commit(state,r,p.id,p.fingerprint,{fields:{ledger:clone(d.ledger),commands:{...clone(state.commands),[p.id]:entry}},receipt:{commandId:p.id,status:'reserved',proposal:d.proposal}});
  }catch{return no(state,'CORRUPT')}
}
export function withdraw(state,r){
  const p=preflight(state,r,'withdraw');if(p.result)return p.result;
  const commandId=r.body?.commandId;
  if(!key(commandId)||!own(state.commands,commandId))return no(state,'PREREQUISITE');
  const entry=state.commands[commandId];
  if(entry.actor!==r.actor)return no(state,'NO_RIGHT');
  if(entry.status!=='reserved'||entry.turn!==state.turn)return no(state,'LOCKED');
  const actions=entry.actions.map(a=>({...a,type:'release'}));
  const t=actions.length?transact(state.ledger,{id:tuple([p.id,'withdraw']),actions}):{accepted:true,state:state.ledger};
  if(!t.accepted)return no(state,'CORRUPT');
  try{return commit(state,r,p.id,p.fingerprint,{fields:{ledger:clone(t.state),commands:{...clone(state.commands),[commandId]:{...clone(entry),status:'withdrawn'}}},receipt:{commandId,status:'withdrawn'}})}
  catch{return no(state,'CORRUPT')}
}
export function lock(state,r){
  const p=preflight(state,r,'lock');if(p.result)return p.result;
  const lockedActors=[...state.lockedActors,r.actor].sort(cmp);
  const commands=clone(state.commands);
  for(const c of Object.values(commands))if(c.actor===r.actor&&c.turn===state.turn&&c.status==='reserved')c.status='locked';
  const allLocked=lockedActors.length===state.actors.length;
  try{return commit(state,r,p.id,p.fingerprint,{fields:{lockedActors,commands,...(allLocked?{phase:'lockAndMove'}:{})},receipt:{status:'locked',allLocked}})}
  catch{return no(state,'CORRUPT')}
}
// Stock includes physical quantities held back from free balance.
export function stockView(state,account,resource){
  if(!own(state.ledger.balances,account)||!key(resource))throw Error('unknown account');
  const free=own(state.ledger.balances[account],resource)?state.ledger.balances[account][resource]:0;
  const reserved=Object.values(state.ledger.reservations).filter(h=>h.account===account&&h.key===resource).reduce((sum,h)=>requireInt(sum+h.quantity),0);
  return {stock:requireInt(free+reserved),reserved,free};
}

// Execute registered domain commands with the same command identity and revision.
export function execute(state,r,handler){
  const p=preflight(state,r,'domain')
  if(p.result)return p.result
  const draft=structuredClone(state)
  try{
    const receipt=handler(draft,r,p.id)
    return commit(draft,r,p.id,p.fingerprint,{receipt})
  }catch(error){
    return no(state,error.message)
  }
}
