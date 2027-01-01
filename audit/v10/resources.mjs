// From the repository root: node audit/v10/resources.mjs (Node 24, Python 3).
// No live save, module configuration, city or map is edited. All orders use isolated journals.
import assert from 'node:assert/strict'
import {readFileSync, writeFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {isDeepStrictEqual} from 'node:util'
import atlas from '../../earth-and-crown/atlas.json' with {type:'json'}
import fields from '../../earth-and-crown/content/v7/fields.json' with {type:'json'}

import {createGrid,resourceAt} from '../../earth-and-crown/vendor/dot/map.mjs'
import {condition,harvest,buildings} from '../../earth-and-crown/production.mjs'
import {openCampaign,ordersFrom,canInspect} from '../../earth-and-crown/warehouse.mjs'
import {options} from '../../earth-and-crown/relocation.mjs'
import {survey,plots,estimate} from '../../earth-and-crown/construction.mjs'
const root=new URL('../../',import.meta.url)
const source='大地与冠冕_开发预备包/02_地图与地理数据'
const read=file=>JSON.parse(readFileSync(new URL(file,root),'utf8'))
const layers=['food','timber','iron','ore']
const plotTypes={food:'FARM',timber:'FOREST',iron:'IRON',ore:'ORIG'}
const scenario=(map,actor)=>({map,actor,seed:73,epoch:[map,map===1029?8:11,1]})
const newOrders=ordersFrom(openCampaign,true)
const count=(rows,predicate)=>rows.filter(predicate).length
const indexed=rows=>new Map(rows.map(row=>[row.id,row]))
const byLayer=fn=>Object.fromEntries(layers.map(k=>[k,fn(k)]))

// Hash the canonical V10 reference once per era instead of committing a second copy of the map.
const baseline=JSON.parse(execFileSync(process.env.PYTHON || (process.platform==='win32'?'python':'python3'),['-X','utf8','-B','-c',`
import hashlib,json,unittest,sys
from pathlib import Path
from resource_audit import audit_scenario
suite=unittest.defaultTestLoader.loadTestsFromName("test_resource_audit")
result=unittest.TextTestRunner(verbosity=0).run(suite)
if not result.wasSuccessful() or not result.testsRun: sys.exit(1)
expected={"1029": "ee05eac94b9eff6c4498f51842b2ee210d1119f49321958b58a3df3fb8c3f695", "1096": "1d3443aad35c1c299bf90be551ce4dee6ec07ac8244bfbf3cfaab455f5bf740b"}
scenarios=[]
for era,digest in expected.items():
    folder=Path('../../${source}')/era
    data=audit_scenario(int(era),*[json.loads((folder/(name+'.json')).read_text(encoding='utf8')) for name in ('grid','resources','places')])
    raw=json.dumps(data,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()
    if hashlib.sha256(raw).hexdigest()!=digest:raise ValueError('V7 baseline differs: '+era)
    scenarios.append(data)
print(json.dumps(dict(testsPassed=result.testsRun,scenarios=scenarios),ensure_ascii=False))
`],{cwd:new URL('./',import.meta.url),encoding:'utf8',maxBuffer:4096*1024}))

function inspectMap(reference){
  const map=reference.scenario,{cities:places,countries}=atlas[map]
  const {resource,info}=fields[map],grid=createGrid(atlas[map].grid)
  const original=indexed(read(source+'/'+map+'/places.json')),design=indexed(reference.sites)
  assert.deepEqual(resource,read(source+'/'+map+'/resources.json'))
  assert.deepEqual([grid.width,grid.height,places.length,original.size,design.size],
    [reference.width,reference.height,reference.placeCount,places.length,places.length])
  const mobile=options(map)
  const actors=new Map(countries.map(({id})=>[id,openCampaign(scenario(map,id),'audit-'+map+'-'+id)]))
  const rows=[]
  for(const p of places){
    const {id,placeId,name,col,row,region,rights,isCity}=p
    const d=design.get(id),v=original.get(id)
    assert.deepEqual([placeId,name,col,row,region,rights,isCity],[d.placeId,d.name,d.startCol,d.startRow,d.nation,d.rights,d.isCity])
    const tile=grid.get(col,row),at=resourceAt(resource,grid,col,row)
    assert.deepEqual(at,tile.passable?d.rasterAtStart:byLayer(()=>0))
    const item={id,placeId,name,region,rights,isCity,col,row,terrain:tile.terrain,passable:tile.passable,
      originalMobile:v.mobile,relocationOption:mobile.includes(id),raster:d.rasterAtStart,gridPotential:at,activate:false}
    rows.push(item)
    if(!isCity)continue
    const s=actors.get(region),city=s.civic.cities[id],allowed=canInspect(scenario(map,region),p)
    const stock=s.ledger.balances[id]
    assert.equal(!s.blocked.includes(id),allowed)
    assert.deepEqual(info[id].potential,v.potential)
    assert.deepEqual(city.potential,v.potential)
    assert.deepEqual(city.buildings,v.buildings)
    assert.deepEqual(stock,v.storage)
    const differences=layers.filter(k=>at[k]!==city.potential[k])
    Object.assign(item,{originalPotential:v.potential,cityPotential:city.potential,differences,
      originalResource:v.resource,openingFreeStock:stock,openingHeld:Object.values(s.ledger.reservations).filter(r=>r.account===id),
      surveyedReserves:null,extractableQuantity:null,canInspect:allowed,buildings:city.buildings})
    if(!allowed){
      assert.throws(()=>survey(s,id,'TOWN'),/NO_RIGHT/)
      item.townQuote={reasons:['NO_RIGHT']}
      continue
    }
    const q=survey(s,id,'TOWN')
    const expected=harvest(city,condition(s,city))
    const test=harvest({...city,potential:at},condition(s,city))
    Object.assign(item,{
      baseHarvest:expected,gridSubstitutionWouldChangeHarvest:!isDeepStrictEqual(expected,test),
      freeBuildWorkers:city.workforce.build-(city.construction??0),
      availableResidents:city.population-city.active-city.wounded,
      eligiblePlots:byLayer(k=>count(plots(s,id,plotTypes[k]),p=>!p.reason)),
      townQuote:{cost:q.cost,turns:q.turns,road:q.town.road??null,site:q.town.key??null,
        siteCount:q.town.sites.length,reasons:q.reasons}
    })
  }
  const cities=rows.filter(p=>p.isCity)
  const summary={places:rows.length,cities:cities.length,countries:actors.size,
    originalMobile:count(rows,p=>p.originalMobile),relocationOptions:mobile.length,
    restrictedCities:count(cities,c=>!c.canInspect),
    differentCityAndGrid:count(cities,c=>c.differences.length),
    differentByLayer:byLayer(k=>count(cities,c=>c.differences.includes(k))),
    changedBaseHarvestIfOverwritten:count(cities,c=>c.gridSubstitutionWouldChangeHarvest),
    openTownQuotes:count(cities,c=>!c.townQuote.reasons.length),
    noWater:count(cities,c=>c.townQuote.reasons.includes('无可用供水点')),
    matchingOriginalStock:cities.length,matchingOriginalPotential:cities.length}
  assert.equal(summary.cities,reference.cityCount)
  assert.equal(summary.differentCityAndGrid,reference.mismatchCount)
  console.log(map,JSON.stringify(summary))
  return {map,width:grid.width,height:grid.height,summary,rows}
}

function accept(w,kind,body){
  const req=w.operation(kind,body),r=w.submit(req)
  assert.ok(r.accepted,r.reason)
  return {req,receipt:r.receipt}
}
function deny(w,body,reason){
  const before=w.checkpoint(),r=w.submit(w.operation('Build',body))
  assert.equal(r.accepted,false)
  assert.match(r.reason,reason)
  assert.equal(w.checkpoint(),before)
  return {body,reason:r.reason,journalUnchanged:true}
}
function reopen(w){
  const j=JSON.parse(w.checkpoint())
  return newOrders(j.scenario,j.gameId,j)
}
function ledger(s,id){
  const rec=s.ledger.receipts[id]
  return {id:rec.id,actions:JSON.parse(rec.fingerprint)}
}
function construction(map,actor,city,type,lines,limit){
  const game=scenario(map,actor),w=newOrders(game,'audit-build-'+map)
  const denied=[]
  if(map===1029){
    denied.push(deny(w,{city:'G1',type:'TOWN',target:{name:'青柳埠',site:'68,100'}},/T09/))
    denied.push(deny(w,{city:'G1',type:'TOWN',target:{name:'兰斯'}},/名称重复/))
  }else denied.push(deny(w,{city,type:'TOWN'},/供水/))
  const produce=accept(w,'Produce',{city,lines})
  if(map===1029)denied.push(deny(w,{city,type:'CIV'},/钢铁缺/))
  const quote=w.economy(city,'build',{type}).plan
  assert.deepEqual(quote.reasons,[])
  const before=w.accounts(),build=accept(w,'Build',{city,type}),id=build.receipt.project
  const during=w.accounts(),row=during.rows[city]
  assert.equal(before.treasury-during.treasury,quote.cost.cash)
  assert.equal(row.construction,quote.cost.labor)
  for(const k of ['steel','timber']){
    assert.equal(row.held[k],quote.cost[k])
    assert.equal(row.storage[k],before.rows[city].storage[k])
  }
  const cancel=reopen(w),cancelled=accept(cancel,'CancelBuild',{id})
  assert.equal(cancel.accounts().treasury,before.treasury)
  assert.equal(cancel.accounts().rows[city].construction,0)
  assert.deepEqual(cancel.accounts().rows[city].storage,before.rows[city].storage)
  const release=ledger(cancel.snapshot(),id+'/cancel')
  const progress=[]
  for(let n=0;n<limit;n++){
    w.advance(w.view().turn+1)
    const p=w.economy(city,'build',{type}).list.find(p=>p.id===id)
    if(p.spent!==progress.at(-1)?.spent)progress.push({turn:w.view().turn,spent:p.spent})
    if(p.ended)break
  }
  const final=w.economy(city,'build',{type}).list.find(p=>p.id===id)
  assert.equal(final.status,'已完工')
  assert.equal(final.spent,quote.cost.ip*1e6)
  const restored=reopen(w),after=restored.accounts().rows[city]
  assert.equal(after.buildings[type],quote.level+1)
  assert.equal(after.construction,0)
  const journal=restored.checkpoint()
  assert.ok(restored.submit(build.req).replayed)
  assert.equal(restored.checkpoint(),journal)
  const state=restored.snapshot(),reserve=ledger(state,id+'/reserve'),finish=ledger(state,id+'/finish')
  for(const [record,action] of [[reserve,'reserve'],[finish,'consume'],[release,'release']]){
    assert.deepEqual(record.actions,['steel','timber'].map(key=>({account:city,key,reservation:id+'/'+key,type:action,quantity:quote.cost[key]})))
  }
  return {game,denied,produce:produce.receipt,quote,build:build.receipt,treasuryDebit:before.treasury-during.treasury,
    workersHeld:row.construction,reserve,progress,finish,final,restoredLevel:after.buildings[type],
    duplicateReplayUnchanged:true,cancelBranch:{receipt:cancelled.receipt,release,fullRefundBeforeWork:true}}
}
const report={
  source,version:'V10',scope:'原始 V7 数据、V10 设计审计与独立开局，坐标为游戏设计值。未改动存档或地图。',
  meanings:{
    raster:'原始地表 0–9。vendor/dot/map.mjs resourceAt 将不可通行格显示为 0。construction.mjs plots 用地块潜力筛选周边 5×5 范围内合资格地块，门槛为 3。',
    cityPotential:'production.mjs initProduction 从 fields.info 读取原城市 potential。harvest 根据劳工、采集分配、设施及健康计算基础产出。towns.mjs found 只对新城使用新址地块值。',
    baseHarvest:'独立开局的 harvest 试算，未计政策、消费、入库等后续调整。替换影响仅用副本计算，不执行替换。',
    openingFreeStock:'freight.mjs openingStock 初始化账本。ledger.balances 为可用库存，ledger.reservations 为已锁库存。civic.mjs accounts 的实存包含两者。受限城市仅在离线审计保留源值。',
    surveyedReserves:'UNBOUND。储量、可采量及勘探未绑定。null 表示未知。农业季节、地块污染、移动温室、独立矿藏耗竭未在此审计确认。',
    construction:'construction.mjs survey 调用 towns.mjs townPlan。供水由 1029 城市类型判定，1096 无合法供水。TOWN 需合法道路、避灾、12 格内地点、名称校验、可迁居民 6000 和开仓粮食 1。建造需城市民用加工、劳工、资金及本地材料。完工后由母城划转人口与粮食。',
    constructionUnits:'cash、upkeep100 以分计，ip 为工业点，spent 为百万分之一工业点。turns 为估算工期。energy 未列为 TOWN 直接预留物料。建造移动城市及模块模板未绑定。',
    proofs:'两局均使用原始开局。撤销分支由开工后存档独立回放。TOWN 仅验证开局拒绝，正常开局建城完工 NOT_RUN。'
  },
  kit:{testsPassed:baseline.testsPassed,matchedScenarios:baseline.scenarios.map(s=>s.scenario)},
  constructionTypes:Object.fromEntries(Object.entries(buildings).map(([id,b])=>[id,{name:b.name,target:b.target,requires:b.requires,
    maxLevel:b.maxLevel,upkeep100:b.upkeep100,levelZeroEstimate:estimate(id,0)}])),
  proofs:[construction(1029,'GAU','G4','DEPOT',['REC01'],12),construction(1096,'URS','URS03','CIV',['REC01','REC04'],48)],
  scenarios:baseline.scenarios.map(inspectMap)
}
writeFileSync(new URL('resources.json',import.meta.url),JSON.stringify(report,null,2)+'\n')
