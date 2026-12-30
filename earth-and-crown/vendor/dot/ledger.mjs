// Dot v3.1 economy/economy.mjs · shared transaction ledger only.
const int=(v,name='value',min=0)=>{if(!Number.isSafeInteger(v)||v<min) throw new RangeError(name+' invalid integer');return v};
const clone=x=>JSON.parse(JSON.stringify(x));
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
export function createLedger(balances){
  const b={};for(const [account,amounts]of Object.entries(balances)){if(!validKey(account))throw Error('invalid account');b[account]={};for(const [k,v]of Object.entries(amounts)){if(!validKey(k))throw Error('invalid key');b[account][k]=int(v,k)}}
  return {balances:b,reservations:{},receipts:{}};
}
function stable(x){if(Array.isArray(x))return '['+x.map(stable).join(',')+']';if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stable(x[k])).join(',')+'}';return JSON.stringify(x)}
const validKey=k=>typeof k==='string'&&k.length>0&&!['__proto__','constructor','prototype'].includes(k);
export function transact(state,request){
  try {
    const {id,actions}=request;if(!validKey(id)||!Array.isArray(actions)||!actions.length)throw Error('BAD_REQUEST');
    const fingerprint=stable(actions);
    if(own(state.receipts,id)){
      if(state.receipts[id].fingerprint!==fingerprint)return {accepted:false,reason:'KEY_CONFLICT',state};
      return {accepted:true,replayed:true,receipt:clone(state.receipts[id]),state};
    }
    const draft=clone(state);
    const balance=(a,k)=>{if(!validKey(a)||!validKey(k)||!own(draft.balances,a))throw Error('UNKNOWN_ACCOUNT');return int(draft.balances[a][k]??0,k)};
    for(const op of actions){
      const {type,account,key,quantity,reservation,to}=op;int(quantity,'quantity',1);
      if(type==='reserve'){
        if(!validKey(reservation)||own(draft.reservations,reservation))throw Error('BAD_RESERVATION');
        const available=balance(account,key);if(available<quantity)throw Error('NO_STOCK');
        draft.balances[account][key]=available-quantity;draft.reservations[reservation]={account,key,quantity};
      }else if(type==='release'||type==='consume'){
        if(!validKey(reservation)||!own(draft.reservations,reservation))throw Error('UNKNOWN_RESERVATION');
        const hold=draft.reservations[reservation];if(hold.account!==account||hold.key!==key||hold.quantity<quantity)throw Error('BAD_RESERVATION');
        if(type==='release')draft.balances[account][key]=int(balance(account,key)+quantity,'balance');
        else if(to!==undefined)draft.balances[to][key]=int(balance(to,key)+quantity,'destination');
        hold.quantity-=quantity;if(hold.quantity===0)delete draft.reservations[reservation];
      }else if(type==='transfer'){
        if(to===account)throw Error('SAME_ACCOUNT');const available=balance(account,key);if(available<quantity)throw Error('NO_STOCK');
        const dest=balance(to,key);draft.balances[account][key]=available-quantity;draft.balances[to][key]=int(dest+quantity,'balance');
      }else throw Error('UNSUPPORTED');
    }
    const receipt={id,fingerprint};draft.receipts[id]=receipt;
    return {accepted:true,replayed:false,receipt:clone(receipt),state:draft};
  } catch(e){return {accepted:false,reason:String(e.message||e),state}}
}
