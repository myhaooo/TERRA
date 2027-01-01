import type {Scenario} from './scenario'
export type Order = {kind:string, actor:string, idempotencyKey:string, body:Record<string,unknown>}
type Receipt = {turn:number,revision:number,status:'reserved'|'withdrawn'|'locked',proposal?:{quantity:number}}
type Result = {accepted:false,reason:string}|{accepted:true,receipt:Receipt,replayed:boolean}
export type Transfer={source:string,target:string,quantity:number}
export type Shipment={via?:string,expedited?:number,trade?:string,shipmentId:string,source:string,target:string,quantity:number,cargo:string,position?:number[],address:string,station:string,batch:number,stage:string,mode:string,daysLeft?:number,wait:string,totalTravel:number,pathIndex:number,distance:number,status:string}
export interface Motion {
  oldStock:Record<string,number>,city:string,phase:string,remaining:number,pathIndex:number,length:number,position:number[],wait:string,
  energy:number,spent:number,fuel:number,link:string|null,via:string,
  manifest:{population:number,equipment:Record<string,number>},old:{population:number}
}
export interface Forecast {
  turn:number,warning:number,version:number,temperature:number,season:string,snow:number,beds:number,cold:number,roads:string[],
  events:{id:string,kind:string,name:string,center:number[],last:number[],radius:number,confidence:number,start:number,end:number,road?:string}[],
  impacts:{turn:number,city:string,entity:string,present:number,evacuated:number,hull:number,facilities:number}[],
  heating:Record<string,{turn:number,demand:number,energy:number,wood:number,missing:number}>
}
export type Amounts=Record<string,number>
export interface Row {
  buildings:Amounts,potential?:Amounts,workforce:Amounts,available:number,active:number,fromMilitary:number,fromFree:number,wounded:number,
  used:number,emergency:boolean,unrest:number,quota:number,trained:number,trust:number,
  id:string,storage:Amounts,held:Amounts,initial:Amounts,population?:number,remainder:number
}
export interface Accounts {
  turn:number,treasury:number,stability:number,population:number,rows:Record<string,Row>,stocks:Amounts,
  opening:Amounts,inTransit:Amounts,issued:Amounts,resources:Record<string,string>,restricted:number
}
export interface Orders {
  laborQuote(kind:string,body:object):({ok:true}&Row)|{ok:false,reason:string}
  population():number
  population(id:string):number|undefined
  towns():import('./paint').Town[]
  cityName(id:string):string|undefined
  network():{version:number,edges:Record<string,{id:string,path:number[][],closed:boolean,rail:number}>,stations:Record<string,number>}
  accounts():Accounts
  trace(id:string,key:string):{type:string,quantity:number,other:string}[]
  weather():Forecast
  motion(city:string):Motion|null
  moveQuote(body:object):{ok:false,reason:string}|{ok:true,via:string,length:number,rounds:number,available:number,fuel:number,load:number,population:number,left:number,stop:number[]}
  inventory(id:string):Record<string,number>|undefined
  operation(kind:string,body:object):Order
  preview(body:Transfer):{ok:true,distance:number,capacity:number,rounds:number,parts:number[],railTiles:number,days?:number,purpose?:string}|{ok:false,reason:string}
  freight():{civilGates?:string[],turn:number,inTransit:number,received:number,held:{commandId:string,quantity:number}[],shipments:Shipment[]}
  timer():{hoursUsed:number,parent:null|Record<string,unknown>}
  view():{review?:number,crisis:boolean,account:string,turn:number,revision:number,free:number,reserved:number,stock:number,pending:number,locked:boolean,history:Receipt[]}
  request(kind:'Reserve'|'Withdraw'|'Lock',quantity?:number):Order
  quote(r:Order):{accepted:false,reason:string}|{accepted:true,proposal:{freeAfter:number,quantity:number,reservations:{target:string,quantity:number}[]}}
  submit(r:Order):Result
  advance(turn:number):void
  checkpoint():string
}
export function createOrders(scenario:Scenario,gameId:string,journal?:unknown,parent?:unknown):Orders
export function canInspect(scenario:Scenario,place:{legal:string,id:string,rights:{legal:string,admin:string,occupier:string|null}}):boolean

