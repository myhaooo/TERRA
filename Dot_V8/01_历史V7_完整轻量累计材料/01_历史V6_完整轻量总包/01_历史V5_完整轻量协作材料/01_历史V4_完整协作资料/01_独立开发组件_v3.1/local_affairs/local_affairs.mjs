// V7 fictional city governance and recurring event coordination. No domain simulation.
const own=(o,k)=>o!=null&&Object.hasOwn(o,k);
const need=(v,m)=>{if(!v)throw Error(m)};
const clone=x=>JSON.parse(JSON.stringify(x));
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_.:-]+$/.test(x)&&!['__proto__','constructor','prototype'].includes(x);
const uint=x=>Number.isSafeInteger(x)&&x>=0;
const num=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const bool=x=>typeof x==='boolean';
const trueOnly=x=>x===true;
const receipt=(state,key,payload,act)=>{
 need(id(key),'INVALID_RECEIPT_KEY');
 if(own(state.receipts,key)){const prior=state.receipts[key];need(eq(prior.payload,payload),'RECEIPT_KEY_CONFLICT');return {state,receipt:clone(prior.result),replayed:true}}
 const next=clone(state);const result=act(next);
 next.receipts[key]={payload:clone(payload),result:clone(result)};return {state:next,receipt:result,replayed:false};
};
const location=(map,place)=>{need([1029,1096].includes(map)&&id(place),'INVALID_LOCATION');return map+':'+place};
const clock=ctx=>{need(uint(ctx.turn)&&uint(ctx.monthIndex)&&[1029,1096].includes(ctx.map),'INVALID_CLOCK');return ctx};
export const initialLocalState=game=>({game:clone(game),receipts:{},lastTrigger:{},notices:{},cities:{},migration:{},migrationMonthly:{}});
const ge=(v,n)=>num(v)&&v>=n;
const gt=(v,n)=>num(v)&&v>n;
// Inputs are current verified fictional-world metrics. Qualitative terms remain booleans from the domain.
export const fieldPredicates=Object.freeze({
 season:m=>ge(m.stockWarningStreakBattleTurns,4),
 convoy:m=>gt(m.waitTurns,2),
 bridge:m=>trueOnly(m.continuousRain)&&gt(m.gateUseRatio,0.8),
 farm:m=>gt(m.requisitionedLaborRatio,0.25),
 hosp:m=>num(m.wounded)&&num(m.beds)&&m.wounded>m.beds,
 storm:m=>trueOnly(m.disasterForecastOverlapsCityConvoy),
 refuge:m=>trueOnly(m.cityDeparted)&&gt(m.remainingResidents,0),
 labor:m=>gt(m.unpaidRequisitionContracts,0),
 recon:m=>gt(m.turnsSinceLastObservation,12),
 cliff:m=>trueOnly(m.lowTemperature)&&trueOnly(m.mountainRoadContinuouslyFull),
 mine:m=>ge(m.overMiningMonths,3),
 relief:m=>trueOnly(m.ceasefireZone)&&gt(m.mobileWounded,0),
 charter:m=>ge(m.occupiedMonths,3)&&trueOnly(m.unstablePublicOrder),
 diesel:m=>gt(m.currentJourneyDistance,24),
 renew:m=>m.treatyTurnsRemaining===6,
 census:m=>ge(m.consecutiveRecruitmentQuarters,2),
 rebuild:m=>trueOnly(m.postConflict)&&trueOnly(m.warehouseDamaged)&&trueOnly(m.workshopDamaged),
 succession:m=>trueOnly(m.officerLongInjured)||trueOnly(m.termExpired)
});
export class LocalAffairs {
 constructor(data,adapters={}){
   this.tasks=new Map();this.policies=new Map();this.culture=clone(data.culture);this.adapters=adapters;
   for(const t of data.tasks){need(own(fieldPredicates,t.id)&&!this.tasks.has(t.id)&&uint(t.cooldown)&&t.cooldown>0,'INVALID_TASK');this.tasks.set(t.id,clone(t))}
   need(this.tasks.size===18,'INCOMPLETE_TASKS');
   const c=this.culture;need(c.scope==='city'&&c.baseTrust===50&&c.cooldown===18&&c.trustMin===0&&c.trustMax===100&&c.initialProgram===null,'CULTURE_REGISTRY_MISMATCH');
   for(const p of c.policies){need(id(p.id)&&!this.policies.has(p.id)&&uint(p.pp)&&uint(p.cashMonthly)&&Number.isSafeInteger(p.trustDelta)&&Array.isArray(p.requires)&&Object.values(p.gain).every(uint),'INVALID_POLICY');this.policies.set(p.id,clone(p))}
   need(this.policies.size===4,'INCOMPLETE_POLICIES');
 }
 place(state,map,entity){
   const key=location(map,entity),p=this.adapters.resolve?.(clone(state.game),map,entity);
   need(p&&p.exists===true&&id(p.owner)&&uint(p.ownershipEpoch)&&p.entity===entity&&p.map===map,'INVALID_OR_MISSING_PLACE');
   return {...p,key};
 }
 eligible(state,taskId,entity,ctx){
   clock(ctx);const t=this.tasks.get(taskId);need(t,'UNKNOWN_TASK');
   let p;try{p=this.place(state,ctx.map,entity)}catch{return {eligible:false,reason:'PLACE_MISSING'}}
   const key=p.key+':'+taskId,last=state.lastTrigger[key];
   if(last!==undefined&&ctx.turn<last+t.cooldown)return {eligible:false,reason:'COOLDOWN',nextTurn:last+t.cooldown};
   const metrics=this.adapters.metrics?.(clone(state.game),taskId,clone(p),clone(ctx));
   if(!metrics||!fieldPredicates[taskId](metrics))return {eligible:false,reason:'CONDITION'};
   return {eligible:true,owner:p.owner,ownershipEpoch:p.ownershipEpoch,key};
 }
 trigger(state,taskId,entity,ctx){
   clock(ctx);const status=this.eligible(state,taskId,entity,ctx);
   if(!status.eligible)return {state,notice:null,...status};
   const t=this.tasks.get(taskId),n=clone(state),noticeId=status.key+':'+ctx.turn;
   const notice={noticeId,taskId,map:ctx.map,entity,owner:status.owner,ownershipEpoch:status.ownershipEpoch,turn:ctx.turn,action:'openFieldTask',status:'open',title:t.title,condition:t.condition,choice:t.choice,consequence:t.consequence};
   // Expire a previous unresolved trigger instead of allowing rewards to accumulate.
   for(const old of Object.values(n.notices))if(old.map===ctx.map&&old.entity===entity&&old.taskId===taskId&&old.status==='open')old.status='superseded';
   n.lastTrigger[status.key]=ctx.turn;n.notices[noticeId]=notice;return {state:n,notice:clone(notice),eligible:true};
 }
 noticeTarget(state,noticeId,ctx){
   clock(ctx);const n=state.notices[noticeId];
   if(!n||n.status!=='open'||n.map!==ctx.map||ctx.turn<n.turn)return {valid:false,reason:'NOTICE_INACTIVE'};
   let p;try{p=this.place(state,n.map,n.entity)}catch{return {valid:false,reason:'PLACE_MISSING'}}
   if(p.owner!==n.owner||p.ownershipEpoch!==n.ownershipEpoch)return {valid:false,reason:'OWNER_CHANGED'};
   const m=this.adapters.metrics?.(clone(state.game),n.taskId,clone(p),clone(ctx));
   if(!m||!fieldPredicates[n.taskId](m))return {valid:false,reason:'CONDITION_CLEARED'};
   return {valid:true,action:n.action,entity:n.entity,owner:n.owner};
 }
 resolveNotice(state,noticeId,choiceIndex,key,ctx){
   clock(ctx);need([0,1].includes(choiceIndex),'INVALID_CHOICE');
   return receipt(state,key,['field',noticeId,choiceIndex],n=>{
     const target=this.noticeTarget(n,noticeId,ctx);need(target.valid,target.reason);
     const notice=n.notices[noticeId],row=this.tasks.get(notice.taskId),handler=this.adapters.fieldHandlers?.[notice.taskId];
     need(typeof handler==='function','FIELD_HANDLER_MISSING');
     const result=handler(n.game,clone(row),choiceIndex,clone(notice),clone(ctx));
     need(result?.ok===true&&id(result.evidenceId)&&this.adapters.validate?.(clone(n.game))===true,'FIELD_EXECUTION_FAILED');
     notice.status='resolved';notice.receiptId=key;
     return {noticeId,choiceIndex,evidenceId:result.evidenceId};
   });
 }
 dismissNotice(state,noticeId,ctx){
   const valid=this.noticeTarget(state,noticeId,ctx);need(!valid.valid,'NOTICE_STILL_VALID');
   if(!own(state.notices,noticeId)||state.notices[noticeId].status!=='open')return state;
   const next=clone(state);next.notices[noticeId].status='dismissed';return next;
 }
 city(state,map,entity){
   const p=this.place(state,map,entity);need(p.kind==='city','NOT_CITY');
   const prior=state.cities[p.key];
   return {p,prior:prior??{trust:this.culture.baseTrust,program:null,lastChange:null,lastMonth:null,activeGain:{},arrears:0,policyOwner:null}};
 }
 startPolicy(state,entity,policyId,key,ctx){
   clock(ctx);const policy=this.policies.get(policyId);need(policy,'UNKNOWN_POLICY');
   return receipt(state,key,['policy',ctx.map,entity,policyId],n=>{
     const {p,prior}=this.city(n,ctx.map,entity);
     need(prior.program!==policyId,'PROGRAM_ALREADY_SELECTED');
     need(prior.lastChange===null||ctx.turn>=prior.lastChange+this.culture.cooldown,'POLICY_COOLDOWN');
     need(this.adapters.canGovern?.(clone(n.game),clone(p),clone(ctx))===true,'NO_GOVERNANCE_AUTHORITY');
     this.checkPolicy(n,policy,p,ctx);
     need(this.charge(n.game,p,'pp',policy.pp,'start:'+key),'PP_INSUFFICIENT');
     n.cities[p.key]={...prior,program:policyId,lastChange:ctx.turn,activeGain:{},policyOwner:p.owner,policyOwnerEpoch:p.ownershipEpoch};
     need(this.adapters.validate?.(clone(n.game))===true,'INVALID_DOMAIN_STATE');
     return {city:p.key,program:policyId,pp:policy.pp};
   });
 }
 charge(game,p,kind,amount,token){
   need(typeof this.adapters.pay==='function'&&typeof this.adapters.account==='function','PAY_ADAPTER_MISSING');
   const before=this.adapters.account(clone(game),clone(p),kind);need(num(before),'ACCOUNT_MISSING');
   if(before<amount)return false;
   if(this.adapters.pay(game,clone(p),kind,amount,token)!==true)return false;
   const after=this.adapters.account(clone(game),clone(p),kind);need(after===before-amount,'PAYMENT_NOT_OBSERVED');
   return true;
 }
 checkPolicy(state,policy,p,ctx){
   for(const tech of policy.requires)need(this.adapters.hasTech?.(clone(state.game),p.owner,tech,clone(ctx))===true,'TECH_REQUIRED');
   if(policy.id==='C02')need(this.adapters.cityHasFactory?.(clone(state.game),clone(p),clone(ctx))===true,'FACTORY_REQUIRED');
 }
 settleMonth(state,entity,ctx){
   clock(ctx);need(ctx.monthEnd===true,'NOT_MONTH_END');
   const k=location(ctx.map,entity),key='month:'+k+':'+ctx.monthIndex;
   return receipt(state,key,['month',k,ctx.monthIndex],n=>{
     const {p,prior}=this.city(n,ctx.map,entity);
     need(prior.lastMonth===null||ctx.monthIndex>prior.lastMonth,'MONTH_ALREADY_PROCESSED');
     need(this.adapters.canGovern?.(clone(n.game),clone(p),clone(ctx))===true,'NO_GOVERNANCE_AUTHORITY');
     const metrics=this.adapters.cityMetrics?.(clone(n.game),clone(p),clone(ctx));
     need(metrics&&['foodShort','forcedRelocation','clinicCovered','peacefulTradeSixTurns'].every(k=>bool(metrics[k])),'CITY_METRICS_MISSING');
     let applied=null,arrears=prior.arrears,charge=0,policyStatus='none';
     if(prior.program&&prior.policyOwner===p.owner&&prior.policyOwnerEpoch===p.ownershipEpoch){
       const policy=this.policies.get(prior.program);
       let prereq=true;try{this.checkPolicy(n,policy,p,ctx)}catch{prereq=false}
       if(!prereq)policyStatus='prerequisiteLost';
       else {
         const paymentDraft=clone(n.game);
         if(policy.cashMonthly>0)need(typeof this.adapters.pay==='function','PAY_ADAPTER_MISSING');
         const paid=policy.cashMonthly===0||this.charge(paymentDraft,p,'cash',policy.cashMonthly,key);
         if(paid)n.game=paymentDraft;
         if(paid){applied=policy;charge=policy.cashMonthly;policyStatus='paid'}
         else {arrears+=policy.cashMonthly;policyStatus='unfunded'}
       }
     }else if(prior.program)policyStatus='ownerChanged';
     const trustDelta=(applied?.trustDelta??0)-(metrics.foodShort?3:0)-(metrics.forcedRelocation?4:0)+(metrics.clinicCovered?1:0)+(metrics.peacefulTradeSixTurns?1:0);
     const trust=Math.min(this.culture.trustMax,Math.max(this.culture.trustMin,prior.trust+trustDelta));
     n.cities[p.key]={...prior,trust,lastMonth:ctx.monthIndex,activeGain:clone(applied?.gain??{}),arrears};
     need(this.adapters.validate?.(clone(n.game))===true,'INVALID_DOMAIN_STATE');
     return {city:k,previousTrust:prior.trust,trust,policyStatus,charge,arrears,gain:clone(applied?.gain??{}),callUpBP:applied?.gain.callUpBP??0};
   });
 }
 departMigration(state,sourceId,destinationId,quantity,orderId,key,ctx){
   clock(ctx);need(uint(quantity)&&quantity>0&&id(orderId)&&sourceId!==destinationId,'INVALID_MIGRATION_ORDER');
   return receipt(state,key,['migrationDepart',ctx.map,sourceId,destinationId,quantity,orderId],n=>{
     need(!own(n.migration,orderId),'MIGRATION_ORDER_EXISTS');
     const {p,prior}=this.city(n,ctx.map,sourceId),dest=this.city(n,ctx.map,destinationId).p;
     need(this.adapters.canGovern?.(clone(n.game),clone(p),clone(ctx))===true,'NO_GOVERNANCE_AUTHORITY');
     const sm=this.adapters.migrationSource?.(clone(n.game),clone(p),clone(ctx));
     need(sm&&uint(sm.civilians)&&uint(sm.monthStartCivilians)&&bool(sm.foodShort),'MIGRATION_METRICS_MISSING');
     const monthlyKey=p.key+':'+ctx.monthIndex,total=n.migrationMonthly[monthlyKey]??0;
     const cap=migrationCap(sm.monthStartCivilians,prior.trust,sm.foodShort);
     need(quantity<=cap-total&&quantity<=sm.civilians,'MIGRATION_CAP');
     const options=this.adapters.migrationDestinations?.(clone(n.game),clone(p),clone(ctx));
     const eligible=rankMigrationDestinations(options).find(r=>r.id===dest.entity);
     need(eligible&&eligible.crossBorder===(p.owner!==dest.owner),'DESTINATION_INELIGIBLE');
     need(!eligible.crossBorder||eligible.quota>=quantity,'NO_RECEIVING_QUOTA');
     const handler=this.adapters.migrationDepart;
     need(typeof handler==='function','MIGRATION_DEPART_MISSING');
     const r=handler(n.game,{source:clone(p),destination:clone(dest),quantity,orderId,context:clone(ctx)});
     need(r?.ok===true&&id(r.evidenceId)&&id(r.arrivalToken),'MIGRATION_DEPART_REJECTED');
     const after=this.adapters.migrationSource?.(clone(n.game),clone(p),clone(ctx));
     need(after?.civilians===sm.civilians-quantity,'SOURCE_DEBIT_NOT_OBSERVED');
     need(!Object.values(n.migration).some(o=>o.token===r.arrivalToken),'ARRIVAL_TOKEN_REUSED');
     n.migrationMonthly[monthlyKey]=total+quantity;
     n.migration[orderId]={orderId,source:sourceId,destination:destinationId,map:ctx.map,quantity,token:r.arrivalToken,status:'inTransit',departureTurn:ctx.turn};
     need(this.adapters.validate?.(clone(n.game))===true,'INVALID_DOMAIN_STATE');
     return {orderId,quantity,evidenceId:r.evidenceId,status:'inTransit'};
   });
 }
 arriveMigration(state,orderId,key,ctx){
   clock(ctx);return receipt(state,key,['migrationArrive',orderId],n=>{
     const o=n.migration[orderId];need(o&&o.status==='inTransit'&&o.map===ctx.map&&ctx.turn>=o.departureTurn,'MIGRATION_NOT_IN_TRANSIT');
     const dest=this.city(n,o.map,o.destination).p;
     need(this.adapters.migrationArrived?.(clone(n.game),clone(o),clone(ctx))===true,'ARRIVAL_NOT_CONFIRMED');
     const before=this.adapters.migrationSource?.(clone(n.game),clone(dest),clone(ctx))?.civilians;
     need(uint(before),'DESTINATION_POPULATION_MISSING');
     const r=this.adapters.migrationReceive?.(n.game,clone(o),clone(dest),clone(ctx));
     need(r?.ok===true&&id(r.evidenceId),'MIGRATION_RECEIPT_REJECTED');
     need(this.adapters.migrationSource?.(clone(n.game),clone(dest),clone(ctx))?.civilians===before+o.quantity,'DESTINATION_CREDIT_NOT_OBSERVED');
     o.status='arrived';o.arrivalTurn=ctx.turn;o.receiptId=key;
     need(this.adapters.validate?.(clone(n.game))===true,'INVALID_DOMAIN_STATE');
     return {orderId,quantity:o.quantity,evidenceId:r.evidenceId,status:'arrived'};
   });
 }
}
export function trainingQuota(adjustableLabor,priorTrust,callUpBP=0){
 need(uint(adjustableLabor)&&uint(priorTrust)&&priorTrust<=100&&[0,1200].includes(callUpBP),'INVALID_TRAINING_INPUT');
 const v=BigInt(adjustableLabor)*25n*BigInt(150+priorTrust)*BigInt(10000+callUpBP)/2000000000n;
 need(v<=BigInt(Number.MAX_SAFE_INTEGER),'OVERFLOW');return Number(v);
}
export function taxAllocation(localTax,localRetentionBP){
 need(num(localTax)&&[0,500].includes(localRetentionBP),'INVALID_TAX');
 const local=localTax*localRetentionBP/10000;return {local,central:localTax-local};
}
export function tradePolicyGain(baseTariff,hasTrade,hasBan,isNeighbor){
 need(num(baseTariff)&&baseTariff<=1&&[hasTrade,hasBan,isNeighbor].every(bool),'INVALID_TRADE');
 const active=hasTrade&&!hasBan&&isNeighbor;
 return {tariff:active?Math.max(0,baseTariff-0.03):baseTariff,relationMonthlyCap:active?1:0};
}
export function migrationCap(civilians,trust,foodShort){
 need(uint(civilians)&&uint(trust)&&trust<=100&&bool(foodShort),'INVALID_MIGRATION');
 return trust<30&&foodShort?Number(BigInt(civilians)*3n/1000n):0;
}
export function rankMigrationDestinations(rows){
 need(Array.isArray(rows),'INVALID_DESTINATIONS');
 return rows.filter(r=>id(r.id)&&uint(r.trust)&&r.trust<=100&&num(r.cost)&&r.neighbor===true&&r.housing===true&&r.food===true&&bool(r.crossBorder)&&(!r.crossBorder||r.pass===true&&uint(r.quota)&&r.quota>0)).sort((a,b)=>b.trust-a.trust||a.cost-b.cost||(a.id<b.id?-1:a.id>b.id?1:0));
}
