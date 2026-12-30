// Earth and Crown V7 independent event orchestration; no domain simulation.
const own=(o,k)=>o!=null&&Object.hasOwn(o,k);
const ok=(condition,message)=>{if(!condition)throw new Error(message)};
const copy=x=>JSON.parse(JSON.stringify(x));
const canon=x=>Array.isArray(x)?'['+x.map(canon).join(',')+']':x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}':JSON.stringify(x);
const equal=(a,b)=>canon(a)===canon(b);
const isInt=Number.isSafeInteger;
const safeId=x=>typeof x==='string'&&/^[A-Za-z0-9_.:-]+$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const phases=['beforeOrders','afterOrders','interrupt'];
const ledger=()=>({version:1,decisions:{},requests:{},observations:[],expired:[],pending:[],applied:[],arrivalTokens:{}});
export const initialState=game=>({game:copy(game),events:ledger()});
const compare=(actual,condition)=>{
  if(typeof actual!=='number'||!Number.isFinite(actual)||!Number.isFinite(condition.value))return false;
  switch(condition.op){case 'gte':case '>=':return actual>=condition.value;case 'eq':case '=':return actual===condition.value;case '<=':case 'lte':return actual<=condition.value;default:return false}
};
function windowStatus(t,c){
  if(!isInt(c.year)||!isInt(c.month)||c.month<1||c.month>12||!isInt(c.turn)||c.turn<1)return 'unknown';
  if(t.years){const [lo,hi]=t.years;if(c.year<lo)return 'before';if(hi!==null&&c.year>hi)return 'after'}
  if(t.months){const m=c.year*12+c.month;const allowed=t.months.map(s=>{const [y,n]=s.split('-').map(Number);return y*12+n});if(m<Math.min(...allowed))return 'before';if(m>Math.max(...allowed))return 'after';if(!allowed.includes(m))return 'before'}
  if(t.month){if(c.month<t.month)return 'before';if(c.month>t.month)return 'after'}
  if(Array.isArray(t.window)){
    const n=t.clock==='modern_start'?c.modernTurn:c.turn;
    if(!isInt(n)||n<1)return 'unknown';
    const [lo,hi]=t.window;if(n<lo)return 'before';if(hi!==null&&n>hi)return 'after';
  }else if(!t.years&&!t.months)return 'unknown'; // Never parse prose as a turn.
  return 'inside';
}
function signature(args,sigs){return Array.isArray(args)&&sigs.some(s=>s.length===args.length&&s.every((type,i)=>type==='int'?isInt(args[i]):type==='string'?typeof args[i]==='string':false))}
function contextOf(event,choice,context){return {eventId:event.id,choiceId:choice?.id??null,nation:event.nation,map:event.map,places:copy(event.places),context:copy(context)}}
export class EventEngine {
  constructor(data, adapters={}){
    this.data=copy(data); this.adapters=adapters;
    this.events=new Map();this.choices=new Map();
    const {events,vectors,predicates,commands,operations,stats}=this.data;
    ok(Array.isArray(events)&&Array.isArray(vectors)&&predicates&&commands&&operations&&stats,'missing source registry');
    const vectorMap=new Map(vectors.map(v=>[v.id,v]));ok(vectorMap.size===vectors.length,'duplicate vector');
    ok(equal(Object.keys(commands).sort(),Object.keys(operations).sort()),'command registry mismatch');
    for(const event of events){
      ok(safeId(event.id)&&!this.events.has(event.id),'duplicate/invalid event');
      ok(own(predicates,event.trigger.rule)&&phases.includes(event.trigger.phase)&&event.trigger.once===true,'unsupported trigger '+event.id);
      this.events.set(event.id,event);
      for(const choice of event.choices){
        ok(safeId(choice.id)&&!this.choices.has(choice.id),'duplicate choice');
        const v=vectorMap.get(choice.id);
        ok(v&&v.map===event.map&&v.nation===event.nation&&equal(v.trigger,event.trigger)&&equal(v.expected,choice.effects)&&equal(v.places,event.places)&&equal(v.observe,choice.followUps),'vector mismatch '+choice.id);
        for(const f of choice.effects)this.validateEffect(f,choice.id);
        this.choices.set(choice.id,{event,choice});
      }
    }
    ok(this.choices.size===vectorMap.size,'orphan vectors');
    for(const {choice} of this.choices.values())for(const id of choice.followUps)ok(this.events.has(id),'unknown follow-up '+id);
  }
  validateEffect(f,choiceId){
    const {stats,commands,operations}=this.data;
    ok(f.after==='arrival'||isInt(f.after)&&f.after>=0,'invalid effect delay');
    if(f.op==='delta')ok(own(stats,f.key)&&Number.isFinite(f.value),'unregistered delta '+f.key);
    else if(f.op==='flag')ok(f.key==='choice.'+choiceId.slice(0,choiceId.lastIndexOf('.'))&&f.value===choiceId.split('.').at(-1),'unknown flag');
    else if(f.op==='command'){
      ok(own(commands,f.key)&&own(operations,f.key),'unknown command '+f.key);
      ok(signature(f.args,operations[f.key].signatures)&&operations[f.key].options.includes(choiceId)&&commands[f.key].some(x=>x.id===choiceId&&equal(x.args,f.args)),'unsupported command signature/choice '+f.key);
    }else throw new Error('unknown effect');
  }
  check(state,event,context){
    const t=event.trigger; const m=contextOf(event,null,context);
    if(state.events.decisions[event.id]||state.events.expired.includes(event.id))return {eligible:false,reason:'terminal'};
    if(event.map!==context.map)return {eligible:false,reason:'map'};
    const w=windowStatus(t,context);
    if(w!=='inside')return {eligible:false,reason:w};
    if(context.phase!==t.phase)return {eligible:false,reason:'phase'};
    if(this.adapters.canDecide?.(copy(state.game),m)!==true)return {eligible:false,reason:'actorUnavailable'};
    if(t.historyOrDecision&&!own(state.events.decisions,t.historyOrDecision)&&this.adapters.history?.(copy(state.game),t.historyOrDecision,m)!==true)return {eligible:false,reason:'history'};
    const reader=this.adapters.readField;
    for(const q of [...(t.check?[t.check]:[]),...(t.all??[])])if(!compare(reader?.(copy(state.game),q.field,m),q))return {eligible:false,reason:'condition:'+q.field};
    if(this.adapters.predicates?.[t.rule]?.(copy(state.game),m)!==true)return {eligible:false,reason:'predicate:'+t.rule};
    const priority=t.priority+(t.boostIf&&this.flag(state,t.boostIf.flag)===t.boostIf.is?t.boostIf.priorityPlus:0);
    return {eligible:true,priority};
  }
  flag(state,key){
    const id=key.startsWith('choice.')?key.slice(7):null;
    return id&&own(state.events.decisions,id)?state.events.decisions[id].choiceId.split('.').at(-1):undefined;
  }
  readyChoices(eventId){
    const event=this.events.get(eventId);if(!event)return [];
    return event.choices.filter(c=>c.effects.every(f=>f.op==='command'?typeof this.adapters.handlers?.[f.key]==='function':f.op==='delta'?typeof this.adapters.stats?.read==='function'&&typeof this.adapters.stats?.write==='function':true)&&typeof this.adapters.validate==='function').map(c=>c.id);
  }
  eligible(state,context){
    return [...this.events.values()].map(e=>({id:e.id,readyChoices:this.readyChoices(e.id),...this.check(state,e,context)})).filter(x=>x.eligible).sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id,'en'));
  }
  observe(state,context){
    const draft=copy(state);
    // Only the active map can expire events. Observation is not a choice.
    for(const e of this.events.values()){
      if(e.map===context.map&&!own(draft.events.decisions,e.id)&&!draft.events.expired.includes(e.id)&&windowStatus(e.trigger,context)==='after')draft.events.expired.push(e.id);
    }
    return {state:draft,eligible:this.eligible(draft,context)};
  }
  apply(draft,effect,meta){
    this.validateEffect(effect,meta.choiceId);
    if(effect.op==='flag')return {kind:'choiceFlag',key:effect.key,value:effect.value};
    if(effect.op==='delta'){
      const rule=this.data.stats[effect.key];
      const adapter=this.adapters.stats;
      ok(typeof adapter?.read==='function'&&typeof adapter?.write==='function','missing stat adapter');
      const current=adapter.read(copy(draft.game),effect.key,copy(rule),copy(meta));
      const before=current===undefined&&rule.mode==='overrideIfMissing'?rule.initial:current;
      ok(Number.isFinite(before),'stat missing '+effect.key);
      const after=before+effect.value;
      ok(Number.isFinite(after)&&((rule.owner!=='仓库'&&!['cash','ip','pp'].includes(effect.key))||after>=0),'negative/non-finite inventory '+effect.key);
      ok(adapter.write(draft.game,effect.key,after,copy(rule),copy(meta))===true,'stat write rejected '+effect.key);
      ok(adapter.read(copy(draft.game),effect.key,copy(rule),copy(meta))===after,'stat write not observed '+effect.key);
      return {kind:'delta',key:effect.key,before,after};
    }
    const handler=this.adapters.handlers?.[effect.key];
    ok(typeof handler==='function','unconnected command '+effect.key);
    const result=handler(draft.game,copy(effect.args),copy(meta));
    ok(result&&result.ok===true&&typeof result.evidenceId==='string'&&result.evidenceId.length>0,'command rejected/no evidence '+effect.key);
    return {kind:'command',key:effect.key,result:copy(result)};
  }
  choose(state,choiceId,idempotencyKey,context){
    ok(safeId(idempotencyKey),'invalid idempotency key');
    const prior=own(state.events.requests,idempotencyKey)?state.events.requests[idempotencyKey]:null;
    if(prior){ok(prior.choiceId===choiceId,'idempotency key reused for another choice');return {state,receipt:copy(prior),replayed:true}}
    const entry=this.choices.get(choiceId);ok(entry,'unknown choice');
    const {event,choice}=entry;
    const decided=state.events.decisions[event.id];
    if(decided){ok(decided.choiceId===choiceId,'event already decided');const draft=copy(state);draft.events.requests[idempotencyKey]=copy(decided);return {state:draft,receipt:copy(decided),replayed:true}}
    const check=this.check(state,event,context);ok(check.eligible,'not eligible: '+check.reason);
    ok(this.readyChoices(event.id).includes(choiceId),'unconnected command/stat adapter');
    // All scheduled commands also must have an adapter before selection.
    for(const effect of choice.effects){this.validateEffect(effect,choiceId);if(effect.op==='command')ok(typeof this.adapters.handlers?.[effect.key]==='function','unconnected command '+effect.key)}
    const draft=copy(state), meta=contextOf(event,choice,context), receiptId='event:'+choiceId;
    const receipt={receiptId,choiceId,selectedTurn:context.turn,effects:[],pending:[]};
    const arrivals=[];
    for(let i=0;i<choice.effects.length;i++){
      const effect=choice.effects[i];
      const effectId=receiptId+':'+i;
      if(effect.after===0){
        const r=this.apply(draft,effect,{...meta,effectId,receiptId});
        receipt.effects.push({effectId,...r});draft.events.applied.push(effectId);
        if(r.kind==='command'&&r.result.arrivalToken!==undefined){ok(safeId(r.result.arrivalToken),'invalid arrival token');arrivals.push(r.result.arrivalToken)}
      }else{
        ok(effect.after==='arrival'||isInt(context.turn+effect.after),'invalid delayed due');
        receipt.pending.push(effectId);
        draft.events.pending.push({effectId,receiptId,choiceId,index:i,due:effect.after==='arrival'?null:context.turn+effect.after,arrival:effect.after==='arrival',token:null});
      }
    }
    for(const p of draft.events.pending.filter(p=>p.receiptId===receiptId&&p.arrival)){
      // Arrival provenance must be explicit; ambiguous tokens cannot open the reward.
      ok(new Set(arrivals).size===1,'arrival effect requires one correlated arrival token');
      p.token=arrivals[0];
      ok(!own(draft.events.arrivalTokens,p.token)||draft.events.arrivalTokens[p.token]===receiptId,'arrival token already assigned');
      draft.events.arrivalTokens[p.token]=receiptId;
    }
    ok(this.adapters.validate?.(copy(draft.game),meta)===true,'domain validation failed/missing');
    draft.events.decisions[event.id]=copy(receipt);draft.events.requests[idempotencyKey]=copy(receipt);
    for(const id of choice.followUps)if(!draft.events.observations.includes(id))draft.events.observations.push(id);
    return {state:draft,receipt,replayed:false};
  }
  settle(state,context){
    ok(isInt(context.turn)&&context.turn>=1,'invalid settlement turn');
    let result=state;const applied=[],blocked=[];
    for(const p of state.events.pending){
      if(result.events.applied.includes(p.effectId))continue;
      const entry=this.choices.get(p.choiceId);
      if(!entry){blocked.push({effectId:p.effectId,reason:'unknown saved choice'});continue}
      const {event,choice}=entry;const effect=choice.effects[p.index];
      if(event.map!==context.map)continue;
      const meta={...contextOf(event,choice,context),effectId:p.effectId,receiptId:p.receiptId};
      try {
        ok(effect&&p.effectId===p.receiptId+':'+p.index&&p.receiptId==='event:'+p.choiceId&&result.events.decisions[event.id]?.receiptId===p.receiptId,'invalid saved pending');
        ok(p.arrival===(effect.after==='arrival')&&p.due===(p.arrival?null:result.events.decisions[event.id].selectedTurn+effect.after)&&effect.after!==0,'invalid saved delay');
        if(p.arrival){ok(own(result.events.arrivalTokens,p.token)&&result.events.arrivalTokens[p.token]===p.receiptId,'invalid arrival token');if(this.adapters.arrived?.(copy(result.game),p.token,copy(meta))!==true)continue}
        else if(context.turn<p.due)continue;
        const draft=copy(result);
        const record=this.apply(draft,effect,meta);
        ok(this.adapters.validate?.(copy(draft.game),copy(meta))===true,'domain validation failed/missing');
        draft.events.pending=draft.events.pending.filter(q=>q.effectId!==p.effectId);
        draft.events.applied.push(p.effectId); result=draft;applied.push({effectId:p.effectId,...record});
      }catch(e){blocked.push({effectId:p.effectId,reason:e.message})}
    }
    return {state:result,applied,blocked};
  }
}
