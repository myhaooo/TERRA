import {researchView} from './research.mjs'
import {roadControl} from './roads.mjs'
import {build,work,worksView} from './construction.mjs'
import {tradeOrder,tradeView} from './trade.mjs'
import {updatePrices,marketView} from './market.mjs'
import {initFinance,accrue,closeFinance,budgetView,borrow} from './finance.mjs'
import {initProduction,gatherAll,configure,runPlants,scheduleProduction} from './production.mjs'
import {initPeople,local,migration,transitPeople,monthPeople,candidates} from './people.mjs'
export function openEconomy(s){
  s.civic.towns=[]
  s.civic.network={edges:{},stations:{},version:0}
  s.civic.projects=[]
  s.civic.trades=[]
  initPeople(s)
  initProduction(s)
  initFinance(s)
}
export function economyOrder(s,r){
  switch(r.kind){
    case 'Migrate':case 'Settle':return migration(s,r)
    case 'Gather':return configure(s,r)
    case 'Produce':return scheduleProduction(s,r)
    case 'Bond':return borrow(s,r)
    case 'Import':case 'ShipImport':case 'ReturnImport':case 'CancelImport':case 'ReceiveImport':return tradeOrder(s,r)
    case 'Build':case 'CancelBuild':case 'PauseBuild':case 'ResumeBuild':return build(s,r)
    case 'RoadControl':return roadControl(s,r)
    default:throw Error('UNSUPPORTED')
  }
}
export function economyTurn(s){
  transitPeople(s)
  accrue(s)
  if(s.turn%6!==0){work(s);return}
  gatherAll(s)
  runPlants(s)
  monthPeople(s)
  closeFinance(s)
  updatePrices(s)
  work(s)
}
export function economyView(s,city,mode,query){
  const c=local(s,city)
  if(mode==='research')return researchView(s)
  if(mode==='people')return {options:candidates(s,c.id)}
  if(mode==='budget')return budgetView(s,city)
  if(mode==='market')return marketView(s,c)
  if(mode==='trade')return tradeView(s,city)
  if(mode==='build')return worksView(s,city,query)
  return {}
}
