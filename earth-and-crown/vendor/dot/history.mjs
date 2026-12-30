// Independent V7 helpers. All inputs are read-only; no scenario mutation or automatic historical event.
const copy=x=>JSON.parse(JSON.stringify(x));
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
const integer=(x,min=0)=>Number.isSafeInteger(x)&&x>=min;
const key=x=>typeof x==='string'&&x.length>0&&!['__proto__','constructor','prototype'].includes(x);
const number=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const validMap=x=>[1029,1096].includes(x);
const fail=s=>{throw Error(s)};
function parseDate(date){
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))fail('date must YYYY-MM-DD');
  const [y,m,d]=date.split('-').map(Number);
  if(y<1||m<1||m>12||d<1||d>daysInMonth(y,m))fail('invalid date');
  return {y,m,d,month:y*12+m-1};
}
function monthBound(s,end=false){
  const m=/^(\d{4})(?:-(\d{2}))?$/.exec(s);
  if(!m)fail('unknown date notation '+s);
  const y=+m[1],mo=m[2]?+m[2]:end?12:1;
  if(y<1||mo<1||mo>12)fail('invalid year/month');
  return y*12+mo-1;
}
// Source timeline is descriptive, not an event trigger. Preserve source text and its date precision.
export function timelineAt(timeline,date){
  const dt=parseDate(date);
  if(!Array.isArray(timeline))fail('invalid timeline');
  return timeline.filter(r=>{
    const w=r.when;
    if(typeof w!=='string')fail('invalid timeline date');
    const days=/^(\d{4}-\d{2})-(\d{2})\/(\d{2})$/.exec(w);
    if(days){
      const low=parseDate(days[1]+'-'+days[2]),high=parseDate(days[1]+'-'+days[3]);
      if(low.d>high.d)fail('inverted day range');
      return dt.month===low.month&&dt.d>=low.d&&dt.d<=high.d;
    }
    if(w.endsWith(' 以后'))return dt.month>=monthBound(w.slice(0,-3));
    const a=w.split(/[–/]/);
    if(a.length>2)fail('unknown date range');
    const lo=monthBound(a[0]),hi=monthBound(a[a.length-1],true);
    if(lo>hi)fail('inverted range');
    return dt.month>=lo&&dt.month<=hi;
  }).map(x=>({...copy(x),descriptiveOnly:true}));
}
// 1038-before / after has no precise day. An explicit historical side is required within 1038.
function layerTiming(at,date,coastalSide){
  const d=parseDate(date);
  const side=/^(\d{4})-(before|after)$/.exec(at);
  if(side){
    const y=+side[1];
    if(d.y<y)return side[2]==='before'?'available':'future';
    if(d.y>y)return side[2]==='after'?'available':'superseded';
    if(!coastalSide)return 'undetermined';
    if(!['before','after'].includes(coastalSide))fail('invalid coastalSide');
    return side[2]===coastalSide?'available':side[2]==='before'?'superseded':'future';
  }
  return d.month>=monthBound(at)?'available':'future';
}
// Returns planning statuses, never applies any layer. Flags must be explicit, authoritative branch receipts.
// Independent openings are still preview-only until an adapter verifies historical scenario prerequisites.
export function planLayers(eras,{map,date,mode,flags={},confirmedLayers=[],coastalSide}){
  if(!validMap(map)||!['independent','inherited'].includes(mode)||!obj(flags)||!Array.isArray(confirmedLayers)||confirmedLayers.some(x=>!key(x))||!Array.isArray(eras?.layers))fail('invalid layer request');
  parseDate(date);
  const ids=new Set();
  return eras.layers.map(layer=>{
    if(!key(layer.id)||ids.has(layer.id)||!validMap(layer.base))fail('invalid layer definition');
    ids.add(layer.id);
    const timing=layerTiming(layer.at,date,coastalSide);
    const flagSatisfied=!layer.ifFlag||(own(flags,layer.ifFlag)&&flags[layer.ifFlag]===true);
    const explicit=confirmedLayers.includes(layer.id);
    let status;
    if(layer.base!==map)status='otherMap';
    else if(timing!=='available')status=timing;
    else if(!flagSatisfied)status='missingFlag';
    else if(mode==='inherited'&&!explicit)status='previewOnly';
    else if(layer.id==='settlement')status='treatyVerificationRequired';
    else status=explicit?'candidate':'previewOnly';
    return {id:layer.id,base:layer.base,at:layer.at,status,flag:layer.ifFlag??null,definition:copy(layer),mayMutate:false};
  });
}
// Atomic grid-row copy for the pure historic coastal patch. Only changes the provided terrain cells.
// Fail closed with exact old/new glyph match: no partially already-patched or altered branch accepted.
export function coastalPatch(rows,patch,direction){
  if(!Array.isArray(rows)||!rows.length||!rows.every(x=>typeof x==='string'&&x.length===rows[0].length)||!Array.isArray(patch)||!patch.length||!['forward','reverse'].includes(direction))fail('invalid coastal patch');
  const seen=new Set(),changes=new Map(),src=direction==='forward'?2:3,dst=src===2?3:2;
  for(const p of patch){
    if(!Array.isArray(p)||p.length!==4||!integer(p[0])||!integer(p[1])||p[1]>=rows.length||p[0]>=rows[0].length||typeof p[2]!=='string'||p[2].length!==1||typeof p[3]!=='string'||p[3].length!==1||p[2]===p[3])fail('invalid patch cell');
    const [x,y]=p,k=x+','+y;
    if(seen.has(k)||rows[y][x]!==p[src])fail('patch collision or source mismatch '+k);
    seen.add(k);if(!changes.has(y))changes.set(y,[...rows[y]]);changes.get(y)[x]=p[dst];
  }
  const next=[...rows];for(const [y,row] of changes)next[y]=row.join('');
  return {rows:next,changed:seen.size,requiresRevalidation:['ports','landRoutes','seaRoutes','pendingOrders','rights','claims','resources']};
}
import {calendarAt} from '../../turns.ts'
function daysInMonth(y,m){return 25+calendarAt([y,m,1],6).days}
function calendar(epoch,turn){
  const {date:[year,month,day],days}=calendarAt(epoch,turn)
  return {year,month,day,durationHours:days*24,monthEnd:turn%6===0,monthKey:year+'-'+String(month).padStart(2,'0')}
}
// Scope: B09 clock eligibility and elapsed hours only. This does not implement event outcomes.
export function crisisEligible(event,date,metrics){
  const d=parseDate(date),trigger=event?.trigger;
  if(event?.id!=='B09'||event.map!==1096||trigger?.rule!=='movingCore'||trigger.phase!=='interrupt'||!Array.isArray(trigger.months)||!Array.isArray(trigger.all)||trigger.all.length!==4)fail('unsupported crisis definition');
  const expected={coreDetached:1,powered:1,headingToLungmen:1,alertHours:36};
  if(new Set(trigger.all.map(x=>x.field)).size!==4||trigger.all.some(x=>!own(expected,x.field)||x.op!=='='||x.value!==expected[x.field]))fail('unsupported crisis preconditions');
  const month=date.slice(0,7);
  const unmet=trigger.all.filter(x=>!own(metrics??{},x.field)||metrics[x.field]!==x.value).map(x=>x.field);
  return {eligible:trigger.months.includes(month)&&unmet.length===0,unmet,month,year:d.y};
}
export function createCrisisClock({event,date,metrics,epoch,parentTurn,offsetHours=0}){
  if(!crisisEligible(event,date,metrics).eligible)fail('crisis prerequisites not met');
  const turn=calendar(epoch,parentTurn);
  if(!integer(offsetHours)||offsetHours>=turn.durationHours)fail('invalid parent offset');
  const exactDate=String(turn.year).padStart(4,'0')+'-'+String(turn.month).padStart(2,'0')+'-'+String(turn.day+Math.floor(offsetHours/24)).padStart(2,'0');
  if(date!==exactDate)fail('date does not match parent clock');
  return {epoch:copy(epoch),parentTurn,startOffsetHours:offsetHours,turn:parentTurn,offsetHours,elapsedHours:0,steps:0,remainingHours:36,closed:false,monthBoundaries:[]};
}
// Move one six-hour step across normal turn/month boundaries, collecting candidate monthKeys.
// Caller persists state and settles each key once. No ordinary turns added beyond consumed hours.
export function stepCrisisClock(state,{stop=false}={}){
  if(!obj(state)||state.closed||!integer(state.steps)||state.steps>5||state.elapsedHours!==state.steps*6||state.remainingHours!==36-state.elapsedHours||!integer(state.offsetHours)||!Array.isArray(state.monthBoundaries))fail('invalid or closed crisis state');
  const s=copy(state);
  if(stop){s.closed=true;return {...s,returnedHours:s.remainingHours}}
  let h=6;
  while(h>0){
    const c=calendar(s.epoch,s.turn);
    if(s.offsetHours>=c.durationHours)fail('invalid crisis offset');
    const take=Math.min(h,c.durationHours-s.offsetHours);
    s.offsetHours+=take;h-=take;
    if(s.offsetHours===c.durationHours){
      if(c.monthEnd&&!s.monthBoundaries.includes(c.monthKey))s.monthBoundaries.push(c.monthKey);
      s.turn++;s.offsetHours=0;
    }
  }
  s.steps++;s.elapsedHours+=6;s.remainingHours-=6;if(s.remainingHours===0)s.closed=true;
  return {...s,returnedHours:0};
}
function scoreDef(def){
  if(def?.score?.condition!=='activeAndScore'||def.score.weight!==20||def.score.target!==70||def.score.partialMinimum!==50||def.score.noHardEnd!==true)fail('unsupported scoring definition');
  return def.score;
}
function metric(metrics,k,max=Infinity){
  if(!obj(metrics)||!own(metrics,k)||!number(metrics[k])||metrics[k]>max)fail('missing or invalid metric '+k);
  return metrics[k];
}
function result(score,active,items){
  return {score,active,items,outcome:score>=70&&active?'victory':score>=50?'conditional':'crisis',canContinue:true,noHardEnd:true};
}
// Metrics are from authorized, deduplicated game snapshot/receipts, not simulated or derived here.
export function evaluateObjectives(def,{map,nation,metrics}){
  scoreDef(def);
  if(!validMap(map)||!key(nation))fail('invalid nation/map');
  if(map===1029){
    const rules=def['1029']?.rules;
    if(!obj(rules)||!own(rules,nation))fail('unknown nation');
    const r=rules[nation];
    if(!Array.isArray(r.metrics)||r.metrics.length!==5||!Array.isArray(r.activeAny)||!r.activeAny.length||new Set(r.metrics.map(x=>x.index)).size!==5||r.metrics.some(x=>!integer(x.index,1)||x.index>5||!key(x.key)||!number(x.gte))||r.activeAny.some(x=>!integer(x,1)||x>5))fail('unsupported war objective');
    const items=r.metrics.map(x=>{
      const value=metric(metrics,x.key);
      return {index:x.index,label:x.label,key:x.key,value,target:x.gte,points:value>=x.gte?20:0};
    });
    return result(items.reduce((a,b)=>a+b.points,0),items.some(x=>r.activeAny.includes(x.index)&&x.points===20),items);
  }
  const modern=def['1096'];
  if(!obj(modern?.active)||!own(modern.active,nation))fail('unknown nation');
  if(JSON.stringify(modern.base)!==JSON.stringify(['meanStability/100','servedCityMonths/cityMonths','populationOnLiveRoutes/population','fulfilled/due'])||modern.emptyDenominator!==0)fail('unsupported modern objective');
  const items=[];
  const roundRatio=(a,b)=>b===0?0:Math.round(20*(a/b));
  const stability=metric(metrics,'meanStability',100);
  items.push({index:1,key:'meanStability',value:stability,target:100,points:roundRatio(stability,100)});
  for(const [a,b] of [['servedCityMonths','cityMonths'],['populationOnLiveRoutes','population'],['fulfilled','due']]){
    const denominator=metric(metrics,b),numerator=metric(metrics,a,denominator);
    if(!integer(denominator)||!integer(numerator))fail('ratio counts must be integers');
    items.push({index:items.length+1,key:a,value:numerator,target:denominator,points:roundRatio(numerator,denominator)});
  }
  const r=modern.active[nation];
  if(!obj(r.allGte)||!Object.keys(r.allGte).length)fail('invalid active objective');
  const conditions=Object.entries(r.allGte).map(([k,x])=>{
    if(!number(x))fail('invalid objective threshold');
    const value=metric(metrics,k);return {key:k,value,target:x,met:value>=x};
  });
  const active=conditions.every(x=>x.met);
  items.push({index:5,label:r.label,conditions,points:active?20:0});
  return result(items.reduce((a,b)=>a+b.points,0),active,items);
}
// A checkpoint is due only at the exact end of its designated turn; never retroactively score a later snapshot.
export function reviewStatus(def,{map,turn,turnCompleted,reviewed=[]}){
  scoreDef(def);
  if(!validMap(map)||!integer(turn,1)||typeof turnCompleted!=='boolean'||!Array.isArray(reviewed)||reviewed.some(x=>!integer(x,1)))fail('invalid review request');
  const r=def[String(map)],first=r?.review;
  if(!integer(first,1)||(map===1096&&!integer(r.rolling,1)))fail('invalid checkpoint');
  const due=turnCompleted&&!reviewed.includes(turn)&&(map===1029?turn===first:turn>=first&&(turn-first)%r.rolling===0);
  const next=turn<first?first:map===1029?null:first+(Math.floor((turn-first)/r.rolling)+1)*r.rolling;
  const stage=map===1029?(turn<=162?'war':turn<=420?'postwar':'longRun'):'modern';
  return {due,first,next,stage,canContinue:true,noHardEnd:true,reviewKey:due?map+':'+turn:null};
}
export function identityIndex(identities){
  if(!obj(identities))fail('invalid identities');
  const maps={1029:new Map(),1096:new Map()},both=[];
  for(const [placeId,versions]of Object.entries(identities)){
    if(!key(placeId)||!obj(versions)||!Object.keys(versions).length)fail('invalid identity');
    for(const [m,v]of Object.entries(versions)){
      if(!['1029','1096'].includes(m)||!key(v?.id)||typeof v.name!=='string'||maps[m].has(v.id))fail('duplicate or invalid site identity');
      maps[m].set(v.id,{placeId,...copy(v)});
    }
    if(own(versions,'1029')&&own(versions,'1096'))both.push(placeId);
  }
  function lookup(fromMap,siteId,toMap){
    if(!validMap(fromMap)||!validMap(toMap)||fromMap===toMap||!key(siteId))fail('invalid lookup');
    const from=maps[fromMap].get(siteId);
    if(!from)return {status:'unknown',fromMap,siteId,toMap,target:null};
    const pair=identities[from.placeId][toMap];
    return {status:pair?'matched':'unpaired',fromMap,siteId,toMap,placeId:from.placeId,target:pair?copy(pair):null};
  }
  function validateSite(map,siteId,placeId){
    return validMap(map)&&key(siteId)&&maps[map].get(siteId)?.placeId===placeId;
  }
  return {pairedCount:both.length,pairedPlaceIds:[...both].sort(),lookup,validateSite};
}
const total=(rows)=>{const t=new Map();for(const r of rows){const v=(t.get(r.key)??0)+r.amount;if(!integer(v))fail('ledger sum overflow');t.set(r.key,v)}return t};
const asObj=m=>Object.fromEntries([...m.entries()].sort(([a],[b])=>a<b?-1:a>b?1:0));
// Proposed rows are audit entries only. Each source line ID appears once, exactly conserved,
// matched only by authoritative place ID. A migrated/destroyed/uncertain line goes to explicit hold.
export function reconcileInheritance(index,{mode,fromMap,toMap,parentId,source=[],proposed=[]}){
  if(!['independent','inherited'].includes(mode)||!validMap(fromMap)||!validMap(toMap)||fromMap===toMap||!Array.isArray(source)||!Array.isArray(proposed))fail('invalid reconciliation');
  if(mode==='independent'){
    if(source.length||proposed.length||parentId!=null)fail('independent opening cannot import history');
    return {ok:true,sourceTotals:{},matchedTotals:{},heldTotals:{},matched:[],held:[],apply:false};
  }
  if(!key(parentId))fail('missing parent archive ID');
  const sources=new Map(),seen=new Set(),matched=[],held=[];
  for(const r of source){
    if(!key(r?.id)||sources.has(r.id)||!key(r.siteId)||!key(r.placeId)||!key(r.key)||!integer(r.amount)||!['anchored','moved','destroyed','uncertain'].includes(r.status))fail('invalid/duplicate source ledger line');
    sources.set(r.id,r);
  }
  for(const p of proposed){
    if(!key(p?.id)||!sources.has(p.id)||seen.has(p.id))fail('duplicate or missing source reference');
    seen.add(p.id);const s=sources.get(p.id);
    if(p.key!==s.key||p.amount!==s.amount||p.origin!=='inheritance'||p.mode!=='replaceNotAdd')fail('ledger mismatch or opening duplication risk');
    const link=index.lookup(fromMap,s.siteId,toMap);
    const safe=link.status==='matched'&&link.placeId===s.placeId&&s.status==='anchored';
    if(p.disposition==='match'){
      if(!safe||p.siteId!==link.target.id||p.placeId!==link.placeId)fail('unverified destination');
      matched.push(copy(p));
    }else if(p.disposition==='hold'){
      if(p.siteId!=null||p.placeId!=null||!key(p.reason))fail('hold must have reason and no destination');
      held.push(copy(p));
    }else fail('unknown disposition');
  }
  if(seen.size!==sources.size)fail('unaccounted ledger lines');
  const expected=total(source),actual=total([...matched,...held]);
  if(expected.size!==actual.size||[...expected].some(([k,v])=>actual.get(k)!==v))fail('ledger not conserved');
  return {ok:true,parentId,sourceTotals:asObj(expected),matchedTotals:asObj(total(matched)),heldTotals:asObj(total(held)),matched,held,apply:false};
}
