// Dot v3.1 event_engine.mjs. Keep only the pure predicate and date comparison.
const isInt=Number.isSafeInteger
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
export {compare,windowStatus}
