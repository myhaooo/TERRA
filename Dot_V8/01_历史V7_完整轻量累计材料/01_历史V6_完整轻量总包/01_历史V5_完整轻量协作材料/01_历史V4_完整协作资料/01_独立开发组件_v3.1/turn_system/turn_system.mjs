// V7, engine-independent six-phase clock and generic command shell.
// All state changes return fresh JSON; ledger exclusively owns balances/reservations.
import {createLedger,transact} from '../economy/economy.mjs';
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
export const DAYS=Object.freeze([1,6,11,16,21,26]);
export const PHASES=Object.freeze(['beforeOrders','orders','lockAndMove','resolveAndReceive','progressAndSettle','dispatchAndSnapshot']);
export const REASONS=Object.freeze(['STALE','NO_RIGHT','NO_STOCK','NO_PATH','CAPACITY','OUT_OF_ERA','PREREQUISITE','LOCKED','UNSUPPORTED','CORRUPT']);
export function daysInMonth(year,month){
  requireInt(year,1);requireInt(month,1);if(month>12)throw RangeError('invalid month');
  if(month===2)return year%4===0&&(year%100!==0||year%400===0)?29:28;
  return [4,6,9,11].includes(month)?30:31;
}
export function calendar(epoch,turn){
  if(!Array.isArray(epoch)||epoch.length!==3)throw Error('invalid epoch');
  const [startYear,startMonth,startDay]=epoch;daysInMonth(startYear,startMonth);
  if(startDay!==1)throw Error('epoch must start with day 1');
  requireInt(turn,1);
  const offset=Math.floor((turn-1)/6);
  const total=requireInt(startMonth-1+offset), year=requireInt(startYear+Math.floor(total/12),1);
  const month=total%12+1,index=(turn-1)%6,day=DAYS[index];
  const durationDays=index===5?daysInMonth(year,month)-25:5;
  return {year,month,day,turn,durationDays,durationHours:durationDays*24,monthEnd:index===5,quarterEnd:turn%18===0,monthKey:year+'-'+String(month).padStart(2,'0')};
}
export function phaseSchedule(epoch,turn){
  const date=calendar(epoch,turn);
  return PHASES.map(phase=>({phase,turn,monthSettlement:phase==='progressAndSettle'&&date.monthEnd,quarterReview:phase==='progressAndSettle'&&date.quarterEnd}));
}
// Explicit stream address; FNV-1a 64 of UTF8 JSON tuple, then SplitMix64 finalizer.
const mask=(1n<<64n)-1n;
export function randomDraw(seed,turn,subsystem,entity,index){
  if(!(typeof seed==='string'||safe(seed))||!key(subsystem)||!key(entity))throw Error('invalid stream address');
  requireInt(turn,1);requireInt(index);
  let h=0xcbf29ce484222325n;
  for(const b of new TextEncoder().encode(tuple([seed,turn,subsystem,entity,index])))h=((h^BigInt(b))*0x100000001b3n)&mask;
  h=((h^(h>>30n))*0xbf58476d1ce4e5b9n)&mask;
  h=((h^(h>>27n))*0x94d049bb133111ebn)&mask;
  return Number((h^(h>>31n))>>11n)/9007199254740992;
}
// Advance an empty clock only. Game adapters must finish phase processing before calling.
export function createClock({epoch,seed,turn=1}){
  calendar(epoch,turn);randomDraw(seed,turn,'clock','probe',0);
  return {epoch:clone(epoch),seed,turn,phase:PHASES[0]};
}
export function advanceEmptyPhase(clock){
  calendar(clock.epoch,clock.turn);
  const index=PHASES.indexOf(clock.phase);if(index<0)throw Error('invalid phase');
  return {...clock,epoch:clone(clock.epoch),turn:requireInt(clock.turn+(index===5?1:0),1),phase:PHASES[(index+1)%6]};
}
export function createCommandState({map,gameId,epoch,seed,actors,revision=0,turn=1,balances,phase='beforeOrders'}){
  if(![1029,1096].includes(map)||!key(gameId)||!Array.isArray(actors)||!actors.length||actors.some(x=>!key(x))||new Set(actors).size!==actors.length)throw Error('invalid scenario');
  if(!['beforeOrders','orders'].includes(phase))throw Error('invalid initial phase');
  requireInt(revision);const clock=createClock({epoch,seed,turn});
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
